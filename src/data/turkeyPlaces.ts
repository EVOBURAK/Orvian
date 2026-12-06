import type { Place } from './places';
import { provinces } from './provinces';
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
 * Biçim v2 (3 Aralık 2026, scripts/build-turkey-places.mjs; ayrıntı turkeyPlaces.md):
 * [kimlik, ad, enlem×1e5, boylam×1e5, tür sırası, site bağlantısı, bayraklar, il plakası, ilçe sırası, Commons dosyası?, açıklama?]
 * kimlik: sayı = Wikidata Q numarası, metin = OpenStreetMap ("n123" düğüm, "w123" yol, "r123" ilişki).
 * bayraklar: 1 Türkçe Vikipedi · 2 UNESCO · 4 konum yaklaşık · 8/16/32 ibadet yeri tarihî değeri · 64 konum OSM'den
 * düzeltildi · 128 kaynak OSM. İl ve ilçe satırda: yerin ili artık haritada taranan bölgeden değil kendisinden gelir.
 */

type Row = [number | string, string, number, number, number, number, number, number, number, string?, string?];
type Dataset = { v: number; source: string; types: string[]; districts: string[]; rows: Row[] };
const provinceNames = new Map(provinces.map((item) => [item.plate, item.name]));
const osmKinds: Record<string, string> = { n: 'node', w: 'way', r: 'relation' };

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
  // Veri seti v2 (3 Aralık 2026): alt sınıflar ve OpenStreetMap doğa katmanı.
  Q64732764: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Mağara kilisesi' },
  Q2860319: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Antik tiyatro' },
  Q200141: { category: 'Tarih', kind: 'Keşif adayı', icon: 'business-outline', label: 'Nekropol' },
  Q1521433: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'flower-outline', label: 'Kümbet' },
  Q1404229: { category: 'Tarih', kind: 'Keşif adayı', icon: 'business-outline', label: 'Kaya mezarı' },
  Q755017: { category: 'Tarih', kind: 'Keşif adayı', icon: 'triangle-outline', label: 'Höyük' },
  Q1241568: { category: 'Tarih', kind: 'Keşif adayı', icon: 'flag-outline', label: 'Şehitlik' },
  Q1371047: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'water-outline', label: 'Ayazma' },
  Q119168232: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'water-outline', label: 'Su terazisi' },
  Q38720: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'sync-outline', label: 'Yel değirmeni' },
  Q108060572: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Tabiat parkı' },
  Q39816: { category: 'Doğa', kind: 'Keşif adayı', icon: 'trail-sign-outline', label: 'Vadi' },
  Q187223: { category: 'Manzara', kind: 'Gizli seyir noktası', icon: 'water-outline', label: 'Lagün' },
  Q8050526: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Yayla' },
  Q23442: { category: 'Manzara', kind: 'Keşif adayı', icon: 'boat-outline', label: 'Ada' },
  'osm:viewpoint': { category: 'Manzara', kind: 'Gizli seyir noktası', icon: 'eye-outline', label: 'Seyir noktası' },
};

const worshipTypes = new Set(['Q32815', 'Q1454820', 'Q1238457', 'Q16970', 'Q2031836', 'Q34627', 'Q833913']);

let dataset: Dataset | null = null;
let grid: Map<string, number[]> | null = null;
const built = new Map<number | string, Place>();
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

function placeFor(row: Row, typeId: string, districts: string[], regionName: string): Place | undefined {
  const cached = built.get(row[0]);
  if (cached) return cached;
  const info = liveTypes[typeId] ?? extraTypes[typeId];
  if (!info) return undefined;
  const province = provinceNames.get(row[7]) ?? regionName;
  const district = row[8] >= 0 ? districts[row[8]] : undefined;
  const image = row[9] ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(row[9]) : undefined;
  if (typeof row[0] === 'string') {
    const place = osmPlace(row, info, province, district, image);
    built.set(row[0], place);
    return place;
  }
  const record: WikidataRecord = {
    qid: 'Q' + row[0], name: row[1], lat: row[2] / 1e5, lon: row[3] / 1e5, type: typeId, sitelinks: row[5],
    unesco: (row[6] & 2) === 2 || undefined, snapped: (row[6] & 4) === 4 || undefined,
    image, desc: row[10] || undefined, province, district,
  };
  let place = toPlace(record, regionName, info);
  if (district) place = { ...place, regionKeys: [province, district] };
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

/** OpenStreetMap kaynaklı gömülü satır (seyir noktası, plaj, şelale, yayla…). Kimlik canlı OSM ile aynı biçimde. */
function osmPlace(row: Row, info: TypeInfo, province: string, district: string | undefined, image: string | undefined): Place {
  const id = String(row[0]);
  const element = (osmKinds[id[0]] ?? 'node') + '/' + id.slice(1);
  const lat = row[2] / 1e5;
  const lon = row[3] / 1e5;
  return {
    id: 'osm-' + element.replace('/', '-'),
    name: row[1],
    district: district ?? province,
    region: province,
    regionKeys: district ? [province, district] : [province],
    country: '',
    category: info.category,
    kind: info.kind,
    description: row[10] ? capitalizeTr(row[10]) : info.label + '.',
    duration: '',
    coordinateLabel: lat.toFixed(5) + ', ' + lon.toFixed(5),
    verificationLabel: 'OpenStreetMap · ' + info.label,
    sourceUrl: 'https://www.openstreetmap.org/' + element,
    icon: info.icon,
    color: info.category === 'Manzara' ? '#D2573F' : '#0E6B66',
    mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
    lesserKnown: row[5] === 0,
    typeLabel: info.label,
    imageUrl: image ? image + '?width=640' : undefined,
  };
}

/** Alandaki gömülü yerler (merkeze yakından uzağa, en fazla `limit`). Ağ gerektirmez, birkaç milisaniyede biter. */
/** İlk harfi Türkçe kurala göre büyütür. toLocaleUpperCase('tr-TR') Hermes'te pahalı; binlerce kayıt dönüştürülürken
 *  harita açılışında saniyeler sürüyordu (6 Aralık 2026 profili). */
function capitalizeTr(text: string) {
  const first = text.charAt(0);
  return (first === 'i' ? 'İ' : first === 'ı' ? 'I' : first.toUpperCase()) + text.slice(1);
}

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
    const place = placeFor(row, data.types[row[4]], data.districts ?? [], regionName);
    if (place) places.push(place);
    if (places.length >= limit) break;
  }
  return places;
}

export function offlineDatasetSize() {
  try { return load().data.rows.length; } catch { return 0; }
}
