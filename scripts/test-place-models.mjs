// node scripts/test-place-models.mjs · "3D gez" yalnız gerçekten modeli olan yerde çıkar; her modelin önizlemesi, yazarı ve izni var.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { nodeCore } from './lib/orvian-core-node.mjs';

const require = createRequire(import.meta.url);
const original = Module._load;
Module._load = function (id, ...args) {
  if (id === 'expo') return { requireOptionalNativeModule: () => nodeCore };
  if (id === 'react-native') return { Platform: { OS: 'ios' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } };
  if (id.startsWith('expo-') || id.startsWith('@react-native')) return {};
  return original.call(this, id, ...args);
};
for (const ext of ['.ts', '.tsx']) Module._extensions[ext] = (mod, file) => mod._compile(ts.transpile(readFileSync(file, 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
for (const ext of ['.png', '.jpg', '.webp']) Module._extensions[ext] = (mod, file) => { mod.exports = file; };

const { modelPreview, modelProvince, modelSiteOf, modelSites } = require('../src/data/placeModels.ts');
const { offlinePlacesIn, offlinePlaceById } = require('../src/data/turkeyPlaces.ts');
const { getPlaceCoordinates } = require('../src/data/places.ts');
const { distanceMeters } = require('../src/services/mapGeometry.ts');
const uids = [...new Set(modelSites.flatMap((site) => site.models.map((model) => model.uid)))];

test('her modelin önizleme resmi, yazarı ve ticari kullanıma açık izni var', () => {
  assert.equal(uids.length, 55);
  for (const site of modelSites) for (const model of site.models) {
    assert.match(model.uid, /^[0-9a-f]{32}$/);
    assert.ok(existsSync(modelPreview(model.uid)), site.name);
    assert.ok(model.author.trim(), site.name);
    assert.ok(['CC BY', 'CC BY-SA'].includes(model.license), site.name);
  }
});

test('listede her yerin ili yazar', () => {
  const empty = modelSites.filter((site) => !modelProvince(site)).map((site) => site.name);
  assert.deepEqual(empty, []);
  assert.equal(modelProvince(modelSites.find((site) => site.name === 'Tophane Çeşmesi')), 'İstanbul');
  assert.equal(modelProvince(modelSites.find((site) => site.name === 'Yason Kilisesi')), 'Ordu');
});

test('kimliğiyle bağlanan her yer gerçekten o yer', () => {
  for (const site of modelSites) for (const id of site.ids) {
    const place = offlinePlaceById(id);
    if (!place) continue;
    assert.equal(modelSiteOf(place), site, `${id} ${place.name}`);
    const far = distanceMeters(getPlaceCoordinates(place), { latitude: site.at[0], longitude: site.at[1] });
    assert.ok(far <= Math.max(site.reach, 2200), `${place.name}: ${Math.round(far)} m`);
  }
});

test('bütün veri setinde "3D gez" çıkan yerler', () => {
  const found = new Map();
  for (const site of modelSites) for (const place of offlinePlacesIn({ latitude: site.at[0], longitude: site.at[1], latitudeDelta: 0.06, longitudeDelta: 0.08 }, '', 900)) {
    const match = modelSiteOf(place);
    if (match) found.set(place.id, `${place.name} [${place.typeLabel}] → ${match.name}`);
  }
  if (process.argv.includes('--list')) console.log([...found.values()].sort().join('\n'));
  const names = [...found.values()].map((line) => line.split(' [')[0]);
  for (const wrong of ['Ayasofya Medresesi', 'Odunpazarı Modern Müze', 'Ani Katedrali', 'Selçuk Efes Müzesi', 'Sultanahmet Camii']) assert.ok(!names.includes(wrong), wrong);
  assert.ok(found.size >= 45 && found.size <= 75, String(found.size));
});

test('aynı adlı başka yerlerde ve sponsorlu yerde çıkmaz', () => {
  const at = (name, latitude, longitude, more) => ({ id: 'x', name, category: 'Tarihî', coordinateLabel: `${latitude}, ${longitude}`, ...more });
  assert.equal(modelSiteOf(at('Selimiye Camii', 37.8708, 32.5047)), undefined); // Konya
  assert.equal(modelSiteOf(at('Ayasofya', 41.0031, 39.6957)), undefined); // Trabzon
  assert.equal(modelSiteOf(at('Saat Kulesi', 41.0086, 28.98)), undefined);
  assert.equal(modelSiteOf(at('Galata Kulesi', 41.0256, 28.9742, { sponsored: true })), undefined);
  assert.equal(modelSiteOf(at('Galata Kulesi', 41.0256, 28.9742))?.name, 'Galata Kulesi');
});
