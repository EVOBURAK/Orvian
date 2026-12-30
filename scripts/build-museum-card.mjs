/**
 * MüzeKart'ın geçtiği yerler (30 Aralık 2026). Kaynak: T.C. Kültür ve Turizm Bakanlığı'nın müze sitesi, "Mobil MüzeKart"
 * sayfasındaki "Geçerli Olduğu Müzeler" haritası (muze.gov.tr, robots.txt izinli). Yalnız "burada geçiyor" bilgisi alınır:
 * liste gömülü yer verimizle ad ve konumdan eşleştirilir, dosyaya yalnız bizim yer kimliklerimiz yazılır.
 *
 *   node scripts/build-museum-card.mjs --fetch   listeyi yeniden indirir (iki sayfa), eşleştirir, yazar
 *   node scripts/build-museum-card.mjs           önbellekteki listeyle (scripts/.cache/muzekart.json)
 *   --show                                       eşleşmeleri ve eşleşmeyenleri yazar
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const cache = new URL('scripts/.cache/muzekart.json', root);
const pages = { card: 'KRT-MBL01-08-008', pass: 'WEB-MSP01-27-009' };
const show = process.argv.includes('--show');
const entity = (text) => text.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&').replace(/&quot;/g, '"');

async function fetchLists() {
  const lists = {};
  for (const [key, catalog] of Object.entries(pages)) {
    const response = await fetch('https://muze.gov.tr/urun-detay?CatalogNo=' + catalog, { signal: AbortSignal.timeout(30_000), headers: { 'Accept-Language': 'tr' } });
    if (!response.ok) throw new Error(key + ': ' + response.status);
    const page = await response.text();
    const from = page.indexOf('objectManager.add('), end = page.indexOf('\n', from);
    if (from < 0) throw new Error(key + ': sayfada harita verisi yok');
    const text = page.slice(from + 'objectManager.add('.length, end < 0 ? undefined : end).trim().replace(/\);?\s*$/, '');
    const seen = new Map();
    for (const { geometry, properties } of JSON.parse(text).features) {
      const name = entity(properties.hintContent).trim(), [latitude, longitude] = geometry.coordinates.map(Number);
      if (name && latitude > 35 && latitude < 43 && longitude > 25 && longitude < 45) seen.set(name + '|' + latitude + '|' + longitude, [name, latitude, longitude]);
    }
    lists[key] = [...seen.values()];
    await new Promise((done) => setTimeout(done, 1500));
  }
  mkdirSync(new URL('./', cache), { recursive: true });
  writeFileSync(cache, JSON.stringify({ date: new Date().toISOString().slice(0, 10), ...lists }));
}
if (process.argv.includes('--fetch') || !existsSync(cache)) await fetchLists();
const { date, ...lists } = JSON.parse(readFileSync(cache, 'utf8'));

// ── Eşleştirme ──
const fold = (text) => text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();
/** Adın kendisi olmayan kelimeler: tür, il ve kurum sözleri. */
const plain = new Set(('muzesi muze muzeleri orenyeri oren yeri yerleri antik kenti kent sehri arkeoloji arkeolojik ve ile il anit aniti evi kalintilari ' +
  'gise girisi ana kapi giris kapisi bahcesi kultur tarihi tarih eski').split(' '));
const provinces = readFileSync(new URL('src/data/provinces.ts', root), 'utf8');
const cities = new Set([...provinces.matchAll(/name: '([^']+)'/g)].map((match) => fold(match[1])));
const words = (name) => fold(name).split(' ').filter((word) => word.length > 1);
const core = (name) => words(name).filter((word) => !plain.has(word) && !cities.has(word));
const near = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));
const distance = (a, b) => Math.hypot((a[0] - b[0]) * 111_200, (a[1] - b[1]) * 111_200 * Math.cos(a[0] * Math.PI / 180));

const catalog = JSON.parse(readFileSync(new URL('src/data/turkeyPlaces.json', root), 'utf8'));
const rows = catalog.blocks.flatMap((block) => JSON.parse(block));
const museumTypes = new Set(['Q33506', 'Q3329412', 'Q207694', 'Q756102', 'Q2087181']);
/** Kartın geçebileceği türler: çeşmeye, köprüye, dağa bilet kesilmez. */
const never = new Set(['Q483453', 'Q12280', 'Q8502', 'Q40080', 'Q34442', 'Q123705', 'Q532', 'Q3957', 'Q174782']);
const places = rows.map((row) => ({ id: row[0], name: row[1], at: [row[2] / 1e5, row[3] / 1e5], type: catalog.types[row[4]], links: row[5], core: core(row[1]), all: words(row[1]) }));

