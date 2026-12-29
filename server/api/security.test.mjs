// Güvenlik düzeltmeleri (16 Aralık 2026) için denetim. Yalnız bellekte SQLite, sahte hesaplar. Node 24+.
// Çalıştır: node server/api/security.test.mjs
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
const mine = 'a'.repeat(40), theirs = 'b'.repeat(40);
sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run('me', hash(mine), 'derya', 'Derya', 'derya', 1);
sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run('other', hash(theirs), 'mert', 'Mert', 'mert', 2);
const env = { DB, SALT: 'deneme' };
const call = (path, { method = 'GET', body, token = mine, headers = {}, ip = '203.0.113.7' } = {}) =>
  worker.fetch(new Request('https://local' + path, { method, body: body instanceof Uint8Array || typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'cf-connecting-ip': ip, ...headers } }), env, { waitUntil: () => undefined });

// 1) Push anahtarı kaydı artık 500 vermiyor (alt sorgu iki sütun döndürüyordu).
const push = await call('/v1/push-tokens', { method: 'POST', body: { token: 'ExponentPushToken[abcdefghijkl]', platform: 'ios', tone: 2, lang: 'tr' } });
assert.equal(push.status, 200, 'push kaydı');
assert.equal(sql.prepare('SELECT count(*) n FROM push_tokens').get().n, 1);

// 1b) Yönetim yolu: anahtarsız 403, tarayıcıya açık değil, arka arkaya yanlış deneme durdurulur.
const guarded = await call('/v1/console/users');
assert.equal(guarded.status, 403);
assert.equal(guarded.headers.get('Access-Control-Allow-Origin'), null);
let refused = guarded;
for (let i = 0; i < 20; i += 1) refused = await call("/v1/console/users", { token: "f".repeat(64) });
assert.equal(refused.status, 429);
assert.equal((await call('/v1/campaigns')).headers.get('Access-Control-Allow-Origin'), '*');

// 2) Her yanıtta güvenlik başlıkları; HTML sayfada CSP.
assert.equal(push.headers.get('X-Content-Type-Options'), 'nosniff');
const home = await call('/', { token: null });
assert.match(home.headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
assert.equal(home.headers.get('X-Frame-Options'), 'DENY');

// 3) Görsel türü yalnız içerikten: "image/png" başlıklı HTML reddedilir.
const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
assert.equal((await call('/v1/media', { method: 'POST', body: html, headers: { 'Content-Type': 'image/png' } })).status, 415);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9]);
const uploaded = await (await call('/v1/media', { method: 'POST', body: jpeg })).json();
assert.ok(uploaded.id, 'jpeg yüklendi');
const served = await call('/m/' + uploaded.id, { token: null });
assert.equal(served.headers.get('Content-Type'), 'image/jpeg');
assert.equal(served.headers.get('X-Content-Type-Options'), 'nosniff');

// 4) Başkasının görseli profil fotoğrafı yapılamaz; kendi görseli yapılabilir.
const foreign = await (await call('/v1/media', { method: 'POST', body: jpeg, token: theirs })).json();
assert.equal((await call('/v1/me', { method: 'PATCH', body: { avatar: foreign.id } })).status, 400);
assert.equal((await call('/v1/me', { method: 'PATCH', body: { avatar: 'https://evil.example/x' } })).status, 400);
assert.equal((await call('/v1/me', { method: 'PATCH', body: { avatar: uploaded.url } })).status, 200);

// 5) Bozuk yüzde kodlaması 500 değil.
for (const path of ['/u/%E0%A4%A', '/v1/users/%E0%A4%A', '/v1/places/%E0%A4%A/photos']) {
  assert.notEqual((await call(path)).status, 500, path);
}

// 6) Yol bildirimi: aynı bağlantının ikinci "artık yok" oyu sayılmaz.
const report = await (await call('/v1/road-reports', { method: 'POST', token: null, body: { kind: 'accident', lat: 38.6, lon: 27.4 } })).json();
for (let i = 0; i < 3; i += 1) await call('/v1/road-reports/' + report.id + '/vote', { method: 'POST', token: null, body: { still: false } });
assert.equal(sql.prepare('SELECT no FROM road_reports WHERE id=?').get(report.id).no, 1);

