import type { Place } from './places';
import { toPlace, types as liveTypes } from '../services/wikidataPlaces';
import type { TypeInfo, WikidataRecord } from '../services/wikidataPlaces';
import { nearSettlementCenter } from '../services/coordinateRefine';

/*
 * TÜRKİYE YER VERİ SETİ (uygulamaya gömülü, internetsiz):
 * Wikidata'daki (CC0) Türkiye'de bulunan ören yerleri, antik kentler, kaleler, müzeler, camiler, kiliseler, saraylar,
 * su kemerleri, köprüler, şelaleler, mağaralar, kanyonlar, göller, milli parklar... (bkz. turkeyPlaces.md).
 * Neden: harita yerleri canlı sunuculardan geliyordu; OpenStreetMap sunucuları (Overpass) çökünce/yoğunken Keşif
 * haritası tamamen boş kalıyordu ("Konumlar doğrulanıyor… hiçbir şey gelmiyor"). Artık ekrandaki alanın yerleri
 * önce bu setten ANINDA düşer; canlı kaynaklar (OSM, Wikidata) üstüne ekler, konum düzeltmeleri uygulanır.
 * Kimlikler canlı Wikidata ile aynıdır ("wd-Q…"): aynı yer iki kez görünmez.
 *
 * Satır biçimi: [qid sayı, ad, enlem×1e5, boylam×1e5, tür sırası, site bağlantısı, bayraklar, Commons dosyası?]
 * bayraklar: 1 = Türkçe Vikipedi maddesi var, 2 = UNESCO Dünya Mirası, 4 = konum yerleşim merkezinden (yaklaşık)
 */

type Row = [number, string, number, number, number, number, number, string?];
type Dataset = { v: number; source: string; types: string[]; rows: Row[] };

const extraTypes: Record<string, TypeInfo> = {
  Q32815: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'moon-outline', label: 'Cami' },
  Q16970: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Kilise' },
  Q16560: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Saray' },
  Q57821: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'shield-outline', label: 'Tahkimat' },
  Q1785071: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'shield-outline', label: 'Hisar' },
  Q12518: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'business-outline', label: 'Kule' },
  Q474: { category: 'Tarih', kind: 'Keşif adayı', icon: 'git-network-outline', label: 'Su kemeri' },
  Q16748868: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'shield-outline', label: 'Kent surları' },
  Q162875: { category: 'Tarih', kind: 'Keşif adayı', icon: 'flower-outline', label: 'Türbe / anıt mezar' },
  Q381885: { category: 'Tarih', kind: 'Keşif adayı', icon: 'flower-outline', label: 'Mezar' },
  Q44539: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Tapınak' },
  Q4989906: { category: 'Tarih', kind: 'Keşif adayı', icon: 'flag-outline', label: 'Anıt' },
  Q1081138: { category: 'Tarih', kind: 'Keşif adayı', icon: 'flag-outline', label: 'Tarihî mekân' },
  Q15243209: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'map-outline', label: 'Tarihî semt' },
  Q1497375: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Külliye / yapı topluluğu' },
  Q12280: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'git-commit-outline', label: 'Tarihî köprü' },
  Q179049: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Doğa koruma alanı' },
  Q40080: { category: 'Manzara', kind: 'Gizli seyir noktası', icon: 'sunny-outline', label: 'Plaj' },
  Q8502: { category: 'Doğa', kind: 'Keşif adayı', icon: 'triangle-outline', label: 'Dağ' },
  // Şehir içi tarihî yapılar (1 Aralık 2026): Overpass çökük olduğu için şehirlerde bunlar hiç görünmüyordu.
  Q1454820: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'moon-outline', label: 'Ulu Cami' },
  Q1238457: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'moon-outline', label: 'Mescit' },
  Q2031836: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Ortodoks kilisesi' },
  Q34627: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Sinagog' },
  Q833913: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'business-outline', label: 'Tekke' },
  Q132834: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'school-outline', label: 'Medrese' },
  Q186347: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'storefront-outline', label: 'Kervansaray' },
  Q256020: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'storefront-outline', label: 'Han' },
  Q28077: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'water-outline', label: 'Hamam' },
  Q838858: { category: 'Tarih', kind: 'Keşif adayı', icon: 'water-outline', label: 'Sarnıç' },
  Q57346: { category: 'Tarih', kind: 'Keşif adayı', icon: 'shield-outline', label: 'Sur' },
  Q82117: { category: 'Tarih', kind: 'Keşif adayı', icon: 'shield-outline', label: 'Şehir kapısı' },
  Q838159: { category: 'Tarih', kind: 'Keşif adayı', icon: 'flower-outline', label: 'Türbe' },
  Q853854: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'time-outline', label: 'Saat kulesi' },
  Q522124: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'home-outline', label: 'Konak' },
  Q2142647: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'home-outline', label: 'Yalı' },
  Q483453: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'water-outline', label: 'Tarihî çeşme' },
  Q2914485: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'water-outline', label: 'Sebil' },
  Q35112127: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'business-outline', label: 'Tarihî bina' },
};

const worshipTypes = new Set(['Q32815', 'Q1454820', 'Q1238457', 'Q16970', 'Q2031836', 'Q34627', 'Q833913']);

let dataset: Dataset | null = null;
let grid: Map<string, number[]> | null = null;
const built = new Map<number, Place>();
const CELL = 0.1;

