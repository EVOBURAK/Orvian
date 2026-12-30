// node --experimental-strip-types scripts/test-widget.mjs · Ana ekran widget'ı: günün satırı, gezi geri sayımı, bağlantılar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { nodeCore } from './lib/orvian-core-node.mjs';

const require = createRequire(import.meta.url);
const original = Module._load;
Module._load = function (id, ...args) {
  if (id === 'expo') return { requireOptionalNativeModule: (name) => name === 'OrvianWidget' ? null : nodeCore };
  if (id === 'react-native') return { Platform: { OS: 'ios' }, I18nManager: { isRTL: false }, Linking: {}, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } };
  if (id.startsWith('@react-native-async-storage')) return { getItem: async () => null, getAllKeys: async () => [], multiGet: async () => [] };
  if (id === './social/api') return { apiBase: 'https://ornek.test' };
  if (id.startsWith('expo-') || id.startsWith('@react-native')) return {};
  return original.call(this, id, ...args);
};
for (const ext of ['.ts', '.tsx']) Module._extensions[ext] = (mod, file) => mod._compile(ts.transpile(readFileSync(file, 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
for (const ext of ['.png', '.jpg', '.webp']) Module._extensions[ext] = (mod) => { mod.exports = 1; };

const { widgetSnapshot } = require('../src/services/homeWidget.ts');
const { openOrvianLink } = require('../src/services/incomingLinks.ts');
const { onOpenAssistant } = require('../src/services/assistantDoor.ts');
const widgetPlaces = require('../src/data/widgetPlaces.json');
const now = new Date(2026, 11, 30, 23, 40);
const trip = (id, startDate, days, extra = {}) => ({ id, title: 'Gezi ' + id, destination: 'Antalya', startDate, days: Array.from({ length: days }, () => ({ placeIds: ['a'], note: '' })), packing: [], notes: '', color: '', createdAt: 0, ...extra });

test('her gün yeni bir yer, tarihler telefonun günüyle', () => {
  const { days, progress } = widgetSnapshot({ trips: [], plates: [35, 6] }, now);
  assert.equal(days.length, 30);
  assert.equal(days[0].date, '2026-12-30');
  assert.equal(days[2].date, '2027-01-01');
  assert.equal(new Set(days.map((day) => day.title)).size, 30);
  assert.ok(days.every((day) => !day.trip && day.region && day.credit));
  assert.deepEqual(progress.plates, [6, 35]);
  assert.equal(progress.label, '2 / 81 il');
});

test('gezi: geri sayım, yolculuk günü ve bitişi önceden yazılır', () => {
  const { days } = widgetSnapshot({ trips: [trip('uzak', '2027-05-01', 3), trip('yakın', '2027-01-02', 2, { destinationPoint: { latitude: 36.8841, longitude: 30.7056 } })], plates: [] }, now);
  assert.deepEqual(days.slice(0, 6).map((day) => day.trip?.when), ['3 gün kaldı', '2 gün kaldı', 'Yarın başlıyor', 'Bugün başlıyor', 'Yolculuktasın · 2. gün', undefined]);
  assert.equal(days[0].trip.cover, 7);
  assert.match(days[0].trip.detail, /2 durak$/);
});

test('bağlantılar uygulamada doğru yeri açar', () => {
  const opened = [];
  const navigation = { navigate: (...args) => opened.push(args) };
  const { days, shortcuts, progress } = widgetSnapshot({ trips: [trip('k_1/2', '2027-01-02', 1)], plates: [] }, now);
  for (const url of [days[0].trip.url, ...shortcuts.filter((item) => item.icon !== 'ask').map((item) => item.url), progress.url]) assert.ok(openOrvianLink(url, navigation, []), url);
  assert.deepEqual(opened, [['Geziler', { openTripId: 'k_1/2' }], ['Harita', { openTool: 'search' }], ['Harita', { openTool: 'route' }], ['Harita', { browseNearby: true }], ['Profil']]);
  // Her günün yeri: ya bilinen yer kartı ya da ilin haritası; hiçbiri adsız raptiyeye düşmez.
  const all = Array.from({ length: 2 }, (_, i) => widgetSnapshot({ trips: [], plates: [] }, new Date(2027, 0, 1 + i * 30)).days).flat();
  for (const day of all) {
    opened.length = 0;
    assert.ok(openOrvianLink(day.url, navigation, []), day.url);
    const [tab, params] = opened[0];
    assert.equal(tab, 'Harita');
    assert.ok(params.focusPlace || params.focusCity, day.title + ' uygulamadaki yeriyle eşleşmedi');
  }
});

test('"Orvian’a sor" uygulama yeni açılırken gelse de kaybolmaz', () => {
  let count = 0;
  assert.ok(openOrvianLink('orvian://sor', { navigate() {} }, []));
  const stop = onOpenAssistant(() => { count += 1; });
  assert.equal(count, 1);
  openOrvianLink('orvian://sor', { navigate() {} }, []);
  assert.equal(count, 2);
  stop();
});

test('kapaklar ve küçük harita tam', () => {
  for (const [plate] of widgetPlaces) {
    const code = String(plate).padStart(2, '0');
    assert.ok(existsSync(`targets/navigation-activity/assets/kapak-${code}.webp`), code);
    assert.ok(existsSync(`assets/places/routes/${code}-1.jpg`), code);
  }
  const ios = readFileSync('targets/navigation-activity/assets/orvian-iller.json', 'utf8');
  assert.equal(ios, readFileSync('modules/orvian-widget/android/src/main/assets/orvian-iller.json', 'utf8'));
  assert.equal(JSON.parse(ios).provinces.length, 81);
  // Anahtarlıkta duran özet küçük kalmalı.
  const heavy = widgetSnapshot({ trips: [trip('a', '2026-12-30', 30)], plates: Array.from({ length: 81 }, (_, i) => i + 1) }, now);
  assert.ok(Buffer.byteLength(JSON.stringify(heavy)) < 24_000);
});
