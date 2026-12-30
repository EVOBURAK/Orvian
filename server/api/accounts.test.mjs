// Yönetici ve işletme hesapları (30 Aralık 2026): yetki yalnız konsoldan, denetim sınırları, işletme onayı, sayılar.
// Bellekte SQLite, sahte hesaplar. Node 24+. Çalıştır: node server/api/accounts.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
globalThis.caches = { default: { match: async () => undefined, put: async () => undefined } };
const pushed = [];
globalThis.fetch = async (address, init) => {
  assert.match(String(address), /exp\.host/, 'yalnız bildirim servisi çağrılır: ' + address);
  const list = JSON.parse(init.body);
  pushed.push(...list);
  return Response.json({ data: list.map(() => ({ status: 'ok' })) });
};
const { default: worker } = await import('./worker.js');

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
sql.exec('PRAGMA foreign_keys = ON');
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]).filter(([n]) => new RegExp('\\?' + n + '(?!\\d)').test(query)))] : v; return this; },
    first: async () => stmt.get(...args) ?? null, all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => { const out = []; for (const item of items) out.push(/^\s*(SELECT|WITH)/i.test(item.query) ? await item.all() : await item.run()); return out; } };
const hash = (text) => createHash('sha256').update(text).digest('hex');
const names = ['ayse', 'mert', 'zeynep', 'can', 'kafe'];
const tokens = Object.fromEntries(names.map((name, i) => [name, String.fromCharCode(97 + i).repeat(40)]));
for (const name of names) sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(tokens[name]), name, name, name, 1);
const consoleKey = 'c'.repeat(64);
sql.prepare('INSERT INTO console_keys(digest,created_at) VALUES(?,1)').run(hash(consoleKey));
const env = { DB, SALT: 'x' };
const waiting = [];
const call = async (path, { method = 'GET', body, as, key } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(key ? { Authorization: 'Bearer ' + key } : as ? { Authorization: 'Bearer ' + tokens[as] } : {}), 'Content-Type': 'application/json' } }), env, { waitUntil: (job) => waiting.push(job) });
  await Promise.all(waiting.splice(0));
  return { status: response.status, data: await response.json().catch(() => ({})) };
};
const manage = (action, body) => call('/v1/console/' + action, { key: consoleKey, ...(body ? { method: 'POST', body } : {}) });
const post = (id, author, flags = []) => {
  sql.prepare("INSERT INTO posts (id,author,title,text,visibility,created_at) VALUES (?,?,?,?, 'public', ?)").run(id, author, 'Başlık ' + id, 'metin', Date.now());
  for (const who of flags) sql.prepare('INSERT INTO flags (target,reporter,reason,created_at) VALUES (?,?,?,?)').run('post:' + id, who, 'Spam', Date.now());
};

// 1) Yetkisi olmayana yönetim ekranı yok gibi görünür; kullanıcı kendine yetki veremez.
assert.equal((await call('/v1/staff', { as: 'ayse' })).status, 404);
assert.equal((await call('/v1/staff/act', { as: 'ayse', method: 'POST', body: { action: 'delete', target: 'post:p1' } })).status, 404);
assert.equal((await call('/v1/console/set-role', { as: 'ayse', method: 'POST', body: { target: 'user:ayse', role: 'admin' } })).status, 403);
assert.equal((await call('/v1/me', { as: 'ayse' })).data.user.role, undefined);
assert.equal((await manage('set-role', { target: 'user:ayse', role: 'patron' })).status, 400);
assert.equal((await manage('set-role', { target: 'user:yok', role: 'mod' })).status, 404);
assert.equal((await manage('set-role', { target: 'user:ayse', role: 'mod' })).status, 200);
assert.equal((await manage('set-role', { target: 'user:mert', role: 'admin' })).status, 200);
assert.equal((await call('/v1/me', { as: 'ayse' })).data.user.role, 'mod');
assert.equal((await call('/v1/users/mert', { as: 'zeynep' })).data.user.staff, true);
assert.equal((await call('/v1/users/mert', { as: 'zeynep' })).data.user.role, undefined, 'yetkinin türü dışarı verilmez');
assert.deepEqual((await manage('roles')).data.rows.map((row) => [row.member, row.role]), [['mert', 'admin'], ['ayse', 'mod']]);
assert.deepEqual((await manage('users?q=mert')).data.rows.map((row) => row.role), ['admin']);

