import { lowerTr } from './turkishCase';
import type { Place } from './places';
import { provinces } from './provinces';
import { toPlace, types as liveTypes } from '../services/wikidataPlaces';
import type { TypeInfo, WikidataRecord } from '../services/wikidataPlaces';
import { isModernCity } from '../services/coordinateRefine';
import { runCatalogSlices } from './catalogSlices';
import { datasetOrder } from '../core';
import { linksForScore, rowPopularity } from './popularity';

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
  // Gerçekte en çok gidilen yerler (30 Aralık 2026, scripts/add-turkey-bazaars.mjs ve add-popular-places.mjs).
  Q219760: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'storefront-outline', label: 'Tarihî çarşı' },
  Q174782: { category: 'Manzara', kind: 'Keşif adayı', icon: 'people-outline', label: 'Meydan' },
  Q123705: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'business-outline', label: 'Semt' },
  Q532: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'home-outline', label: 'Köy' },
  Q3957: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'home-outline', label: 'Kasaba' },
  Q22698: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Park' },
  Q79007: { category: 'Manzara', kind: 'Keşif adayı', icon: 'walk-outline', label: 'Cadde' },
  Q12570: { category: 'Manzara', kind: 'Keşif adayı', icon: 'git-commit-outline', label: 'Köprü' },
  Q1329623: { category: 'Mimari miras', kind: 'Keşif adayı', icon: 'color-palette-outline', label: 'Kültür merkezi' },
  Q2281788: { category: 'Manzara', kind: 'Keşif adayı', icon: 'fish-outline', label: 'Akvaryum' },
  Q194195: { category: 'Manzara', kind: 'Keşif adayı', icon: 'happy-outline', label: 'Eğlence parkı' },
  Q43501: { category: 'Doğa', kind: 'Keşif adayı', icon: 'paw-outline', label: 'Hayvanat bahçesi' },
  Q3816639: { category: 'Manzara', kind: 'Keşif adayı', icon: 'boat-outline', label: 'Sahil' },
  Q4421: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Orman' },
  Q37901: { category: 'Manzara', kind: 'Keşif adayı', icon: 'boat-outline', label: 'Boğaz' },
  Q39715: { category: 'Manzara', kind: 'Keşif adayı', icon: 'flashlight-outline', label: 'Deniz feneri' },
  Q130003: { category: 'Doğa', kind: 'Keşif adayı', icon: 'snow-outline', label: 'Kayak merkezi' },
};

const worshipTypes = new Set(['Q32815', 'Q1454820', 'Q1238457', 'Q16970', 'Q2031836', 'Q34627', 'Q833913']);

/**
 * Gidilecek nokta olmayan kayıtlar (28 Aralık 2026). Çok tanındıkları için listelerin başına geliyorlardı: İstanbul'da ikinci
 * sırada "Konstantinopolis" (şehrin kendisi), Bursa'da İmralı (girişi yasak). Listeye, haritaya ve önerilere girmezler;
 * daha önce kaydedilmiş olan, kimliğiyle yine bulunur (`offlinePlaceById`).
 */
