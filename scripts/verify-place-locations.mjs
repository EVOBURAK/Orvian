// Gömülü yer veri setinin şüpheli konumlarını OpenStreetMap ile doğrular ve düzeltir (8 Aralık 2026).
//
// Şüpheli: Wikidata satırlarından "yerleşim merkezine yapışık" (bayrak 4) ya da az ondalıklı (≤ 3) koordinatlılar.
// Her biri için çevresindeki OSM yapıları (Overpass, ovp.dresel.systems) taranır; aynı Wikidata kimliğini taşıyan
// ya da adı ve türü tutan (cami ↔ cami, kilise ↔ kilise, kale ↔ tarihî yapı, şelale ↔ doğa…) yapı bulunursa konum
// ona taşınır, bayrak 64 ("konum OSM ile doğrulandı") konur, 4 kaldırılır. Belirsizse (yakında aynı adlı iki farklı
// yapı) dokunulmaz. Uygulama bayrak 64'lü yerleri çalışırken yeniden "düzeltmez".
//
// Kullanım: node scripts/verify-place-locations.mjs [--dry]
//   Ağ önbelleği: scripts/.cache/verify-locations/ (yeniden çalıştırınca sunucuya yeniden sorulmaz).
//   Rapor: scripts/.cache/verify-locations/report.tsv (taşınan her yer: eski/yeni konum, uzaklık, eşleşen OSM öğesi).
// Lisans: OSM'den alınan konumlar ODbL (veri seti zaten ODbL, bkz. turkeyPlaces.md).
import { readCatalog, packCatalog } from './place-catalog.mjs';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const file = path.join(root, 'src', 'data', 'turkeyPlaces.json');
const cacheDir = path.join(root, 'scripts', '.cache', 'verify-locations');
fs.mkdirSync(cacheDir, { recursive: true });
const dry = process.argv.includes('--dry');
const ENDPOINT = 'https://ovp.dresel.systems/api/interpreter';

const data = readCatalog(fs.readFileSync(file, 'utf8'));
const types = data.types;

// ---- Tür grupları (eşleşen OSM öğesinin türü tutmalı)
const group = (qids) => new Set(qids);
const MUSLIM = group(['Q32815', 'Q1454820', 'Q1238457', 'Q833913']);
const CHRISTIAN = group(['Q64732764', 'Q16970', 'Q2031836', 'Q44613']);
const JEWISH = group(['Q34627']);
const NATURE = group(['Q46169', 'Q108060572', 'Q150784', 'Q39816', 'Q34038', 'Q35509', 'Q177380', 'Q187223', 'Q23397', 'Q8050526', 'Q23442', 'Q179049', 'Q40080', 'Q8502']);
const SKIP = group(['Q15243209', 'Q1081138']); // tarihî semt, tarihî mekân: alan, tek noktası yok
// Geniş alanlar (göl, park, ada, yarımada, koruma alanı, vadi, kanyon): OSM alanının merkezi göl ortasına, denize
// düşüyor (Kuşcenneti 9 km Manyas Gölü'nün ortasına). Bunlar yalnız OSM nokta kaydıyla (zirve, şelale düğümü) taşınır.
const AREA = group(['Q46169', 'Q108060572', 'Q23397', 'Q23442', 'Q34763', 'Q179049', 'Q187223', 'Q39816', 'Q150784', 'Q8050526']);

function decimals(value) {
  const text = String(Math.abs(value) / 1e5);
  return (text.split('.')[1] ?? '').length;
}

function compatible(typeId, tags) {
  const worship = tags.amenity === 'place_of_worship';
  const religion = tags.religion;
  const building = tags.building ?? '';
  if (MUSLIM.has(typeId)) return (worship && (!religion || religion === 'muslim')) || building === 'mosque' || /^(tomb|yes)$/.test(tags.historic ?? '') && /tekke|dergah|dergâh/i.test(tags.name ?? '');
  if (CHRISTIAN.has(typeId)) return (worship && (!religion || religion === 'christian')) || /^(church|chapel|cathedral|monastery)$/.test(building)
    || /^(church|monastery|chapel)$/.test(tags.historic ?? '') || (tags.historic === 'ruins' && /kilise|manast|church|monaster/i.test(tags.name ?? ''));
  if (JEWISH.has(typeId)) return (worship && (!religion || religion === 'jewish')) || building === 'synagogue';
  if (NATURE.has(typeId)) return Boolean(tags.natural || tags.waterway === 'waterfall' || tags.leisure === 'park' || tags.leisure === 'nature_reserve'
    || tags.boundary === 'protected_area' || tags.boundary === 'national_park' || /^(island|islet|locality)$/.test(tags.place ?? '') || tags.tourism === 'viewpoint');
  // Tarihî yapılar, müzeler, anıtlar: tarihî/turistik/anıtsal bir OSM öğesi.
  if (worship && !/müze|muze|museum/i.test(tags.name ?? '')) return false;
  return Boolean(tags.historic || tags.tourism === 'museum' || tags.tourism === 'attraction' || tags.memorial
    || /^(castle|ruins|tower|bridge|fountain|monument)$/.test(building) || /^(tower|bridge|water_tower|aqueduct)$/.test(tags.man_made ?? '')
    || tags.amenity === 'fountain' || tags.bridge || tags['bridge:name']);
}

