// Run with node scripts/test-map-catalog.mjs. No device, credentials or network.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { packCatalog, readCatalog } from './place-catalog.mjs';
import { lowerTr, upperTr } from '../src/data/turkishCase.ts';
import { runCatalogSlices } from '../src/data/catalogSlices.ts';

const source = readFileSync(new URL('../src/data/turkeyPlaces.json', import.meta.url), 'utf8');
const packed = JSON.parse(source);
const catalog = readCatalog(source);

test('catalog roundtrip preserves attribution, districts and the row order used by Rust', () => {
  assert.deepEqual(packCatalog(catalog), packed);
  assert.equal(catalog.rows.length, packed.count);
  assert.ok(packed.blocks.length > 1 && packed.blocks.every((block) => JSON.parse(block).length <= 192));
  assert.throws(() => readCatalog(JSON.stringify({ ...packed, blocks: packed.blocks.slice(1) })));
});

test('Turkish catalog case conversions preserve dotted and dotless i', () => {
  for (const name of ['İZMİR', 'IĞDIR', 'I\u0307stanbul', 'Müze', 'Şişli', 'İznik', ...catalog.districts]) {
    assert.equal(lowerTr(name), name.toLocaleLowerCase('tr-TR'));
    assert.equal(upperTr(name), name.toLocaleUpperCase('tr-TR'));
  }
});

// Replace only native ordering and network-dependent modules. Force a yield
// after every step, including while another query reuses the native buffer.
function fixture() {
  let now = 0;
  const scratch = new Uint32Array(120);
  const core = {
    datasetOrder(rows, area) {
      // Her blok tam bir kez işlenmiş olmalı: listelenen sayı kadar satır.
      assert.equal(rows.length, exports.offlineDatasetSize());
      for (let i = 0; i < scratch.length; i++) scratch[i] = area.latitude === 38 ? i : 500 + i;
      return scratch;
    },
  };
  const sliced = (step, signal) => runCatalogSlices(() => {
    const more = step();
    // Inject the budget boundary using a deterministic clock in the fixture.
    now += 5;
    return more;
  }, signal);
  const modules = {
    './catalogSlices': { runCatalogSlices: sliced }, './turkeyPlaces.json': packed, './turkishCase': { lowerTr },
    './provinces': { provinces: [] }, '../core': core, '../services/coordinateRefine': { isModernCity: () => false },
    '../services/wikidataPlaces': {
      types: Object.fromEntries(packed.types.map((type) => [type, { label: 'Müze' }])),
      toPlace: ({ qid }) => ({ id: 'wd-' + qid }),
    },
  };
  const code = readFileSync(new URL('../src/data/turkeyPlaces.ts', import.meta.url), 'utf8');
  const exports = {};
  const compiled = ts.transpile(code, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
  new Function('exports', 'require', compiled)(exports, (id) => modules[id]);
  return { ...exports, clock: () => now };
}

test('cancelled imports resume once and concurrent map queries keep independent order', async (t) => {
  const places = fixture();
  t.mock.method(performance, 'now', places.clock);
  const a = { latitude: 38, longitude: 27, latitudeDelta: 1, longitudeDelta: 1 };
  const b = { ...a, latitude: 39 };
  const abort = new AbortController();
  const pending = places.offlinePlacesForMap(a, 'Manisa', abort.signal);
  abort.abort();
  assert.deepEqual(await pending, []);
  // Gidilecek nokta olmayan birkaç kayıt (notDestinations) sayılmaz ama kimliğiyle bulunur.
  const hidden = packed.count - places.offlineDatasetSize();
  assert.ok(hidden > 0 && hidden < 60, 'ayıklanan kayıt ' + hidden);
  const expected = places.offlinePlacesIn(a, 'Manisa', 70);
  assert.equal(expected.length, 70);
  const signal = new AbortController().signal;
  const [first, second] = await Promise.all([
    places.offlinePlacesForMap(a, 'Manisa', signal, 70),
    places.offlinePlacesForMap(b, 'İzmir', signal, 90),
  ]);
  assert.deepEqual(first, expected);
  assert.deepEqual(second, places.offlinePlacesIn(b, 'İzmir', 90));
  assert.notEqual(first[0].id, second[0].id);
  assert.deepEqual(await places.offlinePlacesForMap({ ...a, latitude: 61 }, 'Uzak', signal), []);
});