const notDestinations = new Set<Row[0]>([
  16869, 13089982, 337381, 3515347, 114729598, 441686, 4775050, // bugünkü şehrin eski adı: Konstantinopolis, Nova Roma, Kalkedon, Hrisopolis, Damalis, Hieria, Edessa
  937499, 1046643, 211263, 1423615, // ilçe, bölge, krallık: Malkara, Anadolu Yaylası, Ermeni Yaylası, Tuvana
  372292, 1068171, 720583, 557517, // yeri bilinmiyor ya da tartışmalı: Kuşşara, Tarhuntassa, Tigranakert, Ankuwa
  586568, 3119702, 6000313, 4740416, 3288771, 3656281, 573852, // bugün yok ya da kapalı kazı alanı: Havariyyun, Nea Eklezya, Eski Saray, Amasterionon, Theodosius Limanı, Amik Gölü, Uluburun batığı
  1026347, 1151606, 1765238, 2001555, 1025512, 6098528, 1758695, 6093268, 6096173, 6096515, 6098962, 6095813, 1340632, // baraj gölünün altında: Samosata, Nevali Çori, Lidar, Norşuntepe, Cafer Höyük, Değirmentepe, Allianoi, Pulur, Tille, Hassek, Kurban Höyük, Gritille, Hallan Çemi
  343902, 3084314, // girişi yasak ada: İmralı, Uzunada
  109531718, // Zonguldak Maden Müzesi'nin 1,6 km yanlış yerdeki ikinci kaydı (doğrusu 118958363, OSM ile aynı nokta)
]);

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
    if (!notDestinations.has(row[0])) rows.push(row);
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
  if (typeId === 'Q15661340' && isModernCity(record.qid, { latitude: record.lat, longitude: record.lon })) place = { ...place, kind: 'Keşif adayı', lesserKnown: true };
  // Az dilde maddesi olsa da herkesin gittiği yer (Kordon, Sultanahmet Meydanı) "az bilinen" sayılmaz.
  if (place.lesserKnown && !worshipTypes.has(typeId) && rowPopularity(row[0], row[5]) >= 55) place = { ...place, lesserKnown: false };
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
    lesserKnown: row[5] === 0 && rowPopularity(row[0], 0) < 55,
    typeLabel: info.label,
    imageUrl: image,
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

/** Satırın ne kadar gidildiği, "dil sayısı" terazisinde (data/popularity). */
const rowLinks = (row: Row) => linksForScore(rowPopularity(row[0], row[5]));

/** Synchronous, bounded lookups for trip planning and saved areas. */
export function offlinePlacesIn(area: Area, regionName: string, limit = 900): Place[] {
  if (!inCoverage(area) || limit <= 0) return [];
  let data: Catalog;
  try { data = loadDataset(); } catch { return []; }
  const places: Place[] = [];
  for (const rowId of datasetOrder(rows, area, rowLinks)) {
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
  const order = datasetOrder(rows, area, rowLinks).slice();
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

/* Tanınmış yerlerin (en az 5 dilde Vikipedi maddesi ya da UNESCO) kaba ızgarası: "az bilinen" kuralı sorar (services/littleKnown). */
const KNOWN_CELL = 0.02;
let knownGrid: Map<string, Row[]> | undefined;
/** Noktanın `meters` yakınında tanınmış bir yer var mı? Katalog henüz bütünüyle yüklenmediyse undefined. */
export function catalogNearKnown(point: { latitude: number; longitude: number }, meters: number): boolean | undefined {
  if (!catalog || nextBlock < catalog.blocks.length) return undefined;
  if (!knownGrid) {
    knownGrid = new Map();
    for (const row of rows) {
      if (row[5] < 5 && !(row[6] & 2)) continue;
      const key = Math.floor(row[2] / 1e5 / KNOWN_CELL) + ':' + Math.floor(row[3] / 1e5 / KNOWN_CELL);
      const cell = knownGrid.get(key);
      if (cell) cell.push(row); else knownGrid.set(key, [row]);
    }
  }
  const north = 111_320;
  const east = north * Math.cos(point.latitude * Math.PI / 180);
  const y = Math.floor(point.latitude / KNOWN_CELL);
  const x = Math.floor(point.longitude / KNOWN_CELL);
  const reach = Math.ceil(meters / (KNOWN_CELL * east));
  for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1) {
    for (const row of knownGrid.get((y + dy) + ':' + (x + dx)) ?? []) {
      if (Math.hypot((row[2] / 1e5 - point.latitude) * north, (row[3] / 1e5 - point.longitude) * east) < meters) return true;
    }
  }
  return false;
}

/* Ad dizini (services/placeNames.ts) 16 bin kaydın adını `Place` kurmadan okur. Katalog yüklenmeden boştur. */
export const catalogRowName = (index: number): string | undefined => rows[index]?.[1];
export const catalogRowLinks = (index: number) => rows[index]?.[5] ?? 0;
/** Yalnız eski kaynaklarda geçen antik kent ya da manastır; kuralın açıklaması services/coordinateRefine.ts `isPaperCity`. */
function onlyInBooks(row: Row, ancient: number, monastery: number) {
  if (row[5] > 6 || row[9] || row[6] & 64 || typeof row[0] !== 'number') return false;
  return row[4] === ancient ? row[5] <= 3 || !row[10] : row[4] === monastery && row[5] > 0 && !row[10];
}

/** En çok gidilen yerler (data/popularity), ağsız: il plakaları ya da bir noktanın çevresi. Satır sıraları döner.
 *  Yalnız eski kaynaklardan bilinen yerleşimler sayılmaz. */
export function catalogTop(where: { plates?: readonly number[]; point?: { latitude: number; longitude: number }; meters?: number; minLinks?: number }, limit: number) {
  const { plates, point, meters = 15_000, minLinks = 1 } = where;
  const north = meters / 111_320;
  const east = point ? north / Math.cos(point.latitude * Math.PI / 180) : 0;
  const found: Array<{ index: number; weight: number }> = [];
  const { types } = getCatalog();
  const ancient = types.indexOf('Q15661340');
  const monastery = types.indexOf('Q44613');
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (onlyInBooks(row, ancient, monastery)) continue;
    const score = rowPopularity(row[0], row[5]);
    if ((row[5] < minLinks && linksForScore(score) < minLinks) || (plates && !plates.includes(row[7]))) continue;
    if (point) {
      const y = (row[2] / 1e5 - point.latitude) / north;
      const x = (row[3] / 1e5 - point.longitude) / east;
      if (x * x + y * y > 1) continue;
    }
    found.push({ index, weight: score + (row[9] ? .5 : 0) });
  }
  return found.sort((a, b) => b.weight - a.weight).slice(0, limit).map((item) => item.index);
}
export function catalogRow(index: number) {
  const row = rows[index];
  if (!row) return undefined;
  const { districts, types } = getCatalog();
  return { id: row[0], name: row[1], point: { latitude: row[2] / 1e5, longitude: row[3] / 1e5 }, type: types[row[4]], links: rowLinks(row),
    plate: row[7], district: row[8] >= 0 ? districts[row[8]] : undefined, unesco: (row[6] & 2) !== 0, modern: (row[6] & 32) !== 0, photo: Boolean(row[9]) };
}
export function catalogPlace(index: number): Place | undefined {
  return rows[index] ? placeAt(index, getCatalog(), '') : undefined;
}

