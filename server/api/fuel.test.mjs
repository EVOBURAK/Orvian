// Günün akaryakıt fiyatı (1 Ocak 2027). Sahte EPDK yanıtı, bellekte SQLite. Node 24+. Çalıştır: node server/api/fuel.test.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fuelRoute, fuelTick, pricesFrom, readResponse, refreshFuel, turkishDay } from './fuel.js';

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(query) { const stmt = sql.prepare(query); let args = [];
  return { bind(...v) { args = [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))]; return this; },
    first: async () => stmt.get(...args), all: async () => ({ results: stmt.all(...args) }), run: async () => stmt.run(...args) }; } };
const env = { DB };
const row = (fuel, price, unit = 'Litre') => ({ 'Yakıt': fuel, Fiyat: price, 'Ölçü Birimi': unit, Tarih: '2027-01-01' });
const petrol = { data: [row('Kurşunsuz Benzin 95 Oktan', 77.5425), row('Motorin', 86.055), row('Kalorifer Yakıtı', 58.8, 'Kilogram')] };
const gas = { data: [row('Dökme LPG (Mix)', 102.55, 'Kilogram'), row('Otogaz', 47.55875), row('Tüplü LPG 12 KG', 1843.3, 'Adet')] };
assert.deepEqual(pricesFrom(petrol, gas), { benzin: 77.54, dizel: 86.06, lpg: 47.56 });
assert.deepEqual(pricesFrom({ data: [row('Motorin', 4), row('Otogaz', 'x')] }, null, { data: 'yok' }), {});

// Ham yanıt: düz, parçalı (UTF-8 harf iki parçaya bölünse de) ve hatalı.
const bytes = (text) => new TextEncoder().encode(text);
const answer = JSON.stringify(petrol), raw = bytes(answer);
assert.deepEqual(readResponse(bytes('HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n' + answer)), petrol);
const cut = bytes(answer.slice(0, answer.indexOf('ı'))).length + 1;
const joined = Buffer.concat([bytes('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n' + cut.toString(16) + '\r\n'), raw.subarray(0, cut),
  bytes('\r\n' + (raw.length - cut).toString(16) + '\r\n'), raw.subarray(cut), bytes('\r\n0\r\n\r\n')]);
assert.deepEqual(readResponse(new Uint8Array(joined)), petrol);
assert.throws(() => readResponse(bytes('HTTP/1.1 429 Too Many\r\n\r\n{}')), /429/);
assert.throws(() => readResponse(bytes('')), /yanıt yok/);

// Gün Türkiye'ye göre: UTC 31 Aralık 22.00 orada 1 Ocak.
const now = Date.parse('2026-12-31T22:00:00Z');
assert.equal(turkishDay(now), '2027-01-01');
const helpers = { json: (body, status = 200) => new Response(JSON.stringify(body), { status }), fail: (status, error) => new Response(JSON.stringify({ error }), { status }), limited: async () => false };
const asked = [];
let today = true, lpgDown = false;
const ask = async (path, day) => { asked.push([path, day]);
  if (day === '2027-01-01' && !today) return { data: [] };
  if (path.startsWith('lpg')) { if (lpgDown) throw new Error('EPDK 429'); return gas; }
  return petrol; };

// İlk istek fiyatı kendisi getirir, sonrakiler saklanandan okur.
const first = await fuelRoute(env, helpers, now, ask);
assert.equal(first.status, 200);
assert.match(first.headers.get('Cache-Control'), /max-age=1800/);
assert.deepEqual(await first.json(), { date: '2027-01-01', source: 'EPDK', prices: { benzin: 77.54, dizel: 86.06, lpg: 47.56 } });
assert.equal(asked.length, 2);
await fuelRoute(env, helpers, now, ask);
assert.equal(asked.length, 2, 'saklanan varken EPDK’ya gidilmez');

// Zamanlanmış iş: 24 saatte 48 tur, turda en çok tek istek; fiyat eldeyken üç saatte her bülten bir kez.
const HALF = 1_800_000;
asked.length = 0;
for (let turn = 0; turn < 6; turn += 1) { const before = asked.length; await fuelTick(env, now + turn * HALF, ask); assert.ok(asked.length - before <= 1, 'turda tek istek'); }
assert.deepEqual(asked.map(([path]) => path.slice(0, 3)).sort(), ['lpg', 'pet']);

// LPG bülteni gelmezse benzin yenilenir, LPG son bilinen fiyatında kalır.
lpgDown = true;
for (let turn = 0; turn < 6; turn += 1) await fuelTick(env, now + 26 * 3_600_000 + turn * HALF, ask);
const next = await (await fuelRoute(env, helpers, now + 26 * 3_600_000, ask)).json();
assert.deepEqual([next.date, next.prices.lpg, next.prices.benzin], ['2027-01-02', 47.56, 77.54]);

// Bugünkü bülten yayımlanmadıysa dünkü yazılır.
sql.exec('DELETE FROM fuel_prices'); lpgDown = false; today = false;
assert.equal(await refreshFuel(env, now, ask), true);
assert.equal(sql.prepare('SELECT day FROM fuel_prices').get().day, '2026-12-31');
// Yalnız LPG bülteni gecikirse benzin bugünden, LPG dünden gelir.
sql.exec('DELETE FROM fuel_prices');
await refreshFuel(env, now, async (path, day) => path.startsWith('lpg') ? (day === '2027-01-01' ? { data: [] } : gas) : petrol);
const mixed = await (await fuelRoute(env, helpers, now, ask)).json();
assert.deepEqual([mixed.date, mixed.prices], ['2027-01-01', { benzin: 77.54, dizel: 86.06, lpg: 47.56 }]);
// Gerçekte olan (1 Ocak 2027): bugünün LPG bülteni boş, kapı peş peşe ikinci isteği 429 ile çeviriyor. En geç ikinci turda dünkü gelir.
sql.exec('DELETE FROM fuel_prices');
let lastAsk = 0, at = now;
const gate = async (path, day) => { if (at - lastAsk < 60_000) throw new Error('EPDK 429'); lastAsk = at;
  return path.startsWith('lpg') ? (day === '2026-12-31' ? gas : { data: [] }) : petrol; };
await refreshFuel(env, at, gate);
assert.equal((await (await fuelRoute(env, helpers, now, gate)).json()).prices.lpg, undefined);
for (const turn of [1, 2]) { at = now + turn * HALF; await fuelTick(env, at, gate); }
assert.equal((await (await fuelRoute(env, helpers, now, gate)).json()).prices.lpg, 47.56);
sql.exec("DELETE FROM fuel_prices WHERE day = '2027-01-01'"); sql.exec("UPDATE fuel_prices SET benzin = 77.54, dizel = 86.06");

// Geçen haftanın fiyatı karşılaştırma için gelir; çok eski fiyat güncel diye verilmez; hiçbiri yoksa 503.
sql.prepare('INSERT INTO fuel_prices VALUES (?,?,?,?,?)').run('2026-12-20', 75, 84, 46, 1);
assert.deepEqual((await (await fuelRoute(env, helpers, now, ask)).json()).week, { benzin: 75, dizel: 84, lpg: 46 });
assert.equal((await fuelRoute(env, helpers, now + 20 * 86_400_000, ask)).status, 503);
sql.exec('DELETE FROM fuel_prices');
assert.equal((await fuelRoute(env, helpers, now, async () => { throw new Error('kapalı'); })).status, 503);
console.log('Yakıt fiyatı: bülten okuma, ham yanıt, saklama, eksik bülten ve eski fiyat denetimi geçti.');
