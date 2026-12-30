// Yerlere ne kadar gidiliyor: 0–100 puan → src/data/placePopularity.json (okuyan src/data/popularity.ts).
// Kullanım: node scripts/build-place-popularity.mjs           okunma sayılarını toplar (scripts/.cache/popularity.json; kaldığı yerden sürer)
//           node scripts/build-place-popularity.mjs --write   eldekilerle puanları yazar, ağa çıkmaz (--show en üsttekileri döker)
// 1) Yayımlanmış ziyaretçi sayısı varsa o geçerlidir (src/data/placeVisits.ts).
// 2) Yoksa tahmin: Vikipedi maddesinin yıllık okunması (CC0, son 60 günden), o da yoksa kaç dilde maddesi olduğu; tür düzeltmesiyle.
//    Düzeltmenin sebebi: antik kent ve dağ okunur ama az gidilir, meydan ve sahil az okunur ama hep doludur.
// Puan = 20 × (log10(yıllık ziyaret) − 2): 100 bin = 60, 1 milyon = 80, 8 milyon = 98.
import fs from 'node:fs';
import { readCatalog } from './place-catalog.mjs';

const root = new URL('../', import.meta.url);
const cacheFile = new URL('scripts/.cache/popularity.json', root);
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : { titles: {}, views: {} };
const save = () => fs.writeFileSync(cacheFile, JSON.stringify(cache));
const headers = { 'User-Agent': 'TravelDatasetBuilder/1.0' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { rows, types } = readCatalog(fs.readFileSync(new URL('src/data/turkeyPlaces.json', root), 'utf8'));
// Meydan, semt, köy, belde… (add-popular-places): dil sayısı az olsa da istenir ve en öne alınır.
const visited = new Set(['Q174782', 'Q123705', 'Q532', 'Q3957', 'Q22698', 'Q79007', 'Q12570', 'Q1329623', 'Q2281788', 'Q194195', 'Q43501', 'Q3816639', 'Q4421', 'Q37901', 'Q39715', 'Q130003', 'Q219760']);
const lively = new Set(rows.filter((row) => visited.has(types[row[4]])).map((row) => 'Q' + row[0]));
const wanted = rows.filter((row) => typeof row[0] === 'number' && (row[5] >= 3 || lively.has('Q' + row[0]))).map((row) => 'Q' + row[0]);

if (process.argv.includes('--write') || process.argv.includes('--show')) { await write(); process.exit(0); }

async function text(url, init) {
  for (let attempt = 0; ; attempt += 1) {
    let response;
    try { response = await fetch(url, { ...init, headers: { ...headers, ...init?.headers }, signal: AbortSignal.timeout(40_000) }); } catch { response = undefined; }
    if (response?.ok) return response.text();
    if (attempt >= 12) throw new Error((response?.status ?? 'ağ') + ' ' + url.slice(0, 90));
    await sleep((Number(response?.headers.get('retry-after')) || 9) * 1_000 + 1_500);
  }
}
const missing = wanted.filter((id) => !(id in cache.titles));
for (let i = 0; i < missing.length; i += 400) {
  const ids = missing.slice(i, i + 400);
  const query = `SELECT ?item ?name ?wiki WHERE { VALUES ?item { ${ids.map((id) => 'wd:' + id).join(' ')} } VALUES ?wiki { <https://tr.wikipedia.org/> <https://en.wikipedia.org/> } ?page schema:about ?item ; schema:isPartOf ?wiki ; schema:name ?name . }`;
  const found = JSON.parse(await text('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query }), headers: { Accept: 'application/sparql-results+json' } }));
  for (const id of ids) cache.titles[id] = ['', ''];
  for (const { item, name, wiki } of found.results.bindings) cache.titles[item.value.split('/').at(-1)][wiki.value.includes('//tr.') ? 0 : 1] = name.value;
  save();
}
// Tanınmış yerler önce: iş yarıda kalsa da en çok gidilenlerin sayısı tamam olur.
const links = new Map(rows.map((row) => ['Q' + row[0], row[5]]));
const queue = [];
for (const id of [...wanted].sort((a, b) => Number(lively.has(b)) - Number(lively.has(a)) || links.get(b) - links.get(a))) {
  for (const [at, language] of [[0, 'tr'], [1, 'en']]) {
    const title = cache.titles[id]?.[at];
    if (title && !(language + ':' + title in cache.views)) queue.push([language, title]);
  }
}
console.log(queue.length, 'madde');
let calls = 0;
while (queue.length) {
  const language = queue[0][0];
  const part = queue.filter((item) => item[0] === language).slice(0, 50).map((item) => item[1]);
  const body = JSON.parse(await text(`https://${language}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', prop: 'pageviews', pvipdays: '60', titles: part.join('|'), format: 'json', formatversion: '2' })));
  calls += 1;
  // Tek çağrıda yalnız bir bölümü sayılır; gelmeyenler sırada kalır. Hiçbiri gelmediyse ilk madde atlanır.
  const done = new Set();
  for (const page of body.query?.pages ?? []) {
    if (page.missing) { cache.views[language + ':' + page.title] = 0; done.add(page.title); }
    const values = Object.values(page.pageviews ?? {}).filter((value) => value !== null);
    if (values.length) { cache.views[language + ':' + page.title] = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 365); done.add(page.title); }
  }
  if (!done.size) { cache.views[language + ':' + part[0]] = 0; done.add(part[0]); }
  for (let i = queue.length - 1; i >= 0; i -= 1) if (queue[i][0] === language && done.has(queue[i][1])) queue.splice(i, 1);
  save();
  if (calls % 5 === 1) console.log(new Date().toISOString().slice(14, 19), calls, 'çağrı ·', done.size, 'yer geldi · kalan', queue.length);
  await sleep(1_500);
}
console.log('bitti', Object.keys(cache.views).length);

async function write() {
  const { placeVisits } = await import(new URL('src/data/placeVisits.ts', root).href);
  // Aynı yerin başka kimlikteki maddesi: OSM'den gelen plaj, tek dilli kopya.
  const ALIAS = { r21470858: 'Q2016002', Q34750407: 'Q2666468', w635508365: 'Q105340772' };
  // Tür düzeltmesi, log10 ziyaret olarak. Yazılmayan tür 0.
  const TYPE = {
    Q174782: .9, Q79007: 1, Q3816639: 1.2, Q123705: .7, Q219760: .8, Q22698: .6, Q12518: .1, Q2281788: .7, Q194195: .7, Q43501: .7, Q1329623: .1, // meydan, cadde, sahil, semt, çarşı, park…
    Q532: .3, Q3957: 0, Q40080: .7, Q8050526: .4, Q34038: .4, Q35509: .2, Q46169: .3, Q108060572: .4, Q4421: .3, Q130003: .3, 'osm:viewpoint': .6, Q23442: .1, // köy, kasaba, plaj, yayla, şelale…
    Q12570: -.5, Q37901: .1, Q8502: -.9, Q23397: -.1, Q39816: .1, Q150784: .3, Q179049: -.4, Q187223: -.1, // köprü, boğaz, dağ, göl…
    Q15661340: -.7, Q839954: -.3, Q755017: -.8, Q34023: -.9, Q1081138: -.6, Q109607: -.6, Q200141: -.6, Q44539: -.4, Q2860319: -.2, Q57821: -.5, Q16748868: -.4, Q57346: -.4, Q82117: -.3, // antik kent, höyük…
    Q162875: -.4, Q838159: -.4, Q381885: -.8, Q1521433: -.6, Q4989906: -.3, Q483453: -.7, Q2914485: -.8, Q474: -.4, Q838858: -.3, Q35112127: -.4, Q2142647: -.6, Q1371047: -.8, Q119168232: -1, // türbe, mezar, çeşme…
    Q32815: .2, Q1454820: .3, Q44613: 0, Q16970: -.1, Q2031836: -.2, Q34627: -.4, Q33506: .1, Q756102: .3, // cami, kilise, müze
  };
  // Sayısı yayımlanmayan ama kalabalığı bilinen (meydan, sahil, ziyaretgâh: bilet yok, sayım yok) ya da okunması yanıltan yerler.
  const KNOWN = {
    Q344348: 98, Q736072: 97, Q106715964: 96, Q80541: 95, Q956677: 92, Q6386921: 90, Q805908: 89, Q8077504: 88, Q81523: 87, Q6013884: 88, Q2249546: 86, Q1767191: 88, // İstiklal, Taksim, Sultanahmet, Eyüp Sultan, Kemeraltı, Balıklıgöl, Çanakkale Şehitleri…
    Q2493895: 88, Q5994531: 87, Q1344290: 87, Q941328: 85, Q178643: 84, Q48796: 82, Q2706262: 82, Q2414579: 84, Q6581129: 82, Q1560106: 83, Q5185642: 80, Q989883: 83, // Konyaaltı, Kaleiçi, Ölüdeniz, Alaçatı, Süleymaniye, Balat…
    Q130470: 83, Q6017977: 84, Q4116807: 84, Q32339: 84, Q1897419: 79, Q455458: 83, Q211817: 80, Q658437: 76, Q744631: 77, Q2740733: 82, Q34750407: 82, Q2574216: 80, Q79753: 77, Q49321623: 84, Q81593: 78, Q1158600: 72, // Odunpazarı, Sazova, Şirince, Bursa Ulu Camii, Amasra, Cunda, Düden, Kleopatra…
    Q284093: 74, Q6978175: 73, r21470858: 74, Q6098733: 66, Q3234128: 74, Q868012: 81, Q6981621: 73, Q305501: 82, Q2582947: 82, Q2025722: 72, Q8071903: 66, Q1337971: 66, // Kaputaş, Patara, İztuzu, Salda, Sapanca, Yedigöller, Abant, Ayder…
    Q22343387: 77, Q1366229: 60, Q1575197: 74, Q112865630: 76, Q6710593: 80, Q335010: 78, Q790160: 76, Q20474091: 72, Q258838: 77, Q199547: 68, Q743601: 77, Q6007327: 79, Q28136210: 66, // Ihlara, Uçhisar, Göreme, Ürgüp, Hacı Bektaş, Halfeti, Midyat, Bakırcılar…
    Q754322: 73, Q769575: 86, Q853935: 78, Q207917: 66, Q1281985: 65, Q546010: 65, Q1501534: 66, Q3187042: 66, Q184534: 82, Q4803558: 76, Q135779: 77, // Anadolu Medeniyetleri, Hacı Bayram, Nemrut, Akdamar, Ani, İshak Paşa, Selimiye…
    Q15078111: 80, Q1085952: 74, Q2859182: 77, Q4809463: 70, Q14936827: 76, Q793383: 82, Q1921294: 78, Q1004438: 78, Q947051: 74, Q518586: 72, Q28657490: 74, Q65220334: 70, Q6051874: 66, Q1957163: 74, // Vialand, Miniatürk, Akvaryum, Güvercinada, Ayvalık, Foça, Kaş, Dalyan, Kız Kalesi…
    Q24915245: 52, Q10744969: 52, Q12808845: 50, Q34888863: 55, // sayısı içindeki şehir plajlarının ve yolun kalabalığı: tek nokta olarak gezilmez
    Q4811611: 66, Q2873544: 78, Q45368: 57, Q581641: 57, Q35958: 80, // okunması çok, gezmesi az: Halikarnas Mozolesi, Divriği…
  };
  const reads = (id) => { const [tr, en] = cache.titles[id] ?? ['', '']; const own = cache.views['tr:' + tr], other = cache.views['en:' + en];
    return own === undefined && other === undefined ? undefined : (own ?? 0) + .15 * (other ?? 0); };
  const visits = new Map(Object.entries(placeVisits).map(([key, value]) => [key.replace('wd-', '').replace('osm-way-', 'w').replace('osm-relation-', 'r').replace('osm-node-', 'n'), value[0]]));
  // Okunması henüz bilinmeyenler için dil sayısından okunma: eldeki maddelerin doğrusu.
  const pairs = rows.flatMap((row) => { const value = typeof row[0] === 'number' && reads('Q' + row[0]); return value > 20 ? [[Math.log2(1 + row[5]), Math.log10(value)]] : []; });
  const mean = (at) => pairs.reduce((sum, pair) => sum + pair[at], 0) / pairs.length;
  const slope = pairs.reduce((sum, pair) => sum + (pair[0] - mean(0)) * (pair[1] - mean(1)), 0) / pairs.reduce((sum, pair) => sum + (pair[0] - mean(0)) ** 2, 0);
  const base = mean(1) - slope * mean(0);
  const list = [];
  const parts = [];
  for (const row of rows) {
    const key = typeof row[0] === 'number' ? 'Q' + row[0] : row[0];
    const official = visits.get(key);
    const links = row[5];
    const read = reads(ALIAS[key] ?? key);
    if (!official && !links && read === undefined && !(key in KNOWN)) continue;
    // Okunma ve dil sayısı birlikte: tek başına okunma sınav konularını (Çatalhöyük), tek başına dil sayısı ansiklopedik yerleri şişiriyor.
    const guess = base + slope * Math.log2(1 + links);
    const estimate = 1.75 + .8 * (read === undefined ? guess : .7 * Math.log10(1 + read) + .3 * guess) + (TYPE[types[row[4]]] ?? 0) + (row[6] & 2 ? .15 : 0);
    // Millî parkın sayısı içindeki plaj ve yolların kalabalığıdır; tek nokta olarak önerilmesin diye 80'de durur.
    const park = types[row[4]] === 'Q46169' ? 80 : 100;
    const score = Math.round(Math.max(1, KNOWN[key] ?? (official ? Math.min(park, 20 * (Math.log10(official) - 2)) : Math.min(72, 20 * (estimate - 2)))));
    list.push([score, row, official]);
    if (Math.abs(score - plain(links)) > 2) parts.push((typeof row[0] === 'number' ? row[0].toString(36) : ':' + row[0]) + ' ' + score);
  }
  list.sort((a, b) => b[0] - a[0]);
  if (process.argv.includes('--write')) fs.writeFileSync(new URL('src/data/placePopularity.json', root), JSON.stringify({ scores: parts.join(',') }) + '\n');
  console.log(pairs.length, 'okunma · eğim', slope.toFixed(2), base.toFixed(2), '·', list.length, 'puan,', parts.length, 'yazıldı');
  if (process.argv.includes('--show')) {
    console.log(list.slice(0, 130).map(([score, row, official]) => score + (official ? '*' : '') + ' ' + row[1]).join(' · '));
    for (const plate of [34, 6, 35, 7, 48, 50, 61, 53, 16, 27, 63, 47, 65, 55, 41, 26, 42, 17]) console.log(plate, list.filter(([, row]) => row[7] === plate).slice(0, 14).map(([score, row]) => score + ' ' + row[1]).join(' · '));
  }
}
/** Dosyada puanı olmayan yerin puanı (src/data/popularity.ts `plainScore` ile aynı). */
function plain(links) { return Math.round(6 * Math.log2(1 + links)); }
