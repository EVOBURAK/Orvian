// src/routing testleri — modül React Native olmadan doğrudan Node'da çalışır (bağımsızlığın kanıtı).
// Kullanım: npm run test:routing            (çevrimdışı: motor + oturum simülasyonu)
//           npm run test:routing -- --live  (ek olarak gerçek OSRM/Valhalla ile Türkiye rotaları)
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

// Uygulamadaki gibi uzantısız içe aktarmalar (./engine → ./engine.ts).
registerHooks({ resolve(spec, ctx, next) {
  try { return next(spec, ctx); } catch (error) {
    for (const ext of ['.ts', '/index.ts']) { try { return next(spec + ext, ctx); } catch { /* sonraki */ } }
    throw error;
  }
} });
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const R = await import(pathToFileURL(path.join(root, 'src', 'routing', 'index.ts')).href);
// Hesap çekirdeği yalnız Rust (core/orvian-core): Node'da node:ffi ile yüklenir, uygulamadakiyle aynı köprü.
const { nodeCore } = await import(pathToFileURL(path.join(root, 'scripts', 'lib', 'orvian-core-node.mjs')).href);
const { routingKernelsFor } = await import(pathToFileURL(path.join(root, 'src', 'core', 'routingKernels.ts')).href);
R.setRoutingKernels(routingKernelsFor(nodeCore));
const live = process.argv.includes('--live');

// Kuzeye giden 2 km'lik düz yol (Manisa çevresi), 20 m aralıklı noktalar.
const start = { latitude: 38.60, longitude: 27.43 };
const line = Array.from({ length: 101 }, (_, i) => ({ latitude: start.latitude + (i * 20) / 111_000, longitude: start.longitude }));
const destination = line.at(-1);
const route = {
  id: 'r', label: 'Test', distanceMeters: 2000, durationSeconds: 200, coordinates: line,
  steps: [
    { instruction: 'Yola çık.', distanceMeters: 1000, durationSeconds: 100, location: line[0] },
    { instruction: 'Sağa dön.', distanceMeters: 1000, durationSeconds: 100, location: line[50], cue: 'right' },
    { instruction: 'Varış noktasına ulaştın.', distanceMeters: 0, durationSeconds: 0, location: line[100], cue: 'arrive' },
  ],
};
const east = (point, meters) => ({ latitude: point.latitude, longitude: point.longitude + meters / (111_000 * Math.cos((point.latitude * Math.PI) / 180)) });

test('geo: Manisa–İzmir kuş uçuşu ~30 km', () => {
  const d = R.distanceMeters({ latitude: 38.6148, longitude: 27.4265 }, { latitude: 38.4189, longitude: 27.1287 });
  assert.ok(d > 33_000 && d < 36_000, String(d));
});

test('motor: rotaya oturtma, sıradaki manevra, varış', () => {
  const model = R.buildNav(route);
  const p = R.locate(model, east(line[25], 8));
  assert.ok(Math.abs(p.along - 500) < 5, 'along ' + p.along);
  assert.ok(p.offset > 6 && p.offset < 10);
  assert.equal(p.next?.cue, 'right');
  assert.ok(Math.abs(p.toManeuver - 500) < 5);
  assert.equal(R.locate(model, line[99]).arrived, true);
});

test('motor: rotadan çıkış histerezisi', () => {
  const model = R.buildNav(route);
  const far = R.locate(model, east(line[30], 90));
  assert.equal(R.isOffRoute(far, 10, false, false), true);
  const back = R.locate(model, east(line[30], 50));
  assert.equal(R.isOffRoute(back, 10, false, false), false, 'tolerans içinde');
  assert.equal(R.isOffRoute(back, 10, false, true), true, 'çıkmışken %70 içine dönmeden rotada sayılmaz');
});

