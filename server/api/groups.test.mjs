// Gruplar, grup akışı ve buluşmalar (30 Aralık 2026) için denetim. Yalnız bellekte SQLite, sahte hesaplar. Node 24+.
// Çalıştır: node server/api/groups.test.mjs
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
const tokens = { ayse: 'a'.repeat(40), mert: 'b'.repeat(40), can: 'c'.repeat(40), derya: 'd'.repeat(40) };
for (const [name, token] of Object.entries(tokens)) {
  sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(token), name, name[0].toUpperCase() + name.slice(1), name, 1);
}
const jobs = [], pushes = [];
const env = { DB, SALT: 'deneme', EXPO_PUSH_URL: 'https://push.local/' };
globalThis.fetch = async (_, init) => { pushes.push(...JSON.parse(init.body)); return new Response(JSON.stringify({ data: [] })); };
const call = async (path, { method = 'GET', body, as = 'ayse' } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + tokens[as], 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json' } }), env, { waitUntil: (job) => { jobs.push(job); } });
  return { status: response.status, data: await response.json().catch(() => ({})) };
};

for (const name of Object.keys(tokens)) sql.prepare('INSERT INTO push_tokens (token,user,platform,created_at,updated_at) VALUES (?,?,?,1,1)').run('ExponentPushToken[' + name.padEnd(12, 'x') + ']', name, 'ios');
const block = (user, blocked) => sql.prepare('INSERT INTO blocks (user,blocked) VALUES (?,?)').run(user, blocked);
const post = (as, body) => call('/v1/posts', { as, method: 'POST', body });
const feed = async (as, query) => (await call('/v1/feed?' + query, { as })).data.posts?.map((item) => item.title);
const sent = async () => { await Promise.all(jobs.splice(0)); return pushes.splice(0).map((push) => push.to.slice(18).replace(/x*\]$/, '') + ': ' + push.title); };

// 1) Hazır gruplar herkese açık, sahipsiz; aramada Türkçe harf fark etmez.
const first = (await call('/v1/groups')).data;
assert.equal(first.mine.length, 0);
assert.equal(first.groups.length, 12);
assert.ok(first.groups.every((group) => group.official && group.open && group.members === 0 && group.role === null));
assert.deepEqual((await call('/v1/groups?q=' + encodeURIComponent('DAĞCI'))).data.groups.map((group) => group.id), ['orvdag']);
assert.deepEqual((await call('/v1/groups?topic=kamp')).data.groups.map((group) => group.id), ['orvkamp']);

// 2) Katılmadan paylaşılamaz; katılınca paylaşılır. Açık grubun paylaşımını herkes grup sayfasında okur, ana akışta yalnız üyeler görür.
assert.equal((await post('ayse', { title: 'Zirve', group: 'orvdag' })).status, 403);
assert.equal((await call('/v1/groups/orvdag/join', { method: 'POST' })).data.group.role, 'member');
const zirve = (await post('ayse', { title: 'Zirve', group: 'orvdag', visibility: 'public', story: true })).data.post;
assert.deepEqual([zirve.visibility, zirve.story, zirve.group], ['group', false, { id: 'orvdag', name: 'Dağcılar' }]);
sql.prepare("INSERT INTO friendships (a,b,status,requested_by,created_at) VALUES ('ayse','mert','accepted','ayse',1)").run();
assert.deepEqual(await feed('mert', 'scope=group&group=orvdag'), ['Zirve']);
for (const query of ['scope=all', 'scope=friends', 'scope=groups', 'scope=user&user=ayse']) assert.deepEqual(await feed('mert', query), [], query);
assert.deepEqual(await feed('ayse', 'scope=all'), ['Zirve']);
await call('/v1/groups/orvdag/join', { as: 'mert', method: 'POST' });
assert.deepEqual([await feed('mert', 'scope=all'), await feed('mert', 'scope=groups'), await feed('mert', 'scope=friends')], [['Zirve'], ['Zirve'], []]);
assert.equal((await call('/v1/users/ayse', { as: 'mert' })).data.user.posts, 0, 'grup paylaşımı profil sayısına girmez');
// Profilde katılma ayı (gün değil) ve yalnız ikisinin de üyesi olduğu gruplar görünür.
{
  const common = (await call('/v1/users/ayse', { as: 'mert' })).data.user;
  const mine = new Set((await call('/v1/groups', { as: 'mert' })).data.mine.filter((item) => item.role !== 'pending').map((item) => item.id));
  const hers = new Set((await call('/v1/groups', { as: 'ayse' })).data.mine.filter((item) => item.role !== 'pending').map((item) => item.id));
  assert.match(common.joined, /^\d{4}-\d{2}$/);
  assert.deepEqual(common.groups.map((item) => item.id).sort(), [...mine].filter((id) => hers.has(id)).sort());
}
assert.equal((await call('/v1/posts/' + zirve.id + '/like', { as: 'can', method: 'POST' })).status, 200, 'açık grubun gönderisi beğenilir');
await sent();