// 1b) Hesap işareti yalnız konsoldan; herkes görür. Yaş onayı hesaba yazılır, yalnız kişinin kendisine döner.
assert.equal((await call('/v1/console/set-mark', { as: 'ayse', method: 'POST', body: { target: 'user:ayse', mark: 'verified' } })).status, 403);
assert.equal((await manage('set-mark', { target: 'user:can', mark: 'yıldız' })).status, 400);
assert.equal((await manage('set-mark', { target: 'user:yok', mark: 'creator' })).status, 404);
assert.equal((await manage('set-mark', { target: 'user:can', mark: 'creator' })).status, 200);
assert.equal((await call('/v1/users/can', { as: 'zeynep' })).data.user.mark, 'creator');
assert.equal((await manage('set-mark', { target: 'user:can', mark: 'verified' })).status, 200);
assert.equal((await call('/v1/me', { as: 'can' })).data.user.mark, 'verified');
assert.equal((await manage('users?q=can')).data.rows[0].mark, 'verified');
assert.equal((await manage('set-mark', { target: 'user:can', mark: '' })).status, 200);
assert.equal((await call('/v1/users/can', { as: 'zeynep' })).data.user.mark, undefined);
assert.equal((await call('/v1/me', { as: 'can' })).data.user.ageConfirmed, false);
assert.equal((await call('/v1/me', { as: 'can', method: 'PATCH', body: {} })).status, 400);
assert.equal((await call('/v1/me', { as: 'can', method: 'PATCH', body: { ageConfirmed: true } })).status, 200);
assert.equal((await call('/v1/me', { as: 'can', method: 'PATCH', body: { ageConfirmed: true } })).status, 200, 'ikinci kez de sorunsuz');
assert.equal((await call('/v1/me', { as: 'can' })).data.user.ageConfirmed, true);
assert.equal((await call('/v1/me', { as: 'can', method: 'PATCH', body: { bio: 'yol' } })).data.user.ageConfirmed, true);
assert.equal((await call('/v1/users/can', { as: 'zeynep' })).data.user.ageConfirmed, undefined, 'başkasına söylenmez');

// 2) Şikâyet kuyruğu: herkese açık içerik görünür, özel mesaj görünmez (yalnız sayısı).
post('p1', 'can', ['ayse', 'zeynep']); post('p2', 'can', ['zeynep']);
sql.prepare('INSERT INTO flags (target,reporter,reason,created_at) VALUES (?,?,?,?)').run('message:m1', 'zeynep', 'Taciz', Date.now());
let page = (await call('/v1/staff', { as: 'ayse' })).data;
assert.deepEqual(page, { role: 'mod', counts: { flags: 2, messages: 1 } }, 'moderatör yalnız kuyruk sayısını görür');
page = (await call('/v1/staff', { as: 'mert' })).data;
assert.equal(page.counts.users, 5);
const queue = (await call('/v1/staff/flags', { as: 'ayse' })).data;
assert.deepEqual(queue.rows.map((row) => [row.target, row.reports, row.reasons, row.person.id]), [['post:p1', 2, ['Spam'], 'can'], ['post:p2', 1, ['Spam'], 'can']]);
assert.equal((await call('/v1/staff/act', { as: 'ayse', method: 'POST', body: { action: 'delete', target: 'message:m1' } })).status, 400, 'özel mesaja uygulamadan dokunulmaz');

