// node scripts/test-visit.mjs · Ziyaret kilidi: yer ve il ancak telefon gerçekten oradayken açılır (services/visitCheck).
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
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
for (const ext of ['.png', '.jpg', '.webp']) Module._extensions[ext] = (mod) => { mod.exports = 1; };

const { checkVisit, isVisitFix, visitRadius } = require('../src/services/visitCheck.ts');
const { provincePlateAt } = require('../src/data/provinceLocation.ts');
const { provinces } = require('../src/data/provinces.ts');
const { provinceArt, provinceMapBounds } = require('../src/data/provinceMap.ts');
const { catalogPlace, catalogTop, offlinePlacesIn } = require('../src/data/turkeyPlaces.ts');
const { getPlaceCoordinates } = require('../src/data/places.ts');

const north = (point, meters) => ({ latitude: point.latitude + meters / 111_320, longitude: point.longitude });
offlinePlacesIn({ latitude: 38.4, longitude: 27.1, latitudeDelta: 0.1, longitudeDelta: 0.1 }, 'İzmir', 1); // veri setini yükler
const top = catalogTop({ plates: [35], minLinks: 10 }, 40).map(catalogPlace).filter(Boolean);

test('yerin yanındayken açılır, başka şehirdeyken açılmaz', () => {
  assert.ok(top.length > 5);
  for (const place of top) {
    const point = getPlaceCoordinates(place);
    assert.equal(checkVisit(place, point).ok, true, place.name);
    const away = checkVisit(place, { latitude: 39.93, longitude: 32.86 });
    assert.equal(away.ok, false, place.name);
    assert.equal(away.reason, 'far');
  }
});

test('çevre yerin türüne göre: müzede 500 m, dağda daha geniş', () => {
  const at = (typeLabel, category, name = 'Deneme') => visitRadius({ name, typeLabel, category });
  assert.equal(at('Müze', 'Kültür', 'Adana Müzesi'), 500);
  assert.equal(at('Dağ', 'Doğa'), 8_000);
  assert.equal(at('Antik kent', 'Tarih'), 2_500);
  const museum = { ...top[0], id: 'x', name: 'Deneme', typeLabel: 'Müze', category: 'Kültür', region: 'İzmir', coordinateLabel: '38.42000° K, 27.14000° D' };
  const point = { latitude: 38.42, longitude: 27.14 };
  assert.equal(checkVisit(museum, north(point, 400)).ok, true);
  assert.equal(checkVisit(museum, north(point, 900)).ok, false);
  assert.equal(checkVisit(museum, north(point, 900), true).ok, true, 'navigasyon vardın dediyse otopark payı');
});

test('sahte, eski ve kaba konum sayılmaz', () => {
  assert.deepEqual(checkVisit(top[0], { ...getPlaceCoordinates(top[0]), mocked: true }), { ok: false, reason: 'mocked' });
  const now = { latitude: 38, longitude: 27, at: Date.now() };
  assert.equal(isVisitFix(now), true);
  assert.equal(isVisitFix({ ...now, at: Date.now() - 120_000 }), false);
  assert.equal(isVisitFix({ ...now, accuracy: 900 }), false);
  assert.equal(isVisitFix(null), false);
});

test('81 ilin haritadaki yeri doğru: siluetin ortasındaki dokunuş o ili seçer', () => {
  const y = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  const { west, east, south, north: upper } = provinceMapBounds;
  let hit = 0;
  for (const { plate, name, point } of provinces) {
    const [l, t, w, h] = provinceArt[plate].box;
    assert.equal(provincePlateAt(point), plate, name + ' merkezi');
    const px = (point.longitude - west) / (east - west), py = (y(upper) - y(point.latitude)) / (y(upper) - y(south));
    assert.ok(px >= l - 0.002 && px <= l + w + 0.002 && py >= t - 0.004 && py <= t + h + 0.004, name + ' kutusunun dışında');
    hit += 1;
  }
  assert.equal(hit, 81);
});