function drive({ planner, faster } = {}) {
  let clock = 1_000_000;
  const calls = [];
  const session = new R.NavigationSession({
    route, destination, mode: 'Araç', avoidTolls: false, now: () => clock, checkFasterRoutes: faster ?? false,
    planner: async (points, ...rest) => { calls.push(points); return planner ? planner(points, ...rest) : [route]; },
  });
  const at = (point, extra = {}) => session.update({ ...point, accuracy: 8, speed: 12, heading: 0, at: clock, ...extra });
  const tick = (ms) => { clock += ms; };
  return { session, at, tick, calls };
}

test('oturum: ilerleme ve kat edilen yol', () => {
  const { session, at, tick } = drive();
  for (let i = 0; i <= 50; i += 5) { at(line[i]); tick(1000); }
  const s = session.snapshot;
  assert.ok(Math.abs(s.progress.along - 1000) < 5);
  assert.ok(Math.abs(s.travelledMeters - 1000) < 10, 'yol ' + s.travelledMeters);
  assert.equal(s.offRoute, false);
});

test('oturum: anlık GPS sıçraması yeniden rota hesaplatmaz, kalıcı çıkış hesaplatır', async () => {
  const { session, at, tick, calls } = drive();
  at(line[10]); tick(1000);
  at(east(line[12], 150)); tick(1000);           // tek sıçrama
  at(line[14]); tick(1000);
  assert.equal(calls.length, 0, 'sıçramada rota yok');
  for (let i = 0; i < 6; i += 1) { at(east(line[16 + i], 200)); tick(1500); }  // 3+ ölçüm ve 5+ sn dışarıda
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.length, 1, 'tek yeniden rota');
  assert.deepEqual(calls[0].at(-1), destination);
  assert.equal(session.snapshot.revision, 1);
});

test('oturum: zayıf GPS (doğruluk > 80 m) rotadan çıkış saydırmaz', async () => {
  const { at, tick, calls } = drive();
  at(line[10]); tick(1000);
  for (let i = 0; i < 8; i += 1) { at(east(line[12 + i], 200), { accuracy: 120 }); tick(1500); }
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.length, 0);
});

test('oturum: varış', () => {
  const { session, at, tick } = drive();
  at(line[95]); tick(1000);
  at(line[99]); tick(1000);
  assert.equal(session.snapshot.arrived, true);
});

test('oturum: radar uyarısı 800 m kala, hız sınırıyla; geçince susar', () => {
  const { session, at, tick } = drive();
  session.setCameras([{ point: east(line[80], 10), maxspeed: 70 }, { point: east(line[60], 300) }]); // ikincisi rotadan uzak
  assert.equal(session.cameraCount, 1);
  at(line[30]); tick(1000);
  assert.equal(session.snapshot.camera, undefined, '1000 m uzakta henüz uyarı yok');
  at(line[45]); tick(1000);
  assert.equal(session.snapshot.camera?.maxspeed, 70);
  assert.ok(Math.abs(session.snapshot.camera.distance - 700) < 10);
  const key = session.snapshot.camera.key;
  at(line[50]); tick(1000);
  assert.equal(session.snapshot.camera?.key, key, 'aynı kamera aynı anahtar (ses bir kez)');
  at(line[85]); tick(1000);
  assert.equal(session.snapshot.camera, undefined, 'geçildi');
});

test('oturum: kısa kalan yolda daha hızlı yol araması yapılmaz', async () => {
  let clock = 1_000_000;
  let asked = 0;
  const session = new R.NavigationSession({ route, destination, mode: 'Araç', avoidTolls: false, now: () => clock, planner: async () => { asked += 1; return [route]; } });
  session.update({ ...line[2], accuracy: 8, speed: 12, heading: 0, at: clock });
  clock += 3 * 60_000 + 1000;
  session.update({ ...line[3], accuracy: 8, speed: 12, heading: 0, at: clock });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(asked, 0, '2 km / 200 sn kalan yolda sunucuya sorulmaz');
});