// 3) Moderatör kaldırır ve şikâyeti kapatır; hesap kapatamaz. Yönetici kapatır ama ekipten birini kapatamaz.
assert.equal((await call('/v1/staff/act', { as: 'ayse', method: 'POST', body: { action: 'delete', target: 'post:p1' } })).status, 200);
assert.equal(sql.prepare("SELECT count(*) n FROM posts WHERE id='p1'").get().n, 0);
assert.equal((await call('/v1/staff/act', { as: 'ayse', method: 'POST', body: { action: 'dismiss', target: 'post:p2' } })).status, 200);
assert.equal(sql.prepare("SELECT count(*) n FROM posts WHERE id='p2'").get().n, 1);
assert.equal((await call('/v1/staff/flags', { as: 'ayse' })).data.rows.length, 0);
assert.equal((await call('/v1/staff/act', { as: 'ayse', method: 'POST', body: { action: 'ban', target: 'user:can', note: 'Spam' } })).status, 403);
assert.equal((await call('/v1/staff/act', { as: 'mert', method: 'POST', body: { action: 'ban', target: 'user:can' } })).status, 400, 'gerekçesiz kapatılmaz');
assert.equal((await call('/v1/staff/act', { as: 'mert', method: 'POST', body: { action: 'ban', target: 'user:ayse', note: 'x' } })).status, 403);
assert.equal((await call('/v1/staff/act', { as: 'mert', method: 'POST', body: { action: 'ban', target: 'user:can', note: 'Spam' } })).status, 200);
assert.equal(sql.prepare("SELECT reason FROM suspended_accounts WHERE member='can'").get().reason, 'Spam');
assert.equal((await call('/v1/staff/users?q=can', { as: 'mert' })).data.rows[0].banned, 'Spam');
assert.equal((await call('/v1/staff/users?q=can', { as: 'ayse' })).status, 404, 'moderatör kişi arayamaz');
assert.equal((await call('/v1/staff/act', { as: 'mert', method: 'POST', body: { action: 'unban', target: 'user:can' } })).status, 200);
assert.deepEqual(sql.prepare("SELECT operator,action FROM moderation_log WHERE operator LIKE 'user:%' ORDER BY seq").all().map((row) => row.operator + ' ' + row.action),
  ['user:ayse delete', 'user:ayse dismiss', 'user:mert ban', 'user:mert unban'], 'her işlem geçmişte');
assert.equal((await call('/v1/staff/log', { as: 'ayse' })).data.rows.length, 2);
assert.equal((await call('/v1/staff/log', { as: 'mert' })).data.rows.length, 4);

// 4) İşletme başvurusu: eksik ve yanlış bilgi geri çevrilir, onaya kadar kimse görmez.
const shop = { name: 'Mavi Kapı Kahve', kind: 'cafe', about: 'Üçüncü nesil kahve', phone: '+90 232 555 10 10', url: 'mavikapi.com', address: 'Kordon 12, Konak', hours: 'Her gün 09.00–23.00', latitude: 38.43, longitude: 27.14 };
const save = (body, as = 'kafe') => call('/v1/business', { as, method: 'PUT', body });
assert.deepEqual((await call('/v1/business/me', { as: 'kafe' })).data, { business: null });
assert.equal((await save({ ...shop, name: '' })).status, 400);
assert.equal((await save({ ...shop, kind: 'casino' })).status, 400);
assert.equal((await save({ ...shop, phone: 'ara beni' })).status, 400);
assert.equal((await save({ ...shop, url: 'http://mavikapi.com' })).status, 400, 'şifresiz adres kabul edilmez');
assert.equal((await save({ ...shop, latitude: 48.8, longitude: 2.3 })).status, 400);
assert.equal((await save({ name: 'Boş', kind: 'cafe' })).status, 400, 'ulaşılacak hiçbir şey yoksa');
let mine = (await save(shop));
assert.equal(mine.status, 201);
assert.equal(mine.data.business.status, 'pending');
assert.equal(mine.data.business.url, 'https://mavikapi.com/');
assert.equal((await call('/v1/users/kafe', { as: 'zeynep' })).data.user.business, undefined);
assert.equal((await call('/v1/users/kafe', { as: 'zeynep' })).data.user.biz, undefined);

