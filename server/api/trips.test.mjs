// Ortak geziler (16 Aralık 2026) için denetim. Yalnız bellekte SQLite, sahte hesaplar. Node 24+.
// Çalıştır: node server/api/trips.test.mjs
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
const { flushTripActivity, applyOps } = await import('./trips.js');
const { pushText } = await import('./strings.js');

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
const place = (id, extra = {}) => ({ id, name: 'Yer ' + id, region: 'Nevşehir', category: 'Tarih', kind: 'Tarihî', coordinateLabel: '38.6, 34.8',
  icon: 'business-outline', color: '#1F4FB8', mapX: 1, mapY: 2, worldX: 3, worldY: 4, ...extra });
const ids = (trip, day) => trip.days[day].stops.map((stop) => stop.placeId);

// 1) Gezi açma: duraklar ve notlar gelir; tehlikeli adresler ve Google yerleri alınmaz.
const created = await call('/v1/trips', { method: 'POST', body: { title: 'Kapadokya', destination: 'Nevşehir', startDate: '2026-12-20', dayCount: 3, color: '#EE7623',
  days: [{ note: 'Balon 05.30', stops: [place('wd-Q1', { imageUrl: 'javascript:alert(1)', sourceUrl: 'data:text/html,x', details: { website: 'https://ok.example/x', googlePlaceId: 'g' } }), place('wd-Q2')] }, { note: '', stops: [] }] } });
assert.equal(created.status, 200, JSON.stringify(created.data));
const trip = created.data.trip;
assert.equal(trip.role, 'owner');
assert.deepEqual(ids(trip, 0), ['wd-Q1', 'wd-Q2']);
assert.equal(trip.days[0].note, 'Balon 05.30');
assert.equal(trip.days.length, 3);
assert.equal(trip.places['wd-Q1'].imageUrl, undefined);
assert.equal(trip.places['wd-Q1'].sourceUrl, undefined);
assert.equal(trip.places['wd-Q1'].details.website, 'https://ok.example/x');
assert.equal(trip.places['wd-Q1'].details.googlePlaceId, undefined);
assert.equal((await call('/v1/trips', { method: 'POST', body: { title: 'x', dayCount: 1, days: [{ stops: [place('g-ChIJ')] }] } })).status, 400, 'Google yeri yazılmaz');
const tripId = trip.id;

// 2) Üye olmayan göremez, düzenleyemez, oy veremez.
assert.equal((await call('/v1/trips/' + tripId, { as: 'mert' })).status, 404);
assert.equal((await call('/v1/trips/' + tripId + '/ops', { as: 'mert', method: 'POST', body: { ops: [{ type: 'remove', placeId: 'wd-Q1' }] } })).status, 404);
assert.equal((await call('/v1/trips/' + tripId + '/votes', { as: 'mert', method: 'POST', body: { placeId: 'wd-Q1' } })).status, 404);

// 3) Yalnız arkadaş eklenebilir.
assert.equal((await call('/v1/trips/' + tripId + '/members', { method: 'POST', body: { userId: 'mert' } })).status, 403);
sql.prepare("INSERT INTO friendships (a,b,status,requested_by,created_at) VALUES ('ayse','mert','accepted','ayse',1)").run();
const added = await call('/v1/trips/' + tripId + '/members', { method: 'POST', body: { userId: 'mert', role: 'editor' } });
assert.equal(added.status, 200);
assert.deepEqual(added.data.trip.members.map((m) => [m.id, m.role]), [['ayse', 'owner'], ['mert', 'editor']]);
assert.equal((await call('/v1/trips', { as: 'mert' })).data.trips[0].id, tripId);
// Düzenleyen üye başkasını ekleyemez.
sql.prepare("INSERT INTO friendships (a,b,status,requested_by,created_at) VALUES ('can','mert','accepted','can',1)").run();
assert.equal((await call('/v1/trips/' + tripId + '/members', { as: 'mert', method: 'POST', body: { userId: 'can' } })).status, 403);

// 4) Aynı anda düzenleme: iki kişinin işlemi de plana girer, ekleyen kişi kaydedilir.
await call('/v1/trips/' + tripId + '/ops', { as: 'mert', method: 'POST', body: { ops: [{ type: 'add', day: 1, index: 0, place: place('wd-Q3') }] } });
const moved = await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops: [{ type: 'move', placeId: 'wd-Q2', day: 0, index: 0 }, { type: 'dayNote', day: 1, note: 'Müze günü' }] } });
assert.equal(moved.status, 200);
assert.deepEqual(ids(moved.data.trip, 0), ['wd-Q2', 'wd-Q1']);
assert.deepEqual(ids(moved.data.trip, 1), ['wd-Q3']);
assert.equal(moved.data.trip.days[1].stops[0].addedBy, 'mert');
assert.equal(moved.data.trip.days[1].note, 'Müze günü');
// Başkasının o arada çıkardığı durağı taşımak hata değil, atlanır.
assert.equal((await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops: [{ type: 'move', placeId: 'yok', day: 0, index: 0 }] } })).status, 200);
// Sürüm değişmediyse plan yeniden gönderilmez.
const rev = moved.data.trip.revision + 1;
assert.equal((await call('/v1/trips/' + tripId + '?since=' + rev)).data.unchanged, true);

