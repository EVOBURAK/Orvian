// Türkiye yer veri setini (src/data/turkeyPlaces.json, biçim v2) üretir.
// Kullanım: node scripts/build-turkey-places.mjs [--refresh]
//   Önbellek scripts/.cache/ altında (git dışı). --refresh: Wikidata ve OSM verisini baştan indirir.
//
// 3 Aralık 2026, v2 — neden yeniden yazıldı (ölçülerek):
//  - Wikidata'da Türkiye'deki milli parkların 56'sı "millî park (Türkiye)" alt sınıfında; v1 yalnız tam türe baktığı
//    için 60 parkın 55'i yoktu. Aynı sorun antik kentlerde ("polis" 290), kalelerde, külliyelerde, yaylalarda vardı.
//    Artık her türün Türkiye'de kullanılan alt sınıfları da sorgulanır (aşağıdaki TYPES.classes; sınıf listesi Türkiye'deki
//    koordinatlı kayıtların 718 sınıfından yukarı doğru P279* ile çıkarıldı, çöp sınıflar elle ayıklandı: korugan,
//    askeri karakol, otel, okul, istasyon…).
//  - Doğa neredeyse yoktu (plaj 29, seyir noktası 0, milli park 4): OpenStreetMap'ten şelale, plaj, mağara, seyir noktası,
//    yayla, ada, vadi/kanyon, kaplıca, koruma alanı eklenir (yalnız Türkiye il sınırları içi, Türkçe/Latin adlı,
//    çöp ad kalıpları elenir).
//  - Yerin ili kayıtta yoktu: uygulama haritada o an taranan bölgenin adını yazıyordu (Manisa'dan bakınca İzmir Saat
//    Kulesi "Manisa"). Artık her satırda il plakası (il sınırı poligonundan) ve ilçe (Wikidata P131 zincirinden) var.
//  - %12'sinin konumu yaklaşıktı (köy merkezine oturtulmuş): aynı Wikidata kimliğini taşıyan OSM öğesinin gerçek
//    konumu kullanılır.
//  - Wikidata sorgu servisi (WDQS) arızada dakikada 1 sorguya kısıtlıydı: bu sürüm WDQS kullanmaz; Wikidata arama
//    (haswbstatement) ve varlık API'si (wbgetentities, 50'şer) ile çalışır.
//
// Lisans: Wikidata verisi CC0. OpenStreetMap'ten gelen satırlar ve OSM'den düzeltilen konumlar ODbL'dir
// (© OpenStreetMap katkıcıları); bu yüzden veri seti dosyası bütünüyle ODbL ile sunulur (bkz. turkeyPlaces.md).
//
// Satır biçimi (v2): [kimlik, ad, enlem×1e5, boylam×1e5, tür sırası, site bağlantısı, bayraklar, il plakası, ilçe sırası, Commons dosyası?, açıklama?]
//   kimlik: sayı = Wikidata Q numarası; metin = OSM ("n123" düğüm, "w123" yol, "r123" ilişki).
//   bayraklar: 1 Türkçe Vikipedi · 2 UNESCO · 4 konum yaklaşık · 8 belgeli tarihî ibadet yeri · 16 tarihî (çıkarım)
//              · 32 modern ibadet yeri · 64 konum OSM'den düzeltildi · 128 kaynak OSM
//   ilçe sırası: `districts` dizisinde, yoksa -1.
import { packCatalog } from './place-catalog.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'src', 'data', 'turkeyPlaces.json');
const cacheDir = path.join(root, 'scripts', '.cache');
fs.mkdirSync(cacheDir, { recursive: true });
const REFRESH = process.argv.includes('--refresh');
const UA = 'LetsTravel/1.0 (travel discovery app; dataset build script)';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Türler (öncelik sırasıyla: bir kayıt birden çok türe uyuyorsa üstteki kazanır) ──
// key: uygulamadaki tür kimliği (etiket/simge src/services/wikidataPlaces.ts ve src/data/turkeyPlaces.ts'de).
// classes: Wikidata P31 sınıfları (Türkiye'de kullanılan alt sınıflar dahil). rule: ayıklama kuralı (aşağıda).
const TYPES = [
  { key: 'Q15661340', classes: ['Q15661340', 'Q148837'] }, // antik kent, polis
  { key: 'Q16560', classes: ['Q16560'] }, // saray
  { key: 'Q23413', classes: ['Q23413', 'Q57831'] }, // kale
  { key: 'Q1785071', classes: ['Q1785071'] }, // hisar
  { key: 'Q1497375', classes: ['Q1497375', 'Q71974'], rule: 'crowded' }, // külliye
  { key: 'Q32815', classes: ['Q32815'], rule: 'worship' }, // cami
  { key: 'Q1454820', classes: ['Q1454820'], rule: 'worship' }, // ulu cami
  { key: 'Q1238457', classes: ['Q1238457'], rule: 'worship' }, // mescit
  { key: 'Q64732764', classes: ['Q64732764'] }, // mağara kilisesi (Kapadokya)
  { key: 'Q16970', classes: ['Q16970', 'Q66424076'], rule: 'worship' }, // kilise, şapel
  { key: 'Q2031836', classes: ['Q2031836'], rule: 'worship' }, // ortodoks kilisesi
  { key: 'Q34627', classes: ['Q34627'], rule: 'worship' }, // sinagog
  { key: 'Q44613', classes: ['Q44613'] }, // manastır
  { key: 'Q833913', classes: ['Q833913'], rule: 'worship' }, // tekke
  { key: 'Q44539', classes: ['Q44539'] }, // tapınak
  { key: 'Q2860319', classes: ['Q2860319'] }, // antik tiyatro
  { key: 'Q839954', classes: ['Q839954', 'Q1708422'] }, // ören yeri
  { key: 'Q200141', classes: ['Q200141'], rule: 'crowded' }, // nekropol
  { key: 'Q756102', classes: ['Q756102'] }, // açık hava müzesi
  { key: 'Q3329412', classes: ['Q3329412'] }, // arkeoloji müzesi
  { key: 'Q207694', classes: ['Q207694'] }, // sanat müzesi
  { key: 'Q33506', classes: ['Q33506', 'Q614316'] }, // müze
  { key: 'Q132834', classes: ['Q132834'], rule: 'crowded' }, // medrese
  { key: 'Q186347', classes: ['Q186347'] }, // kervansaray
  { key: 'Q256020', classes: ['Q256020'], rule: 'crowded' }, // han
  { key: 'Q28077', classes: ['Q28077'], rule: 'crowded' }, // hamam
  { key: 'Q838858', classes: ['Q838858'], rule: 'crowded' }, // sarnıç
  { key: 'Q16748868', classes: ['Q16748868'] }, // kent surları
  { key: 'Q57346', classes: ['Q57346'], rule: 'crowded' }, // sur
  { key: 'Q82117', classes: ['Q82117', 'Q854429'], rule: 'crowded' }, // şehir kapısı, anıtsal kapı
  { key: 'Q57821', classes: ['Q57821', 'Q90754'], rule: 'crowded' }, // tahkimat, tabya
  { key: 'Q474', classes: ['Q474'] }, // su kemeri
  { key: 'Q12280', classes: ['Q12280'], rule: 'modern' }, // köprü
  { key: 'Q838159', classes: ['Q838159'], rule: 'crowded' }, // türbe
  { key: 'Q162875', classes: ['Q162875'], rule: 'crowded' }, // anıt mezar
  { key: 'Q1521433', classes: ['Q1521433'], rule: 'crowded' }, // kümbet
  { key: 'Q1404229', classes: ['Q1404229'] }, // kaya mezarı
  { key: 'Q34023', classes: ['Q34023'], rule: 'tumulus' }, // tümülüs
  { key: 'Q755017', classes: ['Q755017'], rule: 'crowded' }, // höyük
  { key: 'Q381885', classes: ['Q381885', 'Q173387'], rule: 'crowded' }, // mezar
  { key: 'Q1241568', classes: ['Q1241568'], rule: 'crowded' }, // şehitlik / askerî mezarlık
  { key: 'Q109607', classes: ['Q109607'] }, // harabe
  { key: 'Q853854', classes: ['Q853854'], rule: 'crowded' }, // saat kulesi
  { key: 'Q12518', classes: ['Q12518'], rule: 'modern' }, // kule
  { key: 'Q4989906', classes: ['Q4989906'], rule: 'modern' }, // anıt
  { key: 'Q522124', classes: ['Q522124'], rule: 'very' }, // konak
  { key: 'Q2142647', classes: ['Q2142647'], rule: 'very' }, // yalı
  { key: 'Q483453', classes: ['Q483453', 'Q388006'], rule: 'very' }, // çeşme, şadırvan
  { key: 'Q2914485', classes: ['Q2914485'], rule: 'very' }, // sebil
  { key: 'Q1371047', classes: ['Q1371047'], rule: 'very' }, // ayazma
  { key: 'Q119168232', classes: ['Q119168232'], rule: 'very' }, // su terazisi
  { key: 'Q38720', classes: ['Q38720'], rule: 'crowded' }, // yel değirmeni
  { key: 'Q35112127', classes: ['Q35112127'], rule: 'very' }, // tarihî bina
  { key: 'Q15243209', classes: ['Q15243209'], rule: 'crowded' }, // tarihî semt
  { key: 'Q1081138', classes: ['Q1081138'], rule: 'crowded' }, // tarihî mekân
  { key: 'Q46169', classes: ['Q46169', 'Q108060568'] }, // milli park
  { key: 'Q108060572', classes: ['Q108060572'] }, // tabiat parkı
  { key: 'Q150784', classes: ['Q150784'] }, // kanyon
  { key: 'Q39816', classes: ['Q39816'], rule: 'crowded' }, // vadi
  { key: 'Q34038', classes: ['Q34038'] }, // şelale
  { key: 'Q35509', classes: ['Q35509'] }, // mağara
  { key: 'Q177380', classes: ['Q177380'] }, // kaplıca
  { key: 'Q187223', classes: ['Q187223'] }, // lagün
  { key: 'Q23397', classes: ['Q23397'], rule: 'crowded' }, // göl
  { key: 'Q8050526', classes: ['Q8050526', 'Q75520'], rule: 'crowded' }, // yayla
  { key: 'Q23442', classes: ['Q23442'], rule: 'crowded' }, // ada
  { key: 'Q179049', classes: ['Q179049'] }, // doğa koruma alanı
  { key: 'Q40080', classes: ['Q40080'], rule: 'crowded' }, // plaj
  { key: 'osm:viewpoint', classes: [] }, // seyir noktası (yalnız OSM)
  { key: 'Q8502', classes: ['Q8502'], rule: 'mountain' }, // dağ
];
const typeIndexOf = new Map(TYPES.map((type, index) => [type.key, index]));
const classToTypes = new Map();
TYPES.forEach((type, index) => type.classes.forEach((cls) => classToTypes.set(cls, [...(classToTypes.get(cls) ?? []), index])));