test('oturum: daha hızlı yol önerilir (3+ dk, %8+, farklı güzergâh); kabul edilince rota değişir', async () => {
  // 6 km, 25 dk'lık rota; alternatif 900 m doğudan, 10 dk.
  const long = Array.from({ length: 301 }, (_, i) => ({ latitude: start.latitude + (i * 20) / 111_000, longitude: start.longitude }));
  const slow = { ...route, id: 'slow', distanceMeters: 6000, durationSeconds: 1500, coordinates: long,
    steps: [{ instruction: 'Yola çık.', distanceMeters: 6000, durationSeconds: 1500, location: long[0] }, { instruction: 'Varış.', distanceMeters: 0, durationSeconds: 0, location: long[300], cue: 'arrival' }] };
  const fast = { ...slow, id: 'fast', durationSeconds: 600, coordinates: long.map((p) => east(p, 900)) };
  let clock = 1_000_000;
  const session = new R.NavigationSession({ route: slow, destination: long[300], mode: 'Araç', avoidTolls: false, now: () => clock, planner: async () => [fast] });
  session.update({ ...long[5], accuracy: 8, speed: 12, heading: 0, at: clock });
  clock += 2 * 60_000;
  session.update({ ...long[10], accuracy: 8, speed: 12, heading: 0, at: clock });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(session.snapshot.fasterRoute, undefined, 'ilk 3 dakikada kontrol yok');
  clock += 60_000 + 1000;
  session.update({ ...long[15], accuracy: 8, speed: 12, heading: 0, at: clock });
  await new Promise((resolve) => setTimeout(resolve, 10));
  const offer = session.snapshot.fasterRoute;
  assert.ok(offer, 'öneri geldi');
  assert.ok(offer.savedSeconds >= 180, 'kazanç ' + offer.savedSeconds);
  session.acceptFasterRoute();
  assert.equal(session.snapshot.route.id, 'fast');
  assert.equal(session.snapshot.revision, 1);
  assert.equal(session.snapshot.fasterRoute, undefined);
});

test('oturum: aynı güzergâhın tahmin farkı öneri sayılmaz', async () => {
  const long = Array.from({ length: 301 }, (_, i) => ({ latitude: start.latitude + (i * 20) / 111_000, longitude: start.longitude }));
  const slow = { ...route, id: 'slow', distanceMeters: 6000, durationSeconds: 1500, coordinates: long,
    steps: [{ instruction: 'Yola çık.', distanceMeters: 6000, durationSeconds: 1500, location: long[0] }, { instruction: 'Varış.', distanceMeters: 0, durationSeconds: 0, location: long[300], cue: 'arrival' }] };
  let clock = 1_000_000;
  const session = new R.NavigationSession({ route: slow, destination: long[300], mode: 'Araç', avoidTolls: false, now: () => clock, planner: async () => [{ ...slow, id: 'same', durationSeconds: 500 }] });
  session.update({ ...long[5], accuracy: 8, speed: 12, heading: 0, at: clock });
  clock += 3 * 60_000 + 1000;
  session.update({ ...long[15], accuracy: 8, speed: 12, heading: 0, at: clock });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(session.snapshot.fasterRoute, undefined);
});

test('oturum: rotadan çok uzaklaşınca yeniden rota 2 sn içinde (eskiden en az 5 sn)', async () => {
  const { at, tick, calls } = drive();
  at(line[10]); tick(1000);
  at(east(line[12], 300)); tick(1000);
  at(east(line[14], 300)); tick(1000);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.length, 0, '1 sn sonra henüz değil');
  at(east(line[16], 300)); tick(1000);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.length, 1, '2 sn dışarıda: yeniden rota');
});