// 5) Oy: üye oy verir, sayılır; durak çıkınca oyu da silinir.
await call('/v1/trips/' + tripId + '/votes', { as: 'mert', method: 'POST', body: { placeId: 'wd-Q3', on: true } });
const voted = await call('/v1/trips/' + tripId + '/votes', { method: 'POST', body: { placeId: 'wd-Q3', on: true } });
assert.deepEqual([...voted.data.trip.votes['wd-Q3']].sort(), ['ayse', 'mert']);
assert.equal((await call('/v1/trips/' + tripId + '/votes', { method: 'POST', body: { placeId: 'yok' } })).status, 404);
// Prototip adları (17 Aralık 2026): "__proto__"/"constructor" oyu reddedilir, eski kayıtta kalmışsa bile gezi açılır.
for (const name of ['__proto__', 'constructor', 'toString']) {
  assert.equal((await call('/v1/trips/' + tripId + '/votes', { as: 'mert', method: 'POST', body: { placeId: name } })).status, 404, name);
}
sql.prepare("INSERT INTO trip_votes (trip, place, user, created_at) VALUES (?, '__proto__', 'mert', 1)").run(tripId);
sql.prepare("INSERT INTO trip_votes (trip, place, user, created_at) VALUES (?, 'constructor', 'mert', 1)").run(tripId);
const sturdy = await call('/v1/trips/' + tripId);
assert.equal(sturdy.status, 200, 'eski bozuk oy gezi görünümünü bozmaz');
assert.equal(Object.hasOwn(sturdy.data.trip.votes, 'constructor'), false);
assert.equal((await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops: [{ type: 'add', day: 0, place: place('__proto__') }] } })).status, 400, '__proto__ yeri');
const removed = await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops: [{ type: 'remove', placeId: 'wd-Q3' }] } });
assert.equal(removed.data.trip.votes['wd-Q3'], undefined);
assert.equal(sql.prepare("SELECT count(*) n FROM trip_votes WHERE place='wd-Q3'").get().n, 0);

// 6) Bakan üye düzenleyemez ama oy verebilir.
await call('/v1/trips/' + tripId + '/members/mert', { method: 'PATCH', body: { role: 'viewer' } });
assert.equal((await call('/v1/trips/' + tripId + '/ops', { as: 'mert', method: 'POST', body: { ops: [{ type: 'remove', placeId: 'wd-Q1' }] } })).status, 403);
assert.equal((await call('/v1/trips/' + tripId + '/votes', { as: 'mert', method: 'POST', body: { placeId: 'wd-Q1' } })).status, 200);

// 7) Gün azalınca duraklar kaybolmaz, son güne taşınır.
await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops: [{ type: 'add', day: 2, place: place('wd-Q4') }] } });
const shrunk = await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops: [{ type: 'meta', dayCount: 2, title: 'Kapadokya turu' }] } });
assert.equal(shrunk.data.trip.days.length, 2);
assert.deepEqual(ids(shrunk.data.trip, 1), ['wd-Q4']);
assert.equal(shrunk.data.trip.title, 'Kapadokya turu');

// 8) Bozuk istekler 400, 500 değil.
for (const ops of [[], [{ type: 'drop' }], [{ type: 'add', day: 9, place: place('wd-Q9') }], [{ type: 'meta', startDate: '2026-99-99' }], 'x']) {
  assert.equal((await call('/v1/trips/' + tripId + '/ops', { method: 'POST', body: { ops } })).status, 400, JSON.stringify(ops));
}
assert.throws(() => applyOps({ days: [{ note: '', stops: [] }], places: {} }, Array.from({ length: 41 }, (_, i) => ({ type: 'add', day: 0, place: place('q' + i) })), 'x'));

// 9) Toplu bildirim: sessiz kalan değişiklik tek bildirimle öbür üyeye gider, düzenleyene gitmez.
sql.prepare('UPDATE trip_activity SET first_at = 0').run();
const sent = [];
await flushTripActivity(env, Date.now(), async (_env, _ctx, message) => { sent.push(message); });
assert.ok(sent.length >= 1);
assert.ok(sent.every((message) => message.to !== message.from));
const activity = sent.find((message) => message.from === 'mert');
assert.match(pushText('tr', activity.kind, activity.vars).body, /1 yer ekledi/);
assert.match(pushText('en', activity.kind, activity.vars).body, /added 1 place to “/);
assert.equal(sql.prepare('SELECT count(*) n FROM trip_activity').get().n, 0);

// 10) Üye ayrılır, sahip ayrılamaz; ayrılan artık göremez.
assert.equal((await call('/v1/trips/' + tripId + '/members/ayse', { method: 'DELETE' })).status, 400);
assert.equal((await call('/v1/trips/' + tripId + '/members/mert', { as: 'mert', method: 'DELETE' })).status, 200);
assert.equal((await call('/v1/trips/' + tripId, { as: 'mert' })).status, 404);
assert.equal(sql.prepare("SELECT count(*) n FROM trip_votes WHERE user='mert'").get().n, 0);

// 11) Hesap silinince sahibi olduğu gezi ve bağlı kayıtlar gider.
await call('/v1/trips/' + tripId + '/members', { method: 'POST', body: { userId: 'mert' } });
const deleted = await call('/v1/me', { method: 'DELETE' });
assert.ok(deleted.status < 300, 'hesap silindi: ' + deleted.status);
for (const table of ['shared_trips', 'trip_members', 'trip_votes', 'trip_activity']) assert.equal(sql.prepare('SELECT count(*) n FROM ' + table).get().n, 0, table);
assert.equal((await call('/v1/trips', { as: 'mert' })).data.trips.length, 0);

console.log('OK – gezi açma, yer süzgeci, erişim, arkadaş şartı, eşzamanlı düzenleme, oy, roller, gün azaltma, bozuk istek, toplu bildirim, ayrılma, hesap silme');