// İbadet yerlerinin tarihî değeri (v1'den, ölçülerek): bkz. worshipClass.
const MOSQUE = new Set(['Q32815', 'Q1454820']);
const PATRON = ['paşa', 'sultan', 'valide', 'bey', 'beğ', 'ağa', 'hatun', 'hanım', 'efendi', 'çelebi', 'hoca', 'kadı', 'şeyh', 'dede', 'baba',
  'mimar', 'vezir', 'reis', 'kethüda', 'defterdar', 'nişancı', 'kaptan', 'hacı', 'molla', 'ahi', 'odabaşı', 'çavuş', 'şehzade', 'emir', 'gazi',
  'sinan', 'ulu ', 'eski', 'atik', 'cedid', 'kale', 'çarşı', 'kurşunlu', 'yeşil', 'selimiye', 'süleymaniye', 'mihrimah', 'rüstem', 'sokullu',
  'fatih', 'yavuz', 'bayezid', 'murad', 'orhan', 'alaeddin', 'zaviye'];
const MODERN_NAME = /merkez|köyü|havalimanı|mahallesi|sitesi|üniversite|hastane|millet camii|kampüs|kampus|organize|belediye|toki|otogar/;

// ── Wikidata API ──
async function api(params, attempt = 0) {
  const url = 'https://www.wikidata.org/w/api.php?' + new URLSearchParams({ ...params, format: 'json', maxlag: '5' });
  try {
    const response = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(90_000) });
    if (response.status === 429 || response.status >= 500) throw new Error('HTTP ' + response.status);
    const body = await response.json();
    if (body.error?.code === 'maxlag') throw new Error('maxlag');
    return body;
  } catch (error) {
    if (attempt >= 6) throw error;
    await sleep(3_000 * (attempt + 1));
    return api(params, attempt + 1);
  }
}

