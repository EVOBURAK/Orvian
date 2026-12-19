import { lowerTr } from './turkishCase';
import type { Place } from './places';
import { provinces } from './provinces';
import { toPlace, types as liveTypes } from '../services/wikidataPlaces';
import type { TypeInfo, WikidataRecord } from '../services/wikidataPlaces';
import { nearSettlementCenter } from '../services/coordinateRefine';
import { runCatalogSlices } from './catalogSlices';
import { datasetOrder } from '../core';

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
type Catalog = { types: string[]; districts: string[]; count: number; blocks: string[] };
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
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

let catalog: Catalog | undefined;
let nextBlock = 0;
const rows: Row[] = [];
const rowsByRawId = new Map<Row[0], Row>();
const built = new Map<number | string, Place>();
const BUILT_LIMIT = 4000;

function getCatalog() {
  return catalog ??= require('./turkeyPlaces.json') as Catalog;
}

// A synchronous trip planner can finish the load between two async slices.
// Commit each block once and expose the index to Rust only when complete.
function loadBlock() {
  const { blocks } = getCatalog();
  if (nextBlock >= blocks.length) return false;
  const block = JSON.parse(blocks[nextBlock]) as Row[];
  for (const row of block) {
    rows.push(row);
    rowsByRawId.set(row[0], row);
  }
  nextBlock += 1;
  return nextBlock < blocks.length;
}

function loadDataset() {
  while (loadBlock()) { /* synchronous consumers need the complete catalog */ }
  return getCatalog();
}

export function prepareMapCatalog(signal: AbortSignal) {
  return runCatalogSlices(loadBlock, signal);
}

function rememberPlace(id: Row[0], place: Place) {
  built.set(id, place);
  if (built.size > BUILT_LIMIT) {
    const oldest = built.keys().next().value;
    if (oldest !== undefined) built.delete(oldest);
  }
  return place;
}

function placeFor(row: Row, typeId: string, districts: string[], regionName: string): Place | undefined {
  const cached = built.get(row[0]);
  if (cached) return cached;
  const info = liveTypes[typeId] ?? extraTypes[typeId];
  if (!info) return undefined;
  const province = provinceNames.get(row[7]) ?? regionName;
  const district = row[8] >= 0 ? districts[row[8]] : undefined;
  // ?width=640: Special:FilePath genişliksiz özgün dosyayı (çoğu 4–12 MB) indiriyordu; görseller bu yüzden geç geliyordu.
  const image = row[9] ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(row[9]) + '?width=640' : undefined;
  if (typeof row[0] === 'string') return rememberPlace(row[0], osmPlace(row, info, province, district, image));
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
    const label = historic && /^(Cami|Kilise|Mescit|Sinagog)$/.test(info.label) ? 'Tarihî ' + lowerTr(info.label)
      : (row[6] & 32) ? 'Modern ' + lowerTr(info.label) : info.label;
    place = { ...place, typeLabel: label, kind: historic ? 'Bilinen tarihî yer' : 'Keşif adayı',
      lesserKnown: historic ? (row[6] & 8) === 0 && row[5] <= 2 : true };
  }
  // Bugünkü şehrin merkezine oturan antik kent kaydı (Konstantinopolis) şehrin kendisidir: gezilecek nokta gibi öne çıkmasın.
  if (typeId === 'Q15661340' && nearSettlementCenter({ latitude: record.lat, longitude: record.lon }, 2_500)) place = { ...place, kind: 'Keşif adayı', lesserKnown: true };
  if (row[6] & 64) place = { ...place, verificationLabel: place.verificationLabel + ' · konum OpenStreetMap ile doğrulandı' };
  return rememberPlace(row[0], place);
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

/** İlk harfi Türkçe kurala göre büyütür. toLocaleUpperCase('tr-TR') Hermes'te pahalı; binlerce kayıt dönüştürülürken
 *  harita açılışında saniyeler sürüyordu (6 Aralık 2026 profili). */