// 5) Onay: yalnız yönetici ya da konsol; ret gerekçe ister; başvurana bildirim gider.
sql.prepare("INSERT INTO push_tokens (token,user,created_at,updated_at) VALUES ('ExponentPushToken[kafe]','kafe',1,1)").run();
assert.equal((await call('/v1/staff/business', { as: 'ayse' })).status, 404);
assert.deepEqual((await call('/v1/staff/business', { as: 'mert' })).data.rows.map((row) => [row.name, row.person.id]), [['Mavi Kapı Kahve', 'kafe']]);
assert.equal((await call('/v1/staff/business', { as: 'mert', method: 'POST', body: { member: 'kafe', approve: false } })).status, 400);
assert.equal((await call('/v1/staff/business', { as: 'mert', method: 'POST', body: { member: 'kafe', approve: false, note: 'Adres eksik' } })).status, 200);
mine = (await call('/v1/business/me', { as: 'kafe' })).data;
assert.deepEqual([mine.business.status, mine.business.note], ['rejected', 'Adres eksik']);
assert.equal((await save(shop)).data.business.status, 'pending', 'düzeltince yeniden sıraya girer');
assert.equal((await manage('business')).data.rows[0].status, 'pending');
assert.equal((await manage('review-business', { target: 'user:kafe', approve: true })).status, 200);
assert.deepEqual(pushed.map((item) => item.data.type), ['business', 'business']);
assert.match(pushed[1].title, /Mavi Kapı Kahve/);
const seen = (await call('/v1/users/kafe', { as: 'zeynep' })).data.user;
assert.equal(seen.biz, 'cafe');
assert.equal(seen.business.phone, '+90 232 555 10 10');
assert.deepEqual(seen.business.point, { latitude: 38.43, longitude: 27.14 });

// 6) Onaylıyken telefon değişince yayında kalır; ad değişince yeniden incelenir.
assert.equal((await save({ ...shop, phone: '+90 232 555 20 20' })).data.business.status, 'approved');
assert.equal((await save({ ...shop, name: 'Orvian Resmî' })).data.business.status, 'pending');
await save(shop);
await manage('review-business', { target: 'user:kafe', approve: true });

// 6b) Logo: yalnız kendi yüklediği görsel; yeniden incelenir, onaylanınca fotoğrafın yerine her yerde görünür, değişince eskisi silinir.
sql.exec('DELETE FROM rate');
const upload = (id, owner) => { sql.prepare('INSERT INTO media (id,owner,type,size,created_at) VALUES (?,?,?,?,?)').run(id, owner, 'image/png', 3, Date.now());
  sql.prepare('INSERT INTO media_parts (id,part,data) VALUES (?,?,?)').run(id, 0, new Uint8Array([1, 2, 3])); };