test('oturum: rotanın tersine gidince yeniden rota, gidiş yönüyle istenir', async () => {
  const headings = [];
  const { session, at, tick, calls } = drive({ planner: async (points, mode, avoidTolls, signal, heading) => { headings.push(heading); return [route]; } });
  for (const i of [10, 12, 14, 16]) { at(line[i]); tick(1000); }
  assert.equal(session.snapshot.offRoute, false);
  for (const i of [14, 12, 10, 8]) { at(line[i], { heading: 180 }); tick(1000); }
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(calls.length, 1, 'ters yönde 2+ sn: yeniden rota');
  assert.ok(Math.abs(headings[0] - 180) < 5, 'güneye gidiş yönü: ' + headings[0]);
});

test('oturum: rotada ileri giderken GPS yönü 0 (Android) ters yön saydırmaz', async () => {
  // Rota güneye gidiyor, Android yönü bilmediği için 0 (kuzey) veriyor: hareket yönü esas alınır.
  const south = [...line].reverse();
  const back = { ...route, coordinates: south, steps: route.steps.map((step, i) => ({ ...step, location: south[[0, 50, 100][i]] })) };
  let clock = 1_000_000;
  let asked = 0;
  const session = new R.NavigationSession({ route: back, destination: south[100], mode: 'Araç', avoidTolls: false, now: () => clock, planner: async () => { asked += 1; return [back]; } });
  for (let i = 0; i <= 40; i += 2) { session.update({ ...south[i], accuracy: 8, speed: 12, heading: 0, at: clock }); clock += 1000; }
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(asked, 0);
  assert.equal(session.snapshot.offRoute, false);
});