// 3) Onaylı grup: istek → kurucuya bildirim → onay. Onaylanana kadar içerik okunmaz.
assert.equal((await call('/v1/groups', { method: 'POST', body: { name: 'ab', topic: 'dag' } })).status, 400);
assert.equal((await call('/v1/groups', { method: 'POST', body: { name: 'Manisa Dağ Kulübü', topic: 'yok' } })).status, 400);
const club = (await call('/v1/groups', { method: 'POST', body: { name: 'Manisa Dağ Kulübü', topic: 'dag', city: 'Manisa', about: 'Spil', open: false } })).data.group;
assert.deepEqual([club.role, club.members, club.open, club.city], ['owner', 1, false, 'Manisa']);
await post('ayse', { title: 'Yalnız üyelere', group: club.id });
assert.equal((await call('/v1/groups/' + club.id + '/join', { as: 'mert', method: 'POST' })).data.group.role, 'pending');
assert.deepEqual(await sent(), ['ayse: Gruba katılma isteği']);
assert.equal((await call('/v1/feed?scope=group&group=' + club.id, { as: 'mert' })).status, 404);
assert.deepEqual((await call('/v1/groups/' + club.id, { as: 'mert' })).data.people, []);
assert.equal((await post('mert', { title: 'x', group: club.id })).status, 403);
assert.deepEqual((await call('/v1/groups/' + club.id)).data.waiting.map((row) => row.id), ['mert']);
assert.equal((await call('/v1/groups/' + club.id + '/members', { as: 'mert', method: 'POST', body: { user: 'mert', action: 'accept' } })).status, 403);
await call('/v1/groups/' + club.id + '/members', { method: 'POST', body: { user: 'mert', action: 'accept' } });
assert.deepEqual(await sent(), ['mert: Gruba katıldın']);
assert.deepEqual(await feed('mert', 'scope=group&group=' + club.id), ['Yalnız üyelere']);

// 4) Buluşma: üye kurar, üyelere bildirim gider, katılan görünür. Geçmiş tarih ve yabancı reddedilir.
const at = Date.now() + 3 * 86_400_000;
const meet = (as, body) => call('/v1/groups/' + club.id + '/events', { as, method: 'POST', body: { title: 'Spil zirvesi', at, place: 'Atalanı', lat: 38.55, lon: 27.42, ...body } });
assert.equal((await meet('mert', { at: Date.now() - 1 })).status, 400);
assert.equal((await meet('can', {})).status, 403);
const [plan] = (await meet('mert', {})).data.events;
assert.deepEqual([plan.title, plan.going, plan.joined, plan.point], ['Spil zirvesi', 1, true, { latitude: 38.55, longitude: 27.42 }]);
assert.deepEqual(await sent(), ['ayse: Mert buluşma düzenliyor']);
const going = (as, method) => call('/v1/group-events/' + plan.id + '/going', { as, method });
assert.deepEqual((await going('ayse', 'POST')).data.events[0].people.map((row) => row.id), ['mert', 'ayse']);
assert.equal((await going('ayse', 'DELETE')).data.events[0].going, 1);
assert.equal((await going('can', 'POST')).status, 404, 'kapalı grubun buluşması dışarıya görünmez');
assert.equal((await call('/v1/groups/' + club.id, { as: 'mert' })).data.group.nextEvent, at);

