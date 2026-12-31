// node scripts/test-assistant.mjs [--show]
// Asistanın soruyu okuması: gerçek ad dizini (81 il, 922 ilçe, 16 bin yer) ve gerçek Rust çekirdeğiyle. Ağ yok.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { nodeCore as core } from './lib/orvian-core-node.mjs';

const show = process.argv.includes('--show');
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const inert = new Proxy(function () {}, { get: (_, key) => key === '__esModule' ? false : key === Symbol.toPrimitive ? () => '' : inert, apply: () => inert, construct: () => inert });
const disk = new Map();
const storage = { getItem: async (key) => disk.get(key) ?? null, setItem: async (key, value) => { disk.set(key, value); }, removeItem: async (key) => { disk.delete(key); }, multiRemove: async (keys) => { keys.forEach((key) => disk.delete(key)); } };
const original = Module._load;
Module._load = function load(request, parent, main) {
  if (request === 'expo') return { requireOptionalNativeModule: () => core };
  if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage };
  if (/^(expo-|@expo|react-native|@react-native|@react-navigation)/.test(request) || request === 'react') return inert;
  return original.call(this, request, parent, main);
};
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (module, file) => module._compile(ts.transpile(readFileSync(file, 'utf8'),
    { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
}
// Metro gibi: aynı adlı .ts, .json'dan önce gelir (turkeyPlaces.ts / turkeyPlaces.json).
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
for (const ext of ['.webp', '.png', '.jpg']) Module._extensions[ext] = (module) => { module.exports = 1; };
const src = (name) => require(path.join(root, 'src', name));

const names = src('services/placeNames.ts');
const { readTrip, planDays, regionBases, dayBases, startingRequest, placesInAnswer } = src('services/travelAssistant.ts');
const { isForeign } = src('services/travelFacts.ts');
const { offlinePlacesForMap } = src('data/turkeyPlaces.ts');
const { getPlaceCoordinates } = src('data/places.ts');
const { distanceMeters } = src('services/mapGeometry.ts');
const signal = new AbortController().signal;
await names.prepareNames(signal);

const find = (query, context = {}) => names.findMentions(query, { foreign: isForeign(query), ...context });
/** "Ad/İl" ya da il için yalnız "Ad". */
const seen = (query, context) => find(query, context).map(({ spot }) => spot.kind === 'il' || spot.kind === 'bölge' ? spot.name : spot.name + '/' + spot.province);

const CASES = {
  // Ekler, aksansız ve küçük harfli yazım
  "Şirince'de ne yapılır": ['Şirince/İzmir'], 'sirincede ne yenir': ['Şirince/İzmir'], 'kapadokyaya ne zaman gidilir': ['Kapadokya/Nevşehir'],
  'Göremede balon turu': ['Göreme/Nevşehir'], 'Zonguldağa giderken ne görmeliyim': ['Zonguldak'], 'spil dağından manzara': ['Spil Dağı/Manisa'],
  'kaşta dalış': ['Kaş/Antalya'], 'kas gezilecek yerler': ['Kaş/Antalya'], 'cunda adasına araçla gidilir mi': ['Cunda Adası/Balıkesir'],
  'üçağızdan kaleköye': ['Üçağız/Antalya', 'Kaleköy/Antalya'], 'diyarbakir surlari': ['Diyarbakır'], 'Mısır Çarşısı’nda ne alınır': ['Mısır Çarşısı/İstanbul'],
  // Ayrı/bitişik yazım, kısa ve eski adlar, yazım hatası
  'Göbekli Tepe hakkında bilgi ver': ['Göbeklitepe/Şanlıurfa'], "Sümela'ya nasıl gidilir": ['Sümela Manastırı/Trabzon'], 'truva atı nerede': ['Troya/Çanakkale'],
  'sart antik kenti': ['Sardes/Manisa'], 'antepte kahvaltı': ['Gaziantep'], 'urfada sıra gecesi': ['Şanlıurfa'], 'Kapodokya turu': ['Kapadokya/Nevşehir'], "İstambul'da 2 gün": ['İstanbul'],
  // Aynı adlı yerler: cümledeki il, sonra sohbetteki yer, sonra nüfus
  "Edremit'te ne yapılır": ['Edremit/Balıkesir'], "Van Edremit'te kahvaltı": ['Edremit/Van'], 'Trabzon Ayasofya': ['Ayasofya Camii/Trabzon'], 'ayasofya kaçta kapanıyor': ['Ayasofya/İstanbul'],
  'Edirne Selimiye': ['Selimiye Camii/Edirne'], "Selimiye'de tekne turu": ['Selimiye/Muğla'], "Rize Pazar'da ne var": ['Pazar/Rize'], "Ulu Cami'yi anlat": [], 'Bursa Ulu Cami’yi anlat': ['Bursa Ulu Camii/Bursa'],
  // Günlük sözcükler yer adı değildir
  'çay nerede içilir': [], 'kiliseye gitmek istiyorum': [], 'karşı kıyıya nasıl geçilir': [], 'pazar günü nereye gidelim': [], 'başım ağrıyor': [], 'arabanla gezilecek yerler': [],
  'bebekle gezilecek yerler': [], 'kumlu plaj öner': [], 'ani bir karar verdik nereye gidelim': [], 'gece hayatı': [], 'hafta sonu için sakin bir yer öner': [], 'en güzel kale hangisi': [],
  'kız arkadaşımla romantik yer': [], "Paris'te ne yapılır": [],
  "Pazar günü Foça'ya gideceğim": ['Foça/İzmir'], 'yarın ağrı dağına çıkacağım': ['Ağrı Dağı/Iğdır'], "Çeşme'de çeşme var mı": ['Çeşme/İzmir'], 'Ağrı gezilecek yerler': ['Ağrı'],
  // Diğer diller
  'Hotels in Cappadocia': ['Kapadokya/Nevşehir'], 'What to do in Ephesus': ['Efes/İzmir'], 'Is the Asian side of Istanbul worth it': ['İstanbul'], 'wie komme ich nach Kappadokien': ['Kapadokya/Nevşehir'],
  "que voir à Istanbul et d'Ephese": ['İstanbul', 'Efes/İzmir'], 'Как добраться из Анкары в Каппадокию': ['Ankara', 'Kapadokya/Nevşehir'], 'イスタンブールからカッパドキアまで': ['İstanbul', 'Kapadokya/Nevşehir'], '卡帕多奇亚热气球': ['Kapadokya/Nevşehir'],
  '이스탄불에서 카파도키아까지': ['İstanbul', 'Kapadokya/Nevşehir'],
};

test('Sorudaki yer adları tanınır, günlük sözcükler yer sanılmaz', () => {
  const wrong = [];
  for (const [query, expected] of Object.entries(CASES)) {
    const got = seen(query);
    if (show) console.log(query.padEnd(48), '→', got.join(' + ') || '—');
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(query + ' → ' + JSON.stringify(got) + ' beklenen ' + JSON.stringify(expected));
  }
  assert.deepEqual(wrong, []);
});

test('Uygulamanın kendi metinlerinde (bütün sözlük) uydurma yer adı çıkmaz', () => {
  // 3B modellerin adları cümle değil, yer adıdır ("Kız Kulesi").
  const titles = new Set([...readFileSync(path.join(root, 'src/data/placeModels.ts'), 'utf8').matchAll(/(?:name: |[0-9a-f]{32}', )'([^']+)'/g)].map((match) => match[1]));
  const keys = Object.keys(JSON.parse(readFileSync(path.join(root, 'src/i18n/locales/en.json'), 'utf8'))).filter((key) => !titles.has(key));
  const guesses = keys.flatMap((key) => find(key).filter((item) => item.guessed).map((item) => key.slice(item.start, item.end) + ' → ' + item.spot.name));
  if (show) console.log(guesses);
  assert.ok(guesses.length <= 3, guesses.join(', '));
});

test('Aynı adlı yerde sohbetteki il ve seçenekler', () => {
  assert.deepEqual(seen("Edremit'te ne yenir", { plate: 65 }), ['Edremit/Van']);
  assert.deepEqual(find("Edremit'te ne yenir")[0].others.map((spot) => spot.province), ['Van']);
});

const bursa = startingRequest('Bursa', { latitude: 40.19, longitude: 29.06 });
const here = { key: 'konum', name: 'Konumum', point: { latitude: 38.62, longitude: 27.43 }, plate: 45, province: 'Manisa', kind: 'adres' };
const read = (query, previous = bursa, result) => readTrip(previous, query, { here, result });
const brief = ({ req, calculate }) => calculate ? [req.kind, ...(req.kind === 'route' ? [req.from.name] : []), req.city.name] : ['sohbet', req.named ? req.city.name : ''];

test('Asistan seçili ile göre değil söylenen yere göre davranır', () => {
  assert.deepEqual(brief(read("Şirince'de ne yapılır")), ['sohbet', 'Şirince']);
  assert.deepEqual(brief(read('şirincede gezilecek yerler')), ['plan', 'Şirince']);
  assert.deepEqual(brief(read("Muğla'da gezilecek antik kent var mı?")), ['sohbet', 'Muğla']);
  assert.deepEqual(brief(read("Muğla'da gezilecek yer var mı, 2 günlük plan yap")), ['plan', 'Muğla']);
  assert.deepEqual(brief(read('hafta sonu için sakin bir yer öner')), ['sohbet', '']);
  assert.deepEqual(brief(read("Bodrum'dan daha sakin bir yer öner")), ['sohbet', 'Bodrum']);
  assert.deepEqual(brief(read('Assos’ta otel öner')), ['stay', 'Assos']);
  assert.deepEqual(brief(read("Sümela'ya nasıl gidilir")), ['route', 'Konumum', 'Sümela Manastırı']);
  assert.deepEqual(brief(read('How do I get to Ephesus from Izmir')), ['route', 'İzmir', 'Efes']);
  assert.deepEqual(brief(read('göbeklitepe kaç saatte gezilir')), ['sohbet', 'Göbeklitepe']);
  assert.deepEqual(brief(read("Kaş'ta 5 gün hava nasıl olacak")), ['sohbet', 'Kaş']);
  const versus = read('Kaş mı Kalkan mı');
  assert.deepEqual([versus.calculate, versus.topics.map((spot) => spot.name)], [false, ['Kaş', 'Kalkan']]);
  assert.equal(read("İzmir'den kaç km").unclear, true);
});

test('Türkçe şehir ekleri ve günlük tercihler', () => {
  const route = read("Manisa’dan İzmir'e arabayla kaç km?").req;
  assert.deepEqual([route.kind, route.from.name, route.city.name], ['route', 'Manisa', 'İzmir']);
  const { req } = read('İzmir’de 2 gün, günde 4 durak, yürüyerek müze gezisi');
  assert.deepEqual([req.kind, req.city.name, req.days, req.count, req.mode, req.interest], ['plan', 'İzmir', 2, 4, 'Yaya', 'Müze']);
  assert.equal(read('iki günlük Bursa gezisi planla').req.days, 2);
  assert.equal(read('3 days in İzmir, 5 stops').req.count, 5);
});

test('Sohbet sürerken "orada", "oradan" ve kısa sorular son yere bağlanır', () => {
  let last = read("Şirince'de ne yapılır");
  const next = (query, result) => { last = read(query, last.req, result); return brief(last); };
  assert.deepEqual(next('orada ne yenir'), ['sohbet', 'Şirince']);
  assert.deepEqual(next('nasıl giderim'), ['route', 'Konumum', 'Şirince']);
  assert.deepEqual(next("İzmir'den kaç km"), ['route', 'İzmir', 'Şirince']);
  assert.deepEqual(next('orada otel var mı', 'route'), ['stay', 'Şirince']);
  assert.deepEqual(next("peki Kaş'ta?", 'stay'), ['stay', 'Kaş']);
  assert.deepEqual(next('3 günlük plan yap'), ['plan', 'Kaş']);
  assert.deepEqual([next('günde 6 durak olsun', 'plan'), last.req.days, last.req.count], [['plan', 'Kaş'], 3, 6]);
  assert.deepEqual(next('oradan Kalkan’a nasıl geçerim', 'plan'), ['route', 'Kaş', 'Kalkan']);
});

const plan = async (query) => {
  const { req } = read(query);
  const request = req.city.kind === 'bölge' && !req.tour ? { ...req, tour: regionBases(req.city, req.days) } : req;
  const pools = new Map();
  for (const base of new Set(dayBases(request))) pools.set(base.key, await offlinePlacesForMap({ ...base.point, latitudeDelta: 0.84, longitudeDelta: 1.1 }, base.province, signal, 3000));
  return { request, ...planDays(request, (base) => pools.get(base.key) ?? [], new Set()) };
};

test('Bölge ve çok şehirli gezide günler ayrı merkezlere bölünür, durak yinelenmez', async () => {
  const ege = await plan("Ege'de 3 günlük gezi");
  assert.equal(ege.days.length, 3);
  assert.equal(new Set(ege.bases.map((base) => base.key)).size, 3);
  const cities = await plan('İzmir, Manisa ve Aydın 5 gün gezi planı');
  assert.deepEqual(cities.bases.map((base) => base.name), ['İzmir', 'İzmir', 'Manisa', 'Manisa', 'Aydın']);
  for (const { days, bases } of [ege, cities]) {
    const stops = days.flatMap((day) => day.stops.map((stop) => stop.place.name));
    assert.equal(new Set(stops).size, stops.length);
    days.forEach((day, i) => day.stops.forEach((stop) => assert.ok(distanceMeters(bases[i].point, stop.point) < 80_000, bases[i].name + ' ' + stop.place.name)));
  }
});

test('Köy ve koy planında yalnız çevresi', async () => {
  const { days, request } = await plan("Şirince'de 1 gün gezi planı");
  assert.ok(days[0].stops.length >= 3);
  for (const stop of days[0].stops) assert.ok(distanceMeters(request.city.point, getPlaceCoordinates(stop.place)) < 40_000);
});

test('Cevapta geçen yerler haritada açılabilir', () => {
  const reading = read("Bodrum'dan daha sakin bir yer öner");
  const spots = placesInAnswer('Bodrum yerine Datça ya da Akyaka daha sakin olur. Biraz daha uzaksa Kabak Koyu ve Bozburun da güzel; hafta sonu kalabalık olabilir.', reading);
  assert.deepEqual(spots.map((spot) => spot.name), ['Datça', 'Akyaka', 'Kabak Koyu', 'Bozburun']);
  assert.ok(spots.every((spot) => spot.province === 'Muğla'));
  assert.deepEqual(placesInAnswer('Akçaabat köftesi ve Susurluk ayranı denemeden dönme; Uzungöl de yakındır.', read('ne yemeliyim')).map((spot) => spot.name), ['Uzungöl']);
});

test('Yer seçici yazarken önerir', () => {
  assert.equal(names.searchSpots('şiri')[0].name, 'Şirince');
  assert.equal(names.searchSpots('kapad')[0].name, 'Kapadokya');
  assert.equal(names.searchSpots('izm')[0].name, 'İzmir');
  assert.deepEqual(names.searchSpots('edremit').slice(0, 2).map((spot) => spot.province), ['Balıkesir', 'Van']);
});

test('Dizinde olmayan ad aranacak ad olarak ayrılır', () => {
  const unknown = (query) => names.unknownNames(query, find(query)).map((item) => item.text);
  assert.deepEqual(unknown("Mavişehir'de ne yapılır"), ['Mavişehir']);
  assert.deepEqual(unknown('bostanlıda ne yapılır'), ['bostanlı']);
  assert.deepEqual(unknown('Akşam Kumrucu Şevki nerede'), ['Kumrucu Şevki']);
  assert.deepEqual(unknown('hafta sonu için sakin bir yer öner'), []);
  assert.deepEqual(unknown('yarın Selin ile İzmir’e gideceğim'), []);
});

/* ───────────── Sohbet ───────────── */
const { recentTurns, chatPayload } = src('services/assistant.ts');
const rich = src('components/assistant/richText.ts');
const store = src('components/assistant/chatStore.ts');

test('Yanıt biçimi: başlık, madde, numara, kalın; yazılırken işaretler görünmez', () => {
  const kinds = rich.richLines('### Lezzetler\n- **Boyoz**: sabah ye\n• Kumru\n1. Efes\n\nSon *söz*. 3 * 4').map(rich.parseLine);
  assert.deepEqual(kinds.map((line) => line.kind), ['heading', 'bullet', 'bullet', 'number', 'gap', 'text']);
  assert.deepEqual(kinds[1].spans, [{ text: 'Boyoz', bold: true }, { text: ': sabah ye' }]);
  assert.deepEqual(kinds[5].spans, [{ text: 'Son ' }, { text: 'söz', italic: true }, { text: '. 3 * 4' }]);
  const text = '### Ege\n- **Şirince** ve [Efes](https://x.y)\n**Kaş** güzel';
  for (let i = 1; i <= text.length; i += 1) {
    const seen = rich.richLines(text.slice(0, i)).flatMap((line) => rich.parseLine(line).spans.map((span) => span.text)).join('');
    assert.ok(!/\*\*|#/.test(seen), seen);
  }
  assert.equal(rich.plainAnswer(text), 'Ege\n• Şirince ve Efes\nKaş güzel');
  assert.equal(rich.plainAnswer(text, true), 'Ege.\nŞirince ve Efes.\nKaş güzel.');
});

test('Yazılma hareketi sözcük ortasında durmaz ve biter', () => {
  const text = 'Şirince, İzmir’in Selçuk ilçesine bağlı bir köydür.';
  for (let at = 0, steps = 0; at < text.length; steps += 1) {
    at = rich.nextStop(text, at, 2);
    assert.ok(at === text.length || /\s/.test(text[at]), text.slice(0, at));
    assert.ok(steps < 60);
  }
  assert.equal(rich.nextStop('東京都は大きい', 0, 1), 1);
});

test('Sunucuya giden geçmiş kısa kalır ve kullanıcının sorusuyla başlar', () => {
  const turns = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: (i % 2 ? 'yanıt ' : 'soru ') + i + ' ' + 'ş'.repeat(i % 2 ? 3_000 : 20) }));
  const kept = recentTurns(turns);
  assert.ok(kept.length <= 10 && kept.length >= 4);
  assert.equal(kept[0].role, 'user');
  assert.ok(kept.at(-1).text.startsWith('yanıt 39'));
  assert.ok(Buffer.byteLength(JSON.stringify(kept)) < 8_000);
  assert.deepEqual(recentTurns([]), []);
});

test('Kullanıcının konumu ve ondan hesaplanan mesafe istekte yer almaz', () => {
  const here = { key: 'konum', name: 'Konumum', point: { latitude: 38.61234, longitude: 27.86219 }, plate: 45, province: 'Manisa', kind: 'adres' };
  const reading = readTrip(startingRequest('İzmir', { latitude: 38.42, longitude: 27.14 }), "Şirince'ye nasıl gidilir", { here });
  assert.equal(reading.req.from.key, 'konum');
  const facts = [{ spot: reading.req.city, about: '', text: 'x' }, { spot: here, about: 'burası', text: 'Manisa bilgisi' }];
  const body = JSON.stringify(chatPayload(reading, { kind: 'route', km: 143.7, minutes: 127, roads: true }, facts, "Şirince'ye nasıl gidilir", []));
  for (const secret of ['38.61', '27.86', 'Konumum', 'Manisa', '143', '127', 'burası']) assert.ok(!body.includes(secret), secret);
  assert.ok(body.includes('Şirince'));
});

test('Sohbet geçmişi: en çok 30, hesap başına ayrı; veri setindeki yer kimliğiyle saklanır', async () => {
  const { days, request, bases } = await plan("Şirince'de 1 gün gezi planı");
  const message = (id, role, text, more) => ({ id, at: 1, role, text, ...more });
  for (let i = 0; i < 33; i += 1) await store.saveConversation('a', { id: 's' + i, at: 1_000 + i, messages: [message('q', 'user', 'Soru ' + i), message('y', 'assistant', '### Başlık\n**Efes** ' + i)] });
  await store.saveConversation('a', { id: 'yer', at: 5_000, place: { id: 'p1', name: 'Efes' }, messages: [message('q', 'user', '', { voice: { ms: 1, wave: '1', uri: 'file:///x.m4a' } })] });
  const list = await store.readConversations('a');
  assert.equal(list.length, 30);
  assert.deepEqual([list[0].placeName, list[1].title, list[1].last], ['Efes', 'Soru 32', 'Başlık Efes 32']);
  assert.deepEqual(await store.readConversations('b'), []);
  assert.equal([...disk.keys()].filter((key) => key.startsWith('roamly.tool.ai.chat.a.')).length, 30);
  assert.equal((await store.lastConversation('a')).id, 's32');
  assert.equal((await store.lastConversation('a', 'p1')).messages[0].voice.uri, undefined);
  const saved = store.packConversation({ id: 'x', at: 1, messages: [message('y', 'assistant', 'plan', { result: { kind: 'plan', days, bases }, request, spots: [{ ...request.city, row: 3, name: 'Yok Böyle Yer' }] })] });
  assert.ok(saved.length < 12_000, saved.length);
  const back = store.unpackConversation(saved).messages[0];
  assert.deepEqual(back.result.days[0].stops.map((stop) => stop.place.name), days[0].stops.map((stop) => stop.place.name));
  assert.equal(back.spots[0].row, undefined);
  await store.clearConversations('a');
  assert.equal([...disk.keys()].filter((key) => key.startsWith('roamly.tool.ai.')).length, 0);
});

test('Sorulan tür veri setinden örneklenir', () => {
  const { themedPlaces } = src('services/travelFacts.ts');
  const spot = (query) => find(query)[0]?.spot;
  assert.match(themedPlaces("Muğla'nın en güzel plajları", spot("Muğla'nın en güzel plajları")), /^Best-known beaches in the area: .*İztuzu/);
  assert.match(themedPlaces('en etkileyici antik kentler hangisi'), /Efes.*Hierapolis/);
  assert.equal(themedPlaces('orada ne yenir', spot("Kaş'ta")), '');
});

test('Arapça, Korece ve Japonca soruda da plan, yol ve gün anlaşılır', () => {
  const kind = (query) => { const { req, calculate } = read(query); return [calculate ? req.kind : 'sohbet', req.days]; };
  assert.deepEqual(kind('خطط لرحلة 3 أيام في İzmir'), ['plan', 3]);
  assert.deepEqual(kind('برنامج يومين في İzmir'), ['plan', 2]);
  assert.equal(kind('كيف أصل إلى İzmir')[0], 'route');
  assert.equal(kind('هل توجد معالم في İzmir')[0], 'sohbet');
  assert.deepEqual(kind('İzmir 3일 일정'), ['plan', 3]);
  assert.equal(kind('İzmir 旅程')[0], 'plan');
});

test('Yol üstü durakları yolun gerçekten yanındadır, sırayla ve aralıklıdır', () => {
  const { stopsOnRoute } = src('services/routeStops.ts');
  // İzmir → Kaş yolunun kaba çizgisi (Aydın, Muğla, Köyceğiz, Fethiye).
  const line = [[38.42, 27.14], [37.85, 27.84], [37.6, 27.99], [37.2, 28.36], [36.97, 28.69], [36.8, 28.8], [36.65, 29.13], [36.35, 29.32], [36.2, 29.64]].map(([latitude, longitude]) => ({ latitude, longitude }));
  const started = performance.now();
  const stops = stopsOnRoute(line, 400_000);
  if (show) console.log(Math.round(performance.now() - started) + ' ms', stops.map((stop) => stop.place.name + ' ' + Math.round(stop.along / 1000) + ' km, sapma ' + Math.round(stop.off)));
  assert.ok(stops.length >= 2 && stops.length <= 4);
  for (const [index, stop] of stops.entries()) {
    assert.ok(stop.off <= 3_500 && stop.along > 20_000 && stop.along < 380_000);
    if (index) assert.ok(stop.along - stops[index - 1].along >= 15_000);
  }
  assert.ok(!stopsOnRoute(line, 400_000, new Set([stops[0].place.id])).some((stop) => stop.place.id === stops[0].place.id));
  assert.deepEqual(stopsOnRoute(line.slice(0, 1), 400_000), []);
  assert.deepEqual(stopsOnRoute(line, 12_000), []);
});

test('Duraklar konumdan başlayan yolda sunucuya gitmez, söylenen yerden başlayan yolda gider', () => {
  const stops = [{ place: { id: 'x', name: 'Aphrodisias', category: 'Tarih', region: 'Aydın', coordinateLabel: '37.7083, 28.7239', typeLabel: 'Antik kent' }, along: 90_000, off: 400 }];
  const result = { kind: 'route', km: 200, minutes: 150, roads: true, stops };
  const start = startingRequest('İzmir', { latitude: 38.42, longitude: 27.14 });
  const here = { key: 'konum', name: 'Konumum', point: { latitude: 38.61234, longitude: 27.86219 }, plate: 45, province: 'Manisa', kind: 'adres' };
  const mine = readTrip(start, "Kaş'a nasıl gidilir", { here });
  assert.ok(!JSON.stringify(chatPayload(mine, result, [], 'x', [])).includes('Aphrodisias'));
  const said = readTrip(start, "İzmir'den Kaş'a giderken nerede durayım?", { here });
  assert.deepEqual([said.calculate, said.req.kind, said.req.from.name, said.req.city.name], [true, 'route', 'İzmir', 'Kaş']);
  assert.match(JSON.stringify(chatPayload(said, result, [], 'x', [])), /Aphrodisias \(Antik kent, .*km 90\)/);
});

test('Tempo: çocukla ve yormadan az, dolu dolu çok durak; mevsim her soruda gider', () => {
  const { seasonLine } = src('services/travelFacts.ts');
  const start = startingRequest('İzmir', { latitude: 38.42, longitude: 27.14 });
  assert.equal(readTrip(start, 'Çocukla İzmir’de 2 günlük plan yap').req.count, 3);
  assert.equal(readTrip(start, 'Dolu dolu 2 günlük Bursa planı yap').req.count, 6);
  assert.equal(readTrip(start, 'Bursa’da 2 günlük plan yap').req.count, 4);
  assert.match(seasonLine(new Date(2026, 11, 30)), /December \(winter\)/);
  assert.match(seasonLine(new Date(2026, 6, 1)), /July \(summer\)/);
  assert.match(JSON.stringify(chatPayload(readTrip(start, "Kaş'ta ne yapılır"), undefined, [], 'x', [])), /\((?:winter|spring|summer|autumn)\)/);
});

test('Hazır sorular her dilde doğru anlaşılır: yol sorusu güzergâh, hafta sonu öneri', () => {
  const start = startingRequest('İzmir', { latitude: 38.42, longitude: 27.14 });
  const here = { key: 'konum', name: 'Konumum', point: { latitude: 38.61234, longitude: 27.86219 }, plate: 45, province: 'Manisa', kind: 'adres' };
  for (const language of ['tr', 'en', 'de', 'fr', 'es', 'it', 'ru', 'az', 'ja', 'zh', 'ko', 'ar']) {
    const words = language === 'tr' ? {} : JSON.parse(readFileSync(new URL('../src/i18n/locales/' + language + '.json', import.meta.url), 'utf8'));
    const ask = (key) => readTrip(start, language === 'tr' ? key : words[key], { here });
    const road = ask('İzmir’den Kaş’a giderken nerede durayım?');
    assert.deepEqual([language, road.calculate, road.req.kind, road.req.from.name, road.req.city.name], [language, true, 'route', 'İzmir', 'Kaş']);
    assert.equal(ask('Bu hafta sonu nereye gideyim?').calculate, false, language);
  }
});

test('Süre ve tempo değişikliği konuşulan şehirleri korur', () => {
  const trip = read('İzmir ve Manisa için 3 günlük gezi planı yap').req;
  assert.equal(trip.tour?.length, 2);
  const short = read('Günde sadece üç saatim var', trip, 'plan');
  assert.equal(short.calculate, true);
  assert.equal(short.req.hours, 3);
  assert.deepEqual(short.req.tour, trip.tour);
  const fewer = read('daha az durak olsun', short.req, 'plan');
  assert.equal(fewer.req.count, trip.count - 1);
  assert.equal(fewer.req.hours, 3);
  assert.equal(read('I only have two hours', trip, 'plan').req.hours, 2);
  assert.equal(read('Müze 3 saat açık mı?', trip, 'plan').req.hours, undefined);
  assert.equal(read('2 saat sonra hava nasıl?', trip, 'plan').calculate, false);
});
test('Devam sorusunda araç değişirken başlangıç ve hedef aynı kalır', () => {
  const first = read('İzmir’den Manisa’ya nasıl gidilir?').req;
  const next = read('Peki yürüyerek?', first, 'route');
  assert.equal(next.calculate, true);
  assert.equal(next.req.mode, 'Yaya');
  assert.equal(next.req.from.key, first.from.key);
  assert.equal(next.req.city.key, first.city.key);
});

test('Saat bütçesi gerçek geziye uygulanır, gün sorusu planı kısaltmaz', async () => {
  const { request, days } = await plan('İzmir için 3 günlük, günde 3 saatlik plan yap');
  assert.equal(request.hours, 3);
  assert.equal(days.length, 3);
  assert.ok(days.every((day) => day.totalMin <= 180));
  const follow = read('2. gün nerede yemek yiyelim?', request, 'plan');
  assert.equal(follow.calculate, false);
  assert.equal(follow.req.days, 3);
});
