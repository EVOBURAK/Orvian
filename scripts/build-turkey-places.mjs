// Türkiye yer veri setini (src/data/turkeyPlaces.json) Wikidata'dan yeniden üretir.
// Kullanım: node scripts/build-turkey-places.mjs   (≈ 5–10 dk; Wikidata'ya nazik: aynı anda 2 sorgu, 429'da bekler)
//
// Türkiye 1°×1° kutulara bölünür, her kutu SPARQL `wikibase:box` ile sorgulanır. Zaman aşımına düşen yoğun
// kutular (İstanbul, İzmir…) dörde bölünüp yeniden denenir. Sonuç QID'e göre birleştirilir ve ayıklanır.
// Satır biçimi ve bayraklar için bkz. src/data/turkeyPlaces.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'src', 'data', 'turkeyPlaces.json');

// Öncelik sırası: bir kaydın birden çok türü varsa listede en üstteki kazanır.
// (1 Aralık 2026) Şehir içi tarihî yapı türleri eklendi: Wikidata'da İzmir/Manisa/Bursa/İstanbul kutularında en sık
// görülen ama setimizde olmayan türler ölçülerek seçildi (çeşme, tarihî bina, türbe, hamam, konak, medrese…).
const TYPES = [
  'Q15661340', // antik kent
  'Q16560', // saray
  'Q23413', // kale
  'Q1785071', // hisar
  'Q1497375', // külliye
  'Q32815', // cami
  'Q1454820', // ulu cami
  'Q1238457', // mescit
  'Q16970', // kilise
  'Q2031836', // ortodoks kilisesi
  'Q34627', // sinagog
  'Q44613', // manastır
  'Q833913', // tekke
  'Q44539', // tapınak
  'Q839954', // ören yeri
  'Q756102', // açık hava müzesi
  'Q3329412', // arkeoloji müzesi
  'Q207694', // sanat müzesi
  'Q33506', // müze
  'Q132834', // medrese
  'Q186347', // kervansaray
  'Q256020', // han
  'Q28077', // hamam
  'Q838858', // sarnıç
  'Q16748868', // kent surları
  'Q57346', // sur
  'Q82117', // şehir kapısı
  'Q57821', // tahkimat
  'Q474', // su kemeri
  'Q12280', // köprü
  'Q838159', // türbe
  'Q162875', // anıt mezar
  'Q34023', // tümülüs
  'Q381885', // mezar
  'Q109607', // harabe
  'Q853854', // saat kulesi
  'Q12518', // kule
  'Q4989906', // anıt
  'Q522124', // konak
  'Q2142647', // yalı
  'Q483453', // çeşme
  'Q2914485', // sebil
  'Q35112127', // tarihî bina
  'Q15243209', // tarihî semt
  'Q1081138', // tarihî mekân
  'Q46169', // milli park
  'Q150784', // kanyon
  'Q34038', // şelale
  'Q35509', // mağara
  'Q177380', // kaplıca
  'Q23397', // göl
  'Q179049', // doğa koruma alanı
  'Q40080', // plaj
  'Q8502', // dağ
];
// Kalabalık türler: en az bir Vikipedi maddesi (ya da Türkçe madde) şart.
const CROWDED = new Set(['Q32815', 'Q1454820', 'Q1238457', 'Q16970', 'Q2031836', 'Q34627', 'Q833913', 'Q12280', 'Q12518', 'Q4989906',
  'Q838159', 'Q162875', 'Q381885', 'Q15243209', 'Q1497375', 'Q23397', 'Q1081138', 'Q28077', 'Q256020', 'Q132834', 'Q838858', 'Q82117',
  'Q853854', 'Q57346', 'Q40080']);
// Çok kalabalık türler (İstanbul'da yüzlerce çeşme/konak): en az iki madde ya da Türkçe madde.
const VERY_CROWDED = new Set(['Q483453', 'Q2914485', 'Q522124', 'Q2142647', 'Q35112127']);

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'LetsTravel/1.0 (travel discovery app; dataset build script)';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function query([west, south, east, north]) {
  return `SELECT ?item ?itemLabel ?coord ?type ?sitelinks ?trArticle ?image ?unesco ?adminCoord WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(${west} ${south})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(${east} ${north})"^^geo:wktLiteral . }
  VALUES ?type { ${TYPES.map((id) => 'wd:' + id).join(' ')} }
  ?item wdt:P31 ?type ; wdt:P17 wd:Q43 .
  OPTIONAL { ?item wikibase:sitelinks ?sitelinks }
  OPTIONAL { ?trArticle schema:about ?item ; schema:isPartOf <https://tr.wikipedia.org/> }
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?item wdt:P1435 wd:Q9259 . BIND(true AS ?unesco) }
  OPTIONAL { ?item wdt:P131/wdt:P625 ?adminCoord }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
}`;
}