function load() {
  if (!dataset) {
    // Büyük JSON yalnızca ilk kullanımda okunur (uygulama açılışını yavaşlatmasın).
    dataset = require('./turkeyPlaces.json') as Dataset;
    grid = new Map();
    dataset.rows.forEach((row, index) => {
      const key = Math.floor(row[2] / 1e5 / CELL) + ':' + Math.floor(row[3] / 1e5 / CELL);
      const bucket = grid!.get(key);
      if (bucket) bucket.push(index); else grid!.set(key, [index]);
    });
  }
  return { data: dataset, cells: grid! };
}

function placeFor(row: Row, typeId: string, regionName: string): Place | undefined {
  const cached = built.get(row[0]);
  if (cached) return cached;
  const info = liveTypes[typeId] ?? extraTypes[typeId];
  if (!info) return undefined;
  const record: WikidataRecord = {
    qid: 'Q' + row[0], name: row[1], lat: row[2] / 1e5, lon: row[3] / 1e5, type: typeId, sitelinks: row[5],
    unesco: (row[6] & 2) === 2 || undefined, snapped: (row[6] & 4) === 4 || undefined,
    image: row[7] ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(row[7]) : undefined,
  };
  let place = toPlace(record, regionName, info);
  // İbadet yerinin tarihî değeri (scripts/build-turkey-places.mjs): 8 belgeli, 16 çıkarım, 32 modern, hiçbiri = yalnız tanınmış.
  // Tarihî olanlar öne çıkar ("Tarihî cami"); diğerleri haritada en düşük önceliğe iner (önemsiz camiler yer kaplamasın).
  if (worshipTypes.has(typeId)) {
    const historic = (row[6] & 24) !== 0;
    const label = historic && /^(Cami|Kilise|Mescit|Sinagog)$/.test(info.label) ? 'Tarihî ' + info.label.toLocaleLowerCase('tr-TR')
      : (row[6] & 32) ? 'Modern ' + info.label.toLocaleLowerCase('tr-TR') : info.label;
    place = { ...place, typeLabel: label, kind: historic ? 'Bilinen tarihî yer' : 'Keşif adayı',
      lesserKnown: historic ? (row[6] & 8) === 0 && row[5] <= 2 : true };
  }
  // Bugünkü şehrin merkezine oturan antik kent kaydı (Konstantinopolis) şehrin kendisidir: gezilecek nokta gibi öne çıkmasın.
  if (typeId === 'Q15661340' && nearSettlementCenter({ latitude: record.lat, longitude: record.lon }, 2_500)) place = { ...place, kind: 'Keşif adayı', lesserKnown: true };
  built.set(row[0], place);
  if (built.size > 6000) {
    const oldest = built.keys().next().value;
    if (oldest !== undefined) built.delete(oldest);
  }
  return place;
}

/** Alandaki gömülü yerler (merkeze yakından uzağa, en fazla `limit`). Ağ gerektirmez, birkaç milisaniyede biter. */
export function offlinePlacesIn(
  area: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number },
  regionName: string,
  limit = 900,
): Place[] {
  let source: ReturnType<typeof load>;
  try { source = load(); } catch { return []; }
  const { data, cells } = source;
  const south = area.latitude - area.latitudeDelta / 2;
  const north = area.latitude + area.latitudeDelta / 2;
  const west = area.longitude - area.longitudeDelta / 2;
  const east = area.longitude + area.longitudeDelta / 2;
  // Türkiye ve yakını dışında boşuna tarama yapma.
  if (north < 35 || south > 43 || east < 25 || west > 46) return [];
  const cos = Math.cos((area.latitude * Math.PI) / 180);
  const wide = area.latitudeDelta > 1.2 || area.longitudeDelta > 1.6;
  const hits: Array<{ row: Row; gap: number }> = [];
  for (let y = Math.floor(south / CELL); y <= Math.floor(north / CELL); y += 1) {
    for (let x = Math.floor(west / CELL); x <= Math.floor(east / CELL); x += 1) {
      for (const index of cells.get(y + ':' + x) ?? []) {
        const row = data.rows[index];
        const lat = row[2] / 1e5;
        const lon = row[3] / 1e5;
        if (lat < south || lat > north || lon < west || lon > east) continue;
        const gap = Math.hypot(lat - area.latitude, (lon - area.longitude) * cos);
        // Geniş görünümde (bölge/ülke) önce en bilinen yerler: merkeze yakınlık değil önem sırası. Yakın görünümde
        // merkezden dışa doğru. Konumu yaklaşık (yerleşim merkezine oturtulmuş) kayıtlar biraz geriye itilir.
        const score = wide ? -(row[5] + ((row[6] & 2) ? 40 : 0) + ((row[6] & 1) ? 2 : 0)) : gap * ((row[6] & 4) ? 1.6 : 1);
        hits.push({ row, gap: score });
      }
    }
  }
  hits.sort((a, b) => a.gap - b.gap);
  const places: Place[] = [];
  for (const { row } of hits) {
    const place = placeFor(row, data.types[row[4]], regionName);
    if (place) places.push(place);
    if (places.length >= limit) break;
  }
  return places;
}

export function offlineDatasetSize() {
  try { return load().data.rows.length; } catch { return 0; }
}
