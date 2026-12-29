// Journey integration tests with SQLite and fake accounts. Run with Node 24+.
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({
  load(url, context, next) {
    if (/\.(?:jpg|gif|png)$/.test(url))
      return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
    return next(url, context);
  },
});
globalThis.caches ??= { default: { match: async () => undefined, put: async () => undefined } };
const { default: worker } = await import('./worker.js');

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = {
  prepare(query) {
    const numbered = /\?\d/.test(query);
    const stmt = sql.prepare(query);
    let args = [];
    return {
      query,
      bind(...v) {
        args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))] : v;
        return this;
      },
      first: async () => stmt.get(...args),
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => ({ meta: stmt.run(...args) }),
    };
  },
  batch: async (items) =>
    Promise.all(items.map((item) => (/^\s*(SELECT|WITH)/i.test(item.query) ? item.all() : item.run()))),
};

const hash = (s) => createHash('sha256').update(s).digest('hex');
const tokens = { ayse: 'a'.repeat(40), mert: 'b'.repeat(40), can: 'c'.repeat(40) };
for (const [name, token] of Object.entries(tokens)) {
  sql
    .prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)')
    .run(name, hash(token), name, name[0].toUpperCase() + name.slice(1), name, 1);
}
const env = { DB, SALT: 'deneme' };
const call = async (path, { method = 'GET', body, as = 'ayse' } = {}) => {
  const response = await worker.fetch(
    new Request('https://local' + path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        Authorization: 'Bearer ' + tokens[as],
        'cf-connecting-ip': '203.0.113.9',
        'Content-Type': 'application/json',
      },
    }),
    env,
    { waitUntil: () => undefined },
  );
  return { status: response.status, data: await response.json().catch(() => ({})) };
};
const send = (name, body, as) => call('/v1/journey/' + name, { method: 'POST', body, as });
const read = (name, as) => call('/v1/journey/' + name, { as });
const drop = (name, as) => call('/v1/journey/' + name, { method: 'DELETE', as });
const recipient = 'mert';
assert.equal((await send('location', { recipient })).status, 403);
sql.exec("INSERT INTO friendships VALUES ('ayse','mert','accepted','ayse',0)");
const { key } = (await send('location', { recipient })).data;
assert.ok(key);
assert.equal((await send('location/' + key, { recipient, lat: 181, lon: 30 })).status, 400);
assert.equal((await send('location/' + key, { recipient, lat: 38, lon: 30 })).status, 200);
assert.equal((await read('location', 'can')).data.rows.length, 0);
assert.equal((await read('location', 'mert')).data.rows.length, 1);
sql.exec("INSERT INTO blocks VALUES('mert','ayse')");
assert.equal((await read('location', 'mert')).data.rows.length, 0);
sql.exec('DELETE FROM blocks');
await drop('location/' + key);
assert.equal((await send('location/' + key, { recipient, lat: 38, lon: 30 })).status, 410);
sql.exec(
  "INSERT INTO shared_trips VALUES('t','ayse','{}',1,0,0);INSERT INTO trip_members VALUES('t','ayse','owner',NULL,0),('t','mert','viewer',NULL,0)",
);
const expense = { amount: 12123, title: 'Otel' };
assert.equal((await send('expenses/t', expense, 'mert')).status, 403);
assert.equal((await read('expenses/t', 'can')).status, 403);
assert.equal((await send('expenses/t', expense)).data.rows[0].payer, 'ayse');
assert.equal((await read('expenses/t', 'mert')).data.rows[0].amount, 12123);
const route = {
  city: 'Manisa',
  kind: 'route',
  title: 'Spil',
  price: 1990,
  days: [[{ name: 'Zirve', lat: 38, lon: 30, private: 'secret' }]],
};
const { id } = (await send('cards', route)).data;
const list = async () => (await read('cards?city=Manisa&kind=route', 'mert')).data.rows;
assert.equal((await list()).length, 0);
sql.prepare('UPDATE journey_cards SET approved=1 WHERE id=?').run(id);
assert.deepEqual((await list())[0].payload, {});
assert.equal((await send('action/' + id, { kind: 'trial' }, 'mert')).status, 403);
env.JOURNEY_TEST = '1';
assert.equal((await send('action/' + id, { kind: 'trial' }, 'mert')).status, 200);
assert.equal((await list())[0].payload.days[0][0].name, 'Zirve');
assert.equal((await list())[0].payload.days[0][0].private, undefined);
env.JOURNEY_TEST = '0';
assert.equal((await list())[0].locked, true);
assert.equal((await send('cards', { ...route, kind: 'booking', url: 'javascript:bad()' })).status, 400);
await send('action/' + id, { kind: 'report' }, 'mert');
assert.equal((await list()).length, 0);
console.log('Journey API passed: live sharing, membership, private route, moderation and sandbox separation.');
const { consoleRoute } = await import('./moderation.js');
sql.exec("INSERT INTO console_keys VALUES('digest',0)");
const operator = (op, b) =>
  consoleRoute(
    new Request('https://local/v1/console/' + op, {
      method: b ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + 'a'.repeat(64) },
      body: b ? JSON.stringify(b) : undefined,
    }),
    DB,
    { json: (x) => x, fail: (status) => ({ status }), sha256: () => 'digest' },
  );