function match([name, latitude, longitude]) {
  const at = [latitude, longitude], own = core(name), all = words(name), museum = /müze/i.test(name) && !/ören ?yeri/i.test(name);
  let best;
  for (const place of places) {
    if (Math.abs(place.at[0] - latitude) > 0.05 || never.has(place.type)) continue;
    const away = distance(at, place.at);
    if (away > 4000) continue;
    const shared = own.filter((word) => place.core.some((other) => near(word, other))).length;
    const isMuseum = museumTypes.has(place.type) || /müze/i.test(place.name);
    let score = 0;
    if (own.length && place.core.length) score = shared / Math.min(own.length, place.core.length) * 0.7 + shared / Math.max(own.length, place.core.length) * 0.3;
    // "Adana Arkeoloji Müzesi" gibi yalnız il ve tür sözlerinden oluşan adlar: bütün kelimeler karşılaştırılır.
    else if (!own.length && !place.core.length) { const same = all.filter((word) => place.all.includes(word)).length; score = same / Math.max(all.length, place.all.length); }
    if (!score) continue;
    // Belediyenin kent müzesi, bakanlığın müzesi değildir.
    if (/kent (tarihi )?müzesi/i.test(place.name) && !/kent/i.test(name)) continue;
    if (museum !== isMuseum) score -= museum ? 0.3 : 0.2;
    score -= away / 4000 * 0.35;
    if (score >= 0.52 && (!best || score > best.score + 0.02 || (Math.abs(score - best.score) <= 0.02 && place.links > best.place.links))) best = { place, score, away };
  }
  return best;
}

