// Şikâyetler (27 Aralık 2026): özel mesaj, video yorumu ve yapay zekâ yanıtı. Yalnız bellekte SQLite, sahte hesaplar. Node 24+.
// Çalıştır: node server/api/flags.test.mjs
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
const people = ['ayse', 'mert', 'can', 'derya', 'ela'];
const tokens = Object.fromEntries(people.map((name, i) => [name, 'abcde'[i].repeat(40)]));
people.forEach((name) => sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)')
  .run(name, hash(tokens[name]), name, name, name, 1));
const operator = 'f'.repeat(64);
sql.prepare('INSERT INTO console_keys VALUES (?,0)').run(hash(operator));
const env = { DB, SALT: 'deneme' };
const call = async (path, { method = 'GET', body, as = 'ayse', bearer = tokens[as] } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}), 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' } }), env, { waitUntil: () => undefined });
  return { status: response.status, data: await response.json().catch(() => ({})) };
};
const flag = async (as, target, extra = {}) => (await call('/v1/flags', { method: 'POST', as, body: { target, reason: 'Uygunsuz', ...extra } })).status;
const inbox = async () => (await call('/v1/console/flags', { bearer: operator })).data.rows;
const act = async (action, target) => (await call('/v1/console/' + action, { method: 'POST', bearer: operator, body: { target } })).status;

// 1) Özel mesaj: yalnız alıcısı şikâyet edebilir; ancak o zaman incelemede görünür.
sql.prepare("INSERT INTO direct_messages (id,a,b,sender,client_id,body,created_at) VALUES ('m1','ayse','mert','mert','k1','kötü söz',5)").run();
assert.deepEqual(await inbox(), []);
assert.equal(await flag('mert', 'message:m1'), 404, 'gönderen kendi mesajını şikâyet edemez');
assert.equal(await flag('can', 'message:m1'), 404, 'sohbette olmayan göremez');
assert.equal(await flag('ayse', 'message:yok'), 404);
assert.equal(await flag('ayse', 'message:m1'), 200);
assert.equal(await flag('ayse', 'message:m1'), 200, 'ikinci kez de hata vermez');
let [row] = await inbox();
assert.deepEqual([row.target, row.title, row.text, row.member, row.reports], ['message:m1', 'Özel mesaj', 'kötü söz', 'mert', 1]);
assert.equal(await act('delete', 'message:m1'), 200);
assert.equal(sql.prepare('SELECT count(*) n FROM direct_messages').get().n, 0);
assert.deepEqual(await inbox(), []);

// 2) Video yorumu: şikâyet edene hemen, 3 şikâyette herkese gizlenir; yanlış şikâyet kaldırılınca geri gelir.
sql.prepare("INSERT INTO journey_cards (id,owner,kind,city,title,payload,approved,created) VALUES ('v1','ayse','video','İzmir','Kordon','{}',1,5)").run();
sql.prepare("INSERT INTO journey_replies VALUES ('r1','v1','mert','uygunsuz yorum',6),('r2','v1','can','güzelmiş',7)").run();
const seen = async (as) => (await call('/v1/journey/replies/v1', { as })).data.rows.map((item) => item.id);
assert.deepEqual(await seen('derya'), ['r2', 'r1']);
assert.equal(await flag('derya', 'reply:r1'), 200);
assert.deepEqual(await seen('derya'), ['r2'], 'şikâyet eden artık görmez');
assert.deepEqual(await seen('ela'), ['r2', 'r1']);
await flag('ela', 'reply:r1');
await flag('ayse', 'reply:r1');
assert.deepEqual(await seen('can'), ['r2'], 'üç şikâyette herkese gizli');
[row] = await inbox();
assert.deepEqual([row.title, row.text, row.member, row.reports], ['Video yorumu', 'uygunsuz yorum', 'mert', 3]);
assert.equal(await act('dismiss', 'reply:r1'), 200);
assert.deepEqual(await seen('can'), ['r2', 'r1']);
await flag('derya', 'reply:r1');
assert.equal(await act('delete', 'reply:r1'), 200);
assert.deepEqual(await seen('can'), ['r2']);

// 3) Yapay zekâ yanıtı: metin sunucuda yoktur, şikâyetle gelir. Başka türlerde not yok sayılır.
assert.equal(await flag('ayse', 'ai:abc123', { reason: 'Yanlış bilgi', note: 'S: Efes nerede?\nY: Ankara' }), 200);
[row] = await inbox();
assert.equal(row.title, 'Yapay zekâ yanıtı');
assert.equal(row.reason, 'Yanlış bilgi\nS: Efes nerede?\nY: Ankara');
assert.equal(await act('dismiss', 'ai:abc123'), 200);
assert.equal(await flag('ayse', 'user:mert', { note: 'gizli not' }), 200);
[row] = await inbox();
assert.equal(row.reason, 'Uygunsuz');
assert.equal(await flag('ayse', "ai:x' OR 1=1"), 400);
assert.equal(await flag('ayse', 'baska:1'), 400);
assert.equal((await call('/v1/flags', { method: 'POST', bearer: '', body: { target: 'user:mert' } })).status, 401, 'üye olmayan şikâyet edemez');

// 4) Hesap silinince içeriğine ait şikâyetler de gider.
sql.prepare("INSERT INTO direct_messages (id,a,b,sender,client_id,body,created_at) VALUES ('m2','ayse','mert','mert','k2','yine',8)").run();
sql.prepare("INSERT INTO journey_replies VALUES ('r3','v1','mert','yine',9)").run();
await flag('ayse', 'message:m2');
await flag('can', 'reply:r3');
assert.equal((await inbox()).length, 3);
assert.equal((await call('/v1/me', { method: 'DELETE', as: 'mert' })).status, 200);
assert.deepEqual(await inbox(), []);
console.log('flags: tamam');