// 5) Yönetici paylaşımı gruptan çıkarır: yalnız yazarı görür. Yönetici yetkisini yalnız kurucu verir.
const bad = (await post('mert', { title: 'Konu dışı', group: club.id })).data.post;
await call('/v1/groups/' + club.id + '/posts/' + bad.id, { method: 'DELETE' });
assert.deepEqual(await feed('ayse', 'scope=group&group=' + club.id), ['Yalnız üyelere']);
assert.equal((await call('/v1/posts/' + bad.id, {})).status, 404);
assert.equal((await call('/v1/posts/' + bad.id, { as: 'mert' })).status, 200);
await call('/v1/groups/' + club.id + '/join', { as: 'derya', method: 'POST' });
await call('/v1/groups/' + club.id + '/members', { method: 'POST', body: { user: 'derya', action: 'accept' } });
await call('/v1/groups/' + club.id + '/members', { method: 'POST', body: { user: 'derya', action: 'admin' } });
assert.equal((await call('/v1/groups/' + club.id + '/members', { as: 'derya', method: 'POST', body: { user: 'mert', action: 'admin' } })).status, 400);
assert.equal((await call('/v1/groups/' + club.id + '/members', { as: 'derya', method: 'POST', body: { user: 'ayse', action: 'remove' } })).status, 404, 'kurucu çıkarılamaz');

// 6) Engellenen kişinin kurduğu grup listede yok, paylaşımı ve buluşması görünmez.
block('can', 'ayse');
assert.ok(!(await call('/v1/groups', { as: 'can' })).data.groups.some((group) => group.id === club.id));
assert.deepEqual(await feed('can', 'scope=group&group=orvdag'), []);

// 7) Kurucu hesabını silince grup en eski yöneticiye geçer; tek kişilik grup silinir, hazır gruplar durur.
const solo = (await call('/v1/groups', { as: 'mert', method: 'POST', body: { name: 'Tek kişilik', topic: 'kamp' } })).data.group;
await call('/v1/me', { method: 'DELETE' });
const after = (await call('/v1/groups/' + club.id, { as: 'derya' })).data;
assert.deepEqual([after.group.role, after.group.members, after.people.map((row) => row.role)], ['owner', 2, ['owner', 'member']]);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM post_groups WHERE post = ?").get(zirve.id).n, 0);
assert.equal((await call('/v1/groups/' + solo.id + '/join', { as: 'mert', method: 'DELETE' })).data.group, null);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM travel_groups WHERE official = 1').get().n, 12);
assert.equal((await call('/v1/groups/orvdag/join', { as: 'mert', method: 'DELETE' })).data.group.role, null);
assert.equal((await call('/v1/groups/orvdag', { as: 'mert', method: 'DELETE' })).status, 403);

// 8) Üç şikâyet üyenin grubunu gizler, hazır grubu gizlemez.
for (const name of ['mert', 'can', 'derya']) for (const target of ['group:' + club.id, 'group:orvkamp']) await call('/v1/flags', { as: name, method: 'POST', body: { target, reason: 'spam' } });
assert.equal((await call('/v1/groups/' + club.id, { as: 'can' })).status, 404);
assert.equal((await call('/v1/groups/orvkamp', { as: 'mert' })).status, 200);
// 9) Küfür süzgeci ve günlük kurma sınırı.
assert.equal((await call('/v1/groups', { as: 'can', method: 'POST', body: { name: 'orospu grubu', topic: 'dag' } })).status, 400);
for (let index = 0; index < 3; index += 1) await call('/v1/groups', { as: 'can', method: 'POST', body: { name: 'Grup ' + index, topic: 'dag' } });
assert.equal((await call('/v1/groups', { as: 'can', method: 'POST', body: { name: 'Dördüncü', topic: 'dag' } })).status, 429);
console.log('gruplar: tamam');