const kept = (id) => sql.prepare('SELECT (SELECT count(*) FROM media WHERE id=?1) + (SELECT count(*) FROM media_parts WHERE id=?1) n').get(id).n;
const face = async () => (await call('/v1/users/kafe', { as: 'zeynep' })).data.user;
upload('yuz', 'kafe'); upload('logo1', 'kafe'); upload('logo2', 'kafe'); upload('yabanci', 'zeynep');
sql.prepare("UPDATE users SET avatar='yuz' WHERE id='kafe'").run();
assert.match((await face()).avatar, /\/m\/yuz$/);
assert.equal((await save({ ...shop, logo: 'yabanci' })).status, 400, 'başkasının görseli logo olmaz');
let branded = (await save({ ...shop, logo: 'http://x/m/logo1' })).data.business;
assert.equal(branded.status, 'pending');
assert.match(branded.logo, /\/m\/logo1$/);
assert.match((await face()).avatar, /\/m\/yuz$/, 'onaydan önce logo görünmez');
assert.equal((await manage('business')).data.rows[0].logo, 'logo1');
await manage('review-business', { target: 'user:kafe', approve: true });
assert.match((await face()).avatar, /\/m\/logo1$/);
assert.match((await face()).business.logo, /\/m\/logo1$/);
assert.equal((await save({ ...shop, hours: '7/24' })).data.business.status, 'approved', 'logo göndermeyen eski uygulama logoyu düşürmez');
assert.match((await call('/v1/business/me', { as: 'kafe' })).data.business.logo, /\/m\/logo1$/);
branded = (await save({ ...shop, logo: 'logo2' })).data.business;
assert.deepEqual([branded.status, kept('logo1'), kept('logo2')], ['pending', 0, 2]);
assert.match((await face()).avatar, /\/m\/yuz$/);
await manage('review-business', { target: 'user:kafe', approve: true });
branded = (await save({ ...shop, logo: null })).data.business;
assert.deepEqual([branded.status, branded.logo, kept('logo2')], ['approved', null, 0], 'logoyu kaldırmak onay istemez');
upload('logo3', 'kafe'); await save({ ...shop, logo: 'logo3' }); await manage('review-business', { target: 'user:kafe', approve: true });

// 7) Sayılar: onaylı işletmeye sayılır, olmayan hesaba yazılmaz. Haritadaki yeri bağlanınca raporu panelde.
const count = (t, e, n = 1) => call('/v1/sponsor-events', { method: 'POST', body: { items: [{ t, e, n }] } });
await count('biz:kafe', 'view', 3); await count('biz:kafe', 'route'); await count('biz:zeynep', 'view', 5);
assert.equal(sql.prepare("SELECT count(*) n FROM sponsor_stats WHERE target='biz:zeynep'").get().n, 0);
const place = (await manage('publish-place', { name: 'Mavi Kapı', kind: 'cafe', detail: 'Kahve', phone: '+90 232 555 10 10', latitude: 38.43, longitude: 27.14, tier: 2 })).data.id;
assert.equal((await manage('link-business', { target: 'user:kafe', place: 'yok' })).status, 404);
assert.equal((await manage('link-business', { target: 'user:kafe', place })).status, 200);
await count('place:' + place, 'view', 4);
mine = (await call('/v1/business/me', { as: 'kafe' })).data;
assert.deepEqual([mine.stats.view.total, mine.stats.view.days.at(-1), mine.stats.route.total, mine.days], [3, 3, 1, 30]);
assert.deepEqual([mine.place.name, mine.place.tier, mine.place.stats.view.total], ['Mavi Kapı', 2, 4]);

sql.exec('DELETE FROM rate');
// 8) Yetki geri alınınca ekran kapanır; hesap silinince işletme, yetki ve sayılar da gider.
await manage('set-role', { target: 'user:ayse', role: '' });
assert.equal((await call('/v1/staff', { as: 'ayse' })).status, 404);
assert.equal((await call('/v1/business', { as: 'kafe', method: 'DELETE' })).status, 200);
assert.deepEqual([kept('logo3'), kept('yuz')], [0, 2], 'kapanınca logo gider, kişinin fotoğrafı kalır');
assert.equal((await call('/v1/users/kafe', { as: 'zeynep' })).data.user.biz, undefined);
await save(shop); await manage('review-business', { target: 'user:kafe', approve: true }); await manage('set-role', { target: 'user:kafe', role: 'mod' }); await count('biz:kafe', 'view');
assert.equal((await call('/v1/me', { as: 'kafe', method: 'DELETE' })).status, 200);
for (const [table, where] of [['business_accounts', "member='kafe'"], ['business_logos', "member='kafe'"], ['account_roles', "member='kafe'"], ['sponsor_stats', "target='biz:kafe'"]])
  assert.equal(sql.prepare(`SELECT count(*) n FROM ${table} WHERE ${where}`).get().n, 0, table);
console.log('accounts: tamam');