function capitalizeTr(text: string) {
  const first = text.charAt(0);
  return (first === 'i' ? 'İ' : first === 'ı' ? 'I' : first.toUpperCase()) + text.slice(1);
}

function inCoverage(area: Area) {
  const south = area.latitude - area.latitudeDelta / 2;
  const north = area.latitude + area.latitudeDelta / 2;
  const west = area.longitude - area.longitudeDelta / 2;
  const east = area.longitude + area.longitudeDelta / 2;
  // Türkiye ve yakını dışında boşuna tarama yapma.
  return south <= north && west <= east && north >= 35 && south <= 43 && east >= 25 && west <= 46;
}

function placeAt(index: number, data: Catalog, regionName: string) {
  const row = rows[index];
  return placeFor(row, data.types[row[4]], data.districts, regionName);
}

/** Synchronous, bounded lookups for trip planning and saved areas. */
export function offlinePlacesIn(area: Area, regionName: string, limit = 900): Place[] {
  if (!inCoverage(area) || limit <= 0) return [];
  let data: Catalog;
  try { data = loadDataset(); } catch { return []; }
  const places: Place[] = [];
  for (const rowId of datasetOrder(rows, area)) {
    const place = placeAt(rowId, data, regionName);
    if (place && places.push(place) >= limit) break;
  }
  return places;
}

export async function offlinePlacesForMap(area: Area, regionName: string, signal: AbortSignal, limit = 900) {
  if (!inCoverage(area) || limit <= 0 || signal.aborted) return [];
  try { if (!await prepareMapCatalog(signal)) return []; } catch { return []; }
  if (signal.aborted) return [];
  const data = getCatalog();
  // The native core reuses one output buffer. Snapshot it before yielding.
  const order = datasetOrder(rows, area).slice();
  const places: Place[] = [];
  let i = 0;
  const complete = await runCatalogSlices(() => {
    const end = Math.min(order.length, i + 16);
    while (i < end) {
      const place = placeAt(order[i++], data, regionName);
      if (place && places.push(place) >= limit) return false;
    }
    return i < order.length;
  }, signal);
  return complete ? places : [];
}

export function offlineDatasetSize() {
  try { return getCatalog().count; } catch { return 0; }
}

/** Aynı kimliğin canlı kaydında katalogdaki sınıflandırmayı ve doğrulanmış konumu korur, eksik ayrıntıları tamamlar. */
export function withOfflinePlaceDetails(place: Place): Place {
  let rawId: Row[0];
  if (place.id.startsWith('wd-Q')) {
    rawId = Number(place.id.slice(4));
    if ('wd-Q' + rawId !== place.id) return place;
  } else {
    const osm = /^osm-(node|way|relation)-(.+)$/.exec(place.id);
    if (!osm) return place;
    rawId = osm[1][0] + osm[2];
  }
  const data = loadDataset();
  const row = rowsByRawId.get(rawId);
  if (!row) return place;
  const bundled = placeFor(row, data.types[row[4]], data.districts, place.region);
  if (!bundled) return place;
  const district = place.district && place.district !== place.region ? place.district : bundled.district;
  const genericDescription = !place.description || place.description === place.typeLabel + '.'
    || place.description === place.typeLabel + ' · haritada az bilinen bir kayıt.';
  const corrected = (row[6] & 64) !== 0;
  return {
    ...place,
    region: bundled.region,
    regionKeys: district === bundled.region ? [bundled.region] : [bundled.region, district],
    district,
    description: genericDescription ? bundled.description : place.description,
    imageUrl: place.imageUrl || bundled.imageUrl,
    category: bundled.category,
    typeLabel: bundled.typeLabel,
    kind: bundled.kind,
    icon: bundled.icon,
    color: bundled.color,
    lesserKnown: bundled.lesserKnown,
    coordinateLabel: corrected ? bundled.coordinateLabel : place.coordinateLabel,
    verificationLabel: corrected ? bundled.verificationLabel : place.verificationLabel,
  };
}