const readCache = (name, fallback) => {
  const file = path.join(cacheDir, name);
  return !REFRESH && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
};
const writeCache = (name, value) => fs.writeFileSync(path.join(cacheDir, name), JSON.stringify(value));

/** Bir sınıfın Türkiye'deki koordinatlı kayıtları (CirrusSearch haswbstatement; en çok 10.000). */
async function searchClass(cls) {
  const ids = [];
  for (let offset = 0; offset < 10_000;) {
    const body = await api({ action: 'query', list: 'search', srsearch: `haswbstatement:P31=${cls} haswbstatement:P17=Q43 haswbstatement:P625`,
      srlimit: '500', sroffset: String(offset), srnamespace: '0', srinfo: '', srprop: '' });
    ids.push(...(body.query?.search ?? []).map((hit) => hit.title));
    if (!body.continue) break;
    offset = body.continue.sroffset;
  }
  return ids;
}

const claimIds = (claims, prop) => (claims?.[prop] ?? []).map((claim) => claim.mainsnak?.datavalue?.value?.id).filter(Boolean);
const claimYear = (claims, prop) => {
  const years = (claims?.[prop] ?? []).map((claim) => /^[+-]?(\d{1,4})-/.exec(claim.mainsnak?.datavalue?.value?.time ?? '')?.[1]).filter(Boolean).map(Number);
  return years.length ? Math.min(...years) : undefined;
};