const ad = await send('cards', {
  city: 'Manisa',
  kind: 'booking',
  title: 'Tur',
  url: 'https://trips.example.org/reserve?item=2',
});
const booking = ad.data.id;
assert.equal((await send('action/' + booking, { kind: 'visit' }, 'can')).status, 404);
assert.ok((await operator('journey')).rows.some((r) => r.id === booking));
assert.equal((await operator('journey', { id: booking, approved: true, basisPoints: 500 })).ok, true);
const link = (await send('action/' + booking, { kind: 'visit' }, 'can')).data.url;
const ref = new URL(link).searchParams.get('sub_id');
assert.ok(ref);
assert.equal((await operator('commissions', { ref, amount: 10000 })).ok, true);
assert.equal((await operator('commissions', { ref, amount: 10000 })).status, 409);
assert.equal((await operator('commissions')).rows[0].fee, 500);
const clip = await send('upload', {
  kind: 'video',
  city: 'Manisa',
  title: 'Film',
  mime: 'video/mp4',
  data: Buffer.from('0000ftyp' + 'x'.repeat(550000)).toString('base64'),
});
assert.ok(clip.data.id);
assert.ok((await read('clip/' + clip.data.id, 'can')).data.data.length > 480000);
const action = 'reaction/'+clip.data.id+'?kind=';
const replies = 'replies/'+clip.data.id;
for (const kind of ['heart','heart','save']) assert.equal((await send(action+kind,{},'can')).status,200);
assert.equal((await send(action+'purchase',{},'can')).status,400);
assert.equal((await send(replies,{text:'  '},'can')).status,400);
const comment = (await send(replies,{text:'Süper!'},'can')).data.rows[0];
assert.equal((await read(replies)).data.rows[0].text,'Süper!');
const saved = (await read('cards?kind=video&saved=1','can')).data.rows[0];
assert.deepEqual([saved.hearts,saved.replies,saved.saved,saved.hearted],[1,1,1,1]);
assert.equal((await read('cards?kind=video&saved=1')).data.rows.length,0);
assert.equal((await drop(replies+'/'+comment.id)).data.total,0);
await drop(action+'save','can');
assert.equal((await read('cards?kind=video&saved=1','can')).data.rows.length,0);
await drop('cards/' + clip.data.id);
assert.equal((await read('clip/' + clip.data.id, 'can')).status, 404);
assert.equal(sql.prepare('SELECT count(*) n FROM journey_media').get().n, 0);
console.log('Booking, approval, duplicate conversion, commission and clip access passed.');
// ── Parçalı video yükleme ve akış (video.js)
const raw = (path, init = {}, as = 'ayse') => worker.fetch(new Request('https://local' + path, { ...init, headers: { ...init.headers, ...(as ? { Authorization: 'Bearer ' + tokens[as] } : {}), 'cf-connecting-ip': '203.0.113.9' } }), env, { waitUntil: () => undefined });
const film = Buffer.alloc(2_500_123, 7);
film.write('ftypisom', 4, 'latin1');
for (let at = 16; at < film.length; at += 997) film[at] = at % 251;
const limits = (await read('video')).data;
assert.deepEqual([limits.max, limits.part, limits.left], [24_000_000, 1_080_000, 9], 'eski yükleme de günlük sınırdan sayılır');
assert.equal((await send('video', { size: 25_000_000 })).status, 413);
assert.equal((await send('video', { size: film.length, duration: 120_000 })).status, 413);
const upload = (await send('video', { size: film.length, duration: 8_000, width: 720, height: 1280 })).data.id;
const put = (n, body, as) => raw('/v1/journey/video/' + upload + '/' + n, { method: 'PUT', body }, as);
const slice = (n) => film.subarray(n * limits.part, (n + 1) * limits.part);
assert.equal((await put(0, slice(0), 'mert')).status, 404, 'başkasının yüklemesine yazılamaz');
assert.equal((await put(0, Buffer.alloc(limits.part, 1))).status, 415, 'video olmayan dosya');
assert.equal((await put(1, slice(0).subarray(9))).status, 400, 'eksik parça');
assert.equal((await put(3, slice(0))).status, 400);
assert.equal((await put(2, slice(2))).status, 200);
const poster = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(900, 5)]);
assert.equal((await put('poster', Buffer.alloc(900, 5))).status, 400);
assert.equal((await put('poster', Buffer.concat([poster, Buffer.alloc(95_000)]))).status, 413);
assert.equal((await put('poster', poster)).status, 200);
assert.equal((await send('video/' + upload, { title: 'Yeni an' })).status, 409, 'parçalar tamamlanmadan yayınlanmaz');
assert.deepEqual([(await put(0, slice(0))).status, (await put(1, slice(1))).status, (await put(1, slice(1))).status], [200, 200, 200]);
assert.ok(!(await read('cards?kind=video')).data.rows.some((row) => row.id === upload), 'yüklenirken sahibine de görünmez');
assert.ok(!(await operator('journey')).rows.some((row) => row.id === upload));
assert.equal((await send('video/' + upload, { title: 'Yeni an', city: '' })).status, 200);
const shown = (await read('cards?kind=video', 'can')).data.rows.find((row) => row.id === upload);
assert.deepEqual([shown.payload.size, shown.payload.duration, shown.city], [film.length, 8_000, '']);
const clipBytes = async (range, path = shown.stream) => { const response = await raw(path, { headers: range ? { Range: range } : {} }, null); return { status: response.status, range: response.headers.get('Content-Range'), body: Buffer.from(await response.arrayBuffer()) }; };
assert.deepEqual((await clipBytes()).body, film, 'bütün dosya');
assert.equal(shown.payload.poster, 1);
assert.ok((await clipBytes(undefined, shown.stream + '&p=1')).body.equals(poster));
for (const [from, to] of [[0, 1], [359_999, 360_000], [100, 1_500_000], [2_500_000, 2_500_122], [719_990, 2_500_122]]) {
  const part = await clipBytes('bytes=' + from + '-' + to);
  assert.deepEqual([part.status, part.range], [206, 'bytes ' + from + '-' + to + '/' + film.length]);
  assert.ok(part.body.equals(film.subarray(from, to + 1)), from + '-' + to);
}
assert.equal((await clipBytes('bytes=0-', shown.stream + '&w=1')).range, 'bytes 0-1079999/' + film.length);
assert.equal((await clipBytes('bytes=1080005-', shown.stream + '&w=1')).body.length, 1_079_995);
assert.equal((await clipBytes('bytes=0-')).body.length, film.length);
assert.ok((await clipBytes('bytes=-100')).body.equals(film.subarray(-100)));
assert.equal((await clipBytes('bytes=9999999-')).status, 416);
assert.equal((await clipBytes(undefined, shown.stream.replace(/s=../, 's=zz'))).status, 403);
assert.equal((await clipBytes(undefined, shown.stream.replace(/e=\d+/, 'e=' + (Date.now() - 1)))).status, 403);
assert.equal((await read('clip/' + upload, 'can')).status, 200);
// Eski kayıt (boyu yazılı değil) da akar.
const old = (await send('upload', { kind: 'video', city: 'Manisa', title: 'Eski', mime: 'video/mp4', data: film.subarray(0, 800_001).toString('base64') })).data.id;
const oldRow = (await read('cards?kind=video')).data.rows.find((row) => row.id === old);
assert.ok((await clipBytes('bytes=700000-900000', oldRow.stream)).body.equals(film.subarray(700_000, 800_001)));
// Sayfalama ve ortak Topluluk
assert.ok(!(await read('cards?kind=video&before=' + shown.created)).data.rows.some((row) => row.created >= shown.created));
assert.equal((await send('cards', { kind: 'club', city: 'Türkiye', title: 'Türkiye', detail: 'Merhaba' })).status, 200);
assert.equal((await read('cards?kind=club&city=')).data.rows[0].detail, 'Merhaba');
assert.equal((await read('cards?kind=route&city=')).status, 400);
// Yarım kalan yükleme temizlenir, yayınlanan kalır.
const half = (await send('video', { size: 5_000 })).data.id;
sql.prepare('UPDATE journey_cards SET created=created-4000000 WHERE id IN (?,?)').run(half, upload);
await worker.scheduled({ scheduledTime: Date.now() }, env);
assert.deepEqual(sql.prepare('SELECT id FROM journey_cards WHERE id IN (?,?)').all(half, upload).map((row) => row.id), [upload]);
env.VIDEO_STORE_LIMIT = '3000000';
assert.equal((await send('video', { size: 5_000 }, 'mert')).status, 507);
delete env.VIDEO_STORE_LIMIT;
await drop('cards/' + upload);
assert.equal((await clipBytes()).status, 404);
console.log('Parçalı video yükleme, imzalı akış, aralık istekleri ve temizlik geçti.');
const { hasRoute } = await import('./journeyStore.js');
const now = Date.now();
const expires = new Date(now + 600000).toISOString();
const info = {
  entitlements: { veyora_plus: { product_identifier: 'monthly', expires_date: expires } },
  subscriptions: { monthly: { expires_date: expires, is_sandbox: false } },
  non_subscriptions: { orvian_route_abc: [{ id: 'xyz', is_sandbox: false }] },
};
assert.equal(hasRoute(info, 'abc'), true);
assert.equal(hasRoute(info, 'something-else'), false);
info.subscriptions.monthly.is_sandbox = true;
info.non_subscriptions.orvian_route_abc[0].refunded_at = 'expired';
assert.equal(hasRoute(info, 'abc'), false);
assert.equal((await send('action/' + id, { kind: 'purchase' }, 'can')).status, 403);
console.log('Store evidence passed.');
