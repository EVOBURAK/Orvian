// Türkiye'de gerçekten çok gidilen ama eski veri setinde olmayan yerleri ekler: meydan, semt, köy, belde, park, köprü, sahil…
// Kullanım: node scripts/add-popular-places.mjs [--dry]   (30 Aralık 2026: Taksim, Balat, Şirince, Alaçatı, Kaş, Ayder listede yoktu,
// çünkü tür listesi yalnız tarihî yapı ve doğa türleriydi.) Ad, konum, dil sayısı ve fotoğraf Wikidata'dan (CC0); var olan satıra dokunmaz.
import fs from 'node:fs';
import { packCatalog, readCatalog } from './place-catalog.mjs';

const output = new URL('../src/data/turkeyPlaces.json', import.meta.url);
/** Tür kimliği → eklenecek yerler. Etiket ve simgeler src/data/turkeyPlaces.ts `extraTypes`. "Q1=Ad": adı düzeltilerek eklenir. */
const PLACES = {
  Q174782: 'Q736072 Q6428726 Q12809785 Q6046415 Q6043077 Q106715964', // meydan
  Q123705: 'Q48796 Q2706262 Q2700998 Q251601 Q2555555 Q130470 Q5994531=Kaleiçi Q6007392 Q2249546 Q813531 Q985842 Q1767191 Q3300867', // semt
  Q532: 'Q4116807 Q1897419 Q1168408 Q6958415 Q225632 Q19576831 Q6518080 Q1377935 Q1494280 Q483717 Q1003169 Q2220449 Q31189722 Q3567363 Q6076486 Q49369632 Q272995 Q4684704 Q896119 Q424411=Akyaka', // köy
  Q3957: 'Q6710593 Q335010 Q790160 Q1575197 Q1004503 Q941328 Q1004438 Q1722363 Q947051 Q455458 Q192501 Q794382 Q967446 Q2901109 Q2266583 Q258838 Q743601 Q1000823 Q856171 Q2218396 Q518586 Q836958 Q1921294 Q793383 Q586434 Q756957 Q199547', // belde
  Q22698: 'Q1818005 Q6067386 Q5533865 Q6102675 Q6017977 Q24192239 Q4811611 Q1085952 Q5185642=Emirgan+Korusu Q1560106 Q60776627', // park
  Q79007: 'Q2873544 Q3300856', // cadde
  Q12570: 'Q4484 Q369967 Q8077503 Q7784788', // köprü
  Q12280: 'Q81523 Q1438450 Q5273857=On+Gözlü+Köprü Q1058264', // tarihî köprü
  Q12518: 'Q753230 Q28657490', // kule
  Q35112127: 'Q4803558=Tarihî+Asansör Q111988445 Q551616', // tarihî bina
  Q16560: 'Q1755906 Q6401196 Q3397413', // saray
  Q522124: 'Q6025611', // konak
  Q23413: 'Q1015617 Q1432697 Q206262 Q4810717', // kale
  Q33506: 'Q3394116 Q28220945 Q2743371', // müze
  Q1329623: 'Q551685', // kültür merkezi
  Q2281788: 'Q2859182 Q4809463', // akvaryum
  Q194195: 'Q15078111', // tema parkı
  Q43501: 'Q6055894', // hayvanat bahçesi
  'osm:viewpoint': 'Q6581129 Q2414579 Q1247633 Q527902', // seyir noktası
  Q3816639: 'Q6013884=Kordon Q6077336', // sahil
  Q40080: 'Q1344290', // plaj
  Q23442: 'Q2666727', // ada
  Q8502: 'Q1127771', // dağ
  Q4421: 'Q2734907', // orman
  Q179049: 'Q6074850', // koruma alanı
  Q8050526: 'Q2582947', // yayla
  Q39816: 'Q2025722', // vadi
  Q37901: 'Q35958', // boğaz
  Q39715: 'Q8082523', // deniz feneri
  Q34038: 'Q2666468', // şelale
  Q130003: 'Q5385213 Q3088422', // kayak merkezi
};

