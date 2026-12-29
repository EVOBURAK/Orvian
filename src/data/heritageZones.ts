import { distanceMeters } from '../services/mapGeometry';
import type { Place } from './places';

/*
 * Türkiye'deki UNESCO Dünya Mirası alanları (27 Aralık 2026). Veri setindeki UNESCO bayrağı yalnız alanın kendi kaydında
 * var: Efes Antik Kenti, Ayasofya ya da Bergama işaretsizdi. Burada her alan bir ya da birkaç daireyle anlatılır; alanın
 * içindeki yapı (Efes Tiyatrosu, Topkapı Sarayı) aynı alana sayılır. Numaralar UNESCO listesindeki sıra numaralarıdır.
 */
type Zone = readonly [site: number, latitude: number, longitude: number, meters: number, name?: RegExp];
const ZONES: readonly Zone[] = [
  // İstanbul'un Tarihî Alanları: Sultanahmet, Süleymaniye, Zeyrek ve kara surları
  [356, 41.0085, 28.9795, 750], [356, 41.0162, 28.9639, 230], [356, 41.0197, 28.9573, 170], [356, 41.0313, 28.9390, 260],
  [356, 41.0150, 28.9300, 3_200, /surları|yedikule|kariye|tekfur/i],
  // Göreme Millî Parkı ve Kapadokya kaya yerleşimleri
  [357, 38.6550, 34.8550, 5_300], [357, 38.3736, 34.7349, 600], [357, 38.4586, 34.7524, 600], [357, 38.3400, 34.9720, 1_500],
  [358, 39.3713, 38.1218, 250],
  [377, 40.0145, 34.6150, 2_600],
  [448, 37.9808, 38.7410, 1_000],
  [484, 36.3567, 29.3184, 1_000], [484, 36.3320, 29.2897, 700],
  [485, 37.9250, 29.1250, 2_000],
  [614, 41.2455, 32.6935, 1_300],
  [849, 39.9575, 26.2389, 600],
  // Efes: antik kent, Ayasuluk tepesi ile Artemis Tapınağı, Meryem Ana Evi
  [1018, 37.9410, 27.3420, 1_500], [1018, 37.9518, 27.3662, 650], [1018, 37.9120, 27.3336, 350],
  [1366, 41.6781, 26.5594, 130],
  [1405, 37.6668, 32.8281, 800],
  // Bursa: hanlar bölgesi, sultan külliyeleri ve Cumalıkızık
  [1452, 40.1843, 29.0630, 380], [1452, 40.1908, 29.0463, 250], [1452, 40.1820, 29.0745, 200], [1452, 40.1882, 29.0817, 200], [1452, 40.2010, 29.0245, 300], [1452, 40.1750, 29.1730, 500],
  [1457, 39.1319, 27.1841, 1_000], [1457, 39.1219, 27.1834, 250], [1457, 39.1190, 27.1655, 450],
  [1488, 37.9120, 40.2370, 1_600, /kale|surları|burcu|kapısı|hevsel/i],
  [1518, 40.5075, 43.5728, 1_300],
  [1519, 37.7090, 28.7236, 900],
  [1572, 37.2232, 38.9224, 600],
  [1622, 38.3820, 38.3611, 400],
  [1669, 39.6500, 31.9783, 2_600],
  // Anadolu'nun Orta Çağ ahşap hipostil camileri
  [1694, 41.4804, 33.6883, 250], [1694, 37.6832, 31.7197, 90], [1694, 39.4510, 31.5373, 60], [1694, 38.7550, 30.5296, 60], [1694, 39.9369, 32.8653, 60],
  // Sardes ve Bin Tepe tümülüsleri
  [1731, 38.4850, 28.0400, 2_000], [1731, 38.5700, 28.0300, 4_500, /tepe|tümülüs|mezar/i],
];

/** Yerin içinde bulunduğu Dünya Mirası alanı: aynı alandaki iki yapı aynı değeri verir. */
export function heritageSiteOf(place: Pick<Place, 'id' | 'name' | 'category' | 'details'>, point: { latitude: number; longitude: number } | undefined): string | undefined {
  if (point && place.category !== 'Konaklama' && place.category !== 'Lezzet') {
    for (const [site, latitude, longitude, meters, name] of ZONES) {
      if (Math.abs(point.latitude - latitude) < .05 && distanceMeters(point, { latitude, longitude }) <= meters && (!name || name.test(place.name))) return String(site);
    }
    // Alanın kendi kaydı bazen birkaç kilometre öteye konmuş (Efes): en yakın alana sayılır.
    if (place.details?.unesco) {
      const near = ZONES.map((zone) => ({ site: zone[0], far: distanceMeters(point, { latitude: zone[1], longitude: zone[2] }) })).sort((a, b) => a.far - b.far)[0];
      if (near.far < 15_000) return String(near.site);
    }
  }
  return place.details?.unesco ? place.id.replace(/^unesco-(\d+).*$/, '$1') : undefined;
}