/** Ziyaret yeri olmayan satırlar (otopark, servis, gişe) ve yerini bizim veride bulamadığımız, yanlış yere yapışan adlar. */
const skip = /otopark|satış noktası|bahçesi$|shuttle|gişe|karşılama|test müzesi|^elbistan kent|st\. paul kuyusu|^osmaniye müzesi|mevlevihane müzesi$|arslantorunlar|^izmir etnografya|^diyarbakır atatürk|malatya atatürk|mecidiye kasrı|^ayasofya müzesi|kızılavlu|selime girişi|^osmaniye müzesi|^afyonkarahisar müzesi|paul anıt müzesi/;
/** Resmî listedeki adı bizdekinden farklı olanlar, elle (bir ören yeri bizde birkaç kayıtsa hepsi). */
const named = {
  'İzmir Bergama Akropol Örenyeri': [18986, 1646054, 2448404, 105232430], 'Aydın Didim Örenyeri': [671358, 5805723],
  'Muğla Fethiye Kaya Köyü Örenyeri': [1168408], 'Muğla Bodrum Mausoleium Anıt Müzesi': [45368], 'Muğla Bodrum Sualtı Arkeoloji Müzesi': [21154563, 1113602],
  'Adıyaman Nemrut Örenyeri': [207917, 'n4474589014'], 'Adana Anavarza Örenyeri': [219525, 135582514], 'Kütahya Aizonai Örenyeri': [411571, 134317705, 135581835],
  'Manisa Alaşehir Örenyeri': [139437056], 'Mersin Anamorium Örenyeri': [529237], 'Adıyaman Arsemia Örenyeri': [704167, 'n3114975951'],
  'Yenikale Örenyeri': [126823917], 'Mehmet Cabir Alper Arkeoloji Müzesi': [55605010], 'Burdur Kibyra Örenyeri': [1643467, 135582490],
  'Bandırma Gönen Örenyeri': [31172564], 'Hatay Çevlik Örenyeri': [1605894, 18926963, 139436118], 'Çanakkale Apollon Symintheion Örenyeri': [65072495, 130315278],
  'Denizli Tripolis Örenyeri': [117411], 'Elazığ Müzesi': [28221154], 'Filyos(Tios) Örenyeri': [135582656, 131527361], 'Aççana Örenyeri': [575249],
  'Niğde Gümüşler Örenyeri': [19611369], 'Gaziantep Yesemek Örenyeri': [26959195], 'Şanlıurfa Harran Örenyeri': [199547, 109393616],
  'Nevşehir Hacıbektaş Müzesi': [20474091, 132682066], 'Hadrianopolis Örenyeri': [1301195], 'Isparta Antiocheia Örenyeri': [579468],
  'Eritrai Ildırı Örenyeri': [723091], 'Konya Akşehir N.Hoca Ark.Ve Etn.Müzesi': [28221047, 132681820], 'Aidesim Örenyeri': [1528589],
  'Kayseri Yeşilhisar Soğanlı Örenyeri': [25424230], 'Antalya Lymra Örenyeri': [780117, 125933413], 'Malatya Aslantepe Örenyeri': [705132],
  'Muğla Milas İassos Balık Pazarı Müzesi': [132681737], 'Niğde Andaval Örenyeri': [118869725], 'Osmaniye Karatepe Aslantaş Müzesi ve Örenyeri': [1729026, 24914998],
  'Kastabala Örenyeri': [948243], 'Adıyaman Pirin Örenyeri': [1587735], 'Sarıkaya Roma Hamamı': [54811523], 'Samsun Bafra Müzesi': [56439966],
  'Sobessos Örenyeri': [124519571], 'Balıkesir Taksiyarhis Anıt Müzesi': [132681800], 'Blaumdus Örenyeri': [263669], 'Van Akdamar Anıt Müzesi': [1281985],
  'Antalya Xanthos Örenyeri': [464936, 135582495], 'Zonguldak Cehennemağzı Mağaraları': [24915631], 'Maslak Kasırları': [6783457],
  'Antalya Olympos Örenyeri': [1380189], 'Antalya Phaselis Örenyeri': [595329], 'Aziz (St.) Nikolaos Anıt Müzesi': [3671440],
  'Antalya Termessos Örenyeri ve Milli Parkı': [599462], 'Çanakkale Troia Örenyeri': [22647], 'Çanakkale Troia Müzesi': [5994097],
  'Yıldız Çini Fabrika-i Hümâyûnu': [6082521], 'Zonguldak Ereğli Müzesi': [6005169], 'İstanbul Fethiye Müzesi': [1420984], 'Uşak Müzesi': [7905542],
  'Samsun Müzesi': [6042955], 'Kütahya Kossouth Evi Müzesi': [6056682], 'Sinop Tarihi Cezaevi': [7524921], 'Hasankeyf Örenyeri': [756957],
  'İstanbul Topkapı Sarayı (Milli Saraylar)': [170495], 'İstanbul Topkapı Sarayı Müzesi': [170495], 'Nevşehir Göreme Örenyeri': [115453100],
  'İzmir Efes Örenyeri': [47611, 64699469, 744406, 15723477], 'Antalya Aspendos Örenyeri': [633757], 'Antalya Side Tiyatrosu': [],
  'Muğla Fethiye Letoon Örenyeri': [703480, 135581815], 'Oinoanda Örenyeri': [186373, 135581813], 'Antalya Syedra Antik Kenti': [1431866, 135582496],
  'Nevşehir Gülşehir Açık Saray Örenyeri': [289015],
};
/** MüzeKart'ın geçmediği, ayrı bilet isteyen yerler: aynı sayfanın notu (30 Aralık 2026). */
const extra = [736676, 124363121, 1575495, 97341290, 97341291, 114383869, 4811576, 132681888];
/** Bunlardan yabancı ziyaretçinin MuseumPass Türkiye kartının geçtikleri (ikinci listede yazıyor). */
const extraPass = [736676, 1575495, 97341290, 97341291, 114383869, 4811576];
const found = { card: new Map(), pass: new Map() }, missing = [];
for (const key of ['card', 'pass']) for (const item of lists[key]) {
  if (skip.test(item[0].toLocaleLowerCase('tr-TR'))) continue;
  if (named[item[0]]) {
    for (const id of named[item[0]]) {
      const place = places.find((other) => other.id === id);
      if (!place) throw new Error(item[0] + ': ' + id + ' veri setinde yok');
      const away = distance([item[1], item[2]], place.at);
      if (away > 30_000) throw new Error(item[0] + ': ' + place.name + ' ' + Math.round(away) + ' m uzakta');
      if (!found[key].has(id)) found[key].set(id, { from: item[0], place, score: 2, away });
    }
    continue;
  }
  const hit = match(item);
  if (hit) { if (!found[key].has(hit.place.id)) found[key].set(hit.place.id, { from: item[0], ...hit }); }
  else if (key === 'card') missing.push(item[0]);
}
for (const key of ['card', 'pass']) for (const id of extra) found[key].delete(id);
for (const id of extra) if (!places.some((place) => place.id === id)) throw new Error('Ayrı biletli yer veri setinde yok: ' + id);
const both = [...found.card.keys()].filter((id) => found.pass.has(id)), cardOnly = [...found.card.keys()].filter((id) => !found.pass.has(id));
if (show) {
  for (const { from, place, score, away } of [...found.card.values()].sort((a, b) => a.score - b.score)) console.log(score.toFixed(2), Math.round(away) + ' m', from, '→', place.name);
  console.log('\nEŞLEŞMEYEN', missing.length + ':', missing.join(' · '));
}
const text = (ids) => ids.map(String).sort().join(' ');
writeFileSync(new URL('src/data/museumCard.json', root), JSON.stringify({ date, both: text(both), card: text(cardOnly), extra: text(extra), extraPass: text(extraPass) }) + '\n');
console.log(`Listede ${lists.card.length} nokta; ${found.card.size} yer eşleşti (${cardOnly.length} yalnız MüzeKart), ${missing.length} ad eşleşmedi. Tarih ${date}.`);
