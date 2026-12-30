// node scripts/test-trip-tools.mjs
// "Ortada buluşalım", "Kaç saatlik yol?" ve yıl özeti: gerçek ad dizini, gerçek veri seti ve gerçek Rust çekirdeğiyle.
// Ağ yok: rota sunucusunun süre tablosu kuş uçuşundan üretilir (72 km/sa, ×1,25).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { nodeCore as core } from './lib/orvian-core-node.mjs';

process.env.TZ = 'Europe/Istanbul';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const inert = new Proxy(function () {}, { get: (_, key) => key === '__esModule' ? false : key === Symbol.toPrimitive ? () => '' : inert, apply: () => inert, construct: () => inert });
const original = Module._load;
Module._load = function load(request, parent, main) {
  if (request === 'expo') return { requireOptionalNativeModule: () => core };
  if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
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
const { canMeet, findMeetingPlaces } = src('services/meetUp.ts');
const { getPlaceCoordinates } = src('data/places.ts');
const { heritageSiteOf } = src('data/heritageZones.ts');
const { reachCells, reachRings, reachThemes, REACH_LIMITS, scanReach } = src('services/reach.ts');
const { buildYearRecap, hasRecap, recapYears, roadComparison } = src('services/yearRecap.ts');
const { catalogPlace, catalogRow, catalogTop } = src('data/turkeyPlaces.ts');
const { distanceMeters } = src('services/mapGeometry.ts');
const signal = new AbortController().signal;
await names.prepareNames(signal);
const spot = (query) => names.searchSpots(query, 1)[0];

/** Rota sunucusunun yerine: istek adresini saklar, OSRM biçiminde cevap verir. `snap`: hedefin yola uzaklığı. */
const asked = [];
let snap = () => 5;
let broken = false;
globalThis.fetch = async (url) => {
  asked.push(String(url));
  if (broken) throw new TypeError('ağ yok');
  const [, coords, query] = /driving\/([^?]+)\?(.*)$/.exec(url);
  const points = coords.split(';').map((item) => item.split(',').map(Number)).map(([longitude, latitude]) => ({ latitude, longitude }));
  const params = new URLSearchParams(query);
  const list = (key) => params.get(key)?.split(';').map(Number) ?? points.map((_, index) => index);
  const from = list('sources');
  const to = list('destinations');
  const meters = from.map((a) => to.map((b) => distanceMeters(points[a], points[b]) * 1.25));
  return new Response(JSON.stringify({ code: 'Ok', distances: meters, durations: meters.map((row) => row.map((value) => value / 20)), destinations: to.map((index) => ({ distance: snap(points[index]) })) }));
};
const calls = async (run) => { const before = asked.length; const value = await run(); return { value, count: asked.length - before }; };

test('Buluşma noktası iki şehrin gerçekten ortasında', async () => {
  for (const pair of [['İstanbul', 'Ankara'], ['Trabzon', 'Samsun'], ['Van', 'Erzurum'], ['Edirne', 'Antalya']]) {
    const people = pair.map(spot);
    const { value, count } = await calls(() => findMeetingPlaces(people, signal));
    assert.equal(count, 1, 'tek istek');
    assert.equal(value.roads, true);
    assert.ok(value.options.length >= 2 && value.options.length <= 4, pair + ': ' + value.options.length);
    assert.equal(value.options[0].badge, 'best');
    assert.equal(new Set(value.options.map((item) => item.spot.key)).size, value.options.length);
    const straight = distanceMeters(people[0].point, people[1].point) * 1.25 / 20;
    for (const option of value.options) {
      assert.equal(option.legs.length, 2);
      assert.equal(option.longest, Math.max(...option.legs.map((leg) => leg.seconds)));
      assert.ok(option.longest < straight * .85, pair + ' ' + option.spot.name + ': kimse karşı şehre kadar gitmez');
      assert.ok(option === value.options[0] || option.gap <= Math.max(20 * 60, option.longest * .5) + 1, pair + ' ' + option.spot.name + ' ortada değil');
    }
  }
});

test('Aynı şehirdekilere semt, beş kişiye de tek istekle öneri', async () => {
  const city = await findMeetingPlaces(['Kadıköy', 'Beşiktaş', 'Bakırköy'].map(spot), signal);
  assert.ok(city.options.length >= 2);
  for (const option of city.options) { assert.equal(option.spot.plate, 34); assert.ok(option.longest < 40 * 60); }
  const { value, count } = await calls(() => findMeetingPlaces(['İstanbul', 'İzmir', 'Ankara', 'Bursa', 'Eskişehir'].map(spot), signal));
  assert.equal(count, 1);
  assert.ok(value.options.length >= 2 && value.options.every((option) => option.legs.length === 5));
});

test('İstekte yalnız noktalar var; aynı yer, iptal ve ağ kesintisi', async () => {
  assert.ok(asked.every((url) => url.startsWith('https://routing.openstreetmap.de/') && !/stanbul|Ankara|name/i.test(decodeURIComponent(url))));
  assert.equal(canMeet([spot('İzmir'), spot('İzmir')]), false);
  assert.equal(canMeet([spot('İzmir')]), false);
  assert.deepEqual(await findMeetingPlaces([spot('İzmir'), spot('İzmir')], signal), { options: [], roads: true });
  await assert.rejects(findMeetingPlaces([spot('İzmir'), spot('Manisa')], AbortSignal.abort()));
  broken = true;
  const offline = await findMeetingPlaces([spot('İzmir'), spot('Ankara')], signal);
  const scan = await scanReach(spot('Manisa').point, signal);
  broken = false;
  assert.equal(offline.roads, false);
  assert.ok(offline.options.length > 1, 'internetsizken tahminle öneri');
  assert.equal(scan.roads, false);
  assert.ok(reachRings(scan, 60, 'all', new Set()).some((ring) => ring.items.length));
});

test('Süre ve tema değişince yeni istek gitmez; sonuçlar süreye ve temaya uyar', async () => {
  const start = spot('Manisa').point;
  const { value: scan, count } = await calls(() => scanReach(start, signal));
  assert.equal(count, 1);
  const { count: later } = await calls(async () => {
    for (const minutes of REACH_LIMITS) for (const theme of reachThemes) {
      const rings = reachRings(scan, minutes, theme, new Set());
      const items = rings.flatMap((ring) => ring.items);
      assert.equal(new Set(items.map((item) => item.key)).size, items.length, 'yinelenen yer');
      assert.equal(rings[0].from, 0);
      assert.equal(rings.at(-1).to, minutes);
      for (const ring of rings) for (const item of ring.items) {
        assert.ok(item.seconds <= ring.to * 60 && item.seconds > ring.from * 60 - 1, item.name);
        if (theme !== 'all' && theme !== 'coast') assert.equal(item.theme, theme, item.name);
        assert.ok(item.name.length >= 3 && item.area && item.type, item.name);
        assert.ok(!/tren [iİ]stasyonu/i.test(item.name), item.name);
      }
    }
  });
  assert.equal(later, 0);
  const all = reachRings(scan, 120, 'all', new Set()).flatMap((ring) => ring.items);
  assert.ok(all.length >= 12);
  assert.ok(all.some((item) => item.name === 'Efes') && all.some((item) => item.name === 'Sardes'), all.map((item) => item.name).join());
  const hidden = all.find((item) => item.row !== undefined);
  const again = reachRings(scan, 120, 'all', new Set([catalogPlace(hidden.row).id])).flatMap((ring) => ring.items);
  assert.ok(!again.some((item) => item.key === hidden.key), 'gidilen yer önerilmez');
});

test('Köprüsü olmayan ada önerilmez; adaylar tek isteğe sığar ve çabuk seçilir', async () => {
  const start = spot('Erdek').point;
  const island = reachCells(start).filter((cell) => cell.island).map((cell) => cell.point);
  assert.ok(island.length > 0);
  snap = (point) => island.some((item) => distanceMeters(item, point) < 60) ? 1_500 : 5;
  const scan = await scanReach(start, signal);
  snap = () => 5;
  assert.ok(scan.cells.every((cell) => !cell.island));
  for (const city of ['İstanbul', 'Ankara', 'İzmir', 'Van', 'Antalya', 'Sinop']) {
    const at = performance.now();
    const cells = reachCells(spot(city).point);
    assert.ok(cells.length > 40 && cells.length <= 260, city + ' ' + cells.length);
    assert.ok(performance.now() - at < 400, city + ' ' + (performance.now() - at).toFixed(0) + ' ms');
  }
});

const day = (text) => Date.parse(text + 'T12:00:00+03:00');
const top = catalogTop({ plates: [35], minLinks: 5 }, 4).map(catalogPlace);
const byId = new Map([...top, ...catalogTop({ plates: [50], minLinks: 5 }, 3).map(catalogPlace)].map((place) => [place.id, place]));
const ids = [...byId.keys()];
const base = { visitedPlaceIds: ids, visits: {}, placeById: (id) => byId.get(id), travelPoints: [], drives: [], trips: [], posts: [] };

test('Yıl özeti: tarihsiz işaret ilk yıla yazılır, aya dağıtılmaz', () => {
  const now = day('2027-01-05');
  const source = { ...base, visits: { [ids[0]]: day('2026-12-22'), [ids[1]]: day('2027-01-03') } };
  const recap = buildYearRecap(2026, source, now);
  assert.equal(recap.placeCount, ids.length - 1);
  assert.deepEqual(recap.provinces, ['İzmir', 'Nevşehir']);
  assert.equal(recap.months.reduce((sum, value) => sum + value, 0), 1);
  assert.equal(recap.busiest, 11);
  assert.equal(recap.first, undefined, 'tek tarihli yer "ilk" sayılmaz');
  assert.equal(recap.last.place.id, ids[0]);
  assert.equal(buildYearRecap(2027, source, now).placeCount, 1);
  assert.deepEqual(recapYears(source, now), [2027, 2026]);
});

test('Yıl özeti: yol, gezi, fotoğraf, Zaman Çizelgesi ve boş yıl', () => {
  const now = day('2026-12-27');
  const drive = (to, at, km, hours) => ({ id: to, to, mode: 'Araç', startedAt: day(at), endedAt: day(at) + hours * 3_600_000, meters: km * 1000 });
  const source = { ...base, visitedPlaceIds: [], drives: [drive('Efes', '2026-07-03', 95, 1.5), drive('Kaş', '2026-07-20', 420, 6), drive('Eski', '2025-05-01', 900, 9)],
    trips: [{ startDate: '2026-07-20', days: [{ placeIds: [] }, { placeIds: [] }] }, { startDate: '2026-12-30', days: [{ placeIds: [] }] }, { startDate: '2027-02-01', days: [] }],
    posts: [{ photoUri: 'file:///a.jpg', createdAt: day('2026-08-01') }, { photoUri: undefined, createdAt: day('2026-08-02') }],
    travelPoints: [{ latitude: 41.0, longitude: 39.72, at: '2026-03-04T10:00:00Z' }, { latitude: 41.0, longitude: 39.72, at: '2026-03-04T12:00:00Z' }, { latitude: 37.0, longitude: 35.3 }] };
  const recap = buildYearRecap(2026, source, now);
  assert.equal(recap.road.meters, 515_000);
  assert.equal(recap.road.drives, 2);
  assert.equal(recap.road.longest.to, 'Kaş');
  assert.equal(recap.busiest, 6);
  assert.equal(recap.trips, 1, 'başlamamış gezi sayılmaz');
  assert.equal(recap.tripDays, 2);
  assert.deepEqual(recap.photos, ['file:///a.jpg']);
  assert.deepEqual(recap.provinces, ['Trabzon'], 'tarihsiz konum noktası sayılmaz');
  assert.equal(recap.months[2], .5, 'aynı günün noktaları tek hareket');
  assert.deepEqual(recapYears(source, now), [2026, 2025]);
  assert.equal(hasRecap(recap), true);
  assert.equal(hasRecap(buildYearRecap(2024, source, now)), false);
  assert.equal(recap.persona, undefined, 'yer yokken kişilik yok');
  const home = buildYearRecap(2026, { ...source, visitedPlaceIds: [], drives: [], trips: [], posts: [], travelPoints: [{ latitude: 38.62, longitude: 27.43, at: '2026-05-01T10:00:00Z' }] }, now);
  assert.deepEqual(home.provinces, ['Manisa']);
  assert.equal(hasRecap(home), false, 'yalnız evindeyse özet yok');
});

test('Kaç saatlik yol: aynı yerin iki adı tek yerdir, gidilince listeden çıkar', () => {
  const start = { latitude: 38.62, longitude: 27.43 };
  const cells = reachCells(start).map((cell) => ({ ...cell, seconds: cell.crow / 62 * 3600, meters: cell.crow * 1_200 }));
  const items = (hidden = []) => reachRings({ start, cells, roads: true }, 60, 'history', new Set(hidden)).flatMap((ring) => ring.items);
  const sardes = items().filter((item) => /^Sard[ei]s$/.test(item.name));
  assert.equal(sardes.length, 1);
  assert.equal(catalogPlace(sardes[0].row).name, 'Sardis', 'fotoğraf ve kart katalogdaki kayıttan gelir');
  assert.equal(items([catalogPlace(sardes[0].row).id]).some((item) => /^Sard[ei]s$/.test(item.name)), false);
  const bazaar = cells.flatMap((cell) => cell.items).find((item) => item.spot?.name === 'Kemeraltı');
  assert.equal(catalogPlace(bazaar.twin).name, 'Kemeraltı', 'çarşı, adını taşıyan camiyle bir sayılmaz');
});

test('Yıl özeti: kişilik ve yol karşılaştırması', () => {
  const museums = catalogTop({ plates: [6, 34, 35], minLinks: 1 }, 1500).filter((index) => /müze/i.test(catalogPlace(index)?.typeLabel ?? '') && !catalogRow(index).modern).slice(0, 5).map(catalogPlace);
  const all = new Map(museums.map((place) => [place.id, place]));
  const recap = buildYearRecap(2026, { ...base, visitedPlaceIds: [...all.keys()], placeById: (id) => all.get(id) }, day('2026-12-27'));
  assert.deepEqual(recap.persona, { kind: 'museum', count: 5 });
  assert.equal(recap.busiest, undefined);
  assert.equal(roadComparison(20_000), undefined);
  assert.deepEqual(roadComparison(126_600), { kind: 'marathon', times: 3 });
  assert.deepEqual(roadComparison(1_350_000), { kind: 'ankara', times: 3 });
});

test('Yıl özeti: aynı Dünya Mirası alanı bir kez sayılır, 22 alanın hepsi tanınır', () => {
  const rows = catalogTop({ minLinks: 0 }, 20_000).map(catalogPlace).filter(Boolean);
  const named = (name) => rows.find((place) => place.name === name) ?? assert.fail(name);
  const count = (...names) => {
    const all = new Map(names.map(named).map((place) => [place.id, place]));
    return buildYearRecap(2026, { ...base, visitedPlaceIds: [...all.keys()], placeById: (id) => all.get(id) }, day('2026-12-27')).unesco;
  };
  assert.equal(count('Ayasofya', 'Topkapı Sarayı', 'Süleymaniye Camii'), 1);
  assert.equal(count('Efes', 'Celsus Kütüphanesi', 'Göbeklitepe', 'Pergamon', 'Sardis'), 4);
  assert.equal(count('Anıtkabir', 'Yivli Minare', 'Dolmabahçe Sarayı'), 0);
  const sites = new Set(rows.flatMap((place) => heritageSiteOf(place, getPlaceCoordinates(place)) ?? []));
  assert.equal(sites.size, 22, [...sites].join(', '));
});

// Durak seçici: adres aramasının sonucu durağa dönüşür (yanıtlar 28 Aralık 2026'daki gerçek kayıtlardan kısaltıldı).
test('Durak arama: yurt dışındaki yer ve Türkiye’deki lokanta durağa dönüşür', async () => {
  const { searchAddresses } = src('services/geocoding.ts');
  const { stopFromLocation, sameStop } = src('services/stopSearch.ts');
  const feature = (coordinates, properties) => ({ geometry: { coordinates }, properties });
  const museum = feature([23.7284706, 37.9685331], { name: 'Akropolismuseum', osm_key: 'tourism', osm_value: 'museum', type: 'house', street: 'Διονυσίου Αρεοπαγίτου',
    city: 'Athen', state: 'Attika', country: 'Griechenland', countrycode: 'GR', osm_type: 'W', osm_id: 983921252 });
  const kebab = feature([27.4296, 38.6141], { name: 'Güney Kebap', osm_key: 'amenity', osm_value: 'restaurant', type: 'house', street: 'Hakkı İplikçi Caddesi',
    district: 'Peker', city: 'Manisa', county: 'Şehzadeler', state: 'Manisa', country: 'Türkiye', countrycode: 'TR', osm_type: 'N', osm_id: 1 });
  const network = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(String(url)); return { ok: true, json: async () => ({ features: [museum, kebab] }) }; };
  try {
    const [abroad] = await searchAddresses('Akropolis', { latitude: 37.98, longitude: 23.73 }, undefined, 'de');
    assert.match(asked[0], /lang=de/);
    assert.doesNotMatch(asked[0], /bbox/);
    assert.equal(abroad.subtitle, 'Müze · Athen · Yunanistan');
    const stop = stopFromLocation(abroad);
    assert.deepEqual(getPlaceCoordinates(stop), { latitude: 37.968533, longitude: 23.728471 });
    assert.equal(stop.typeLabel, 'Müze');
    assert.equal(stop.district, 'Athen · Yunanistan');
    assert.equal(stop.region, 'Yunanistan');
    assert.equal(stop.sourceUrl, 'https://www.openstreetmap.org/way/983921252');

    // İşletmeler yakından uzağa; müze yerinde kalır, lokantanın bahçesi ayrı satır olmaz.
    const far = feature([28.9, 41], { ...kebab.properties, name: 'Uzak Kebap', osm_id: 2 });
    const garden = feature([27.4297, 38.6142], { ...kebab.properties, name: 'Güney Kebap Açık Oturma Alanı', osm_value: 'outdoor_seating', osm_id: 3 });
    const steady = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ features: [far, { ...museum, geometry: { coordinates: [27.5, 38.7] } }, garden, kebab] }) });
    const mixed = await searchAddresses('Kebap', { latitude: 38.62, longitude: 27.43 });
    assert.deepEqual(mixed.map((item) => item.name), ['Güney Kebap', 'Akropolismuseum', 'Uzak Kebap']);
    globalThis.fetch = steady;

    // Türkiye gezisinde yurt dışı sonuç elenir.
    const home = await searchAddresses('Güney Kebap', { latitude: 38.62, longitude: 27.43 });
    assert.match(asked[1], /bbox=/);
    assert.deepEqual(home.map((item) => item.name), ['Güney Kebap']);
    const food = stopFromLocation(home[0]);
    assert.equal(food.category, 'Lezzet');
    assert.equal(food.region, 'Manisa');
    assert.equal(sameStop(food, { ...food, id: 'x', name: 'GÜNEY KEBAP' }), true);
    assert.equal(sameStop(food, { ...food, id: 'y', coordinateLabel: '38.5000° N · 27.4296° E' }), false);
  } finally { globalThis.fetch = network; }
});

test('Ülke adı bütün dillerde var, başka metne dokunmaz', () => {
  const names = JSON.parse(readFileSync(path.join(root, 'src/i18n/countries.json'), 'utf8'));
  const { countries } = JSON.parse(readFileSync(path.join(root, 'src/data/geonames-index.json'), 'utf8'));
  assert.deepEqual(Object.keys(names).sort(), countries.map((row) => row[1]).sort());
  assert.ok(Object.values(names).every((row) => row.length === 11 && row.every(Boolean)));
  assert.equal(names.Yunanistan[1], 'Griechenland');
});
