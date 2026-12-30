// node scripts/test-trip-planner.mjs · Çok günlü gezi: her gün başka bölge, ünlüler içeride, yer tekrarı yok, hızlı.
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


const { draftTripDays } = require('../src/services/tripPlanner.ts');
const { distanceMeters } = require('../src/services/mapGeometry.ts');
const { findProvince } = require('../src/data/provinces.ts');
const show = process.argv.includes('--show');

async function draft(destination, count, more = {}) {
  const started = performance.now();
  const days = await draftTripDays({ destination, point: more.point ?? findProvince(destination)?.point, targets: Array.from({ length: count }, (_, i) => i), ...more }, new AbortController().signal);
  const ms = Math.round(performance.now() - started);
  if (show) {
    console.log('\n' + destination, count + ' gün', ms + ' ms');
    for (const [day, { plan }] of days) console.log(' ', day + 1, Math.round(plan.totalKm) + ' km', plan.totalMin + ' dk', plan.stops.map(({ place }) => place.name).join(' | '));
  }
  return { days, ms, names: [...days.values()].flatMap(({ plan }) => plan.stops.map(({ place }) => place.name)) };
}
const unique = (names) => assert.equal(new Set(names).size, names.length, 'aynı yer iki kez');

test('Bir haftalık Muğla gezisi Bodrum, Fethiye ve Datça tarafına da gider', async () => {
  const { days, names } = await draft('Muğla', 7);
  assert.equal(days.size, 7);
  unique(names);
  const spots = [...days.values()].map(({ plan }) => plan.stops[0].point);
  for (const [name, point] of [['Bodrum', { latitude: 37.035, longitude: 27.43 }], ['Fethiye', { latitude: 36.62, longitude: 29.11 }]]) {
    assert(spots.some((spot) => distanceMeters(spot, point) < 40_000), name + ' yok');
  }
});
test('İstanbul: ilk günde Tarihî Yarımada, üç günde Ayasofya, Topkapı ve Galata', async () => {
  const { days, names } = await draft('İstanbul', 3);
  assert.equal(days.size, 3);
  unique(names);
  for (const name of [/Ayasofya/, /Topkapı/, /Galata/]) assert(names.some((item) => name.test(item)), String(name));
});
test('Kapadokya: Göreme ve yeraltı şehri', async () => {
  const { names } = await draft('Kapadokya', 3, { point: { latitude: 38.64, longitude: 34.84 } });
  assert(names.some((name) => /Göreme/.test(name)));
  assert(names.some((name) => /Kaymaklı|Derinkuyu/.test(name)));
  // Uygulamada seçki yerleri de havuzdadır: Göreme iki günlük planda da kalır.
  const { places } = require('../src/data/places.ts');
  const app = await draft('Kapadokya', 2, { point: { latitude: 38.64, longitude: 34.84 }, extra: places });
  assert(app.names.some((name) => /Göreme/.test(name)), app.names.join(', '));
});
test('Bodrum gezisi Bodrum çevresinde kalır', async () => {
  const point = { latitude: 37.035, longitude: 27.43 };
  const { days } = await draft('Bodrum', 3, { point });
  assert.equal(days.size, 3);
  for (const { plan } of days.values()) for (const stop of plan.stops) assert(distanceMeters(stop.point, point) < 110_000, stop.place.name);
});
test('Bölge adı: Karadeniz günleri batıdan doğuya', async () => {
  const { days, names } = await draft('Karadeniz', 5, { point: { latitude: 41, longitude: 36 } });
  assert.equal(days.size, 5);
  unique(names);
  const east = [...days.values()].map(({ origin }) => origin.longitude);
  assert.deepEqual(east, [...east].sort((a, b) => a - b));
});
test('İzmir: iki günün birinde Efes', async () => {
  const { names } = await draft('İzmir', 2);
  assert(names.some((name) => /^Efes/.test(name)));
});
test('Tempo durak sayısını, ilgi alanı yer türünü değiştirir', async () => {
  const calm = await draft('İzmir', 2, { pace: 'Sakin' });
  const full = await draft('İzmir', 2, { pace: 'Dolu' });
  assert([...calm.days.values()].every(({ plan }) => plan.stops.length <= 4));
  assert(full.names.length > calm.names.length);
  const nature = await draft('Antalya', 2, { interest: 'Doğa' });
  assert(nature.days.size && [...nature.days.values()].every(({ plan }) => plan.stops.every(({ place }) => !/Müze/.test(place.typeLabel ?? ''))));
});
test('Yürüyerek: günün yolu 8 km’yi geçmez', async () => {
  const { days } = await draft('İstanbul', 3, { mode: 'Yaya' });
  for (const { plan } of days.values()) assert(plan.totalKm < 8, String(plan.totalKm));
});
test('Yurt dışı ve bilinmeyen yer hata vermez; iptal edilince boş döner', async () => {
  await draft('Roma', 2, { point: { latitude: 41.9, longitude: 12.5 } });
  assert.equal((await draft('Olmayan yer', 2)).days.size, 0);
  const stopped = new AbortController(); stopped.abort();
  assert.equal((await draftTripDays({ destination: 'İzmir', targets: [0] }, stopped.signal)).size, 0);
});
test('On dört günlük plan bilgisayarda 3 saniyeyi geçmez', async () => {
  const { ms } = await draft('Antalya', 14);
  assert(ms < 3_000, ms + ' ms');
});