// 7) Ses yükleme anahtarı yanlışsa 403.
assert.equal((await worker.fetch(new Request('https://local/v1/guidance/upload', { method: 'POST', body: '{}', headers: { 'x-upload-key': 'x'.repeat(40) } }),
  { ...env, VOICE_UPLOAD_KEY: 'y'.repeat(40) }, { waitUntil: () => undefined })).status, 403);

// 8) Arkadaşa özel gönderinin yorumu yabancıca beğenilemez.
sql.prepare("INSERT INTO posts (id,author,title,text,visibility,story,created_at) VALUES ('p1','other','Gizli','x','friends',0,1)").run();
sql.prepare("INSERT INTO comments (id,post,author,text,created_at) VALUES ('c1','p1','other','merhaba',1)").run();
assert.equal((await call('/v1/comments/c1/like', { method: 'POST' })).status, 404);

// 9) Yol bildirimi türü prototip adı olamaz (eskiden süresi NaN bir kayıt açılıyordu).
for (const kind of ['__proto__', 'constructor', 'toString']) {
  assert.equal((await call('/v1/road-reports', { method: 'POST', token: null, ip: '198.51.100.4', body: { kind, lat: 38.6, lon: 27.4 } })).status, 400, kind);
}

// 10) Profil güncellemesinde boş/dizi gövde 400 (500 değil).
for (const body of ['null', '[]', '5']) assert.equal((await call('/v1/me', { method: 'PATCH', body, headers: { 'Content-Type': 'application/json' } })).status, 400, body);

// 11) Gövde baştan büyükse okunmadan 413.
assert.equal((await call('/v1/media', { method: 'POST', body: jpeg, headers: { 'Content-Length': '90000000' } })).status, 413);

// 12) Şikâyet sınırı: kişi başına saatte 20; 21. istek 429.
let last;
for (let i = 0; i < 21; i += 1) last = await call('/v1/flags', { method: 'POST', body: { target: 'user:u' + i, reason: 'deneme' } });
assert.equal(last.status, 429);

// 13) Şifre sıfırlanınca eski oturumlar kapanır, yeni anahtar çalışır; başka hesaba dokunulmaz.
assert.equal((await call('/v1/auth/email/register', { method: 'POST', body: { email: 'derya@example.com', password: 'eski-sifre-123' } })).status, 200);
const code = '123456';
sql.prepare("UPDATE email_codes SET hash=?, expires=? WHERE email='derya@example.com'").run(hash('deneme:reset:derya@example.com:' + code), Date.now() + 60_000);
sql.prepare("INSERT OR REPLACE INTO email_codes (email, purpose, hash, user, expires, tries) VALUES ('derya@example.com','reset',?, 'me', ?, 0)").run(hash('deneme:reset:derya@example.com:' + code), Date.now() + 60_000);
sql.prepare('INSERT INTO tokens (hash, user, created_at) VALUES (?,?,?)').run(hash('z'.repeat(40)), 'me', 1);
const reset = await call('/v1/auth/email/reset', { method: 'POST', token: null, ip: '198.51.100.9', body: { email: 'derya@example.com', code, password: 'yeni-sifre-456' } });
assert.equal(reset.status, 200);
const fresh = (await reset.json()).token;
assert.equal((await call('/v1/me')).status, 401, 'eski ana anahtar kapandı');
assert.equal((await call('/v1/me', { token: 'z'.repeat(40) })).status, 401, 'eski cihaz anahtarı kapandı');
assert.equal((await call('/v1/me', { token: fresh })).status, 200, 'yeni anahtar çalışır');
assert.equal((await call('/v1/me', { token: theirs })).status, 200, 'başka hesap etkilenmez');

console.log('OK – push kaydı, güvenlik başlıkları, görsel türü, profil fotoğrafı, bozuk adres, oy tekrarı, yükleme anahtarı, yorum beğenisi, bildirim türü, boş gövde, büyük gövde, şikâyet sınırı, sıfırlamada oturum kapatma');