/** Listelenen yer sayısı (gidilecek nokta olmayanlar sayılmaz). */
export function offlineDatasetSize() {
  try { return getCatalog().count - notDestinations.size; } catch { return 0; }
}

/** Yer kimliğinden ("wd-Q…", "osm-node-…") veri setindeki satır kimliği. */
function rawIdOf(id: string): Row[0] | undefined {
  if (id.startsWith('wd-Q')) {
    const number = Number(id.slice(4));
    return 'wd-Q' + number === id ? number : undefined;
  }
  const osm = /^osm-(node|way|relation)-(.+)$/.exec(id);
  return osm ? osm[1][0] + osm[2] : undefined;
}

/** Yalnız kimliği bilinen yeri gömülü veri setinden kurar (bilgisi saklanmadan kaydedilmiş yerlerin onarımı). */
export function offlinePlaceById(id: string): Place | undefined {
  const rawId = rawIdOf(id);
  if (rawId === undefined) return undefined;
  const { types, districts } = loadDataset();
  const row = rowsByRawId.get(rawId);
  return row && placeFor(row, types[row[4]], districts, '');
}

/** Canlı taramanın sonucu: gidilecek nokta olmayanlar düşer, gömülü veride de olan yer oradaki sınıfı ve konumuyla gelir
 *  (katalog henüz okunmadıysa olduğu gibi kalır; çizimi bekletmemek için burada okunmaz). */
export function reconcileLivePlaces(places: Place[]): Place[] {
  const ready = nextBlock > 0 && nextBlock >= getCatalog().blocks.length;
  return places.flatMap((place) => {
    const rawId = rawIdOf(place.id);
    if (rawId !== undefined && notDestinations.has(rawId)) return [];
    return [ready && rawId !== undefined ? withOfflinePlaceDetails(place) : place];
  });
}

/** Aynı kimliğin canlı kaydında katalogdaki sınıflandırmayı ve doğrulanmış konumu korur, eksik ayrıntıları tamamlar. */
function withOfflinePlaceDetails(place: Place): Place {
  const rawId = rawIdOf(place.id);
  if (rawId === undefined) return place;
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