/** Varlıkları 50'şer alır ve küçültür; önbellekte olanları atlar. */
async function fetchEntities(ids, cache, label) {
  const missing = [...new Set(ids)].filter((id) => !(id in cache));
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const body = await api({ action: 'wbgetentities', ids: batch.join('|'), props: 'labels|descriptions|claims|sitelinks', languages: 'tr|en' });
    for (const id of batch) {
      const entity = body.entities?.[id];
      if (!entity || entity.missing !== undefined) { cache[id] = null; continue; }
      const claims = entity.claims ?? {};
      const coord = claims.P625?.[0]?.mainsnak?.datavalue?.value;
      const image = claims.P18?.[0]?.mainsnak?.datavalue?.value;
      cache[id] = {
        tr: entity.labels?.tr?.value, en: entity.labels?.en?.value, d: entity.descriptions?.tr?.value,
        p31: claimIds(claims, 'P31'), p131: claimIds(claims, 'P131'),
        c: coord && Number.isFinite(coord.latitude) ? [Math.round(coord.latitude * 1e5), Math.round(coord.longitude * 1e5)] : undefined,
        img: typeof image === 'string' ? image : undefined,
        unesco: claimIds(claims, 'P1435').includes('Q9259') || undefined,
        her: (claims.P1435?.length ?? 0) > 0 || undefined,
        arch: (claims.P84?.length ?? 0) > 0 || undefined,
        y: claimYear(claims, 'P571'),
        sl: Object.keys(entity.sitelinks ?? {}).filter((key) => key.endsWith('wiki') && key !== 'commonswiki' && key !== 'specieswiki').length,
        trw: Boolean(entity.sitelinks?.trwiki) || undefined,
      };
    }
    if ((i / 50) % 20 === 0) {
      writeCache('entities.json', cache);
      console.log(`${label}: ${Math.min(i + 50, missing.length)} / ${missing.length}`);
    }
    await sleep(250);
  }
  writeCache('entities.json', cache);
}

