// Harita motoru yaması (src/components/map/mapEnginePatch.ts) özgün MapLibre koduyla aynı kararı veriyor mu, ne kadar hızlı?
// Kullanım: node --experimental-strip-types scripts/test-map-engine.mjs
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { nodeCore } from './lib/orvian-core-node.mjs';
import { maplibreScript } from '../src/vendor/maplibre.ts';
import { patchMapEngine } from '../src/components/map/mapEnginePatch.ts';

// 1) Harita sayfasının betikleri ayrıştırılıyor mu? (27 Aralık 2026: tek bir yinelenen `const` bütün sayfayı durdurdu, harita bomboş
// kaldı. TypeScript bunu göremez, çünkü sayfa bir metin.)
const load = Module._load;
Module._load = (request, parent, main) => request === 'expo' ? { requireOptionalNativeModule: () => nodeCore }
  : /\.(png|webp|jpg)$/.test(request) ? 1 : /^(expo-|react-native|@react-native)/.test(request) || request === 'react' ? {} : load(request, parent, main);
for (const ext of ['.ts', '.tsx']) Module._extensions[ext] = (module, file) => module._compile(ts.transpile(readFileSync(file, 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
const { html } = createRequire(import.meta.url)('../src/components/map/veyoraMapHtml.ts').veyoraMapSource({ latitude: 39, longitude: 35, latitudeDelta: 8, longitudeDelta: 12 });
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
if (scripts.length < 3) { console.error('Harita sayfasında betik eksik: ' + scripts.length); process.exit(1); }
// Tırnak içindekiler (stilin __TR_*__ metinleri) sayfada, çalışırken doldurulur. Dolmamış yer tutucu ayrıştırmadan geçer ama sayfa açılınca durur (30 Aralık 2026: __CARS__ kalıpta yoktu, harita bomboş).
const unfilled = [...new Set(scripts.join('\n').match(/(?<!["\w])__[A-Z][A-Z_]*__(?!\w)/g) ?? [])];
if (unfilled.length) { console.error('Harita sayfasında dolmamış yer tutucu: ' + unfilled.join(', ')); process.exit(1); }
scripts.forEach((code, index) => { try { new vm.Script(code); } catch (error) { console.error('Harita sayfası betiği ' + (index + 1) + ' bozuk: ' + error.message); process.exit(1); } });
console.log(scripts.length + ' harita betiği sağlam');

// 2) Motor yaması
const patched = patchMapEngine(maplibreScript);
if (patched === maplibreScript) { console.error('Yama uygulanamadı: MapLibre kaynağı değişmiş, mapEnginePatch.ts yenilenmeli'); process.exit(1); }
const border = JSON.parse(readFileSync(new URL('../src/data/turkeyBorder.json', import.meta.url), 'utf8')).simple.map((ring) => [ring]);

/** Kaynaktan yalnız `within` bölümünü alıp çalıştırır. */
function engine(source) {
  const from = source.indexOf('const Bn=8192;'), start = source.indexOf('class Jn{'), end = source.indexOf('let Qn=class', start);
  const Within = new Function('Rt', 'je', source.slice(from, end) + ';return Jn;')({}, (value) => typeof value === 'object');
  const layer = new Within(null, { type: 'MultiPolygon', coordinates: border });
  return (tile, x, y) => layer.evaluate({ geometry: () => [[{ x, y }]], canonicalID: () => tile, geometryType: () => 'Point' });
}
const original = engine(maplibreScript), fast = engine(patched);

let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const tileOf = (longitude, latitude, z) => {
  const k = 2 ** z, sin = Math.sin(latitude * Math.PI / 180);
  return { z, x: Math.floor((longitude + 180) / 360 * k), y: Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * k) };
};
const corners = border.flat(2);
let checked = 0, inside = 0, different = 0, originalMs = 0, fastMs = 0;
for (const z of [1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
  for (let i = 0; i < 14; i += 1) {
    // Yarısı sınırın üstünde (kıyı, adalar, kara sınırı), yarısı rastgele yerde.
    const [longitude, latitude] = i % 2 ? corners[Math.floor(random() * corners.length)] : [24.5 + random() * 21, 34.5 + random() * 9];
    const tile = tileOf(longitude, latitude, z);
    const points = Array.from({ length: 24 }, (_, k) => k < 20 ? [random() * 8192, random() * 8192] : [(random() * 5 - 2) * 8192, (random() * 5 - 2) * 8192])
      .map(([x, y]) => [Math.round(x), Math.round(y)]);
    let at = performance.now();
    const expected = points.map(([x, y]) => original(tile, x, y));
    originalMs += performance.now() - at;
    at = performance.now();
    const got = points.map(([x, y]) => fast(tile, x, y));
    fastMs += performance.now() - at;
    for (let k = 0; k < points.length; k += 1) { checked += 1; if (expected[k]) inside += 1; if (expected[k] !== got[k]) different += 1; }
  }
}
console.log(`${checked} yazı (${inside} Türkiye içinde), farklı karar: ${different} · özgün ${originalMs.toFixed(0)} ms, yamalı ${fastMs.toFixed(0)} ms (${(originalMs / fastMs).toFixed(0)} kat)`);
process.exit(different ? 1 : 0);
