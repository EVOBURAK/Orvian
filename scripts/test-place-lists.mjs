// node scripts/test-place-lists.mjs · Yer listeleri: yabancı adlı eski kayıt yok, seçilen şehirde ünlüler önde, ikizler tek.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { nodeCore } from './lib/orvian-core-node.mjs';

const require = createRequire(import.meta.url);
const original = Module._load;
Module._load = function (id, ...args) {
  if (id === 'expo') return { requireOptionalNativeModule: () => nodeCore };
  if (id === 'react-native') return { Platform: { OS: 'ios' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } };
  if (id.startsWith('@react-native-async-storage')) return { getItem: async () => null, getAllKeys: async () => [], multiGet: async () => [] };
  if (id.startsWith('expo-') || id.startsWith('@react-native')) return {};
  return original.call(this, id, ...args);
};
for (const ext of ['.ts', '.tsx']) Module._extensions[ext] = (mod, file) => mod._compile(ts.transpile(readFileSync(file, 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
// Metro gibi: aynı adlı .ts, .json'dan önce gelir (turkeyPlaces.ts / turkeyPlaces.json).
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
for (const ext of ['.png', '.jpg', '.webp']) Module._extensions[ext] = (mod) => { mod.exports = 1; };

const { places, getPlacesForRegion, getPlaceCoordinates } = require('../src/data/places.ts');
const { catalogPlace, catalogTop, offlinePlacesIn, offlinePlaceById, reconcileLivePlaces } = require('../src/data/turkeyPlaces.ts');
const { retiredPlaceById } = require('../src/data/retiredPlaces.ts');
const { distinctPlaces, famousFirst, inProvince, placesNear } = require('../src/services/placeScope.ts');
const { cityHighlights } = require('../src/services/cityHighlights.ts');
const { planDay } = require('../src/services/dayPlanner.ts');
const { collapseTwins, isPaperCity, isPlainName } = require('../src/services/coordinateRefine.ts');
const { findProvince, provinces } = require('../src/data/provinces.ts');
const { distanceMeters } = require('../src/services/mapGeometry.ts');
const none = new Set();

/** Keşfet'in "Yerleri keşfet" sayfasındaki sıra (DiscoverScreen: başlangıç kataloğu + 20 km tarama + ilin bilinenleri). */
async function cityList(name) {
  const city = findProvince(name);
  const unique = new Map(getPlacesForRegion(city.name, [], city.point).map((place) => [place.id, place]));
  for (const place of offlinePlacesIn({ ...city.point, latitudeDelta: 0.36, longitudeDelta: 0.45 }, city.name, 900)) unique.set(place.id, place);
  for (const place of await cityHighlights(city.name, city.point, new AbortController().signal)) unique.set(place.id, place);
  const rows = inProvince([...unique.values()], city.plate).map((place) => ({ place, distance: distanceMeters(city.point, getPlaceCoordinates(place)) }));
  return famousFirst(distinctPlaces(rows, none, none));
}

test('Seçilen şehirde listenin başında o ilin ünlü yerleri var', async () => {
  const expected = {
    // 30 Aralık: ölçü Vikipedi dil sayısı değil, gerçekte kaç kişinin gittiği (data/popularity).
    İstanbul: ['Kapalıçarşı', 'Mısır Çarşısı', 'Ayasofya', 'İstiklal Caddesi', 'Taksim Meydanı', 'Topkapı Sarayı', 'Sultanahmet Camii', 'Yerebatan Sarnıcı'],
    Ankara: ['Anıtkabir', 'Hacı Bayram Camii', 'Anadolu Medeniyetleri Müzesi', 'Ankara Kalesi'],
    İzmir: ['Kemeraltı', 'Efes', 'Kordon', 'Alaçatı', 'Şirince', 'Meryem Ana Evi'],
    Antalya: ['Konyaaltı Plajı', 'Kaleiçi', 'Kleopatra Plajı', 'Düden Şelalesi', 'Alanya Kalesi'],
    Muğla: ['Ölüdeniz', 'Bodrum Kalesi', 'Datça'],
    Nevşehir: ['Göreme', 'Uçhisar Kalesi', 'Kaymaklı Yeraltı Şehri'],
    Trabzon: ['Uzungöl', 'Sümela Manastırı'],
    Bursa: [], Mardin: [], Gaziantep: [], Rize: [], Kars: [], Van: [], Eskişehir: [], Bolu: [], Aydın: [], Balıkesir: [],
    Şanlıurfa: ['Göbeklitepe'],
    Denizli: ['Pamukkale', 'Hierapolis'],
    Konya: ['Çatalhöyük', 'Mevlana Müzesi'],
    Edirne: ['Selimiye Camii'],
    Çanakkale: ['Troya'],
  };
  for (const [city, names] of Object.entries(expected)) {
    const top = (await cityList(city)).slice(0, 14).map(({ place }) => place.name);
    if (process.argv.includes('--list')) console.log(city + ': ' + top.join(' · '));
    for (const name of names) assert.ok(top.includes(name), city + ': ' + name + ' ilk 14 içinde yok → ' + top.join(', '));
  }
});

test('Şehrin kendisi ("İstanbul") gezilecek yer gibi listelenmez, aynı yer iki kez gelmez', async () => {
  assert.equal(offlinePlaceById('wd-Q406'), undefined);
  for (const { name } of provinces) {
    const list = (await cityList(name)).slice(0, 20);
    assert.ok(!list.some(({ place }) => place.name === name), name + ' listede kendi adıyla var');
    // Aynı adlı iki yer ancak gerçekten ayrı yerlerse kalır (Eskişehir ve Sivrihisar'daki Surp Yerrortutyun).
    for (const [index, { place }] of list.entries()) {
      const twin = list.slice(index + 1).find((other) => other.place.name === place.name
        && distanceMeters(getPlaceCoordinates(other.place), getPlaceCoordinates(place)) < 3_000);
      assert.ok(!twin, name + ': ' + place.name + ' iki kez');
    }
  }
});

test('Gidilemeyen kayıtlar (şehrin eski adı, yasak ada, su altındaki höyük) listelenmez, kaydedilmişse kaybolmaz', async () => {
  const gone = { Konstantinopolis: 'wd-Q16869', Kalkedon: 'wd-Q337381', İmralı: 'wd-Q343902', Malkara: 'wd-Q937499', Samosata: 'wd-Q1026347', 'Nevali Çori': 'wd-Q1151606' };
  const hidden = new Set(Object.values(gone));
  for (const { name } of provinces) for (const { place } of await cityList(name)) assert.ok(!hidden.has(place.id), name + ' listesinde ' + place.name);
  for (const [name, id] of Object.entries(gone)) assert.equal(offlinePlaceById(id)?.name, name);
  // Canlı taramadan gelen kayıt da ayıklanır; kalanı gömülü verideki sınıfı ve doğrulanmış konumu alır (Keşfet ile Harita aynı).
  const known = offlinePlaceById('wd-Q18986');
  const live = { ...known, lesserKnown: true, category: 'Doğa', coordinateLabel: '39.12000, 27.18000' };
  const [merged, ...rest] = reconcileLivePlaces([live, { ...live, id: 'wd-Q16869', name: 'Konstantinopolis' }]);
  assert.equal(rest.length, 0);
  assert.deepEqual([merged.category, merged.coordinateLabel, merged.lesserKnown], [known.category, known.coordinateLabel, known.lesserKnown]);
});

test('Yalnız eski kaynaklardan bilinen antik yerleşim önerilmez, haritada kalır', async () => {
  const henaton = offlinePlaceById('wd-Q65051622');
  assert.ok(isPaperCity(henaton));
  for (const id of ['wd-Q18986', 'wd-Q47611', 'wd-Q232615', 'wd-Q849709']) assert.ok(!isPaperCity(offlinePlaceById(id)), id);
  // Manisa'nın ikinci günü: Agatheira ve Sosandra'nın yeri bile tartışmalı. Adada, Pednelissos, Sura ve Apollonis ise gezilir.
  for (const id of ['wd-Q85740078', 'wd-Q75245340']) assert.ok(isPaperCity(offlinePlaceById(id)), id);
  for (const id of ['wd-Q346649', 'wd-Q948459', 'wd-Q1437057', 'wd-Q619432']) assert.ok(!isPaperCity(offlinePlaceById(id)), id);
  // Satır kuralı (catalogTop) ile yer kuralı aynı kararı verir.
  const all = offlinePlacesIn({ latitude: 39, longitude: 35, latitudeDelta: 14, longitudeDelta: 24 }, 'Türkiye', 20_000);
  const listed = new Set(catalogTop({ minLinks: 0 }, 20_000).map((index) => catalogPlace(index)?.id));
  const clash = all.filter((place) => isPaperCity(place) === listed.has(place.id));
  assert.ok(all.length > 15_000, String(all.length));
  assert.deepEqual(clash.map(({ name }) => name), []);
  const box = { latitude: 41.0086, longitude: 28.9802, latitudeDelta: .84, longitudeDelta: 1.1 };
  const pool = offlinePlacesIn(box, 'İstanbul', 3000);
  assert.ok(pool.some(({ id }) => id === henaton.id), 'haritada kalmalı');
  assert.ok(!(await cityHighlights('İstanbul', box, new AbortController().signal, 900)).some(isPaperCity));
  for (const interest of ['Karışık', 'Tarih']) for (const { stops } of [planDay(box, pool, { hours: 8, mode: 'Araç', interest, maxStops: 12 })]) {
    assert.ok(stops.length >= 6, interest);
    assert.ok(!stops.some(({ place }) => isPaperCity(place) || isPlainName(place)), stops.map(({ place }) => place.name).join(', '));
  }
});

test('Adı bir şey anlatmayan kayıt ("Kalıntı 2") rota önerisi olmaz, adı benzeyen gerçek yer kalır', () => {
  const place = (name, extra) => ({ name, details: {}, ...extra });
  for (const name of ['Kalıntı 2', 'Kalıntılar', 'Eski Kilise', 'Rum Kilisesi', 'Bizans Sarnıcı', 'Galata Sur Kalıntısı 21', '45-180']) assert.ok(isPlainName(place(name)), name);
  for (const name of ['Adana Kalesi', 'Kalecik Kalesi', 'Babadağ 1900', 'Suruç Camii', 'Evliya Kasım Paşa Camii', 'Hanönü Köprüsü']) assert.ok(!isPlainName(place(name)), name);
  assert.ok(!isPlainName(place('Yeni Cami', { details: { sitelinks: 30 } })));
  assert.ok(!isPlainName(place('Rum Kale', { imageUrl: 'https://commons.wikimedia.org/x' })));
});

test('Başlangıç kataloğunda Türkiye için İngilizce, Almanca ya da Rusça adlı kayıt kalmadı', () => {
  const foreign = /\b(of|the|and|Museum|Palace|Mosque|Church|Castle|Theatre|Temple|Fountain|Monastery|Razvaliny|Dam|transmitter|Bridge|Archaeological)\b/i;
  const bad = places.filter((place) => place.country === 'Türkiye' && foreign.test(place.name)).map(({ name }) => name);
  assert.deepEqual(bad, []);
});

test('Eskiden kaydedilmiş kayıt kimliğiyle hâlâ bulunur', () => {
  assert.equal(retiredPlaceById('gn-6947643').name, 'Archäologisches Museum');
  assert.ok(getPlaceCoordinates(retiredPlaceById('gn-6947643')).latitude > 41);
  assert.equal(retiredPlaceById('unesco-356').name, 'İstanbul’un Tarihî Alanları');
  assert.equal(retiredPlaceById('unesco-357:2').id, 'unesco-357:2');
  assert.equal(retiredPlaceById('wd-Q1'), undefined);
  assert.equal(retiredPlaceById('gn-1'), undefined);
  assert.ok(!places.some(({ id }) => id === 'gn-6947643' || id === 'unesco-356'));
});

test('İkizler: seçkinin yazısı ve UNESCO bilgisi kalan kayda geçer, işaretli kayıt gizlenmez, adaş camiler ayrı kalır', () => {
  const gem = places.find(({ id }) => id === 'tr-gobeklitepe');
  const known = offlinePlacesIn({ latitude: 37.2232, longitude: 38.9224, latitudeDelta: .1, longitudeDelta: .1 }, 'Şanlıurfa', 50).find(({ name }) => name === 'Göbeklitepe');
  const rows = [{ place: gem }, { place: known }];
  const merged = distinctPlaces(rows, none, none);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].place.id, known.id);
  assert.equal(merged[0].place.description, gem.description);
  assert.deepEqual(distinctPlaces(rows, new Set([gem.id, known.id]), none), rows);
  assert.equal(distinctPlaces(rows, new Set([gem.id]), none)[0].place.id, gem.id);
  const mosque = (id, point, sitelinks) => ({ place: { id, name: 'Ulu Cami', coordinateLabel: point, details: { sitelinks } } });
  const far = [mosque('wd-Q1', '39.9000, 32.8000', 12), mosque('wd-Q2', '39.9060, 32.8000', 0)];
  assert.deepEqual(distinctPlaces(far, none, none), far);
});

test('Haritada: konumu doğrulanmış yerin canlı OSM kopyası elenir, adaş yer ve işaretli kayıt kalır', () => {
  const sofia = offlinePlaceById('wd-Q12506') ?? offlinePlacesIn({ latitude: 41.0085, longitude: 28.98, latitudeDelta: .02, longitudeDelta: .02 }, 'İstanbul', 200).find(({ id }) => id === 'wd-Q12506');
  assert.match(sofia.verificationLabel, /OpenStreetMap ile doğrulandı/);
  const osm = (id, name, point, wikidata) => ({ id, name, coordinateLabel: point, details: wikidata ? { wikidata } : {} });
  const twin = osm('osm-way-1', 'Hagia Sophia', '41.0085, 28.9799', 'Q12506'), same = osm('osm-way-2', 'Ayasofya', '41.0086, 28.9800'), far = osm('osm-way-3', 'Ayasofya', '41.0130, 28.9800');
  assert.deepEqual(collapseTwins([twin, same, sofia, far]).map(({ id }) => id), [sofia.id, far.id]);
  // OSM'de ikinci kez, başka adla ve kimliksiz çizilmiş yapı: Vikipedi sayfası aynı, 150 m içinde.
  const page = 'https://tr.wikipedia.org/wiki/Ayasofya';
  const drawn = { ...osm('osm-relation-1', 'Ayasofya-i Kebir Câmi-i Şerifi', '41.008463, 28.979852'), sourceUrl: page };
  const museum = { ...osm('osm-node-1', 'Ayasofya Tarih ve Deneyim Müzesi', '41.006455, 28.975367'), sourceUrl: 'https://www.openstreetmap.org/node/1' };
  assert.deepEqual(collapseTwins([drawn, museum, { ...twin, sourceUrl: page }, sofia]).map(({ id }) => id), [museum.id, sofia.id]);
  assert.deepEqual(collapseTwins([drawn, museum, { ...twin, sourceUrl: page }]).map(({ id }) => id), [museum.id, twin.id]);
  assert.deepEqual(collapseTwins([twin, sofia], (id) => id === twin.id).map(({ id }) => id), [twin.id, sofia.id]);
});

test('Kasabaya bitişik ören yerleri gün planına girer, şehrin kendisi olan antik kent girmez', () => {
  const options = { mode: 'Araç', interest: 'Tarih', strictInterest: true, minimumStartMeters: 15, maxStops: 4, hours: 8, flexibleTime: true };
  const plan = (latitude, longitude) => planDay({ latitude, longitude }, offlinePlacesIn({ latitude, longitude, latitudeDelta: .3, longitudeDelta: .4 }, '', 900), options)
    .stops.map(({ place }) => place.name);
  assert.ok(plan(39.1200, 27.1800).includes('Pergamon'), plan(39.1200, 27.1800).join(', '));
  assert.ok(plan(36.2440, 29.9850).includes('Myra'), plan(36.2440, 29.9850).join(', '));
  assert.ok(!plan(41.0100, 28.9750).some((name) => /Konstantinopolis$|Nova Roma/.test(name)));
});

test('Yer ayrıntısındaki yakındakiler açılan yere göre sıralı', () => {
  const pool = offlinePlacesIn({ latitude: 41.02, longitude: 28.98, latitudeDelta: .4, longitudeDelta: .6 }, 'İstanbul', 900);
  const tower = pool.find(({ name }) => name === 'Kız Kulesi');
  const near = placesNear(tower, pool, 6);
  assert.equal(near.length, 6);
  const meters = near.map((place) => distanceMeters(getPlaceCoordinates(tower), getPlaceCoordinates(place)));
  assert.deepEqual(meters, [...meters].sort((a, b) => a - b));
  assert.ok(!near.includes(tower));
});

test('"Az bilinen" ünlü yerleri, il merkezindekileri ve müzeleri göstermez; her ilde yine de vardır', () => {
  const { isLittleKnown } = require('../src/services/littleKnown.ts');
  const all = offlinePlacesIn({ latitude: 39, longitude: 35, latitudeDelta: 14, longitudeDelta: 24 }, 'Türkiye', 20_000);
  const hidden = all.filter(isLittleKnown);
  // Hafsa Sultan Hamamı (Manisa merkez), Orhan Gazi Külliyesi (Bursa merkez).
  for (const id of ['wd-Q131738669', 'wd-Q97205834']) assert.ok(!isLittleKnown(offlinePlaceById(id)), id);
  assert.ok(!hidden.some(({ details }) => (details?.sitelinks ?? 0) >= 5 || details?.unesco));
  assert.ok(!hidden.some(({ typeLabel }) => /müze/i.test(typeLabel ?? '')));
  const cities = new Set(hidden.map(({ region }) => region));
  const empty = provinces.map(({ name }) => name).filter((name) => !cities.has(name));
  assert.deepEqual(empty, []);
  assert.ok(hidden.length > 2000 && hidden.length < all.length * .45, hidden.length + ' / ' + all.length);
});

test('Aramada aynı yer iki kez çıkmaz', () => {
  const { indexPlaces, searchPlaces } = require('../src/services/searchIndex.ts');
  const index = indexPlaces(offlinePlacesIn({ latitude: 39, longitude: 35, latitudeDelta: 14, longitudeDelta: 24 }, 'Türkiye', 20_000));
  for (const query of ['Spil Dağı Milli Parkı', 'Sardes Artemis Tapınağı', 'Uludağ', 'Göreme', 'Köprülü Kanyon', 'Pamukkale', 'Yedigöller', 'Nemrut Dağı']) {
    const rows = searchPlaces(query, index, 'Türkiye', 12, { latitude: 38.62, longitude: 27.43 }, true);
    assert.ok(rows.length, query);
    const seen = new Map();
    for (const place of rows) {
      const other = seen.get(place.name);
      assert.ok(!other || distanceMeters(getPlaceCoordinates(place), getPlaceCoordinates(other)) > 1500, query + ': ' + place.name + ' iki kez');
      seen.set(place.name, place);
    }
  }
  assert.equal(searchPlaces('Spil Dağı Milli Parkı', index, 'Manisa', 12, undefined, true).filter(({ name }) => name === 'Spil Dağı Milli Parkı').length, 1);
});
