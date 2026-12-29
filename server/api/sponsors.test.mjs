// Sponsorluk ve gelir: paket, kampanya, sayaç, başvuru, gelir defteri, panel özeti. node --experimental-strip-types server/api/sponsors.test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { consoleRoute } from './moderation.js';
import { dayOf, sponsorRoute } from './sponsors.js';
const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const now = Date.now();
sql.exec(`INSERT INTO console_keys VALUES('digest',0);
INSERT INTO users(id,name,handle,token_hash,search,created_at,seen_at) VALUES('a','Ali','ali','t','ali',${now},${now}),('b','Bora','bora','u','bora',${now - 20 * 86400000},0);
INSERT INTO posts(id,author,title,visibility,lat,lon,created_at) VALUES('p','a','Test','public',38.6139,27.4324,${now}),('q','a','Gizli','friends',37,30,${now});
INSERT INTO likes VALUES('p','b',${now});`);
const run = (s, args) => { const n = sql.prepare(s); return /^\s*(SELECT|WITH)/i.test(s) ? { results: n.all(...args) } : { results: [], meta: { changes: n.run(...args).changes } }; };
// D1 "?1" yazımını node:sqlite'ta konumlu bağlarla çalıştırır.
const db = { prepare(text) { let args = []; return { bind(...v) { args = v; return this; }, first: () => run(text, args).results[0] ?? null, all: () => run(text, args), run: () => run(text, args) }; }, batch: (list) => list.map((s) => s.run()) };
let serial = 0, blocked = false;
const deps = { json: (o) => o, fail: (status, error) => ({ status, error }), cleanText: (s, n) => typeof s === 'string' && s.trim() ? s.trim().slice(0, n) : null, fold: (s) => s, newId: () => 'id' + ++serial, sha256: () => 'digest', clean: (s) => !/küfür/.test(s), limit: () => blocked };
const call = (path, body) => consoleRoute(new Request('https://local/v1/console/' + path, { headers: { Authorization: 'Bearer ' + 'a'.repeat(64) }, method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) }), db, deps);
const open = (path, body) => sponsorRoute(new Request('https://local/v1/' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) }), db, deps);
const web = (path) => consoleRoute(new Request('https://local/v1/' + path), db, deps);

const shop = { name: 'Turşam', kind: 'cafe', detail: 'Tatlı', url: 'https://example.org/', latitude: 38.61, longitude: 27.43 };
const { id } = await call('publish-place', { ...shop, tier: 3, offer: '%10 indirim', code: 'ORVIAN10' });
assert.deepEqual([(await web('sponsored-places')).places[0]].map((p) => [p.tier, p.offer, p.code]), [[3, '%10 indirim', 'ORVIAN10']]);
for (const bad of [{ tier: 9 }, { offer: 'x', code: 'a b' }, { code: 'KOD' }]) assert.equal((await call('publish-place', { ...shop, ...bad })).status, 400);
await call('publish-place', { ...shop, name: 'Yarın', startsAt: now + 1e6 });
assert.equal((await web('sponsored-places')).places.length, 1, 'başlamamış işletme görünmez');
assert.equal((await call('places')).rows.length, 2);

const ad = { title: 'Otel', subtitle: 'Deniz kenarı', image: 'https://example.org/a.jpg', url: 'https://example.org/' };
const feed = await call('publish', { ...ad, slots: ['feed'] });
await call('publish', ad);
assert.equal((await web('campaigns?v=2')).ads.length, 1, 'eski sürüm akış reklamını almaz');
assert.deepEqual((await web('campaigns?v=3')).ads.map((a) => a.slots.join()).sort(), ['discover,trips', 'feed']);
assert.equal((await call('publish', { ...ad, endsAt: 5 })).status, 400);

await open('sponsor-events', { items: [{ t: 'place:' + id, e: 'view', n: 3 }, { t: 'place:' + id, e: 'view', n: 99 }, { t: 'place:' + id, e: 'route' }, { t: 'place:yok', e: 'view' }, { t: 'user:a', e: 'view' }, { t: 'ad:' + feed.id, e: 'web' }] });
const stats = await call('stats?target=place:' + id + '&days=7');
assert.deepEqual([stats.series.view.at(-1), stats.series.route.at(-1), stats.series.view.length], [5, 1, 7]);
assert.deepEqual(sql.prepare('SELECT DISTINCT target FROM sponsor_stats').all().length, 2);
assert.deepEqual(Object.keys(sql.prepare('SELECT * FROM sponsor_stats').get()).sort(), ['day', 'event', 'n', 'target'], 'sayaçta kişi bilgisi yok');

assert.equal((await open('sponsor-leads', { name: 'Koza Han' })).status, 400);
assert.equal((await open('sponsor-leads', { name: 'küfür', contact: 'a@b.co' })).status, 400);
assert((await open('sponsor-leads', { name: 'Koza Han', contact: '0555 555 55 55', city: 'Bursa', tier: 2 })).ok);
const lead = (await call('leads')).rows[0];
assert.deepEqual([lead.title, lead.tier], ['Koza Han', 2]);
assert((await call('close-lead', { id: lead.id })).ok);
assert.equal((await call('leads')).rows.length, 0);
blocked = true; assert.equal((await open('sponsor-events', { items: [] })).status, 429); blocked = false;

const deal = await call('save-deal', { customer: 'Koza Han', price: 150000, package: 'Vitrin', linked: 'place:' + id });
assert.equal((await call('save-deal', { customer: '', price: 1 })).status, 400);
assert((await call('save-deal', { id: deal.id, customer: 'Koza Han', price: 150000, paidAt: now, endsAt: now + 5 * 86400000 })).ok);
await call('save-deal', { customer: 'Borçlu', price: 50000 });
assert.equal((await call('save-partner', { kind: 'stay', title: 'Otel', url: 'http://x.co' })).status, 400);
assert((await call('save-partner', { kind: 'stay', title: 'Otel bul', url: 'https://example.org/?q={sehir}' })).ok);
assert.deepEqual((await open('partners')).partners.map((p) => ({ ...p })), [{ kind: 'stay', title: 'Otel bul', url: 'https://example.org/?q={sehir}' }]);

const board = await call('dashboard?days=14');
assert.deepEqual([board.counts.users, board.counts.users_now, board.counts.users_before, board.counts.active_day], [2, 1, 1, 1]);
assert.deepEqual([board.series.posts.at(-1), board.series.users.length, board.top.length, board.top[0].likes], [2, 14, 1, 1]);
assert.deepEqual(board.spots.map((p) => ({ ...p })), [{ lat: 38.5, lon: 27.5, n: 1 }], 'yalnız herkese açık gönderi, yuvarlanmış konum');
assert.deepEqual([board.money.totals.at(-1), board.money.owed, board.money.months.length], [150000, 50000, 6]);
assert.equal(board.hours.reduce((sum, [, , n]) => sum + n, 0), 3);
assert.equal(board.hours[0][0], (new Date(now + 10800000).getUTCDay() + 6) % 7, 'gün pazartesiden başlar');
assert.equal(board.sponsors[0].title, 'Turşam');
assert.equal((await call('dashboard?days=5')).days, 14);
assert((await call('withdraw', { target: 'place:' + id })).ok);
assert.equal(sql.prepare('SELECT count(*) n FROM sponsor_extras WHERE id=?').get(id).n, 0);
assert.equal(dayOf(Date.UTC(2026, 11, 29, 21)) - dayOf(Date.UTC(2026, 11, 29, 20)), 1, 'gün Türkiye saatiyle döner');
console.log('sponsorluk: tamam');
