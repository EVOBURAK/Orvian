// Orvian Plus (29 Aralık 2026): mavi tik, ücretsiz sınırlar, mağaza doğrulaması. Sahte RevenueCat, bellekte SQLite. Node 24+.
// Çalıştır: node server/api/plus.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
globalThis.caches = { default: { match: async () => undefined, put: async () => undefined } };
const { default: worker } = await import('./worker.js');
const { FREE_ASKS, FREE_VOICE_MS, paidUntil } = await import('./plus.js');

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]).filter(([n]) => new RegExp('\\?' + n + '(?!\\d)').test(query)))] : v; return this; },
    first: async () => stmt.get(...args) ?? null, all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => { const out = []; for (const item of items) out.push(/^\s*(SELECT|WITH)/i.test(item.query) ? await item.all() : await item.run()); return out; } };
const hash = (text) => createHash('sha256').update(text).digest('hex');
const tokens = { ayse: 'a'.repeat(40), mert: 'b'.repeat(40) };
for (const name of Object.keys(tokens)) sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(tokens[name]), name, name, name, 1);
sql.prepare("INSERT INTO friendships (a,b,requested_by,status,created_at) VALUES ('ayse','mert','ayse','accepted',1)").run();
sql.prepare("INSERT INTO posts (id,author,title,visibility,created_at) VALUES ('p1','ayse','Efes','public',?)").run(Date.now());

const AI = { run: async () => ({ choices: [{ message: { content: 'Sabah git.' } }] }) };
const closed = { DB, SALT: 'x', AI };
const secret = 'deneme-webhook-parolasi';
const open = { ...closed, JOURNEY_STORE: '1', REVENUECAT_V1_SECRET: 'deneme', REVENUECAT_WEBHOOK: secret };
/** RevenueCat'in cevabı: takma ad → abone. */
const store = new Map();
let asked = 0;
let down = false;
globalThis.fetch = async (address, init) => {
  // Cloudflare'in fetch'i yalnız bu iki değeri tanır; Node hepsini kabul ettiği için hata burada görünmüyordu (31 Aralık 2026).
  if (!['follow', 'manual', undefined].includes(init?.redirect)) throw new TypeError('Invalid redirect value');
  const alias = decodeURIComponent(String(address).split('/subscribers/')[1] ?? '');
  assert.match(alias, /^[0-9a-f-]{36}$/, 'mağazaya ad ya da e-posta değil, rastgele takma ad gider: ' + address);
  asked += 1;
  return down ? new Response('', { status: 500 }) : Response.json({ subscriber: store.get(alias) ?? { entitlements: {}, subscriptions: {} } });
};
const call = async (env, path, { method = 'GET', body, raw, as = 'ayse', headers = {}, type = 'application/json' } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    headers: { ...(as && { Authorization: 'Bearer ' + tokens[as] }), 'Content-Type': type, 'X-Orvian-Limits': '1', ...headers } }), env, { waitUntil: () => undefined });
  return { status: response.status, data: await response.json().catch(() => ({})) };
};
const membership = (ends, extra = {}, proof = {}) => ({
  entitlements: { veyora_plus: { product_identifier: 'plus_aylik', expires_date: new Date(ends).toISOString(), ...extra } },
  subscriptions: { plus_aylik: { expires_date: new Date(ends).toISOString(), is_sandbox: false, ...proof } },
});
const HOUR = 3_600_000;
const now = Date.now();

// 1) Mağazanın cevabını okuma: süresi biten ve iade edilen sayılmaz, ödeme gecikmesinde ek süre ve deneme alımı sayılır.
assert.equal(paidUntil(membership(now + HOUR), now), new Date(now + HOUR).getTime());
assert.equal(paidUntil(membership(now - HOUR), now), 0);
assert.equal(paidUntil(membership(now - HOUR, { grace_period_expires_date: new Date(now + HOUR).toISOString() }), now), now + HOUR);
assert.equal(paidUntil(membership(now + HOUR, {}, { refunded_at: '2026-12-29T00:00:00Z' }), now), 0);
assert.equal(paidUntil(membership(now + HOUR, {}, { is_sandbox: true }), now), now + HOUR);
assert.equal(paidUntil(undefined, now), 0);
assert.equal(paidUntil({ entitlements: { veyora_plus: { product_identifier: 'yok', expires_date: new Date(now + HOUR).toISOString() } } }, now), 0, 'abonelik kaydı olmayan hak sayılmaz');