// ---- Ad karşılaştırma
const generic = new Set(('camii cami camisi mescidi mescit kilisesi kilise sapeli manastiri manastir kalesi kale hisari hisar muzesi muze kulesi kule '
  + 'koprusu kopru hani han hamami hamam turbesi turbe kumbeti kumbet cesmesi cesme sebili sarayi saray konagi konak yalisi medresesi medrese kulliyesi '
  + 'kulliye antik kenti kent oren yeri harabeleri harabesi kalintilari tiyatrosu sinagogu sinagog magarasi selalesi golu dagi yaylasi plaji tapinagi '
  + 'aniti anit sarnici sarnic kemeri su kapisi tekkesi dergahi ve ile the of mosque church castle museum bridge tower ruins ancient city lake mount '
  + 'cave waterfall tumulusu tumulus hoyugu hoyuk mezari tarihi buyuk kucuk eski').split(' '));
function fold(text) {
  return text.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase()
    .replace(/[çğıöşüâîû]/g, (ch) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[ch])
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim();
}
function core(text) {
  const all = fold(text).split(/\s+/).filter(Boolean);
  const kept = all.filter((word) => !generic.has(word));
  return new Set(kept.length ? kept : all);
}
function similarity(a, b) {
  const x = core(a);
  const y = core(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const word of x) if (y.has(word)) shared += 1;
  if (!shared) return 0;
  return shared / (x.size + y.size - shared);
}
function namesOf(tags) {
  return [tags.name, tags['name:tr'], tags.alt_name, tags.old_name, tags.official_name, tags['name:en']].filter(Boolean);
}

// ---- Mesafe
function meters(aLat, aLon, bLat, bLon) {
  const rad = Math.PI / 180;
  const x = (bLon - aLon) * rad * Math.cos(((aLat + bLat) / 2) * rad);
  const y = (bLat - aLat) * rad;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

// ---- Adaylar
const candidates = [];
for (const row of data.rows) {
  if (typeof row[0] !== 'number' || (row[6] & 64)) continue;
  const typeId = types[row[4]];
  if (!typeId || SKIP.has(typeId)) continue;
  const snapped = (row[6] & 4) !== 0;
  const precision = Math.min(decimals(row[2]), decimals(row[3]));
  if (!snapped && precision > 3) continue;
  const radius = snapped ? 3_000 : precision <= 2 ? 3_000 : 1_500;
  candidates.push({ row, typeId, radius, lat: row[2] / 1e5, lon: row[3] / 1e5 });
}
console.log('Şüpheli konum:', candidates.length);

// 0,1° hücrelere topla: hücre başına tek Overpass sorgusu.
const cells = new Map();
for (const item of candidates) {
  const key = Math.floor(item.lat * 10) + ':' + Math.floor(item.lon * 10);
  const list = cells.get(key);
  if (list) list.push(item); else cells.set(key, [item]);
}
console.log('Sorgu hücresi:', cells.size);

async function overpass(key, items) {
  const cached = path.join(cacheDir, key.replace(':', '_') + '.json');
  if (fs.existsSync(cached)) return JSON.parse(fs.readFileSync(cached, 'utf8'));
  const margin = 0.03;
  const south = Math.min(...items.map((i) => i.lat)) - margin;
  const north = Math.max(...items.map((i) => i.lat)) + margin;
  const west = Math.min(...items.map((i) => i.lon)) - margin * 1.3;
  const east = Math.max(...items.map((i) => i.lon)) + margin * 1.3;
  const bbox = [south, west, north, east].map((v) => v.toFixed(4)).join(',');
  const query = `[out:json][timeout:60];(
    nwr["name"]["historic"](${bbox});
    nwr["name"]["amenity"~"^(place_of_worship|fountain)$"](${bbox});
    nwr["name"]["tourism"~"^(museum|attraction|viewpoint)$"](${bbox});
    nwr["name"]["building"~"^(mosque|church|chapel|cathedral|synagogue|castle|ruins|monastery)$"](${bbox});
    nwr["name"]["natural"](${bbox});
    nwr["name"]["waterway"="waterfall"](${bbox});
    nwr["name"]["leisure"~"^(park|nature_reserve)$"](${bbox});
    nwr["name"]["boundary"~"^(protected_area|national_park)$"](${bbox});
    nwr["name"]["man_made"~"^(tower|bridge|aqueduct)$"](${bbox});
    nwr["name"]["place"~"^(island|islet)$"](${bbox});
    nwr["wikidata"](${bbox});
  );out tags center;`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST', body: 'data=' + encodeURIComponent(query),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Orvian-dataset-builder/1.0' },
        signal: AbortSignal.timeout(90_000),
      });
      if (response.status === 429 || response.status >= 500) throw new Error('HTTP ' + response.status);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const body = await response.json();
      if (body.remark && /timed out|runtime error/i.test(body.remark)) throw new Error(body.remark.slice(0, 80));
      const elements = (body.elements ?? []).map((e) => ({
        id: e.type + '/' + e.id, lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, tags: e.tags ?? {},
      })).filter((e) => typeof e.lat === 'number');
      fs.writeFileSync(cached, JSON.stringify(elements));
      return elements;
    } catch (error) {
      await new Promise((resolve) => setTimeout(resolve, 5_000 * (attempt + 1)));
      if (attempt === 3) { console.warn('  hücre atlandı', key, String(error).slice(0, 80)); return null; }
    }
  }
  return null;
}

