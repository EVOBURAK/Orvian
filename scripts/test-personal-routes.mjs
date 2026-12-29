// node scripts/test-personal-routes.mjs [--show]
// Kişisel rotalar gerçek veri setiyle (16 bin yer) ve gerçek Rust çekirdeğiyle, farklı gezginlerle denenir. Ağ yok.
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

// Uygulama kaynağını olduğu gibi yükle; yalnız telefona özgü paketler taklit.
const inert = new Proxy(function () {}, { get: (_, key) => key === '__esModule' ? false : key === Symbol.toPrimitive ? () => '' : inert, apply: () => inert, construct: () => inert });
const stubs = {
  expo: { requireOptionalNativeModule: () => core },
  'react-native': { I18nManager: { isRTL: false }, Platform: { OS: 'ios', select: (value) => value.ios }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, InteractionManager: { runAfterInteractions: (run) => run() } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, getAllKeys: async () => [], multiGet: async () => [] } },
};
const original = Module._load;
Module._load = function load(request, parent, main) {
  if (stubs[request]) return stubs[request];
  if (/^(expo-|@expo|react-native|@react-native|@react-navigation)/.test(request) || request === 'react') return inert;
  return original.call(this, request, parent, main);
};
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (module, file) => module._compile(ts.transpile(readFileSync(file, 'utf8'),
    { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
}
for (const ext of ['.webp', '.png', '.jpg']) Module._extensions[ext] = (module) => { module.exports = 1; };

const src = (name) => require(path.join(root, 'src', name));
const { buildTaste, buildPersonalRoutes, routeThemeOf, FAR_REACH } = src('services/personalRoutes.ts');
const { emptyTravelMemory, normalizeTravelMemory, rememberRoute } = src('services/travelMemory.ts');
const { offlinePlacesIn } = src('data/turkeyPlaces.ts');
const { getPlaceCoordinates } = src('data/places.ts');
const { distanceMeters } = src('services/mapGeometry.ts');
const { isPaperCity, isPlainName } = src('services/coordinateRefine.ts');
const { provinceNamesAt } = src('data/provinceLocation.ts');

const NOW = Date.parse('2026-12-20T09:00:00+03:00');
const DAY = 86_400_000;
const at = (latitude, longitude, reach = 60 * FAR_REACH) => {
  const box = (km) => ({ latitude, longitude, latitudeDelta: km * 2 / 111, longitudeDelta: km * 2 / (111 * Math.cos(latitude * Math.PI / 180)) });
  return { start: { latitude, longitude }, pool: [...offlinePlacesIn(box(reach), '', 1100), ...offlinePlacesIn(box(20), '', 500)] };
};
function traveler(where, given = {}) {
  const visited = given.visited ?? [];
  const signals = {
    visited, saved: [], planned: [], trips: [], interests: [], memory: emptyTravelMemory, travelPoints: [], drives: [], now: NOW,
    visitedIds: visited.map((place) => place.id), provinces: new Set(visited.map((place) => place.region)), ...given,
  };
  const taste = buildTaste(signals);
  const began = performance.now();
  const routes = buildPersonalRoutes({ ...where, startProvince: provinceNamesAt([where.start], '')[0], signals, taste });
  return { signals, taste, routes, ms: performance.now() - began };
}
function print(title, { taste, routes, ms }) {
  if (!show) return;
  console.log('\n■ ' + title + ' · ' + ms.toFixed(0) + ' ms · ' + taste.favorites.map((theme) => theme + ' ' + taste.weights[theme].toFixed(2)).join(', ') + ' · saklı ' + taste.hidden.toFixed(2));
  for (const route of routes) {
    console.log('  [' + route.kind + '/' + route.theme + '] ' + route.reason.text.replace(/\{(\w+)\}/g, (_, key) => route.reason.vars[key]) + '  ≈' + route.km.toFixed(0) + ' km, ' + (route.minutes / 60).toFixed(1) + ' sa');
    console.log('     ' + route.stops.map(({ place }) => place.name + ' (' + place.typeLabel + ', ' + place.region + ')').join(' → '));
  }
}
function sane({ routes, signals }, reach = 60) {
  const all = routes.flatMap((route) => route.stops.map(({ place }) => place.id));
  assert.equal(new Set(all).size, all.length, 'bir yer iki rotada');
  assert.equal(new Set(routes.map((route) => route.id)).size, routes.length);
  const visited = signals.visited.map(getPlaceCoordinates);
  for (const route of routes) {
    assert.ok(route.stops.length >= 2 && route.stops.length <= 5);
    assert.ok(route.minutes <= 480, 'bir güne sığmıyor');
    assert.ok(route.km <= reach * 4, 'çok uzun: ' + route.km);
    for (const { place, point } of route.stops) {
      assert.ok(!isPaperCity(place) && !isPlainName(place), place.name + ' durak değil');
      assert.ok(!signals.visitedIds.includes(place.id), 'gidilen yer önerildi: ' + place.name);
      assert.ok(!visited.some((other) => distanceMeters(other, point) < 90), 'gidilen yerin kopyası: ' + place.name);
      assert.notEqual(routeThemeOf(place), undefined);
      assert.ok(place.typeLabel !== 'Ada' || signals.saved.includes(place), 'adaya araçla rota: ' + place.name);
    }
  }
}
const pick = (where, theme, count, test = () => true) => where.pool.filter((place) => routeThemeOf(place) === theme && test(place))
  .sort((a, b) => (b.details?.sitelinks ?? 0) - (a.details?.sitelinks ?? 0)).filter((place, index, list) => list.indexOf(place) === index).slice(0, count);

const manisa = at(38.62, 27.43);
const mugla = at(37.21, 28.36);

test('Manisa, antik kent sever: rotanın nedeni gezdiği yerler, gezdikleri geri gelmez', () => {
  const visited = pick(manisa, 'ancient', 4);
  const memory = { ...emptyTravelMemory, visits: Object.fromEntries(visited.map((place, index) => [place.id, NOW - index * 20 * DAY])) };
  const result = traveler(manisa, { visited, memory });
  print('Manisa, antik kent', result);
  sane(result);
  assert.equal(result.taste.favorites[0], 'ancient');
  const route = result.routes.find((item) => item.kind === 'taste' && item.theme === 'ancient');
  assert.ok(route, 'sevdiği temadan rota yok');
  assert.ok(visited.some((place) => place.name === route.reason.vars.a));
  assert.ok(route.stops.filter(({ place }) => routeThemeOf(place) === 'ancient').length >= 2);
  // İzmir ve Manisa gezilmiş: menzildeki yeni il önerilir, durakları gerçekten o ildedir.
  const fresh = result.routes.find((item) => item.kind === 'newProvince');
  assert.ok(fresh && !visited.some((place) => place.region === fresh.reason.vars.il), 'yeni il rotası yok ya da gezilmiş il');
  assert.ok(fresh.stops.filter(({ place }) => place.region === fresh.reason.vars.il).length >= 2, 'yeni il rotası o ilde değil');
});

test('Aynı şehirde iki farklı gezgin farklı rotalar görür', () => {
  const history = traveler(mugla, { visited: pick(mugla, 'ancient', 5) });
  const nature = traveler(mugla, { visited: [...pick(mugla, 'water', 4), ...pick(mugla, 'nature', 3)], interests: ['hiking'] });
  print('Muğla, tarih', history); print('Muğla, doğa', nature);
  sane(history); sane(nature);
  // 'change' rotası bilerek öbür zevke uzanır ("Hep doğa olmasın, bu kez antik kentler"), 'newProvince' zevke değil görülmemiş
  // ile bakar (ikisi de Burdur'a gitmemiş: Kibyra); kişiye özel olanlar karşılaştırılır.
  const own = (result) => result.routes.filter((route) => route.kind !== 'change' && route.kind !== 'newProvince').flatMap((route) => route.stops.map(({ place }) => place.id));
  const ids = new Set(own(history));
  const second = own(nature);
  assert.ok(second.length >= 2 && second.filter((id) => ids.has(id)).length / second.length < 0.25, 'rotalar neredeyse aynı');
  assert.ok(['nature', 'water'].includes(nature.taste.favorites[0]));
});

test('Yeni kullanıcıya kişisel diye satılmaz; yalnız ilgi seçtiyse ilgi yazar', () => {
  const fresh = traveler(manisa);
  print('Manisa, yeni kullanıcı', fresh);
  sane(fresh);
  assert.equal(fresh.taste.cold, true);
  assert.ok(fresh.routes.length >= 3 && fresh.routes.every((route) => route.kind === 'starter'));
  const coast = traveler(mugla, { interests: ['coast'] });
  print('Muğla, sahil ilgisi', coast);
  sane(coast);
  assert.ok(coast.routes.some((route) => route.theme === 'coast' && route.reason.text.startsWith('İlgi')));
});

test('Kaydettiği yer ilk rotada', () => {
  const saved = pick(manisa, 'castle', 2);
  const result = traveler(manisa, { saved });
  print('Manisa, 2 kale kaydetti', result);
  sane(result);
  assert.equal(result.routes[0].kind, 'wishlist');
  assert.ok(result.routes[0].stops.some(({ place }) => saved.includes(place)));
});

test('"Bana göre değil" hatırlanır: duraklar gelmez, tema geriler', () => {
  const visited = pick(manisa, 'ancient', 4);
  const before = traveler(manisa, { visited });
  const route = before.routes.find((item) => item.theme === 'ancient');
  const entry = { at: NOW, themes: ['ancient'], placeIds: route.stops.map(({ place }) => place.id) };
  const after = traveler(manisa, { visited, memory: { ...emptyTravelMemory, hidden: rememberRoute([], entry) } });
  sane(after);
  assert.ok(after.taste.weights.ancient < before.taste.weights.ancient);
  assert.ok(!after.routes.some((item) => item.stops.some(({ place }) => entry.placeIds.includes(place.id))));
});

test('Yeni ziyaret eskisinden ağır basar; saklı köşe sever tanınır', () => {
  const ancient = pick(manisa, 'ancient', 3);
  const castle = pick(manisa, 'castle', 3);
  const visits = Object.fromEntries([...ancient.map((place) => [place.id, NOW - 900 * DAY]), ...castle.map((place) => [place.id, NOW - 3 * DAY])]);
  const { taste } = traveler(manisa, { visited: [...ancient, ...castle], memory: { ...emptyTravelMemory, visits } });
  assert.ok(taste.weights.castle > taste.weights.ancient);
  const hidden = traveler(manisa, { visited: manisa.pool.filter((place) => place.lesserKnown).slice(0, 6) });
  assert.ok(hidden.taste.hidden > 0.9);
  sane(hidden);
});

test('Zaman Çizelgesi: geçtiği yer önerilmez; yürüyen gezgine yürüyüş rotası', () => {
  const base = traveler(manisa);
  const points = base.routes.flatMap((route) => route.stops.map(({ point }) => point));
  const result = traveler(manisa, { travelPoints: points });
  sane(result);
  for (const { stops } of result.routes) for (const { point } of stops) assert.ok(points.every((other) => distanceMeters(other, point) >= 180));
  const istanbul = at(41.0082, 28.9784, 5);
  const walker = traveler(istanbul, { visited: pick(istanbul, 'museum', 3), drives: Array.from({ length: 5 }, () => ({ mode: 'Yaya', meters: 2500 })) });
  print('İstanbul, yürüyen müze sever', walker);
  assert.equal(walker.taste.walking, true);
  sane(walker, 5);
  assert.ok(walker.routes.every((route) => route.km < 16));
});

test('Her gün değişir, gün içinde sabit; bozuk kayıt çökertmez', () => {
  const visited = pick(manisa, 'ancient', 3);
  const ids = (now) => traveler(manisa, { visited, now }).routes.map((route) => route.id).join();
  assert.equal(ids(NOW), ids(NOW + 3_600_000));
  assert.ok(new Set(Array.from({ length: 7 }, (_, index) => ids(NOW + index * DAY))).size >= 3);
  assert.deepEqual(normalizeTravelMemory({ visits: { a: 'x', b: 5 }, opened: [null, { at: 1, themes: ['yok', 'coast'], placeIds: [1, 'p'] }], hidden: 'x' }),
    { visits: { b: 5 }, opened: [{ at: 1, themes: ['coast'], placeIds: ['p'] }], hidden: [] });
});

test('81 ile yakın tarama: her il merkezinde sağlam sonuç ve makul süre', () => {
  const { provinces } = src('data/provinces.ts');
  let slow = 0; let few = 0;
  for (const province of provinces) {
    const where = at(province.point.latitude, province.point.longitude);
    const result = traveler(where, { visited: pick(where, 'castle', 2), interests: ['history', 'nature'] });
    sane(result);
    slow = Math.max(slow, result.ms);
    if (result.routes.length < 3) { few += 1; if (show) console.log('  az rota:', province.name, result.routes.length); }
  }
  if (show) console.log('en yavaş il', slow.toFixed(0), 'ms');
  assert.ok(few <= 4, few + ' ilde 3 rotadan az');
  assert.ok(slow < 250, 'yavaş: ' + slow);
});

test('81 ilin kapakları çevrimdışı açılıyor ve tüm fotoğrafların kaynak bilgisi var', () => {
  const { routePhotos } = src('data/routePhotos.ts');
  const { provinces } = src('data/provinces.ts');
  const { routeCovers } = src('services/routeCovers.ts');
  for (const {plate, name} of provinces) {
    const place = {id: 'uncatalogued-' + plate, name: 'Yerel durak', region: name};
    const [cover] = routeCovers([{cover: place, highlights: [place], stops: [{place}]}]);
    const gallery = routePhotos[plate];
    assert.ok(gallery?.length, name);
    assert.ok(gallery.includes(cover.photo), name);
    assert.equal(cover.city, name);
    for (const photo of gallery) {
      assert.ok(photo.source && photo.author && photo.license && photo.subject, name);
      assert.match(photo.attributionUrl, /^https:\/\/commons\.wikimedia\.org\//);
      assert.match(photo.licenseUrl, /^https:\/\//);
    }
  }
});

test('Önce gerçek durak seçilir, aynı ildeki yedek kapaklar o fotoğrafı tekrarlamaz', () => {
  const { routeCovers } = src('services/routeCovers.ts');
  const place = {id: 'local', name: 'Yerel durak', region: 'İzmir'};
  const route = {cover: place, highlights: [place], stops: [{place}]};
  const tower = {...place, id: 'tower', name: 'İzmir Saat Kulesi'};
  const covers = routeCovers([route, {...route, stops: [...route.stops, {place: tower}]}, route]);
  assert.equal(covers[1].photo.subject, tower.name);
  assert.equal(new Set(covers.map(c => c.photo.attributionUrl)).size, 3);
  const [unknown] = routeCovers([{...route, cover: {...place, region: 'Paris'}}]);
  assert.equal(unknown.photo, undefined);
});

// Asistanın soruyu okuması ve planları: scripts/test-assistant.mjs
test('Asistanın çok günlük planında il dışı veya yinelenen durak yok', () => {
  const { planDays, spotStop } = src('services/travelAssistant.ts');
  const { provinceSpot } = src('services/placeNames.ts');
  const city = provinceSpot(src('data/provinces.ts').findProvince('Manisa'));
  const { days: plans } = planDays({city,days:2,count:4,mode:'Araç',interest:'Karışık'},manisa.pool,new Set());
  assert.equal(plans.length,2);
  const stops=plans.flatMap(day=>day.stops);
  assert.equal(stops.length,8);
  assert.equal(new Set(stops.map(s=>s.place.name)).size,8);
  assert.ok(stops.every(s=>s.place.region===city.name));
  assert.deepEqual(getPlaceCoordinates(spotStop(city).place),city.point);
});

test('Konaklama listesi merkeze göre sıralanır ve diğer şehirleri dışarıda bırakır', () => {
  const { closestHotels } = src('services/travelAssistant.ts');
  const { provinceSpot } = src('services/placeNames.ts');
  const city = provinceSpot(src('data/provinces.ts').findProvince('İzmir'));
  const hotel = (id,name,coordinateLabel) => ({id,name,category:'Konaklama',region:'İzmir',coordinateLabel});
  const hotels = closestHotels(city,[hotel('a','Hotel Panorama','38.446,27.135'),hotel('b','Hotel Merkez','38.421,27.139'),
    hotel('c','Hotel Uzak','38.62,27.43')]);
  assert.deepEqual(hotels.map(h=>h.place.id),['b','a']);
});