// 2) Mağaza kapalıyken: tik yok, sınır yok, mağazaya soru gitmez.
assert.deepEqual((await call(closed, '/v1/plus/sync', { method: 'POST' })).data, { plus: false });
assert.equal((await call(closed, '/v1/journey/customer')).data.alias, null);
for (let i = 0; i < FREE_ASKS + 2; i += 1) assert.equal((await call(closed, '/v1/ai/ask', { method: 'POST', body: { question: 'Soru ' + i } })).status, 200);
assert.equal(asked, 0);

// 3) Mağaza açılınca ücretsiz hesap: haftada FREE_ASKS soru, 1 dakikalık ses. Cevap uygulamaya Plus kartını açtırır.
for (let i = 0; i < FREE_ASKS; i += 1) assert.equal((await call(open, '/v1/ai/ask', { method: 'POST', body: { question: 'Soru ' + i } })).status, 200);
const full = await call(open, '/v1/ai/ask', { method: 'POST', body: { question: 'Bir tane daha' } });
assert.deepEqual([full.status, full.data.plus], [429, true]);
// Üyeliğin satın alınamadığı telefonda (Android, ya da Apple fiyat vermiyorken) sınır da uygulanmaz.
assert.equal((await call(open, '/v1/ai/ask', { method: 'POST', body: { question: 'Satışsız telefon' }, headers: { 'X-Orvian-Limits': '' } })).status, 200);
assert.equal((await call(open, '/v1/ai/ask', { method: 'POST', body: { question: 'Satış olan telefon' } })).status, 429);
// Hafta pazartesi 00.00'da (Türkiye) yenilenir; perşembe değil.
{
  const { askQuota } = await import('./plus.js');
  const answer = (body, status) => ({ body, status });
  const count = async (at, times) => { let last; for (let i = 0; i < times; i += 1) last = await askQuota(open, 'hafta-deneme', answer, Date.parse(at)); return last; };
  assert.equal(await count('2027-01-04T00:01:00+03:00', FREE_ASKS), null);
  assert.equal((await count('2027-01-10T23:59:00+03:00', 1)).status, 429);
  assert.equal(await count('2027-01-11T00:01:00+03:00', 1), null);
}
const clip = new Uint8Array(4_000).fill(7); clip.set([0, 0, 0, 24, 102, 116, 121, 112, 77, 52, 65, 32]);
const speak = (ms) => call(open, '/v1/messages/mert/voice?photos=1&v=2&clientId=' + randomUUID() + '&ms=' + ms + '&wave=0f', { method: 'POST', raw: clip, type: 'audio/mp4' });
assert.equal((await speak(FREE_VOICE_MS)).status, 201);
const long = await speak(FREE_VOICE_MS + 5_000);
assert.deepEqual([long.status, long.data.plus], [403, true]);
// Grup kurmak Plus'ta; mağaza kapalıyken herkese açık, hazır gruba katılmak her zaman ücretsiz.
const group = (env, name) => call(env, '/v1/groups', { method: 'POST', body: { name, topic: 'dag' } });
const refused = await group(open, 'Spil Ekibi');
assert.deepEqual([refused.status, refused.data.plus], [403, true]);
assert.equal((await group(closed, 'Bozdağ Ekibi')).status, 201);

// 4) Üyelik alınınca: eşitlemeyle tik yanar, sınırlar kalkar, herkes tiki görür.
const { alias } = (await call(open, '/v1/journey/customer')).data;
store.set(alias, membership(now + 30 * 24 * HOUR));
assert.deepEqual((await call(open, '/v1/plus/sync', { method: 'POST' })).data, { plus: true });
assert.equal((await call(open, '/v1/me')).data.user.plus, true);
assert.equal((await group(open, 'Spil Ekibi')).status, 201);
assert.equal((await call(open, '/v1/ai/ask', { method: 'POST', body: { question: 'Artık sorabilirim' } })).status, 200);
assert.equal((await speak(FREE_VOICE_MS * 3)).status, 201);
assert.equal((await call(open, '/v1/posts/p1/comments', { method: 'POST', body: { text: 'Harika' } })).data.comment.author.plus, true);
const seen = async (path, as = 'mert') => (await call(open, path, { as })).data;
assert.equal((await seen('/v1/users/ayse')).user.plus, true);
assert.equal((await seen('/v1/users/@ayse')).user.plus, true);
assert.equal((await seen('/v1/users/search?q=ayse')).users[0].plus, true);
assert.equal((await seen('/v1/friends')).friends[0].plus, true);
assert.equal((await seen('/v1/messages?photos=1&v=2')).conversations[0].friend.plus, true);
assert.equal((await seen('/v1/feed?limit=5')).posts[0].author.plus, true);
assert.equal((await seen('/v1/posts/p1/comments')).comments[0].author.plus, true);
assert.equal((await seen('/v1/users/mert', 'ayse')).user.plus, undefined, 'ücretsiz hesapta alan hiç gelmez');

