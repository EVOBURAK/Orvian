// Tarihî çarşıları (Kapalıçarşı, Mısır Çarşısı, Kemeraltı, bedesten ve arastalar) Türkiye yer veri setine ekler.
// Kullanım: node scripts/add-turkey-bazaars.mjs   (30 Aralık 2026: tür listesinde "çarşı" yoktu, İstanbul planında Kapalıçarşı çıkmıyordu)
// Var olan satırlara dokunmaz; aynı kimlik ya da 300 m içinde aynı ad varsa eklemez. Kaynak Wikidata (CC0).
import fs from 'node:fs';
import { packCatalog, readCatalog } from './place-catalog.mjs';

const output = new URL('../src/data/turkeyPlaces.json', import.meta.url);
const TYPE = 'Q219760';
const CLASSES = ['Q219760', 'Q6024068', 'Q829896']; // çarşı, arasta, bedesten
const EXTRA = ['Q344348']; // İstiklal Caddesi
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function api(params) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ ...params, format: 'json', maxlag: '5' }),
      { headers: { 'User-Agent': 'TravelDatasetBuilder/1.0' }, signal: AbortSignal.timeout(20_000) });
    const text = await response.text();
    if (response.ok && text.startsWith('{') && !text.includes('"maxlag"')) return JSON.parse(text);
    if (attempt > 4) throw new Error('Wikidata: ' + response.status);
    await sleep(6_000);
  }
}
const ids = new Set(EXTRA);
for (const cls of CLASSES) {
  const found = await api({ action: 'query', list: 'search', srsearch: `haswbstatement:P31=${cls} haswbstatement:P17=Q43 haswbstatement:P625`, srlimit: '500', srnamespace: '0', srprop: '' });
  for (const { title } of found.query.search) ids.add(title);
  await sleep(1_500);
}
const catalog = readCatalog(fs.readFileSync(output, 'utf8'));
let type = catalog.types.indexOf(TYPE);
if (type < 0) type = catalog.types.push(TYPE) - 1;
const known = new Set(catalog.rows.map((row) => row[0]));
const fold = (text) => text.toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü0-9]/g, '');
const metres = (row, lat, lon) => Math.hypot((row[2] - lat) * 1.1132, (row[3] - lon) * 1.1132 * Math.cos(lat / 1e5 * Math.PI / 180));
const nearest = (lat, lon) => catalog.rows.reduce((best, row) => (row[7] && metres(row, lat, lon) < metres(best, lat, lon) ? row : best));
const all = [...ids];
for (let at = 0; at < all.length; at += 50) {
  const { entities } = await api({ action: 'wbgetentities', ids: all.slice(at, at + 50).join('|'), props: 'labels|descriptions|claims|sitelinks', languages: 'tr|en' });
  for (const [id, entity] of Object.entries(entities)) {
    const point = entity.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    const name = entity.labels?.tr?.value;
    const links = Object.keys(entity.sitelinks ?? {}).filter((key) => key.endsWith('wiki') && key !== 'commonswiki').length;
    const image = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value ?? '';
    if (!point || !name || !(links || image) || known.has(Number(id.slice(1)))) continue;
    const lat = Math.round(point.latitude * 1e5), lon = Math.round(point.longitude * 1e5);
    if (catalog.rows.some((row) => fold(row[1]) === fold(name) && metres(row, lat, lon) < 300)) continue;
    // İl ve ilçe en yakın kayıttan: çarşılar hep şehir merkezinde, komşu kayıtlar onlarca metre ötede.
    const near = nearest(lat, lon);
    if (metres(near, lat, lon) > 5_000) continue;
    const row = [Number(id.slice(1)), name, lat, lon, type, links, entity.sitelinks?.trwiki ? 1 : 0, near[7], near[8], image, entity.descriptions?.tr?.value ?? ''];
    while (row.length > 9 && !row.at(-1)) row.pop();
    catalog.rows.push(row);
    console.log(name, '·', links, 'dil · il', near[7], '·', image ? 'fotoğraflı' : 'fotoğrafsız');
  }
  await sleep(1_500);
}
catalog.rows.sort((a, b) => b[5] - a[5] || String(a[0]).localeCompare(String(b[0])));
fs.writeFileSync(output, JSON.stringify(packCatalog(catalog)));
console.log(catalog.rows.length, 'yer');