test('durak sırası: zikzak yerine en kısa sıra (başlangıç ve varış sabit)', () => {
  // Doğuya giden düz bir hat üstünde 1..5. noktalar karışık eklenmiş: 0 → 4,1,5,2,3 → 6.
  const xs = [0, 4, 1, 5, 2, 3, 6];
  const cost = (a, b) => Math.abs(xs[a] - xs[b]) * 100;
  const matrix = { durations: xs.map((_, a) => xs.map((__, b) => cost(a, b))), distances: xs.map((_, a) => xs.map((__, b) => cost(a, b) * 10)), snapMeters: [], roads: true };
  const order = R.bestStopOrder(matrix, [1, 2, 3, 4, 5], 6);
  assert.deepEqual(order.map((index) => xs[index]), [1, 2, 3, 4, 5]);
  // 12 durak (2-opt yolu) de sıralı çıkmalı.
  const many = [0, 7, 3, 11, 1, 9, 5, 12, 2, 10, 4, 8, 6, 13];
  const big = { durations: many.map((a) => many.map((b) => Math.abs(a - b) * 100)), distances: many.map((a) => many.map((b) => Math.abs(a - b))), snapMeters: [], roads: true };
  assert.deepEqual(R.bestStopOrder(big, many.slice(1, -1).map((_, i) => i + 1), many.length - 1).map((index) => many[index]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

if (live) {
  test('CANLI: Manisa içi 4 durak gerçek yol süresiyle sıralanır', async () => {
    const start = { latitude: 38.6191, longitude: 27.4289 }; // Manisa merkez
    const finish = { latitude: 38.4891, longitude: 28.0401 }; // Sardes
    const stops = [
      { latitude: 38.5216, longitude: 27.7058 }, // Ahmetli yönü (doğu)
      { latitude: 38.6145, longitude: 27.4396 }, // merkez yakını
      { latitude: 38.5740, longitude: 27.5806 }, // arada
      { latitude: 38.6060, longitude: 27.4700 }, // merkez doğusu
    ];
    const started = Date.now();
    const ordered = await R.orderStops(start, stops, finish, 'Araç');
    const matrix = await R.travelMatrix([start, ...stops, finish], 'Araç');
    console.log(`    ${Date.now() - started} ms · yol ağı: ${matrix.roads} · sıra: ${ordered.map((p) => stops.indexOf(p) + 1).join(' → ')}`);
    assert.equal(matrix.roads, true);
    assert.deepEqual(ordered, [stops[1], stops[3], stops[2], stops[0]]);
  });

  test('CANLI: yeniden rota gidiş yönüyle (yön tutmazsa yönsüz yedek)', async () => {
    const points = [{ latitude: 39.925, longitude: 32.65 }, { latitude: 39.9208, longitude: 32.8541 }];
    const [east] = await R.calculateRoutes(points, 'Araç', false, undefined, { alternatives: false, heading: 100 });
    const [west] = await R.calculateRoutes(points, 'Araç', false, undefined, { alternatives: false, heading: 280 });
    console.log('    doğuya:', east.steps[0].instruction, '· batıya:', west.steps[0].instruction);
    assert.ok(east.coordinates.length > 1 && west.coordinates.length > 1);
  });

  test('CANLI: Manisa → Sardes araç rotası OSRM ile, alternatifler ücret bilgisiyle', async () => {
    const points = [{ latitude: 38.6148, longitude: 27.4265 }, { latitude: 38.47923, longitude: 28.03122 }];
    const routes = await R.calculateRoutes(points, 'Araç', false);
    assert.ok(routes[0].distanceMeters > 55_000 && routes[0].distanceMeters < 70_000, String(routes[0].distanceMeters));
    assert.equal(routes[0].source, undefined, 'OSRM önce');
    const more = await R.findMoreRoutes(points, 'Araç', false, routes);
    console.log('    seçenekler:', more.map((r) => r.label + ' ' + (r.distanceMeters / 1000).toFixed(1) + ' km').join(' · '));
  });

  test('CANLI: İzmir otoyol rotasında şerit, tabela ve çıkış bilgisi', async () => {
    // Konak → Bornova üzerinden İzmir çevre yolu → Manisa
    const points = [{ latitude: 38.4189, longitude: 27.1287 }, { latitude: 38.6148, longitude: 27.4265 }];
    const [best] = await R.calculateRoutes(points, 'Araç', false, undefined, { alternatives: false });
    const withLanes = best.steps.filter((s) => s.lanes?.length);
    const withToward = best.steps.filter((s) => s.toward);
    console.log(`    ${best.steps.length} adım · şeritli ${withLanes.length} · tabelalı ${withToward.length} · çıkışlı ${best.steps.filter((s) => s.exit).length}`);
    if (withLanes[0]) console.log('    örnek şerit:', withLanes[0].instruction, JSON.stringify(withLanes[0].lanes.map((l) => (l.valid ? '✔' : '·') + l.indications.join('/'))));
    if (withToward[0]) console.log('    örnek tabela:', withToward[0].instruction);
    const withSide = best.steps.filter((s) => s.keepSide);
    console.log(`    şerit oku yoksa yön önerisi: ${withSide.length} adım`, withSide.slice(0, 3).map((s) => s.keepSide + ': ' + s.instruction).join(' | '));
    // Türkiye'de şerit etiketi neredeyse yok (bkz. maneuvers.keepSideOf); şerit verisi beklenmez, tabela ve yön önerisi beklenir.
    assert.ok(withToward.length > 0, 'tabela bilgisi');
    assert.ok(withSide.length > 0, 'yön önerisi');
    const cameras = R.camerasAlongRoute(best);
    console.log(`    rota üstünde ${cameras.length} hız kamerası (gömülü set: ${R.speedCameraCount()})`, cameras.slice(0, 3).map((c) => c.maxspeed ?? '?').join(', '));
  });

  test('CANLI: Ankara Kızılay → Esenboğa rotasında radar', async () => {
    const [best] = await R.calculateRoutes([{ latitude: 39.9208, longitude: 32.8541 }, { latitude: 40.1281, longitude: 32.9951 }], 'Araç', false, undefined, { alternatives: false });
    const cameras = R.camerasAlongRoute(best);
    console.log(`    ${(best.distanceMeters / 1000).toFixed(1)} km · ${cameras.length} kamera`);
  });
}