const wanted = new Map();
for (const [type, list] of Object.entries(PLACES)) for (const item of list.split(' ')) { const [id, name] = item.split('='); wanted.set(id, { type, name: name?.replaceAll('+', ' ') }); }
const query = `SELECT ?item ?name ?text (SAMPLE(?p) AS ?point) (SAMPLE(?i) AS ?image) (COUNT(DISTINCT ?page) AS ?links) (MAX(?isTr) AS ?tr) WHERE {
  VALUES ?item { ${[...wanted.keys()].map((id) => 'wd:' + id).join(' ')} } ?item wdt:P625 ?p .
  OPTIONAL { ?item rdfs:label ?name FILTER(lang(?name) = "tr") } OPTIONAL { ?item schema:description ?text FILTER(lang(?text) = "tr") } OPTIONAL { ?item wdt:P18 ?i }
  OPTIONAL { ?page schema:about ?item ; schema:isPartOf ?wiki . ?wiki wikibase:wikiGroup "wikipedia" . BIND(IF(?wiki = <https://tr.wikipedia.org/>, 1, 0) AS ?isTr) }
} GROUP BY ?item ?name ?text`;
async function sparql(text) {
  const response = await fetch('https://query.wikidata.org/sparql', { method: 'POST', body: new URLSearchParams({ query: text }),
    headers: { 'User-Agent': 'TravelDatasetBuilder/1.0', Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(55_000) });
  if (!response.ok) throw new Error('Wikidata: ' + response.status);
  return (await response.json()).results.bindings;
}
// İl ve ilçe Wikidata'nın bağlı olduğu yer zincirinden (ilçe Q1147395, il Q48336).
const [found, chain] = await Promise.all([sparql(query), sparql(`SELECT ?item ?level ?name WHERE { VALUES ?item { ${[...wanted.keys()].map((id) => 'wd:' + id).join(' ')} }
  VALUES ?level { wd:Q1147395 wd:Q48336 } ?item wdt:P131* ?area . ?area wdt:P31 ?level ; rdfs:label ?name FILTER(lang(?name) = "tr") }`)]);
const areas = new Map();
for (const { item, level, name } of chain) {
  const id = item.value.split('/').at(-1);
  areas.set(id, { ...areas.get(id), [level.value.endsWith('Q48336') ? 'province' : 'district']: name.value.replace(/ \(.*\)$/, '').replace(/ ([iİ]lçesi|[iİ]li)$/, '') });
}
areas.set('Q6074850', { province: 'Sakarya', district: 'Karasu' }); // Acarlar Longozu: Wikidata'da ili yazmıyor
const provinces = [...fs.readFileSync(new URL('../src/data/provinces.ts', import.meta.url), 'utf8').matchAll(/p\((\d+), '([^']+)'/g)];

const catalog = readCatalog(fs.readFileSync(output, 'utf8'));
const known = new Set(catalog.rows.map((row) => row[0]));
const fold = (text) => text.toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü0-9]/g, '');
const metres = (row, lat, lon) => Math.hypot((row[2] - lat) * 1.1132, (row[3] - lon) * 1.1132 * Math.cos(lat / 1e5 * Math.PI / 180));
const settled = catalog.rows.slice();
let added = 0;
for (const { item, name: label, text, point, image, links, tr } of found) {
  const id = item.value.split('/').at(-1);
  const { type, name: fixed } = wanted.get(id);
  wanted.delete(id);
  const name = fixed ?? label?.value.replace(/,.*$/, '');
  if (!name || known.has(Number(id.slice(1)))) { console.log('atlandı (var):', id, name); continue; }
  const [lon, lat] = point.value.slice(6, -1).split(' ').map((value) => Math.round(Number(value) * 1e5));
  const twin = catalog.rows.find((row) => fold(row[1]) === fold(name) && metres(row, lat, lon) < 1_500);
  if (twin) { console.log('atlandı (aynı ad):', id, name, twin[0]); continue; }
  const near = settled.reduce((best, row) => (row[7] && metres(row, lat, lon) < metres(best, lat, lon) ? row : best));
  const area = areas.get(id);
  const plate = Number(provinces.find(([, , title]) => title === area?.province)?.[1] ?? near[7]);
  // Aynı adlı ilçeler "Edremit (Balıkesir)" diye yazılı.
  let district = area?.district ? [area.district + ' (' + area.province + ')', area.district].map((title) => catalog.districts.indexOf(title)).find((at) => at >= 0) ?? -1 : near[7] === plate ? near[8] : -1;
  if (district < 0 && area?.district && area.district !== 'Merkez') district = catalog.districts.push(area.district) - 1;
  let kind = catalog.types.indexOf(type);
  if (kind < 0) kind = catalog.types.push(type) - 1;
  const file = image ? decodeURIComponent(image.value.split('FilePath/')[1]) : '';
  const row = [Number(id.slice(1)), name, lat, lon, kind, Number(links.value), Number(tr?.value ?? 0) ? 1 : 0, plate, district, file, text?.value ?? ''];
  while (row.length > 9 && !row.at(-1)) row.pop();
  catalog.rows.push(row);
  added += 1;
  console.log(name, '·', row[5], 'dil ·', plate + (plate === near[7] ? '' : ' (komşusu ' + near[7] + ')'), catalog.districts[district] ?? '-' + (area?.district ?? ''), file ? '' : '· fotoğrafsız', '·', text?.value ?? '');
}
if (wanted.size) console.log('Bulunamadı:', [...wanted.keys()].join(' '));
catalog.rows.sort((a, b) => b[5] - a[5] || String(a[0]).localeCompare(String(b[0])));
if (!process.argv.includes('--dry')) fs.writeFileSync(output, JSON.stringify(packCatalog(catalog)));
console.log(added, 'eklendi,', catalog.rows.length, 'yer');
