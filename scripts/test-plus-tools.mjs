// node scripts/test-plus-tools.mjs
// Garaj, yakıt defteri, en iyi kalkış saati, sürüş raporu ve araç gövdeleri: ağsız, saf hesaplar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

process.env.TZ = 'Europe/Istanbul';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const inert = new Proxy(function () {}, { get: (_, key) => key === '__esModule' ? false : key === Symbol.toPrimitive ? () => '' : inert, apply: () => inert, construct: () => inert });
const original = Module._load;
Module._load = function load(request, parent, main) {
  if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
  if (/^(expo-|@expo|react-native|@react-native|@react-navigation)/.test(request) || request === 'react') return inert;
  return original.call(this, request, parent, main);
};
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (module, file) => module._compile(ts.transpile(readFileSync(file, 'utf8'),
    { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
}
// Metro gibi: aynı adlı .ts, .json'dan önce gelir (turkeyPlaces.ts / turkeyPlaces.json).
for (const ext of ['.js', '.json', '.node']) { const run = Module._extensions[ext]; delete Module._extensions[ext]; Module._extensions[ext] = run; }
for (const ext of ['.webp', '.png', '.jpg']) Module._extensions[ext] = (module) => { module.exports = 1; };
const src = (name) => require(path.join(root, 'src', name));

const { scoreDeparture, rankDepartures, inBusyCity } = src('services/bestTime.ts');
const { driveMonth, drivesCsv } = src('services/driveLog.ts');
const { carColors, carName, driveFuel, knowsCar, listEstimate, measuredConsumption, wearFactor } = src('services/garage.ts');
const { estimateFuel, petrolOf, unitPrice } = src('services/tripInsights.ts');
const { nextRest, resting, storyOf } = src('services/plusSpots.ts');
const { readBulletin } = src('services/fuelPrices.ts');
const { bodyOf, carBrands, engineFactor, knownConsumption, modelFuels, suggestModels, findBrand } = src('data/carModels.ts');
const { carBodies, carSvg } = src('data/carBodies.ts');

test('marka ve model', () => {
  assert.equal(findBrand('fiat'), 'Fiat');
  assert.equal(findBrand('şkoda') ?? findBrand('skoda'), 'Škoda');
  assert.ok(knownConsumption('Fiat', 'Egea Cross 1.4', 'benzin') > 4);
  assert.equal(knownConsumption('Fiat', 'Yok Böyle Model', 'benzin'), undefined);
  assert.ok(!modelFuels('Togg', 'T10X').includes('benzin'));
  for (const brand of carBrands) for (const model of suggestModels(brand, '')) {
    const fuels = modelFuels(brand, model);
    assert.ok(fuels.length, brand + ' ' + model);
    for (const fuel of fuels) {
      const value = knownConsumption(brand, model, fuel);
      assert.ok(value >= 1.5 && value <= (fuel === 'elektrik' ? 35 : 20), `${brand} ${model} ${fuel}: ${value}`);
    }
  }
});

test('gövde modelden seçilir', () => {
  for (const [brand, model, body] of [['Fiat', 'Egea', 'sedan'], ['Renault', 'Clio', 'hatchback'], ['Dacia', 'Duster', 'suv'], ['Toyota', 'Hilux', 'pikap'], ['Volkswagen', 'Transporter', 'minivan'],
    ['Honda', 'CBR 650R', 'motosiklet'], ['Yamaha', 'MT-07', 'motosiklet'], ['Honda', 'CR-V', 'suv'], ['BMW', 'X1 sDrive', 'suv'], ['MG', 'ZS EV', 'suv'], ['Audi', 'TT', 'spor'], ['Audi', 'A3', 'hatchback'],
    ['Togg', 'T10X', 'suv'], ['Tofaş', 'Şahin', 'sedan'], ['BMW', '3 Serisi', 'sedan'], ['BMW', '1 Serisi', 'hatchback'], [undefined, undefined, 'hatchback']]) assert.equal(bodyOf(brand, model), body, brand + ' ' + model);
});

test('araç çizimleri: her gövde ve renkte sağlam SVG', () => {
  for (const body of Object.keys(carBodies)) for (const { paint } of Object.values(carColors)) {
    const svg = carSvg(body, paint);
    assert.ok(!/NaN|undefined/.test(svg), body);
    assert.match(paint, /^#[0-9A-F]{6}$/);
    assert.equal((svg.match(/<g[ >]/g) ?? []).length, (svg.match(/<\/g>/g) ?? []).length, body);
  }
});

test('tüketim: yaş, kilometre ve yakıt defteri', () => {
  assert.equal(wearFactor(50_000, 'benzin'), 1);
  assert.ok(wearFactor(280_000, 'benzin') > 1.03 && wearFactor(5_000_000, 'dizel') <= 1.08);
  assert.equal(wearFactor(300_000, 'elektrik'), 1);
  const young = listEstimate({ brand: 'Fiat', model: 'Egea', fuel: 'benzin' }), old = listEstimate({ brand: 'Fiat', model: 'Egea', fuel: 'benzin', year: 2005, km: 250_000 });
  assert.ok(old > young);
  const fill = (km, amount) => ({ id: String(km), car: 'a', at: km, km, amount });
  assert.equal(measuredConsumption([fill(1_000, 40)]), undefined);
  assert.equal(measuredConsumption([fill(1_000, 40), fill(1_050, 5)]), undefined);
  assert.deepEqual(measuredConsumption([fill(1_600, 36), fill(1_000, 40), fill(2_000, 28)]), { consumption: 6.4, distance: 1_000, used: 64 });
  const car = { id: 'a', fuel: 'benzin', consumption: 7, price: 50 };
  const trip = driveFuel(car, 100_000, 3_600);
  assert.ok(trip.fuel > 5 && trip.fuel < 9 && trip.unit === 'L');
  assert.ok(Math.abs(trip.cost - trip.fuel * 50) < 1.5);
});

test('iki depolu araç, günün fiyatı ve motor', () => {
  const prices = { benzin: 80, dizel: 85, lpg: 45 }, road = { distanceMeters: 100_000, durationSeconds: 5_143, steps: [] }; // 70 km/s
  const plain = estimateFuel(road, { fuel: 'benzin', consumption: 7 }, 0, prices);
  assert.ok(Math.abs(plain.cost - plain.amount * 80) < 1e-9 && plain.petrol === undefined);
  const lpg = estimateFuel(road, { fuel: 'lpg', consumption: 10 }, 0, prices);
  // İlk 2 km benzin, gerisi gaz; hepsi benzin olsaydı tutar daha yüksek.
  assert.ok(Math.abs(lpg.petrol - 0.02 * 8 * 0.92) < 1e-9 && Math.abs(lpg.amount - 0.98 * 10 * 0.92) < 1e-9);
  assert.ok(Math.abs(lpg.cost - (lpg.amount * 45 + lpg.petrol * 80)) < 1e-9 && Math.abs(lpg.petrolOnlyCost - 8 * 0.92 * 80) < 1e-9);
  // 1 km'lik yolda gaza hiç geçilmez.
  assert.equal(estimateFuel({ ...road, distanceMeters: 1_000, durationSeconds: 60 }, { fuel: 'lpg', consumption: 10 }, 0, prices).amount, 0);
  assert.equal(petrolOf({ consumption: 10 }), 8);
  assert.equal(petrolOf({ consumption: 10, petrol: 7.2 }), 7.2);
  // Fiyat sırası: sabitlenen, günün fiyatı, son girilen.
  assert.equal(unitPrice({ fuel: 'benzin', price: 50 }, prices), 80);
  assert.equal(unitPrice({ fuel: 'benzin', price: 50, ownPrice: true }, prices), 50);
  assert.equal(unitPrice({ fuel: 'benzin', price: 50 }), 50);
  assert.equal(unitPrice({ fuel: 'hibrit' }, prices), 80);
  assert.equal(unitPrice({ fuel: 'elektrik', price: 9 }, prices), 9);
  assert.equal(unitPrice({ fuel: 'lpg' }), undefined);
  // LPG defteri: benzin dolumları gazın tüketimine karışmaz.
  const fill = (km, amount, petrol) => ({ id: km + '-' + petrol, car: 'a', at: km, km, amount, petrol });
  assert.equal(measuredConsumption([fill(1_000, 40), fill(1_300, 20, true), fill(1_500, 45)]).consumption, 9);
  // Motor hacmi ve vites tahmini az oynatır.
  const car = { brand: 'Fiat', model: 'Egea', fuel: 'benzin' };
  assert.ok(listEstimate({ ...car, engine: 2 }) > listEstimate(car) && listEstimate({ ...car, engine: 1 }) < listEstimate(car));
  assert.ok(listEstimate({ ...car, gearbox: 'otomatik' }) >= listEstimate(car));
  assert.equal(engineFactor({ engine: 3, fuel: 'elektrik', body: 'sedan' }), 1);
  assert.equal(carName({ name: 'Bizim Egea', brand: 'Fiat' }), 'Bizim Egea');
  assert.ok(!knowsCar({ fuel: 'benzin' }) && knowsCar({ fuel: 'lpg' }));
});
test('uygulama içi Plus kartları: kapatınca dinlenir, üçüncüde gelmez', () => {
  const now = 1_798_000_000_000, day = 86_400_000;
  assert.equal(resting(undefined, now), false);
  const first = nextRest(undefined, now);
  assert.ok(resting(first, now + 20 * day) && !resting(first, now + 22 * day));
  const third = nextRest(nextRest(first, now), now);
  assert.ok(resting(third, now + 900 * day));
  assert.equal(new Set([0, 7, 14, 21].map((days) => storyOf(now + days * day))).size, 4);
});
test('fiyat bülteni', () => {
  const now = Date.parse('2027-01-01T10:00:00Z');
  assert.deepEqual(readBulletin({ date: '2027-01-01', prices: { benzin: 77.54, dizel: 'x', lpg: 47.56 } }, now), { date: '2027-01-01', prices: { benzin: 77.54, dizel: undefined, lpg: 47.56 } });
  assert.equal(readBulletin({ date: '2026-12-01', prices: { benzin: 77 } }, now), undefined);
  for (const bad of [null, {}, { date: 'dün', prices: { benzin: 7 } }, { date: '2027-01-01', prices: {} }]) assert.equal(readBulletin(bad, now), undefined);
});

const day = (hour) => new Date(2027, 0, 13, hour).getTime(); // Çarşamba
/** İki noktalı yol, saatlik hava: `rain(saat)` o saatin yağışı (mm). */
function forecast(from, hours, code = () => 1, rain = () => 0) {
  const time = Array.from({ length: hours }, (_, index) => from / 1000 + index * 3_600);
  const hourly = { time, temperature_2m: time.map(() => 12), weather_code: time.map((at) => code(new Date(at * 1000).getHours())), precipitation: time.map((at) => rain(new Date(at * 1000).getHours())),
    wind_gusts_10m: time.map(() => 10), visibility: time.map(() => 20_000) };
  const samples = [{ along: 0, atSeconds: 0, point: { latitude: 38.6, longitude: 27.4 } }, { along: 100_000, atSeconds: 4_500, point: { latitude: 38.4, longitude: 28.2 } }];
  return { samples, hours: [hourly, hourly] };
}
test('en iyi kalkış saati', () => {
  const quiet = { busyStart: false, busyFinish: false };
  const clear = forecast(day(0), 60);
  assert.equal(scoreDeparture(clear, day(11), 4_500, quiet).score, 100);
  assert.deepEqual(scoreDeparture(clear, day(2), 4_500, quiet).reasons, ['late']);
  // Hafta içi sabah çıkışı yalnız büyükşehirde puan düşürür.
  assert.equal(scoreDeparture(clear, day(9), 4_500, quiet).score, 100);
  assert.deepEqual(scoreDeparture(clear, day(9), 4_500, { busyStart: true, busyFinish: false }).reasons, ['rush']);
  // Öğleden sonraki sağanaktan önce çıkılır.
  const stormy = forecast(day(0), 60, (hour) => (hour >= 13 && hour < 18 ? 95 : 1), (hour) => (hour >= 13 && hour < 18 ? 9 : 0));
  const ranked = rankDepartures(stormy, day(14) + 600_000, 4_500, quiet);
  assert.ok(ranked.best.at > day(17), 'fırtına bitmeden önerildi');
  assert.ok(scoreDeparture(stormy, day(14), 4_500, quiet).score < 50);
  // Her şey iyiyken beklenmez.
  assert.equal(rankDepartures(clear, day(10) + 60_000, 4_500, quiet).best.at, day(10) + 60_000);
  // Tahminin bittiği saatler listeye girmez.
  assert.equal(scoreDeparture(clear, day(0) + 200 * 3_600_000, 4_500, quiet), undefined);
  assert.ok(inBusyCity({ latitude: 41.01, longitude: 28.98 }) && !inBusyCity({ latitude: 38.61, longitude: 27.43 }));
});

test('sürüş raporu ve tablo', () => {
  const at = (month, date, hour) => new Date(2026, month, date, hour).getTime();
  const drive = (id, startedAt, meters, minutes, more) => ({ id, to: 'Yer ' + id, mode: 'Araç', startedAt, endedAt: startedAt + minutes * 60_000, meters, ...more });
  const drives = [drive('1', at(10, 3, 9), 60_000, 60, { fuel: 4.2, unit: 'L', cost: 210, work: true }), drive('2', at(10, 3, 18), 40_000, 40, { fuel: 2.8, unit: 'L', cost: 140 }),
    drive('3', at(10, 30, 23), 2_000, 30, { mode: 'Yaya' }), drive('4', at(11, 1, 0), 10_000, 10, { fuel: 1.7, unit: 'kWh' })];
  const month = driveMonth(drives, at(10, 1, 0));
  assert.equal(month.count, 3);
  assert.equal(month.meters, 102_000);
  assert.equal(month.days.length, 30);
  assert.equal(month.days[2], 100_000);
  assert.equal(month.days[29], 2_000);
  assert.equal(month.speed, 60);
  assert.equal(month.cost, 350);
  assert.equal(month.workMeters, 60_000);
  assert.ok(Math.abs(month.fuel.L - 7) < 1e-9 && !month.fuel.kWh);
  assert.equal(month.longest.id, '1');
  assert.equal(driveMonth([], at(1, 1, 0)).days.length, 28);
  const csv = drivesCsv([drive('5', at(10, 5, 8), 12_340, 21, { to: '=HYPERLINK("x");Kale', fuel: 1.25, unit: 'L' }), drives[0]], { head: ['Tarih', 'Saat'], work: 'İş', personal: 'Özel', mode: (mode) => mode });
  const lines = csv.split('\r\n');
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  assert.match(lines[1], /^03\.11\.2026;09:00;Yer 1;Araç;60;60;4,2;L;210;;İş$/);
  assert.ok(lines[2].includes('" =HYPERLINK(""x"");Kale"') && lines[2].includes(';12,3;21;1,25;L;;;Özel'), lines[2]);
});

test('ücretsiz haklar: hafta pazartesi, ay ayın birinde yenilenir', async () => {
  const gate = src('services/plusGate.ts');
  const { quotas } = src('data/plus.ts');
  const opened = [];
  const stop = gate.plusHosts.add((feature) => opened.push(feature));
  const warned = [];
  const quiet = gate.plusSpent.add(({ feature, left }) => warned.push(feature + left));
  const RealDate = Date;
  const at = (text) => { const fixed = new RealDate(text).getTime(); globalThis.Date = class extends RealDate { constructor(...rest) { if (rest.length) super(...rest); else super(fixed); } static now() { return fixed; } }; };
  const settle = () => new Promise((done) => setImmediate(done));
  try {
    at('2026-12-30T12:00:00+03:00'); // çarşamba
    // Satış yokken ya da üyede sınır yok.
    gate.setPlusGate(undefined);
    assert.equal(gate.plusNeeded('newTrip'), false);
    assert.equal(gate.plusOnly(true, 'dayPlan'), false);
    gate.setPlusGate('ali');
    for (let i = 0; i < quotas.newTrip.n; i += 1) { assert.equal(gate.newTripNeedsPlus([]), false); gate.countPlus('newTrip'); await settle(); }
    assert.equal(gate.newTripNeedsPlus([]), true);
    for (let i = 0; i < quotas.ask.n; i += 1) { assert.equal(gate.plusNeeded('ask'), false); gate.countPlus('ask'); await settle(); }
    assert.equal(gate.plusNeeded('ask'), true);
    assert.equal(gate.plusOnly(true, 'dayPlan'), true);
    assert.deepEqual(opened, ['newTrip', 'ask', 'dayPlan']);
    // Haber: iki haklı işte sonuncudan önce ve bitince, on haklı soruda üç kalınca da.
    assert.deepEqual(warned, ['newTrip1', 'newTrip0', 'ask3', 'ask1', 'ask0']);
    // Sunucu "doldu" dediyse kart açılır, ayrıca haber gelmez.
    assert.equal(gate.plusRefusal({ plus: true }, 'fills'), true); await settle();
    assert.equal(opened.pop(), 'fills'); assert.equal(warned.length, 5);
    assert.equal(gate.renewsOn('ask').getDate(), 4);
    assert.equal(gate.renewsOn('newTrip').getMonth(), 0);
    // Öbür hesap kendi hakkıyla başlar.
    gate.setPlusGate('veli'); assert.equal(gate.plusNeeded('ask'), false); gate.setPlusGate('ali');
    at('2027-01-01T00:01:00+03:00'); // yeni ay, aynı hafta
    assert.equal(gate.newTripNeedsPlus([]), false);
    assert.equal(gate.plusNeeded('ask'), true);
    // Aynı anda üç gezi duruyorsa aylık hak olsa da yenisi açılmaz; biten gezi sayılmaz.
    const trip = (startDate) => ({ startDate, days: [{}, {}] });
    assert.equal(gate.newTripNeedsPlus([trip('2027-02-01'), trip('2027-03-01'), trip('2026-01-01')]), false);
    assert.equal(gate.newTripNeedsPlus([trip('2027-02-01'), trip('2027-03-01'), trip('2027-04-01')]), true);
    at('2027-01-03T23:59:00+03:00'); assert.equal(gate.plusNeeded('ask'), true); // pazar
    at('2027-01-04T00:01:00+03:00'); assert.equal(gate.plusNeeded('ask'), false); // pazartesi
    assert.equal(gate.renewsOn('ask').getDate(), 11);
  } finally { globalThis.Date = RealDate; stop?.(); quiet?.(); gate.setPlusGate(undefined); }
});