// 5) Mağaza cevap vermezse kayıtlı üyelik silinmez.
down = true;
assert.deepEqual((await call(open, '/v1/plus/sync', { method: 'POST' })).data, { plus: true });
down = false;

// 6) Bildirim: yalnız doğru parolayla, gövdeye güvenmeden mağazaya sorar. İade edilince tik söner.
const hook = (event, parola = secret) => call(open, '/v1/plus/webhook', { method: 'POST', as: null, body: { event }, headers: { Authorization: parola } });
assert.equal((await hook({ app_user_id: alias }, 'yanlis')).status, 401);
assert.equal((await call(closed, '/v1/plus/webhook', { method: 'POST', as: null, body: {} })).status, 404);
assert.deepEqual((await hook({ type: 'EXPIRATION', app_user_id: alias })).data, { ok: true, updated: 1 });
assert.equal((await seen('/v1/users/ayse')).user.plus, true, 'bildirim "bitti" dese de mağaza "sürüyor" diyor');
store.set(alias, membership(now + 30 * 24 * HOUR, {}, { refunded_at: '2026-12-29T00:00:00Z' }));
assert.equal((await hook({ type: 'CANCELLATION', aliases: [alias, 'x'] })).data.updated, 1);
assert.equal((await seen('/v1/users/ayse')).user.plus, undefined);
assert.deepEqual((await hook({ type: 'TEST' })).data, { ok: true });

// 7) Elle verilen süre mağazadan bağımsız işler, mağaza eşitlemesi onu silmez.
sql.prepare('INSERT INTO plus_members (member, gift) VALUES (?, ?) ON CONFLICT(member) DO UPDATE SET gift = excluded.gift').run('ayse', now + HOUR);
assert.equal((await call(closed, '/v1/me')).data.user.plus, true);
assert.deepEqual((await call(open, '/v1/plus/sync', { method: 'POST' })).data, { plus: true });

// 8) Arkadaşa hediye: yalnız mağazadan üye, ayda bir, kabul edilmiş arkadaşa; aynı kişiye 90 günde bir.
const gift = (to, as = 'ayse') => call(open, '/v1/plus/gift', { method: 'POST', as, body: { to } });
assert.deepEqual((await call(open, '/v1/plus/gift')).data, { left: 0 }, 'hediyeyle üye olan hediye edemez');
assert.equal((await gift('mert')).status, 403);
store.set(alias, membership(now + 30 * 24 * HOUR));
await call(open, '/v1/plus/sync', { method: 'POST' });
assert.deepEqual((await call(open, '/v1/plus/gift')).data, { left: 1 });
assert.equal((await gift('ayse')).status, 404);
assert.equal((await gift('yok')).status, 404);
const sent = await gift('mert');
assert.equal(sent.status, 200, JSON.stringify(sent.data));
assert.ok(sent.data.until > now + 6.9 * 24 * HOUR && sent.data.until < now + 7.1 * 24 * HOUR);
assert.equal((await seen('/v1/me')).user.plus, true);
assert.equal((await gift('mert')).status, 409);
assert.deepEqual((await call(open, '/v1/plus/gift')).data, { left: 0 });
sql.prepare("UPDATE plus_gifts SET month = '2020-01'").run();
assert.match((await gift('mert')).data.error, /kısa süre önce/);

// 9) Hesap silinince üyelik kaydı da silinir.
await call(open, '/v1/me', { method: 'DELETE' });
assert.equal(sql.prepare("SELECT count(*) AS n FROM plus_members WHERE member = 'ayse'").get().n, 0);
assert.equal(sql.prepare('SELECT count(*) AS n FROM plus_gifts').get().n, 0);
console.log('Orvian Plus: mağaza doğrulaması, mavi tik, sınırlar, bildirim, hediye ve hesap silme geçti.');