function decide(item, elements) {
  const qid = 'Q' + item.row[0];
  const byQid = elements.find((e) => e.tags.wikidata === qid);
  if (byQid) return { element: byQid, how: 'wikidata', distance: meters(item.lat, item.lon, byQid.lat, byQid.lon) };
  const matches = [];
  for (const element of elements) {
    const distance = meters(item.lat, item.lon, element.lat, element.lon);
    if (distance > item.radius) continue;
    if (!compatible(item.typeId, element.tags)) continue;
    // Başka bir Wikidata kaydının OSM öğesi bu kayıt olamaz.
    if (element.tags.wikidata && element.tags.wikidata !== qid) continue;
    const score = Math.max(...namesOf(element.tags).map((name) => similarity(item.row[1], name)));
    if (score >= 0.67) matches.push({ element, score, distance });
  }
  if (!matches.length) return undefined;
  matches.sort((a, b) => b.score - a.score || a.distance - b.distance);
  const best = matches[0];
  // Belirsizlik: aynı puanlı, birbirinden 150 m'den uzak ikinci bir yapı varsa ve en iyi aday çok yakın değilse dokunma.
  const rival = matches.find((m) => m !== best && m.score >= best.score - 0.05
    && meters(m.element.lat, m.element.lon, best.element.lat, best.element.lon) > 150);
  if (rival && !(best.distance < 150 && rival.distance > best.distance * 3)) return { ambiguous: true };
  return { element: best.element, how: 'ad ' + best.score.toFixed(2), distance: best.distance };
}

const report = ['id\tad\ttür\teski\tyeni\tuzaklık_m\teşleşme\tosm'];
const stats = { checked: 0, moved: 0, confirmed: 0, ambiguous: 0, none: 0, area: 0, failed: 0 };
const entries = [...cells.entries()];
let next = 0;
async function worker() {
  while (next < entries.length) {
    const index = next;
    next += 1;
    const [key, items] = entries[index];
    const elements = await overpass(key, items);
    if (index % 25 === 0) console.log(`  ${index}/${entries.length} hücre`);
    if (!elements) { stats.failed += items.length; continue; }
    for (const item of items) {
      stats.checked += 1;
      const result = decide(item, elements);
      if (!result) { stats.none += 1; continue; }
      if (result.ambiguous) { stats.ambiguous += 1; continue; }
      const { element, how, distance } = result;
      if (AREA.has(item.typeId) && !element.id.startsWith('node/')) { stats.area += 1; continue; }
      const row = item.row;
      report.push([row[0], row[1], item.typeId, item.lat + ',' + item.lon, element.lat + ',' + element.lon, Math.round(distance), how, element.id].join('\t'));
      if (distance > 25) stats.moved += 1; else stats.confirmed += 1;
      row[2] = Math.round(element.lat * 1e5);
      row[3] = Math.round(element.lon * 1e5);
      row[6] = (row[6] & ~4) | 64;
    }
  }
}
await Promise.all([worker(), worker()]);
fs.writeFileSync(path.join(cacheDir, 'report.tsv'), report.join('\n'));
console.log('Sonuç:', JSON.stringify(stats));
if (!dry) {
  fs.writeFileSync(file, JSON.stringify(packCatalog(data)));
  console.log('Yazıldı:', path.relative(root, file));
}
