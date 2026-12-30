// Hikâyeler (30 Aralık 2026) için denetim. Yalnız bellekte SQLite, sahte hesaplar. Node 24+.
// Çalıştır: node server/api/stories.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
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
    first: async () => stmt.get(...args) ?? null, all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => { const out = []; for (const item of items) out.push(/^\s*(SELECT|WITH)/i.test(item.query) ? await item.all() : await item.run()); return out; } };

const hash = (s) => createHash('sha256').update(s).digest('hex');
const names = ['ayse', 'mert', 'can', 'elif'];
const tokens = Object.fromEntries(names.map((name, i) => [name, 'abcd'[i].repeat(40)]));
for (const [name, token] of Object.entries(tokens)) sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(token), name, name, name, 1);
const env = { DB, SALT: 'deneme' };
const call = async (path, { method = 'GET', body, as = 'ayse' } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + tokens[as], 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' } }), env, { waitUntil: () => undefined });
  return { status: response.status, data: await response.json().catch(() => ({})) };
};
const friends = (x, y) => { const [a, b] = [x, y].sort(); sql.prepare('INSERT OR REPLACE INTO friendships (a,b,status,requested_by,created_at) VALUES (?,?,?,?,1)').run(a, b, 'accepted', x); };
let photos = 0;
const share = async (as, extra = {}) => {
  const media = 'foto' + (photos += 1);
  sql.prepare('INSERT INTO media (id,owner,type,size,created_at) VALUES (?,?,?,1,1)').run(media, as, 'image/jpeg');
  const made = await call('/v1/posts', { as, method: 'POST', body: { story: true, media, text: 'h' + photos, ...extra } });
  return { ...made, id: made.data.post?.id };
};
const rail = async (as) => (await call('/v1/stories', { as })).data.people;
const age = (id, hours) => sql.prepare('UPDATE posts SET created_at = ? WHERE id = ?').run(Date.now() - hours * 3_600_000, id);
friends('ayse', 'mert');

// 1) Şerit kişi kişi: önce kendin, sonra arkadaşın, sonra başkası; bir kişinin hikâyeleri eskiden yeniye.
const own = await share('ayse'), m1 = await share('mert', { visibility: 'friends' }), c1 = await share('can');
await new Promise((done) => setTimeout(done, 3));
const m2 = await share('mert');
let list = await rail('ayse');
assert.deepEqual(list.map((row) => row.author.id), ['ayse', 'mert', 'can']);
assert.deepEqual(list[1].stories.map((row) => row.id), [m1.id, m2.id]);
assert.deepEqual([list[0].own, list[1].friend, list[2].friend], [true, true, false]);
assert.equal(list[0].stories[0].views, 0);
assert.equal(list[1].stories[0].views, undefined);
// Arkadaşlara açık hikâyeyi başkası görmez.
assert.deepEqual((await rail('elif')).find((row) => row.author.id === 'mert').stories.map((row) => row.id), [m2.id]);

// 2) Görüldü: kendi hikâyen, göremediğin ve uydurma kimlik yazılmaz; hepsi görülünce kişi sona gider.
await call('/v1/stories/seen', { method: 'POST', body: { ids: [m1.id, m2.id, own.id, 'x', 'f'.repeat(20)] } });
await call('/v1/stories/seen', { as: 'elif', method: 'POST', body: { ids: [m1.id, own.id] } });
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM story_views').get().n, 3);
list = await rail('ayse');
assert.deepEqual(list.map((row) => row.author.id), ['ayse', 'can', 'mert']);
assert.ok(list[2].stories.every((row) => row.seen));

// 3) Görenleri yalnız sahibi okur; beğenen önde.
await call('/v1/stories/seen', { as: 'can', method: 'POST', body: { ids: [own.id] } });
await call('/v1/posts/' + own.id + '/like', { as: 'elif', method: 'POST' });
const viewers = (await call('/v1/stories/' + own.id + '/viewers')).data;
assert.deepEqual(viewers.viewers.map((row) => [row.person.id, row.liked]), [['elif', true], ['can', false]]);
assert.equal(viewers.story.views, 2);
assert.equal((await call('/v1/stories/' + own.id + '/viewers', { as: 'can' })).status, 404);

// 4) Anket: geçersizi reddedilir; oy vermeden sonuç görünmez; ikinci oy sayılmaz.
assert.equal((await share('mert', { poll: { question: 'Nereye?', options: ['Kaş'] } })).status, 400);
assert.equal((await share('mert', { poll: { question: 'Nereye?', options: ['Kaş', 'Kaş'] } })).status, 400);
assert.equal((await share('mert', { words: 'siktir' })).status, 400);
const ask = await share('mert', { poll: { question: 'Nereye?', options: ['Kaş', 'Datça'] } });
const pollOf = async (as) => (await rail(as)).flatMap((row) => row.stories).find((row) => row.id === ask.id).poll;
assert.deepEqual(await pollOf('ayse'), { question: 'Nereye?', options: ['Kaş', 'Datça'], choice: null });
assert.deepEqual((await call('/v1/stories/' + ask.id + '/vote', { method: 'POST', body: { choice: 1 } })).data.poll.counts, [0, 1]);
await call('/v1/stories/' + ask.id + '/vote', { method: 'POST', body: { choice: 0 } });
assert.equal((await pollOf('ayse')).choice, 1);
assert.deepEqual((await pollOf('mert')).counts, [0, 1]);
assert.equal((await call('/v1/stories/' + ask.id + '/vote', { method: 'POST', body: { choice: 7 } })).status, 400);
assert.equal((await call('/v1/stories/' + ask.id + '/vote', { as: 'mert', method: 'POST', body: { choice: 0 } })).status, 404);