async function fetchBox(box, depth = 0) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let response;
    try {
      response = await fetch(ENDPOINT + '?format=json&query=' + encodeURIComponent(query(box)), {
        headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(70_000),
      });
    } catch {
      response = undefined;
    }
    if (response?.ok) return (await response.json()).results.bindings;
    const status = response?.status ?? 0;
    if (status === 429) { await sleep(Number(response.headers.get('retry-after') ?? 60) * 1000); continue; }
    // Zaman aşımı (504/500/ağ): yoğun kutu, dörde böl.
    if (depth < 3 && (status === 0 || status >= 500)) {
      const [w, s, e, n] = box;
      const mx = (w + e) / 2;
      const my = (s + n) / 2;
      const parts = [[w, s, mx, my], [mx, s, e, my], [w, my, mx, n], [mx, my, e, n]];
      const rows = [];
      for (const part of parts) rows.push(...await fetchBox(part, depth + 1));
      return rows;
    }
    await sleep(5_000 * (attempt + 1));
  }
  throw new Error('Kutu alınamadı: ' + box.join(','));
}

const point = (wkt) => {
  const match = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt ?? '');
  return match ? { lon: Number(match[1]), lat: Number(match[2]) } : undefined;
};

async function main() {
  const boxes = [];
  for (let lat = 35; lat < 43; lat += 1) for (let lon = 25.5; lon < 45; lon += 1) boxes.push([lon, lat, lon + 1, lat + 1]);
  // Kutu bazlı ham sonuç önbelleği: `--cached` ile yalnız eksik kutular indirilir (ayıklama kuralı ya da kapsam
  // değişince 10 dk beklemeye gerek yok). Git'e girmez.
  const cacheFile = path.join(root, 'scripts', '.turkey-places-raw.json');
  const stored = process.argv.includes('--cached') && fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const cache = Array.isArray(stored) ? {} : stored;
  const keyOf = (box) => box.join(',');
  let done = 0;
  const queue = boxes.filter((box) => !cache[keyOf(box)]);
  console.log(`${boxes.length} kutu, ${boxes.length - queue.length} önbellekte, ${queue.length} indirilecek`);
  const worker = async () => {
    while (queue.length) {
      const box = queue.shift();
      cache[keyOf(box)] = await fetchBox(box);
      done += 1;
      if (done % 10 === 0) console.log(`${done} kutu indirildi`);
      await sleep(400);
    }
  };
  await Promise.all([worker(), worker()]);
  fs.writeFileSync(cacheFile, JSON.stringify(cache));
  const raw = boxes.flatMap((box) => cache[keyOf(box)] ?? []);

  // QID'e göre birleştir.
  const byId = new Map();
  for (const row of raw) {
    const qid = Number(row.item.value.split('/Q').pop());
    const type = row.type.value.split('/').pop();
    const own = point(row.coord.value);
    if (!own || !Number.isFinite(qid)) continue;
    const entry = byId.get(qid) ?? { qid, name: row.itemLabel?.value ?? '', types: new Set(), sitelinks: 0, tr: false, unesco: false, coord: own, admins: [], image: undefined };
    entry.types.add(type);
    entry.sitelinks = Math.max(entry.sitelinks, Number(row.sitelinks?.value ?? 0));
    entry.tr ||= Boolean(row.trArticle);
    entry.unesco ||= row.unesco?.value === 'true';
    const admin = point(row.adminCoord?.value);
    if (admin) entry.admins.push(admin);
    if (!entry.image && row.image) entry.image = decodeURIComponent(row.image.value.split('/Special:FilePath/').pop() ?? '').replace(/_/g, ' ');
    byId.set(qid, entry);
  }

  const rows = [];
  for (const entry of byId.values()) {
    if (!entry.name || /^Q\d+$/.test(entry.name)) continue;
    const { lat, lon } = entry.coord;
    if (lat < 35.78 || lat > 42.2 || lon < 25.5 || lon > 44.9) continue; // Kıbrıs ve Türkiye kutusu dışı
    // Filtreden geçen en yüksek öncelikli tür: "Myra Hamamı" hem hamam (kalabalık, madde şart) hem harabedir;
    // hamam olarak elenirse harabe olarak kalır (yalnız ilk türe bakınca bu tür 221 yer setten düşüyordu).
    const passes = (type) => !(type === 'Q8502' && !(entry.tr || entry.sitelinks >= 3))
      && !(CROWDED.has(type) && !(entry.tr || entry.sitelinks >= 1))
      && !(VERY_CROWDED.has(type) && !(entry.tr || entry.sitelinks >= 2));
    const typeIndex = TYPES.findIndex((id) => entry.types.has(id) && passes(id));
    if (typeIndex < 0) continue;
    const snapped = entry.admins.some((admin) => Math.abs(admin.lat - lat) < 0.003 && Math.abs(admin.lon - lon) < 0.004);
    const flags = (entry.tr ? 1 : 0) | (entry.unesco ? 2 : 0) | (snapped ? 4 : 0);
    const row = [entry.qid, entry.name, Math.round(lat * 1e5), Math.round(lon * 1e5), typeIndex, entry.sitelinks, flags];
    if (entry.image) row.push(entry.image);
    rows.push(row);
  }
  // Önemli yerler önce (dosya karşılaştırması ve okunabilirlik için sabit sıra).
  rows.sort((a, b) => b[5] - a[5] || a[0] - b[0]);
  const date = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(output, JSON.stringify({ v: 1, source: 'Wikidata (CC0) · ' + date, types: TYPES, rows }));
  const perType = TYPES.map((id, index) => id + ':' + rows.filter((row) => row[4] === index).length).join(' ');
  console.log(`Ham ${raw.length} satır → ${byId.size} kayıt → ${rows.length} yer. Yazıldı: ${path.relative(root, output)}`);
  console.log(perType);
}

main().catch((error) => { console.error(error); process.exit(1); });