// ── OpenStreetMap (ovp.dresel.systems: Avrupa + Türkiye; Türkiye geneli tek sorgu 10–70 sn) ──
const TURKEY_BOX = '35.8,25.6,42.2,44.9';
const OSM_LAYERS = {
  viewpoint: `node["tourism"="viewpoint"]["name"](${TURKEY_BOX});`,
  waterfall: `node["waterway"="waterfall"]["name"](${TURKEY_BOX});`,
  cave: `node["natural"="cave_entrance"]["name"](${TURKEY_BOX});`,
  beach: `nwr["natural"="beach"]["name"](${TURKEY_BOX});`,
  protected: `nwr["boundary"="national_park"]["name"](${TURKEY_BOX});nwr["leisure"="nature_reserve"]["name"](${TURKEY_BOX});nwr["boundary"="protected_area"]["name"](${TURKEY_BOX});`,
  hotspring: `nwr["natural"="hot_spring"](${TURKEY_BOX});nwr["amenity"="public_bath"]["bath:type"="thermal"](${TURKEY_BOX});`,
  valley: `nwr["natural"~"^(valley|gorge|canyon)$"]["name"](${TURKEY_BOX});`,
  island: `nwr["place"="island"]["name"](${TURKEY_BOX});`,
  yayla: `nwr["place"~"^(locality|hamlet|isolated_dwelling)$"]["name"~"Yayla"](${TURKEY_BOX});`,
};
async function overpass(query, attempt = 0) {
  try {
    const response = await fetch('https://ovp.dresel.systems/api/interpreter', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
      body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(300_000),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.json();
  } catch (error) {
    if (attempt >= 3) throw error;
    await sleep(15_000 * (attempt + 1));
    return overpass(query, attempt + 1);
  }
}
async function osmLayer(name) {
  const cached = readCache('osm-' + name + '.json', null);
  if (cached) return cached;
  console.log('OSM katmanı indiriliyor:', name);
  const body = await overpass('[out:json][timeout:280];(' + OSM_LAYERS[name] + ');out center tags qt;');
  const elements = (body.elements ?? []).map((element) => ({ id: element.type[0] + element.id, lat: element.lat ?? element.center?.lat, lon: element.lon ?? element.center?.lon, tags: element.tags ?? {} }));
  writeCache('osm-' + name + '.json', elements);
  return elements;
}
/** Wikidata bağlantılı bütün OSM öğelerinin konumu (Türkiye, 1°×1° kutular, kutu başına ~5 sn). */
async function osmWikidataPositions() {
  const store = readCache('osm-wikidata.json', { done: [], items: {} });
  const kinds = ['historic', 'tourism', 'natural', 'leisure', 'boundary', 'amenity', 'building', 'man_made', 'place', 'waterway', 'bridge'];
  for (let lat = 35; lat < 43; lat += 1) {
    for (let lon = 25; lon < 45; lon += 1) {
      const key = [lat, lon, lat + 1, lon + 1].join(',');
      if (store.done.includes(key)) continue;
      const body = await overpass('[out:json][timeout:120];nwr["wikidata"](' + key + ');out center tags qt;');
      for (const element of body.elements ?? []) {
        const tags = element.tags ?? {};
        if (!/^Q\d+$/.test(tags.wikidata ?? '')) continue;
        const la = element.lat ?? element.center?.lat;
        const lo = element.lon ?? element.center?.lon;
        if (la === undefined) continue;
        const kind = kinds.find((k) => tags[k]);
        const previous = store.items[tags.wikidata];
        if (!previous || (previous[2].startsWith('w') && element.type === 'node')) {
          store.items[tags.wikidata] = [Math.round(la * 1e5), Math.round(lo * 1e5), element.type[0] + ':' + (kind ? kind + '=' + tags[kind] : ''), tags['name:tr'] || tags.name || ''];
        }
      }
      store.done.push(key);
      writeCache('osm-wikidata.json', store);
    }
  }
  return store.items;
}

// ── İl sınırları (src/data/provinceBoundaries.json; il plakası) ──
const boundaries = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'provinceBoundaries.json'), 'utf8'));
function insideRing(lon, lat, ring) {
  let inside = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [xa, ya] = ring[a];
    const [xb, yb] = ring[b];
    if ((ya > lat) !== (yb > lat) && lon < ((xb - xa) * (lat - ya)) / (yb - ya) + xa) inside = !inside;
  }
  return inside;
}
function plateAt(lat, lon) {
  for (const [plate, [w, s, e, n], polygons] of boundaries) {
    if (lon < w || lon > e || lat < s || lat > n) continue;
    if (polygons.some(([outer, ...holes]) => insideRing(lon, lat, outer) && !holes.some((hole) => insideRing(lon, lat, hole)))) return plate;
  }
  return 0;
}
/** Kıyı ve adalar: il poligonunun dışında (denizde) kalan noktayı 8 km'ye kadar en yakın ile ver. */
function plateNear(lat, lon) {
  const own = plateAt(lat, lon);
  if (own) return own;
  for (const step of [0.02, 0.04, 0.07]) {
    for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const plate = plateAt(lat + dy * step, lon + dx * step / Math.cos((lat * Math.PI) / 180));
      if (plate) return plate;
    }
  }
  return 0;
}