// 5) Hikâyeye yanıt özel mesajdır; yalnız karşıdakinin yayındaki hikâyesine bağlanır. Eski sürüm düz metin görür.
const write = (to, story, as = 'ayse') => call('/v1/messages/' + to + '?photos=1&v=2', { as, method: 'POST', body: { text: '😍', clientId: randomUUID(), story } });
const reply = (await write('mert', m2.id)).data.message;
assert.deepEqual([reply.story.id, reply.story.authorId, reply.story.photo.startsWith('/m/')], [m2.id, 'mert', true]);
assert.equal((await write('mert', own.id)).data.message.story, undefined);
assert.equal((await write('can', c1.id)).status, 403);
assert.equal((await call('/v1/messages/mert')).data.messages[0].story, undefined);
age(m2.id, 25);
assert.equal((await call('/v1/messages/mert?photos=1&v=2')).data.messages.find((row) => row.id === reply.id).story.photo, null);

// 6) Süresi geçen hikâye şeritten düşer, arşivde yalnız sahibine görünür.
assert.ok(!(await rail('ayse')).some((row) => row.stories.some((item) => item.id === m2.id)));
assert.ok((await call('/v1/stories/archive', { as: 'mert' })).data.stories.some((row) => row.id === m2.id));
assert.equal((await call('/v1/stories/archive')).data.stories.some((row) => row.id === m2.id), false);

// 7) Öne çıkanlar: yalnız kendi hikâyen girer; arkadaşa açık hikâye albümde de arkadaşa açıktır.
assert.equal((await call('/v1/highlights', { method: 'POST', body: { title: 'Ege', stories: [m2.id] } })).status, 400);
const album = (await call('/v1/highlights', { as: 'mert', method: 'POST', body: { title: 'Ege', stories: [m1.id, m2.id, own.id] } })).data.id;
const albums = async (as) => (await call('/v1/highlights?user=mert', { as })).data.highlights;
assert.deepEqual((await albums('ayse'))[0].stories.map((row) => row.id).sort(), [m1.id, m2.id].sort());
assert.deepEqual((await albums('elif'))[0].stories.map((row) => row.id), [m2.id]);
assert.equal((await call('/v1/highlights/' + album, { method: 'DELETE' })).status, 404);
await call('/v1/highlights/' + album, { as: 'mert', method: 'PUT', body: { title: 'Akdeniz', stories: [m1.id] } });
assert.deepEqual((await albums('ayse')).map((row) => [row.title, row.stories.length]), [['Akdeniz', 1]]);

// 8) Engel iki yönlü.
sql.prepare('INSERT INTO blocks (user, blocked) VALUES (?, ?)').run('can', 'ayse');
assert.ok(!(await rail('ayse')).some((row) => row.author.id === 'can'));
assert.ok(!(await rail('can')).some((row) => row.author.id === 'ayse'));

// 9) Temizlik: 48 saat sonra görenler ve oy verenler silinir, oy sayısı kalır.
age(ask.id, 49); age(own.id, 49);
await worker.scheduled({ scheduledTime: Date.UTC(2026, 11, 30, 2) }, env);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM story_votes').get().n, 0);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM story_views WHERE post = ?').get(own.id).n, 0);
assert.equal(sql.prepare('SELECT c1 FROM story_polls WHERE post = ?').get(ask.id).c1, 1);

// 10) Hikâye silinince ona bağlı her şey gider; hesap silinince iz kalmaz.
await call('/v1/posts/' + m1.id, { as: 'mert', method: 'DELETE' });
assert.deepEqual(await albums('ayse'), []);
const last = await share('ayse', { poll: { question: 'Olur mu?', options: ['Evet', 'Hayır'] } });
await call('/v1/stories/seen', { as: 'mert', method: 'POST', body: { ids: [last.id] } });
await call('/v1/stories/' + last.id + '/vote', { as: 'mert', method: 'POST', body: { choice: 0 } });
const gone = await call('/v1/me', { as: 'mert', method: 'DELETE' });
assert.equal(gone.status, 200, JSON.stringify(gone));
assert.equal(sql.prepare('SELECT c0 FROM story_polls WHERE post = ?').get(last.id).c0, 0);
for (const table of ['story_views', 'story_votes', 'story_highlights', 'story_highlight_items', 'direct_message_stories']) {
  assert.equal(sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
}
console.log('Hikâyeler: tamam');
