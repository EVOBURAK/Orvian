// Arkadaşların ziyaretleri ve il kapışması (30 Aralık 2026) için denetim. Yalnız bellekte SQLite, sahte hesaplar. Node 24+.
// Çalıştır: node server/api/visits.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
globalThis.caches ??= { default: { match: async () => undefined, put: async () => undefined } };
const { default: worker } = await import('./worker.js');

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))] : v; return this; },
    first: async () => stmt.get(...args), all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => Promise.all(items.map((item) => /^\s*(SELECT|WITH)/i.test(item.query) ? item.all() : item.run())) };

const hash = (s) => createHash('sha256').update(s).digest('hex');
const tokens = { ayse: 'a'.repeat(40), mert: 'b'.repeat(40), can: 'c'.repeat(40) };
for (const [name, token] of Object.entries(tokens)) {
  sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(token), name, name[0].toUpperCase() + name.slice(1), name, 1);
}
const env = { DB, SALT: 'deneme' };
const call = async (path, { method = 'GET', body, as = 'ayse' } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + tokens[as], 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' } }), env, { waitUntil: () => undefined });
  return { status: response.status, data: await response.json().catch(() => ({})) };
};

const friends = (x, y, status = 'accepted') => { const [a, b] = [x, y].sort(); sql.prepare('INSERT OR REPLACE INTO friendships (a,b,status,requested_by,created_at) VALUES (?,?,?,?,1)').run(a, b, status, x); };
const put = (as, plates, places, extra = {}) => call('/v1/visits', { as, method: 'PUT', body: { plates, places, ...extra } });
const get = (as, known = '') => call('/v1/visits?known=' + known, { as });

// 1) Paylaşmayan hiçbir şey görmez, yalnız kaç arkadaşının paylaştığını bilir.
friends('ayse', 'mert');
assert.deepEqual((await get('ayse')).data, { mine: false, sharing: 0, stamp: '' });
// Açma isteği olmayan güncelleme paylaşımı başlatmaz.
assert.deepEqual((await put('mert', [45], [])).data, { mine: false });
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM visit_shares').get().n, 0);
assert.deepEqual((await put('mert', [45, 35, 35, 99, 0, 'x', 6.5], [['wd-Q12', 202611], ['wd-Q12', 202610], ['osm-node-5', 0]], { start: true })).data, { mine: true });
const closed = await get('ayse');
assert.deepEqual(closed.data, { mine: false, sharing: 1, stamp: '' });

// 2) Karşılıklı: ikisi de açınca birbirini görür; iller temizlenmiş gelir.
await put('ayse', [45], [], { start: true });
const seen = await get('ayse');
assert.deepEqual(seen.data.friends, [{ id: 'mert', plates: [35, 45], places: [['wd-Q12', 202611], ['osm-node-5', 0]] }]);
assert.deepEqual((await get('mert')).data.friends.map((row) => row.id), ['ayse']);

// 3) Damga aynıysa liste yeniden gelmez; değişince gelir.
assert.equal((await get('ayse', seen.data.stamp)).data.friends, undefined);
await new Promise((done) => setTimeout(done, 5));
await put('mert', [35, 45, 6], [['wd-Q12', 202611]]);
assert.deepEqual((await get('ayse', seen.data.stamp)).data.friends[0].plates, [6, 35, 45]);

// 4) Arkadaş olmayan ve isteği bekleyen göremez.
await put('can', [34], [], { start: true });
friends('can', 'ayse', 'pending');
assert.deepEqual((await get('can')).data.friends, []);
assert.deepEqual((await get('ayse')).data.friends.map((row) => row.id), ['mert']);

// 5) Kişiye özel yerler ve uydurma aylar saklanmaz: ev, raptiye, Google yeri, gelecekteki ay.
await put('mert', [], [['g-ChIJ', 202611], ['discovery-lx3f9-a1', 202611], ['post-1733', 202611], ['coordinate-38.6, 27.4', 202611], ['wd-Q7', 209901], ['wd-Q8', 202613],
  ['unesco-356:2', 202501], ['gn-311046', 202501], ['tr-uzungol', 202501], ['sumela', 202501], ["wd-Q1'; DROP TABLE users", 202501], [5, 5], null]);
assert.deepEqual((await get('ayse')).data.friends[0].places, [['wd-Q7', 0], ['wd-Q8', 0], ['unesco-356:2', 202501], ['gn-311046', 202501], ['tr-uzungol', 202501], ['sumela', 202501]]);
assert.equal((await call('/v1/visits', { as: 'mert', method: 'PUT', body: { plates: 'x' } })).status, 400);
await put('mert', [], Array.from({ length: 1500 }, (_, index) => ['wd-Q' + (index + 1), 202501]));
assert.equal((await get('ayse')).data.friends[0].places.length, 800);

// 6) Engelleme ve askı: hemen kaybolur.
sql.prepare("INSERT INTO suspended_accounts (member,reason,created_at) VALUES ('mert','deneme',1)").run();
assert.deepEqual((await get('ayse')).data.friends, []);
sql.prepare("DELETE FROM suspended_accounts").run();
await call('/v1/blocks/mert', { as: 'ayse', method: 'POST' });
assert.deepEqual((await get('ayse')).data.friends, []);

// 7) Kapatınca satır silinir; gecikmiş güncelleme yeniden açmaz. Hesap silinince de kalmaz.
friends('ayse', 'mert');
assert.deepEqual((await call('/v1/visits', { as: 'mert', method: 'DELETE' })).data, { mine: false });
assert.deepEqual((await put('mert', [1], [])).data, { mine: false });
assert.deepEqual((await get('ayse')).data.friends, []);
await call('/v1/me', { as: 'can', method: 'DELETE' });
assert.deepEqual(sql.prepare('SELECT member FROM visit_shares').all().map((row) => row.member), ['ayse']);

// 8) Oturumsuz istek kabul edilmez.
assert.equal((await worker.fetch(new Request('https://local/v1/visits'), env, { waitUntil: () => undefined })).status, 401);
console.log('Ziyaret paylaşımı: 8 bölüm tamam');