const metres = (a, b) => {
  const dLat = (b[0] - a[0]) / 1e5 * 111_320;
  const dLon = (b[1] - a[1]) / 1e5 * 111_320 * Math.cos((a[0] / 1e5 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
};
/** Tamamı büyük harf ya da küçük harfle başlayan OSM adlarını Türkçe kurala göre düzeltir. */
function tidyName(name) {
  const words = (text) => text.split(' ').map((word) => word ? word.charAt(0).toLocaleUpperCase('tr-TR') + word.slice(1) : word).join(' ');
  if (name.length > 3 && name === name.toLocaleUpperCase('tr-TR')) return words(name.toLocaleLowerCase('tr-TR'));
  if (/^[a-zçğıöşü]/.test(name)) return words(name);
  return name;
}
const normalize = (text) => text.toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü0-9]/g, '');
const latinName = (text) => /^[A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛûÊêÔô0-9 .,'’"()\-–&/]+$/.test(text);

function worshipClass(entry, typeKey) {
  const name = entry.name.toLocaleLowerCase('tr-TR');
  if (entry.y !== undefined && entry.y > 1923) return entry.sl >= 15 ? 32 : 'drop';
  if ((entry.y !== undefined && entry.y <= 1923) || entry.her || entry.arch) return 8;
  if (MODERN_NAME.test(name)) return entry.sl >= 6 ? 0 : 'drop';
  if (!MOSQUE.has(typeKey) || PATRON.some((word) => name.includes(word))) return 16;
  return entry.sl >= 3 ? 0 : 'drop';
}

/** Türün ayıklama kuralı: geçerse true. */
function passes(rule, entry) {
  const known = entry.trw || entry.sl;
  switch (rule) {
    case 'crowded': return Boolean(entry.trw || entry.sl >= 1 || entry.img);
    case 'very': return Boolean(entry.trw || entry.sl >= 2);
    case 'mountain': return Boolean(entry.trw || entry.sl >= 3);
    // Tümülüs: v1'de 1.179 kayıt, çoğu Trakya'da kayıt defterinden aktarılmış adsız höyükler (Kırklareli 522 yer);
    // 1.186 adayın yalnız 9'unun Vikipedi maddesi var. Yalnız maddesi ya da fotoğrafı olanlar.
    case 'tumulus': return Boolean(entry.trw || entry.sl >= 1 || entry.img);
    // Köprü, kule, anıt: 1950 sonrası yapılar (otoyol viyadükleri, modern anıtlar) yalnız çok tanınmışsa.
    case 'modern': return Boolean(known) && !(entry.y !== undefined && entry.y > 1950 && entry.sl < 8);
    case 'worship': return true;
    default: return true;
  }
}

async function main() {
  // 1) Wikidata: her sınıfın Türkiye'deki kayıtları.
  const searches = readCache('search.json', {});
  const allClasses = [...new Set(TYPES.flatMap((type) => type.classes))];
  for (const cls of allClasses) {
    if (searches[cls]) continue;
    searches[cls] = await searchClass(cls);
    console.log('sınıf', cls, searches[cls].length);
    writeCache('search.json', searches);
    await sleep(300);
  }
  const previous = JSON.parse(fs.readFileSync(output, 'utf8'));
  const previousIds = previous.rows.filter((row) => typeof row[0] === 'number').map((row) => 'Q' + row[0]);
  const candidateIds = [...new Set([...Object.values(searches).flat(), ...previousIds])];
  const entities = readCache('entities.json', {});
  await fetchEntities(candidateIds, entities, 'yer');

  // 2) İlçe: P131 zinciri yukarı (köy/mahalle → ilçe). İlçe sınıfı Q1147395, il Q48336.
  for (let depth = 0; depth < 4; depth += 1) {
    const parents = new Set();
    for (const id of candidateIds) {
      let current = entities[id];
      for (let step = 0; step <= depth && current; step += 1) {
        const parent = current.p131?.[0];
        if (!parent) break;
        if (step === depth) parents.add(parent);
        current = entities[parent];
        if (current?.p31?.includes('Q1147395') || current?.p31?.includes('Q48336')) break;
      }
    }
    await fetchEntities([...parents], entities, 'idari birim ' + (depth + 1));
  }
  const districtOf = (id) => {
    let current = entities[id];
    for (let step = 0; step < 5 && current; step += 1) {
      const parentId = current.p131?.[0];
      const parent = parentId ? entities[parentId] : undefined;
      if (!parent) return undefined;
      if (parent.p31?.includes('Q1147395')) return (parent.tr ?? parent.en ?? '').replace(/ \(.*\)$/, '').replace(/ ilçesi$/i, '') || undefined;
      if (parent.p31?.includes('Q48336')) return undefined;
      current = parent;
    }
    return undefined;
  };

  // 3) OpenStreetMap: doğa katmanları ve Wikidata bağlantılı öğelerin konumları.
  const osm = {};
  for (const name of Object.keys(OSM_LAYERS)) osm[name] = await osmLayer(name);
  const osmPositions = await osmWikidataPositions();

  // 4) Wikidata kayıtları.
  const districts = [];
  const districtIndex = new Map();
  const districtRef = (name) => {
    if (!name) return -1;
    if (!districtIndex.has(name)) { districtIndex.set(name, districts.length); districts.push(name); }
    return districtIndex.get(name);
  };
  const rows = [];
  const stats = { worshipDropped: 0, outside: 0, moved: 0, unnamed: 0, filtered: 0 };
  const pointLike = new Set(['Q32815', 'Q1454820', 'Q1238457', 'Q16970', 'Q2031836', 'Q34627', 'Q833913', 'Q33506', 'Q3329412', 'Q207694', 'Q132834',
    'Q186347', 'Q256020', 'Q28077', 'Q838858', 'Q838159', 'Q162875', 'Q1521433', 'Q853854', 'Q12518', 'Q4989906', 'Q522124', 'Q2142647', 'Q483453',
    'Q2914485', 'Q1371047', 'Q119168232', 'Q38720', 'Q35112127', 'Q82117', 'Q474', 'Q12280', 'Q64732764', 'Q1404229', 'Q34038', 'Q35509']);
  const wikidataIds = new Set();
  // Gezilecek yer değil, şehrin kendisi: "İstanbul" (Q406) antik kent sayılıp listenin başına geliyordu (28 Aralık 2026).
  const NOT_PLACES = new Set(['Q406']);
  // Wikidata noktası gezilen yerden uzak olanlar, OpenStreetMap'ten: Köprülü Kanyon → Oluk Köprü (eski nokta 11,6 km kuzeyde),
  // Özkonak Yeraltı Şehri → giriş (700 m), Pergamon → akropol (290 m).
  const MOVED = { Q2090725: [3719207, 3118089], Q118868223: [3880687, 3484073], Q18986: [3913206, 2718402], Q49319932: [3765974, 3037578] };
  for (const id of candidateIds) {
    const entity = entities[id];
    if (!entity?.c || NOT_PLACES.has(id)) continue;
    const name = entity.tr ?? entity.en;
    if (!name || /^Q\d+$/.test(name)) { stats.unnamed += 1; continue; }
    const entry = { ...entity, name };
    const typeIndexes = [...new Set(entity.p31.flatMap((cls) => classToTypes.get(cls) ?? []))].sort((a, b) => a - b);
    const typeIndex = typeIndexes.find((index) => passes(TYPES[index].rule, entry));
    if (typeIndex === undefined) { stats.filtered += 1; continue; }
    const typeKey = TYPES[typeIndex].key;
    const worship = TYPES[typeIndex].rule === 'worship' ? worshipClass(entry, typeKey) : 0;
    if (worship === 'drop') { stats.worshipDropped += 1; continue; }
    let [lat, lon] = entity.c;
    // Yaklaşık konum: kendi koordinatı bağlı olduğu yerleşimin koordinatına neredeyse eşit.
    const admin = entity.p131?.[0] ? entities[entity.p131[0]]?.c : undefined;
    let snapped = Boolean(admin && Math.abs(admin[0] - lat) < 300 && Math.abs(admin[1] - lon) < 400);
    let flags = 0;
    const position = osmPositions[id];
    if (position) {
      const gap = metres([lat, lon], position);
      // OSM konumu: yaklaşıksa her zaman; nokta gibi küçük yapılarda 300 m'den fazla sapma varsa da.
      if ((snapped && gap > 50) || (pointLike.has(typeKey) && gap > 300 && gap < 25_000)) {
        [lat, lon] = position; flags |= 64; snapped = false; stats.moved += 1;
      }
    }
    if (MOVED[id]) { [lat, lon] = MOVED[id]; flags |= 64; snapped = false; }
    const plate = plateNear(lat / 1e5, lon / 1e5);
    if (!plate) { stats.outside += 1; continue; }
    flags |= (entity.trw ? 1 : 0) | (entity.unesco ? 2 : 0) | (snapped ? 4 : 0) | worship;
    rows.push([Number(id.slice(1)), name, lat, lon, typeIndex, entity.sl, flags, plate, districtRef(districtOf(id)), entity.img ?? '', entity.d ?? '']);
    wikidataIds.add(id);
  }

  // 5) OSM doğa satırları: veri setine giren Wikidata kayıtları ve 2 km içindeki aynı adlı yerler tekrarlanmaz.
  // Yalnız türün adı olan kayıtlar ("Plaj", "Seyir Alanı", "View point"): haritada ne olduğu anlaşılmaz.
  const GENERIC = /^(halk |merkez |belediye )?(plaj[ıi]?|sahil|şelale(si)?|mağara(sı)?|seyir (alanı|noktası|terası)|manzara|view ?point|viewpoint|(beautiful|nice|great|amazing) views?|views?|sunset( point| viewpoint)?|sunrise( point| viewpoint)?|hidden cave|cave|beach|waterfall|panorama)( ?\d+)?$/i;
  const JUNK = /kargo|market|cafe|kafe|restoran|restaurant|otel|hotel|pansiyon|apart|site\b|sitesi|okul|club|kulüp|resort|beach club|parking|otopark|tuvalet|wc\b|buhar çıkışı|kamp alanı|camping/i;
  const byName = new Map();
  for (const row of rows) {
    const key = normalize(row[1]);
    byName.set(key, [...(byName.get(key) ?? []), [row[2], row[3]]]);
  }
  const osmAdded = {};
  const addOsm = (element, typeKey, layer) => {
    const tags = element.tags;
    const name = tidyName((tags['name:tr'] || tags.name || '').trim());
    if (!name || !latinName(name) || JUNK.test(name) || GENERIC.test(name) || element.lat === undefined) return;
    if (wikidataIds.has(tags.wikidata)) return;
    const position = [Math.round(element.lat * 1e5), Math.round(element.lon * 1e5)];
    const plate = plateNear(element.lat, element.lon);
    if (!plate) return;
    const key = normalize(name);
    if ((byName.get(key) ?? []).some((other) => metres(other, position) < 2_000)) return;
    byName.set(key, [...(byName.get(key) ?? []), position]);
    const commons = /^File:/i.test(tags.wikimedia_commons ?? '') ? tags.wikimedia_commons.replace(/^File:/i, '') : '';
    const description = tags['description:tr'] || '';
    rows.push([element.id, name, position[0], position[1], typeIndexOf.get(typeKey), tags.wikidata ? 1 : 0, 128, plate, -1, commons, description]);
    osmAdded[layer] = (osmAdded[layer] ?? 0) + 1;
  };
  for (const element of osm.viewpoint) addOsm(element, 'osm:viewpoint', 'seyir noktası');
  for (const element of osm.waterfall) addOsm(element, 'Q34038', 'şelale');
  for (const element of osm.cave) addOsm(element, 'Q35509', 'mağara');
  for (const element of osm.beach) addOsm(element, 'Q40080', 'plaj');
  for (const element of osm.valley) addOsm(element, /kanyon/i.test(element.tags.name ?? '') ? 'Q150784' : 'Q39816', 'vadi/kanyon');
  for (const element of osm.island) if (/ada(sı)?\b|adalar/i.test(element.tags.name ?? '') || element.tags.wikidata) addOsm(element, 'Q23442', 'ada');
  for (const element of osm.hotspring) if (/kaplıca|ılıca|ilica|termal|hamam/i.test(element.tags.name ?? '')) addOsm(element, 'Q177380', 'kaplıca');
  // Yayla: yalnız "… Yaylası" adlı mezra/mevki ("Yaylaköy" gibi köyler değil).
  for (const element of osm.yayla) if (/yaylas[ıi]$/i.test((element.tags['name:tr'] || element.tags.name || '').trim())) addOsm(element, 'Q8050526', 'yayla');
  for (const element of osm.protected) {
    const name = element.tags['name:tr'] || element.tags.name || '';
    if (/yaban hayat|sit alanı|av sahası|özel çevre/i.test(name)) continue;
    if (/mill[iî] park/i.test(name)) addOsm(element, 'Q46169', 'milli park');
    else if (/tabiat park/i.test(name)) addOsm(element, 'Q108060572', 'tabiat parkı');
    else if (/tabiat anıt|koruma alan|kanyon|vadi|göl|mağara|şelale/i.test(name)) addOsm(element, 'Q179049', 'koruma alanı');
  }

  // 6) Aynı yerin ikinci kaydı (Wikidata'da "Efes" antik kent + ören yeri, "Anavarza Kalesi" kent + kale ayrı
  // kayıtlar): aynı il, aynı ad, 1,5 km içinde → en tanınmışı kalır. Haritada ve gezi planında bir yer iki kez çıkmasın.
  rows.sort((a, b) => b[5] - a[5] || (b[6] & 1) - (a[6] & 1) || (b[9] ? 1 : 0) - (a[9] ? 1 : 0) || String(a[0]).localeCompare(String(b[0])));
  const kept = new Map();
  let merged = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const key = normalize(row[1]) + '|' + row[7];
    const others = kept.get(key) ?? [];
    const twin = others.find((other) => metres([other[2], other[3]], [row[2], row[3]]) < 1_500);
    if (twin) {
      twin[6] |= row[6] & 3; // UNESCO / trWiki bilgisi kaybolmasın
      if (!twin[9] && row[9]) twin[9] = row[9];
      if (!twin[10] && row[10]) twin[10] = row[10];
      if (twin[8] === -1 && row[8] !== -1) twin[8] = row[8];
      rows[index] = null;
      merged += 1;
      continue;
    }
    kept.set(key, [...others, row]);
  }
  for (let index = rows.length - 1; index >= 0; index -= 1) if (!rows[index]) rows.splice(index, 1);
  console.log('Aynı yerin ikinci kaydı birleştirildi:', merged);

  // 7) Yaz: önemli yerler önce (sabit sıra).
  rows.sort((a, b) => b[5] - a[5] || String(a[0]).localeCompare(String(b[0])));
  for (const row of rows) { while (row.length > 9 && !row[row.length - 1]) row.pop(); }
  const date = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(output, JSON.stringify(packCatalog({
    v: 2, source: 'Wikidata (CC0) + OpenStreetMap (ODbL, © OpenStreetMap katkıcıları) · ' + date,
    types: TYPES.map((type) => type.key), districts, rows,
  })));
  const size = fs.statSync(output).size;
  console.log(`${candidateIds.length} aday → ${rows.length} yer (${(size / 1024).toFixed(0)} KB). Ayıklanan: kural ${stats.filtered}, adsız ${stats.unnamed}, ` +
    `ibadet ${stats.worshipDropped}, Türkiye dışı ${stats.outside}. OSM'den konum düzeltilen ${stats.moved}.`);
  console.log('OSM eklenen:', JSON.stringify(osmAdded));
  console.log('Türler:', TYPES.map((type, index) => type.key + ':' + rows.filter((row) => row[4] === index).length).join(' '));
}

main().catch((error) => { console.error(error); process.exit(1); });
