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

function drive({ planner, faster, autoArrive } = {}) {
  let clock = 1_000_000;
  const calls = [];
  const session = new R.NavigationSession({
    route, destination, mode: 'Araç', avoidTolls: false, now: () => clock, checkFasterRoutes: faster ?? false, autoArrive,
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
  // Sahte sunucu 200 m uzaktaki eski rotayı veriyor: araç ilerlediği için bir kez daha sorulur, sonra o rota alınır.
  assert.equal(calls.length, 2, 'yeniden rota ve tek tekrar');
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

test('tünel modu: GPS susunca son hızla tahmin, gerçek konum gelince ona döner, aradaki yol sayılır', () => {
  const { session, at, tick } = drive();
  for (let i = 0; i <= 20; i += 1) { at(line[i]); tick(1000); }
  const before = session.snapshot.progress.along;
  assert.equal(session.estimate(), null, 'GPS susalı 1 sn: henüz tahmin yok');
  tick(4000);
  const guess = session.estimate();
  assert.ok(guess, 'tahmin var');
  const s = session.snapshot;
  assert.equal(s.estimated, true);
  assert.equal(s.progress.estimated, true);
  assert.ok(s.progress.along > before + 40 && s.progress.along < before + 80, 'tahmini ilerleme ' + (s.progress.along - before));
  assert.equal(s.arrived, false);
  const travelledBefore = s.travelledMeters;
  at(line[30]);                                    // tünelden çıkış: 200 m ileride gerçek konum
  assert.equal(session.snapshot.estimated, false);
  assert.ok(Math.abs(session.snapshot.progress.along - 600) < 5);
  assert.ok(session.snapshot.travelledMeters - travelledBefore > 150, 'tünel yolu sayıldı');
});

test('tünel modu: dururken ya da yürürken tahmin yok; 2 dk sonra kapanır', () => {
  const { session, at, tick } = drive();
  for (let i = 0; i <= 5; i += 1) { at(line[i], { speed: 0.5 }); tick(1000); }
  tick(5000);
  assert.equal(session.estimate(), null, 'yavaşken yok');
  const second = drive();
  for (let i = 0; i <= 5; i += 1) { second.at(line[i]); second.tick(1000); }
  second.tick(5000);
  assert.ok(second.session.estimate());
  second.tick(130_000);
  assert.equal(second.session.estimate(), null);
  assert.equal(second.session.snapshot.estimated, false);
  let clock = 1_000_000;
  const walker = new R.NavigationSession({ route, destination, mode: 'Yaya', avoidTolls: false, now: () => clock, planner: async () => [route] });
  for (let i = 0; i <= 5; i += 1) { walker.update({ ...line[i], accuracy: 8, speed: 6, heading: 0, at: clock }); clock += 1000; }
  clock += 5000;
  assert.equal(walker.estimate(), null);
});

test('varış: hedefe 120 m içinde 25 sn duran araç vardı; rota sonu hızla geçilse de varış kaçmaz', () => {
  const parked = drive();
  parked.at(line[90]); parked.tick(1000);
  for (let i = 0; i < 20; i += 1) { parked.at(line[95], { speed: 0 }); parked.tick(1000); }
  assert.equal(parked.session.snapshot.arrived, false, '20 sn: henüz değil');
  for (let i = 0; i < 8; i += 1) { parked.at(line[95], { speed: 0 }); parked.tick(1000); }
  assert.equal(parked.session.snapshot.arrived, true);
  // Ayarlar › Navigasyon › Akıllı varış kapalı: park etmek yolculuğu bitirmez.
  const manual = drive({ autoArrive: false });
  manual.at(line[90]); manual.tick(1000);
  for (let i = 0; i < 40; i += 1) { manual.at(line[95], { speed: 0 }); manual.tick(1000); }
  assert.equal(manual.session.snapshot.arrived, false, 'akıllı varış kapalı');
  const fast = drive();
  fast.at(line[93]); fast.tick(1000);
  fast.at({ latitude: destination.latitude + 80 / 111_000, longitude: destination.longitude }, { speed: 20 });
  assert.equal(fast.session.snapshot.arrived, true);
});

test('rota önizlemesi: dönüşleri atlamadan sona varır, uzun yol dakikalar içinde biter, sunucuya sorulmaz', () => {
  // 60 km'lik düz yol: 1 km'de sağa, 59. km'de sola.
  const far = Array.from({ length: 601 }, (_, i) => ({ latitude: start.latitude + (i * 100) / 111_000, longitude: start.longitude }));
  const long = { ...route, distanceMeters: 60_000, durationSeconds: 2_700, coordinates: far, steps: [
    { instruction: 'Yola çık.', distanceMeters: 1_000, durationSeconds: 90, location: far[0] },
    { instruction: 'Sağa dön.', distanceMeters: 58_000, durationSeconds: 2_500, location: far[10], cue: 'right' },
    { instruction: 'Sola dön.', distanceMeters: 1_000, durationSeconds: 110, location: far[590], cue: 'left' },
    { instruction: 'Vardın.', distanceMeters: 0, durationSeconds: 0, location: far[600], cue: 'arrive' },
  ] };
  let asked = 0;
  const session = new R.NavigationSession({ route: long, destination: far.at(-1), mode: 'Araç', avoidTolls: false, planner: async () => { asked += 1; return [long]; } });
  const model = session.snapshot.model;
  let along = 0, ticks = 0, nearRight = 0, nearLeft = 0, top = 0;
  while (!session.snapshot.arrived && ticks < 600) {
    const next = R.previewStep(model, along, 'Araç');
    assert.ok(next.along > along, 'ilerliyor');
    along = next.along; ticks += 1; top = Math.max(top, next.speed);
    session.preview(along);
    const { next: turn, toManeuver, offRoute } = session.snapshot.progress;
    assert.equal(offRoute, false);
    if (turn?.cue === 'right' && toManeuver < 350) nearRight += 1;
    if (turn?.cue === 'left' && toManeuver < 350) nearLeft += 1;
  }
  assert.ok(session.snapshot.arrived, 'vardı');
  assert.ok(ticks > 30 && ticks < 120, 'saniye ' + ticks);
  assert.ok(nearRight >= 6 && nearLeft >= 6, `dönüş yaklaşması ${nearRight}/${nearLeft} sn görünür`);
  assert.ok(top <= 33, 'gösterilen hız gerçekçi');
  assert.equal(asked, 0);
  // Yürüyüşte de biter; gösterilen hız yürüme hızı.
  const walk = R.buildNav(route);
  let at = 0, steps = 0;
  while (at < walk.total && steps < 600) { const next = R.previewStep(walk, at, 'Yaya'); assert.ok(next.speed <= 1.5); at = next.along; steps += 1; }
  assert.ok(steps < 120, 'yürüyüş ' + steps);
});

test('varış süresi: gerçek tempo ölçülür, uzun mola sayılmaz, kişisel tempo baştan uygulanır', () => {
  const pace = new R.PaceTracker(1);
  let at = 0;
  let remaining = 3000;
  let along = 0;
  for (let i = 0; i < 60; i += 1) { pace.sample(at, along, remaining, 5); at += 20_000; remaining -= 10; along += 100; }
  assert.ok(Math.abs(pace.pace.value - 2) < 0.05, 'tempo ' + pace.pace.value);
  assert.ok(Math.abs(pace.adjust(600) - 1200) < 30);
  // 5 dk mola (dururken): tempo değişmez.
  for (let i = 0; i < 30; i += 1) { pace.sample(at, along, remaining, 0); at += 10_000; }
  pace.sample(at, along + 100, remaining - 10, 5);
  assert.ok(Math.abs(pace.pace.value - 2) < 0.1, 'mola sonrası ' + pace.pace.value);
  const learned = R.learnPace(undefined, 1.5);
  assert.ok(learned > 1.1 && learned < 1.2);
  assert.ok(Math.abs(new R.PaceTracker(1.3).adjust(100) - 130) < 0.01, 'ölçüm yokken kişisel tempo');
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

// ---- Yol ölçüsü ve iki motorun karşılaştırılması (24 Aralık 2026): sahte servis yanıtlarıyla, ağa çıkmadan.
const at = (north, eastward) => east({ latitude: start.latitude + north / 111_000, longitude: start.longitude }, eastward);
/** Köşe noktaları (m) arasını 50 m'de bir doldurur. */
function path50(corners) {
  const out = [];
  corners.forEach(([n, e], i) => {
    if (!i) { out.push(at(n, e)); return; }
    const [pn, pe] = corners[i - 1];
    const parts = Math.max(1, Math.round(Math.hypot(n - pn, e - pe) / 50));
    for (let k = 1; k <= parts; k += 1) out.push(at(pn + ((n - pn) * k) / parts, pe + ((e - pe) * k) / parts));
  });
  return out;
}
const lengthOf = (points) => points.slice(1).reduce((sum, point, i) => sum + R.distanceMeters(points[i], point), 0);
/** `parts`: [{ corners, kmh, type, modifier, name }] → OSRM rotası (adım çizgileri + parça hızları). */
function osrmRoute(parts) {
  const speed = [];
  const steps = parts.map(({ corners, kmh, type = 'turn', modifier = 'right', name = '' }, i) => {
    const points = path50(corners);
    const distance = lengthOf(points);
    for (let k = 1; k < points.length; k += 1) speed.push(kmh / 3.6);
    return { distance, duration: distance / (kmh / 3.6), mode: 'driving', name, geometry: R.encodePolyline6(points),
      intersections: points.filter((_, k) => k % 10 === 0).map((p) => ({ location: [p.longitude, p.latitude] })),
      maneuver: { type: i ? type : 'depart', modifier: i ? modifier : undefined, location: [points[0].longitude, points[0].latitude] } };
  });
  const last = path50(parts.at(-1).corners).at(-1);
  steps.push({ distance: 0, duration: 0, mode: 'driving', name: '', geometry: R.encodePolyline6([last, last]), intersections: [{ location: [last.longitude, last.latitude] }],
    maneuver: { type: 'arrive', location: [last.longitude, last.latitude] } });
  return { distance: steps.reduce((s, x) => s + x.distance, 0), duration: steps.reduce((s, x) => s + x.duration, 0), legs: [{ steps, annotation: { speed } }] };
}
function valhallaTrip(parts, toll = false) {
  const points = [];
  const maneuvers = parts.map(({ corners, kmh, type = 10, rough }, i) => {
    const line = path50(corners);
    const begin = Math.max(0, points.length - 1);
    points.push(...(points.length ? line.slice(1) : line));
    const length = lengthOf(line);
    return { type: i ? type : 1, instruction: 'x', length: length / 1000, time: length / (kmh / 3.6), begin_shape_index: begin, end_shape_index: points.length - 1, rough };
  });
  maneuvers.push({ type: 4, instruction: 'varış', length: 0, time: 0, begin_shape_index: points.length - 1, end_shape_index: points.length - 1 });
  return { summary: { length: lengthOf(points) / 1000, time: maneuvers.reduce((s, m) => s + m.time, 0), has_toll: toll }, legs: [{ shape: R.encodePolyline6(points), maneuvers }] };
}
/** Sahte sunucu: `osrm` / `valhalla` / `trace` işlevleri gövde döndürür; Error fırlatırsa bağlantı hatası, sayı ise HTTP durumu. */
async function withServers({ osrm, valhalla, trace }, run) {
  const real = globalThis.fetch;
  const calls = { osrm: 0, valhalla: [], trace: 0 };
  R.resetServices(); R.resetQueue();
  globalThis.fetch = async (url, options = {}) => {
    const text = String(url);
    let out;
    if (text.includes('routing.openstreetmap.de')) { calls.osrm += 1; out = osrm(text); }
    else if (text.includes('trace_attributes')) { calls.trace += 1; out = trace ? trace(R.decodePolyline6(JSON.parse(options.body).encoded_polyline)) : 503; }
    else { const body = JSON.parse(decodeURIComponent(text.split('json=')[1])); calls.valhalla.push(body); out = valhalla(body); }
    const status = typeof out === 'number' ? out : 200;
    return { ok: status < 400, status, json: async () => out };
  };
  try { return await run(calls); } finally { globalThis.fetch = real; }
}
const ok = (...routes) => ({ code: 'Ok', routes });
const trip = [at(0, 0), at(6000, 0)];
// Düz yol: 1 km ana yol, 4 km kestirme (10 km/sa: tarla yolu), 1 km ana yol. Çevre yolu: 2 km doğudan dolaşan asfalt.
const shortcut = (kmh) => [{ corners: [[0, 0], [1000, 0]], kmh: 65, name: 'D250' }, { corners: [[1000, 0], [5000, 0]], kmh }, { corners: [[5000, 0], [6000, 0]], kmh: 65, name: 'D250' }];
const around = (kmh) => [{ corners: [[0, 0], [1000, 0]], kmh }, { corners: [[1000, 0], [1000, 1200]], kmh }, { corners: [[1000, 1200], [5000, 1200]], kmh }, { corners: [[5000, 1200], [5000, 0]], kmh }, { corners: [[5000, 0], [6000, 0]], kmh }];

test('yurt içi yolculuk yurt dışına uğramaz: varış komşu sokağa alınır, sokak hatırlanır; iki ucu da içeride değilse dokunulmaz', async () => {
  // Limandaki sokağa (x = 0) yalnız "yurt dışından" (x < -2000) girilebiliyor; 60 m yandaki sokağa doğrudan yol var.
  R.setHomeCountry((point) => point.longitude > at(0, -2000).longitude);
  const target = at(9000, 0); const street = at(9000, 60); const start = at(0, 0);
  const abroad = [{ corners: [[0, 0], [0, -4000]], kmh: 65 }, { corners: [[0, -4000], [9000, -4000]], kmh: 65 }, { corners: [[9000, -4000], [9000, 0]], kmh: 65 }];
  const direct = [{ corners: [[0, 0], [9000, 0], [9000, 60]], kmh: 65 }];
  let nearest = 0;
  const osrm = (text) => {
    if (text.includes('/nearest/')) { nearest += 1; return { code: 'Ok', waypoints: [{ name: 'Liman', distance: 5, location: [target.longitude, target.latitude] }, { name: 'Liman', distance: 9, location: [target.longitude, target.latitude] }, { name: 'Çarşı', distance: 60, location: [street.longitude, street.latitude] }] }; }
    return ok(osrmRoute(text.includes(street.longitude.toFixed(6) + ',') ? direct : abroad));
  };
  try {
    await withServers({ osrm, valhalla: () => 503 }, async (calls) => {
      const [best] = await R.calculateRoutes([start, target], 'Araç', false, undefined, { alternatives: false });
      assert.ok(best.distanceMeters < 9200, 'doğrudan yol: ' + best.distanceMeters);
      assert.equal(nearest, 1);
      R.resetQueue();
      const before = calls.osrm;
      await R.calculateRoutes([at(30, 0), target], 'Araç', false, undefined, { alternatives: false });
      assert.equal(nearest, 1, 'sokak hatırlanır');
      assert.equal(calls.osrm, before + 1, 'yeniden rotada ek istek yok');
      const [outside] = await R.calculateRoutes([at(0, -3000), target], 'Araç', false, undefined, { alternatives: false });
      assert.ok(outside, 'yurt dışından başlayan yolculuk engellenmez');
      assert.equal(nearest, 1);
    });
  } finally { R.setHomeCountry(undefined); }
});

test('yol uyarıları: çok hatlı geçit tek, yan yolun kasisi sayılmaz, kısa toprak parça söylenmez; yakın geçit kasisten önce', async () => {
  const roads = await import(pathToFileURL(path.join(root, 'src', 'routing', 'roads.ts')).href);
  const coordinates = Array.from({ length: 201 }, (_, i) => at(i * 20, 0));
  // 0–80 m, 2000–2100 m ve 3000–4000 m toprak (OSRM parça hızı 10 km/sa), gerisi asfalt.
  const slow = (i) => i < 4 || (i >= 100 && i < 105) || i >= 150;
  const profile = roads.estimateFromSpeeds(coordinates, Array.from({ length: 200 }, (_, i) => (slow(i) ? 10 : 50) / 3.6), []);
  const measured = roads.withRoads({ ...route, coordinates }, profile);
  const node = (id, north, eastward, tags) => ({ id, ...at(north, eastward), tags });
  const hazards = R.hazardsAlongRoute(measured, [
    node(1, 800, 0, { railway: 'level_crossing' }), node(2, 806, 1, { railway: 'level_crossing' }), node(3, 812, 0, { railway: 'level_crossing' }),
    node(4, 740, 0, { traffic_calming: 'hump' }), node(5, 1200, 16, { traffic_calming: 'hump' }), node(6, 1300, 0, { traffic_calming: 'island' }),
  ]);
  assert.deepEqual(hazards.map((item) => item.kind), ['bump', 'crossing', 'unpaved']);
  assert.ok(Math.abs(hazards[2].along - 3000) < 25 && Math.abs(hazards[2].length - 1000) < 25, JSON.stringify(hazards[2]));
  assert.equal(R.hazardAhead(hazards, 200), undefined);
  assert.equal(R.hazardAhead(hazards, 350)?.kind, 'crossing');
  assert.equal(R.hazardAhead(hazards, 700)?.kind, 'crossing');
  assert.ok(Math.abs(R.hazardAhead(hazards, 700).distance - 100) < 5);
  assert.equal(R.hazardAhead(hazards, 830), undefined);
  assert.equal(R.hazardAhead(hazards, 2300)?.kind, 'unpaved');
});

test('canlı kameralar: yeni kamera rotaya eklenir, bilinen kamera ikilenmez, eksik hız sınırı tamamlanır, karşı yönünki atlanır', () => {
  const points = Array.from({ length: 51 }, (_, i) => ({ latitude: 38.2 + (i * 20) / 111_000, longitude: 30.9 }));
  const here = { ...route, coordinates: points };
  const before = R.camerasAlongRoute(here).length;
  assert.equal(before, 0, 'deneme yolunda gömülü kamera olmamalı');
  assert.equal(R.learnCameras([{ point: points[20] }]), true);
  assert.equal(R.learnCameras([{ point: { latitude: points[20].latitude + 0.00005, longitude: points[20].longitude } }]), false, 'aynı direk');
  assert.equal(R.learnCameras([{ point: points[20], maxspeed: 82 }]), true, 'sınır tamamlanır');
  assert.equal(R.learnCameras([{ point: points[40], maxspeed: 50, direction: 180 }]), true);
  const found = R.camerasAlongRoute(here);
  assert.equal(found.length, 1);
  assert.equal(found[0].maxspeed, 82);
  const back = R.camerasAlongRoute({ ...route, coordinates: [...points].reverse() });
  assert.deepEqual(back.map((camera) => camera.maxspeed).sort(), [50, 82]);
});

test('polyline6: kodla → çöz aynı noktalar', () => {
  const points = path50([[0, 0], [700, -300], [-200, 900]]);
  const back = R.decodePolyline6(R.encodePolyline6(points));
  assert.equal(back.length, points.length);
  back.forEach((point, i) => assert.ok(R.distanceMeters(point, points[i]) < 0.2));
});

test('yol ölçüsü: OSRM rotasının çizgisi adımlardan kurulur, süre gerçekçi, adım süreleri toplamı aynı', async () => {
  await withServers({ osrm: () => ok(osrmRoute(shortcut(55))), valhalla: () => 503 }, async () => {
    const [best] = await R.osrmRoutes(trip, 'Araç');
    assert.ok(Math.abs(best.distanceMeters - lengthOf(best.coordinates)) < 5);
    assert.ok(Math.abs(best.steps.reduce((s, x) => s + x.durationSeconds, 0) - best.durationSeconds) < 1);
    assert.ok(best.roads.unpavedMeters === 0 && best.roads.source === 'tahmin');
  });
});

test('iki motor: OSRM tarla yolundan gidiyorsa asfalt seçilir; aynı yol tek rota sayılır', async () => {
  await withServers({ osrm: () => ok(osrmRoute(shortcut(10))), valhalla: () => ({ trip: valhallaTrip(around(55)) }) }, async (calls) => {
    const routes = await R.calculateRoutes(trip, 'Araç', false);
    assert.equal(routes[0].source, 'Valhalla', 'asfalt önde');
    assert.equal(R.recommendedRouteIndex(routes), 0);
    assert.equal(routes[0].roads.unpavedMeters, 0);
    assert.ok(calls.valhalla[0].costing_options.auto.exclude_unpaved, 'toprak yol istenmedi');
    assert.equal(calls.valhalla[0].date_time, undefined, 'date_time alternatifleri kapatıyor');
  });
  await withServers({ osrm: () => ok(osrmRoute(shortcut(65))), valhalla: () => ({ trip: valhallaTrip(shortcut(50)) }) }, async () => {
    const routes = await R.calculateRoutes(trip, 'Araç', false);
    assert.equal(routes.length, 1, 'aynı yol: tek seçenek');
    assert.equal(routes[0].source, undefined, 'şerit ve tabela bilgisi olan OSRM kalır');
    assert.equal(routes[0].hasToll, false, 'ücret bilgisi Valhalla rotasından');
  });
});

test('yol kaydı: OSRM asfalt sandığı kestirme stabilize çıkarsa öneri değişir, ekrandaki sıra korunur', async () => {
  const servers = {
    osrm: () => ok(osrmRoute(shortcut(55))), valhalla: () => ({ trip: valhallaTrip(around(50)) }),
    // Kestirme (doğu 0): stabilize; çevre yolu: asfalt.
    trace: (points) => ({ edges: points.slice(1).map((point, i) => { const middle = points[i]; const dirt = Math.abs(middle.longitude - start.longitude) < 1e-4;
      return { length: R.distanceMeters(middle, point) / 1000, road_class: dirt ? 'unclassified' : 'secondary', use: 'road', surface: dirt ? 'gravel' : 'paved_smooth', density: 1 }; }) }),
  };
  await withServers(servers, async (calls) => {
    const first = await R.calculateRoutes(trip, 'Araç', false);
    assert.equal(first[0].source, undefined, 'tahminde kestirme önde');
    const more = await R.findMoreRoutes(trip, 'Araç', false, first);
    const best = more[R.recommendedRouteIndex(more)];
    assert.equal(best.source, 'Valhalla', 'ölçümden sonra asfalt');
    assert.equal(more[0].coordinates, first[0].coordinates, 'ilk kart yerinde');
    assert.ok(more[0].roads.unpavedMeters > 3000, 'toprak kesim kartta görünür: ' + more[0].roads.unpavedMeters);
    assert.ok(calls.trace >= 1 && calls.trace <= 3);
    const merged = R.mergeRoutes(first, more);
    assert.ok(merged && merged.length === more.length);
    assert.equal(R.mergeRoutes(merged, more), null, 'değişiklik yoksa liste aynı kalır');
  });
});

test('hedefe yalnız toprak yol gidiyorsa sınır kaldırılıp yeniden sorulur', async () => {
  await withServers({ osrm: () => 503, valhalla: (body) => (body.costing_options.auto.exclude_unpaved ? 400 : { trip: valhallaTrip(shortcut(20)) }) }, async (calls) => {
    const routes = await R.calculateRoutes(trip, 'Araç', false);
    assert.equal(routes.length, 1);
    assert.equal(calls.valhalla.length, 2);
  });
});

test('asfaltın bittiği yer: uzun toprak yol varsa seçenek olur, belirgin iyiyse önerilir; kapıya kadar giden de kalır', async () => {
  // Hedefe 4 km ana yol + `dirt` m tarla yolu; asfalt `side` m doğudan gidip `short` m kala bitiyor.
  const scene = (dirt, short, side = 300) => {
    const goal = 4000 + dirt;
    const direct = (kmh) => [{ corners: [[0, 0], [4000, 0]], kmh: 65, name: 'D250' }, { corners: [[4000, 0], [goal, 0]], kmh }];
    const paved = [{ corners: [[0, 0], [4000, 0]], kmh: 60 }, { corners: [[4000, 0], [4000, side]], kmh: 50 }, { corners: [[4000, side], [goal - short, side]], kmh: 50 }];
    return {
      points: [at(0, 0), at(goal, 0)],
      servers: {
        osrm: () => ok(osrmRoute(direct(10))),
        valhalla: (body) => ({ trip: valhallaTrip(body.locations.at(-1).search_filter ? paved : direct(12)) }),
        trace: (points) => ({ edges: points.slice(1).map((point, i) => { const middle = points[i]; const dirtRoad = Math.abs(middle.longitude - start.longitude) < 1e-4 && middle.latitude > at(4000, 0).latitude - 1e-6;
          return { length: R.distanceMeters(middle, point) / 1000, road_class: dirtRoad ? 'service_other' : 'secondary', use: dirtRoad ? 'track' : 'road', surface: dirtRoad ? 'dirt' : 'paved_smooth', density: 1 }; }) }),
      },
    };
  };
  const far = scene(9000, 900);
  await withServers(far.servers, async (calls) => {
    const first = await R.calculateRoutes(far.points, 'Araç', false);
    const more = await R.findMoreRoutes(far.points, 'Araç', false, first);
    const pick = more[R.recommendedRouteIndex(more)];
    assert.ok(pick.endsAt && pick.label === 'Asfalt yol', 'asfalt önerilir');
    assert.equal(pick.endsAt, pick.coordinates.at(-1));
    assert.equal(more[0].coordinates, first[0].coordinates, 'ilk kart yerinde');
    assert.equal(more[0].label, 'Kapıya kadar');
    assert.ok(more[0].roads.unpavedMeters > 8000);
    assert.equal(calls.valhalla.filter((body) => body.locations.at(-1).search_filter?.min_road_class === 'residential').length, 1);
    assert.equal(R.sameCorridor(more[0], pick), false);
  });
  // Truva: ören yerinin girişinden geçip 800 m tarla yoluna giren rota yerine giriş (100 m fazla yürüyüş).
  const gate = scene(800, 80, 60);
  await withServers(gate.servers, async () => {
    const more = await R.findMoreRoutes(gate.points, 'Araç', false, await R.calculateRoutes(gate.points, 'Araç', false));
    const pick = more[R.recommendedRouteIndex(more)];
    assert.ok(pick.endsAt, 'girişte biter');
    assert.ok(pick.roads.walkMeters > 80 && pick.roads.walkMeters < 120, 'yürüyüş: ' + pick.roads.walkMeters);
  });
  // Evin önündeki 400 m stabilize: asfaltta bitip 400 m yürütmek ne önerilir ne gösterilir.
  const home = scene(400, 400);
  await withServers(home.servers, async () => {
    const more = await R.findMoreRoutes(home.points, 'Araç', false, await R.calculateRoutes(home.points, 'Araç', false));
    assert.ok(more.every((route) => !route.endsAt));
  });
  // Kısa toprak için uzun yürüyüş önerilmez.
  const close = scene(2500, 2400);
  await withServers(close.servers, async () => {
    const more = await R.findMoreRoutes(close.points, 'Araç', false, await R.calculateRoutes(close.points, 'Araç', false));
    assert.equal(more[R.recommendedRouteIndex(more)].endsAt, undefined);
  });
  // "Toprak yoldan kaçın" kapalıysa hiç sorulmaz.
  R.setAvoidUnpaved(false);
  try {
    await withServers(far.servers, async (calls) => {
      const more = await R.findMoreRoutes(far.points, 'Araç', false, await R.calculateRoutes(far.points, 'Araç', false));
      assert.ok(more.every((route) => !route.endsAt) && calls.valhalla.every((body) => !body.locations.at(-1).search_filter));
    });
  } finally { R.setAvoidUnpaved(true); }
});

test('öneri: puanı başa baş olanlardan sürüşü belirgin kısa olan; küçük farkta ilk sıradaki kalır', () => {
  const option = (id, km, minutes, score) => ({ id, label: id, distanceMeters: km * 1000, durationSeconds: minutes * 60, coordinates: line, steps: [], roads: { seconds: minutes * 60, score: score * 60, unpavedMeters: 0, sideMeters: 0, source: 'iz' } });
  assert.equal(R.recommendedRouteIndex([option('uzun', 68, 183, 412), option('kısa', 38, 170, 415)]), 1);
  assert.equal(R.recommendedRouteIndex([option('ilk', 40, 60, 80), option('öbürü', 39.8, 59.5, 79.5)]), 0);
  assert.equal(R.recommendedRouteIndex([option('ilk', 40, 60, 90), option('iyi', 45, 58, 80)]), 1);
});

test('yol kaydı: kıvrım tarla yolunu yürüme hızına düşürmez, asfaltı yavaşlatır', () => {
  const speed = (extra) => R.edgeSpeed({ length: 1, density: 0, ...extra });
  assert.equal(speed({ road_class: 'service_other', use: 'track', curvature: 15 }), 12);
  assert.equal(speed({ road_class: 'secondary', use: 'road', curvature: 15 }), 33);
  assert.ok(speed({ road_class: 'secondary', use: 'road' }) === 66);
});

test('servis sağlığı: Valhalla cevap vermezse OSRM ile sürer ve bir süre sorulmaz; çevrimdışıyken dinlendirme yok', async () => {
  await withServers({ osrm: () => ok(osrmRoute(shortcut(65))), valhalla: () => { throw new Error('bağlantı yok'); } }, async (calls) => {
    assert.equal((await R.calculateRoutes(trip, 'Araç', false)).length, 1);
    assert.equal(R.serviceDown('valhalla'), true);
    R.resetQueue();
    await R.calculateRoutes(trip, 'Araç', false);
    assert.equal(calls.valhalla.length, 1, 'ikinci hesapta sorulmadı');
  });
  await withServers({ osrm: () => { throw new Error('ağ yok'); }, valhalla: () => { throw new Error('ağ yok'); } }, async () => {
    await assert.rejects(R.calculateRoutes(trip, 'Araç', false));
    assert.equal(R.serviceDown('valhalla'), false, 'ikisi de düştüyse sorun telefonun ağında');
  });
});

// ---- Rotadan çıkış ve yeniden rota (25 Aralık 2026): sürücü 2.–3. saniyelerde yakalanır, geri döndürülmez, boş yere uğraştırılmaz.
/** Köşelerden rota; `cues`: ara köşelerdeki dönüşler. */
function plain(id, corners, { kmh = 40, cues = [] } = {}) {
  const steps = corners.slice(0, -1).map((corner, i) => {
    const distance = lengthOf(path50([corner, corners[i + 1]]));
    return { instruction: id, distanceMeters: distance, durationSeconds: distance / (kmh / 3.6), location: at(...corner), cue: i ? cues[i - 1] ?? 'right' : undefined };
  });
  const coordinates = path50(corners);
  steps.push({ instruction: 'varış', distanceMeters: 0, durationSeconds: 0, location: coordinates.at(-1), cue: 'arrival' });
  return { id, coordinates, steps, distanceMeters: lengthOf(coordinates), durationSeconds: lengthOf(coordinates) / (kmh / 3.6) };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));
/** Sürüş: `go(kuzey, doğu, yön)` saniyede bir ölçüm. `answer(istek)` rota listesi ya da söz döndürür. */
function ride(planned, answer, options = {}) {
  let clock = 1_000_000;
  const calls = [];
  const session = new R.NavigationSession({ route: planned, destination: planned.coordinates.at(-1), mode: 'Araç', avoidTolls: false, now: () => clock, checkFasterRoutes: false,
    planner: async (points, mode, avoidTolls, signal, heading) => { const call = { points, signal, heading, at: clock }; calls.push(call); return answer(call, calls.length); }, ...options });
  const go = async (north, eastward, heading, extra = {}) => {
    session.update({ ...at(north, eastward), accuracy: 6, speed: 10, heading, at: clock, ...extra });
    await flush(); await flush();
    clock += 1000;
  };
  return { session, calls, go };
}
const straight = plain('düz', [[0, 0], [4000, 0]]);

test('rotadan çıkış: kavşakta başka sokağa girince birkaç saniyede yeniden rota, gidiş yönüyle ve biraz ileriden', async () => {
  const { session, calls, go } = ride(straight, () => [plain('yeni', [[500, 40], [500, 600], [4000, 600]])]);
  for (let n = 400; n <= 500; n += 10) await go(n, 0, 2);
  let seconds = 0;
  let left = 0;
  while (session.snapshot.route.id === 'düz' && seconds < 12) {
    seconds += 1;
    await go(500, seconds * 10, 90);
    if (!left && !session.snapshot.progress.matched) left = seconds;
  }
  assert.ok(left <= 1, 'araç çizgiden ' + left + ' sn sonra ayrıldı');
  assert.ok(seconds <= 3, 'yeni rota ' + seconds + ' sn sonra');
  assert.equal(calls.length, 1, 'önden istenen rota kullanıldı');
  assert.ok(Math.abs(calls[0].heading - 90) < 10, 'yön ' + calls[0].heading);
  assert.ok(calls[0].points[0].longitude > at(500, left * 10 + 5).longitude, 'istek aracın önünden');
  await flush();
  assert.equal(session.snapshot.route.id, 'yeni');
  assert.ok(session.snapshot.progress && !session.snapshot.offRoute, 'yeni rotadaki yer hemen bilinir');
});

test('rotadan çıkış: konum sıçrar ama telefonun yönü rotayla aynıysa (yüksek binalar) sayılmaz', async () => {
  const { session, calls, go } = ride(straight, () => [straight]);
  for (let n = 300; n <= 500; n += 10) await go(n, 0, 3);
  for (const [i, jump] of [14, 27, 40, 52, 38, 21, 8, 0].entries()) await go(510 + i * 10, jump, 3);
  assert.equal(calls.length, 0);
  assert.equal(session.snapshot.offRoute, false);
});

test('rotadan çıkış: karşı şeritte ters yöne giderken istek iptal olup durmaz', async () => {
  let release;
  const back = plain('dönüş', [[480, -18], [100, -18], [100, 0], [4000, 0]]);
  const { session, calls, go } = ride(straight, () => new Promise((resolve) => { release = () => resolve([back]); }));
  for (let n = 400; n <= 500; n += 10) await go(n, 0, 2);
  for (const [n, e] of [[492, -12], [484, -18], [476, -20], [468, -17], [460, -21], [452, -18]]) await go(n, e, 182);
  const asked = calls.length;
  assert.ok(asked >= 1 && asked <= 2, asked + ' istek (en çok biri önden)');
  await go(446, -19, 182); await go(441, -14, 182);
  assert.equal(calls.length, asked);
  assert.equal(calls.at(-1).signal.aborted, false, 'bekleyen istek sürüyor');
  release(); await flush(); await flush();
  assert.equal(session.snapshot.route.id, 'dönüş');
});

test('rotadan çıkış: otoparktan yola doğru giderken "rota dışı" denmez; başka yöne uzaklaşınca denir', async () => {
  const { session, calls, go } = ride(straight, () => [straight]);
  for (let e = 150; e >= 0; e -= 6) await go(200, e, 270, { speed: 6 });
  assert.equal(calls.length, 0);
  assert.equal(session.snapshot.offRoute, false);
  const other = ride(straight, () => [plain('yeni', [[200, 300], [4000, 300]])]);
  for (let e = 150; e <= 330; e += 10) await other.go(200, e, 90);
  assert.ok(other.calls.length >= 1);
});

test('yeniden rota: sunucu zaten üstünde olunan yolu verirse rota değişmez; sürücü kendisi dönerse istek iptal olur', async () => {
  const same = ride(straight, () => [plain('aynı', [[495, 0], [4000, 0]])]);
  for (let n = 400; n <= 500; n += 10) await same.go(n, 0, 2);
  for (let i = 1; i <= 6; i += 1) await same.go(500 + i * 5, i * 9, 60);
  assert.ok(same.calls.length >= 1);
  assert.equal(same.session.snapshot.revision, 0);
  assert.equal(same.session.snapshot.route.id, 'düz');
  const pending = ride(straight, () => new Promise(() => {}));
  for (let n = 400; n <= 500; n += 10) await pending.go(n, 0, 2);
  for (let i = 1; i <= 5; i += 1) await pending.go(500, i * 10, 90);
  assert.equal(pending.calls.length, 1);
  for (let i = 4; i >= 0; i -= 1) await pending.go(500 + (5 - i) * 2, i * 10, 275);
  for (let n = 515; n <= 560; n += 10) await pending.go(n, 0, 2);
  assert.equal(pending.calls[0].signal.aborted, true);
  assert.equal(pending.session.snapshot.rerouting, false);
  assert.equal(pending.session.snapshot.revision, 0);
});

test('yeniden rota: geri döndüren değil ilerideki yol seçilir; fark büyükse önce geri dönüş, dinlenmezse ileri giden', async () => {
  const back = (e) => plain('geri', [[500, e], [500, 0], [4000, 0]], { cues: ['right'] });
  const ahead = (e, kmh) => plain('ileri', [[500, e], [500, 900], [4000, 900], [4000, 0]], { kmh });
  const near = ride(straight, ({ points }) => { const e = R.distanceMeters(points[0], at(500, 0)); return [back(e), ahead(e, 55)]; });
  for (let n = 400; n <= 500; n += 10) await near.go(n, 0, 2);
  for (let i = 1; i <= 7; i += 1) await near.go(500, i * 10, 90);
  assert.equal(near.session.snapshot.route.id, 'ileri');
  // İlerideki yol ~3 dk uzun: ilk öneri geri dönüş; sürücü dinlemeyip gitmeyi sürdürünce ileri giden.
  const far = ride(straight, ({ points }) => { const e = R.distanceMeters(points[0], at(500, 0)); return [back(e), ahead(e, 34)]; });
  for (let n = 400; n <= 500; n += 10) await far.go(n, 0, 2);
  const chosen = [];
  for (let i = 1; i <= 40; i += 1) { await far.go(500, i * 10, 90); const id = far.session.snapshot.route.id; if (chosen.at(-1) !== id) chosen.push(id); }
  assert.deepEqual(chosen, ['düz', 'geri', 'ileri']);
});

test('yeniden rota: ağ hatasında 3, sonra 5 sn sonra yeniden denenir', async () => {
  const { calls, go } = ride(straight, () => { throw new Error('ağ yok'); });
  for (let n = 400; n <= 500; n += 10) await go(n, 0, 2);
  for (let i = 1; i <= 20; i += 1) await go(500, i * 10, 90);
  // İlk istek sapma şüphesinde önden atılır; 3 sn'lik bekleme kararın kesinleştiği andan sayılır.
  const gaps = calls.slice(1).map((call, i) => (call.at - calls[i].at) / 1000);
  assert.ok(gaps[0] >= 3 && gaps[0] <= 6, 'ilk ara ' + gaps[0]);
  assert.ok(gaps[1] >= 5 && gaps[1] <= 6, 'ikinci ara ' + gaps[1]);
});

test('yeniden rota: arka plan doğrulaması daha iyisini bulursa yalnız ayrım yeterince ilerideyse geçilir', async () => {
  const far = [[500, 40], [500, 600], [1800, 600], [1800, 1500], [4000, 1500], [4000, 600]];
  const near = [[500, 40], [500, 200], [4000, 200], [4000, 600]];
  for (const [corners, expected] of [[far, 'asfalt'], [near, 'toprak']]) {
    const rough = plain('toprak', [[500, 40], [500, 600], [4000, 600]]);
    const paved = plain('asfalt', corners);
    // Tahminde toprak yol kısa ve iyi görünüyor; yol kaydı gerçek hızını veriyor.
    const guess = (item, value) => ({ ...item, roads: { seconds: value, score: value, unpavedMeters: 0, sideMeters: 0, source: 'tahmin' } });
    const { session, go } = ride(straight, () => [guess(rough, 400), guess(paved, 560)], { verifier: async (list) => [list[1], { ...list[0], durationSeconds: 2000 }] });
    for (let n = 400; n <= 500; n += 10) await go(n, 0, 2);
    for (let i = 1; i <= 7; i += 1) await go(500, i * 10, 90);
    await flush();
    assert.equal(session.snapshot.route.id, expected);
  }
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

  test('CANLI: Manisa → Sardes araç rotası iki motorun en iyisi, alternatifler ücret bilgisiyle', async () => {
    const points = [{ latitude: 38.6148, longitude: 27.4265 }, { latitude: 38.47923, longitude: 28.03122 }];
    const routes = await R.calculateRoutes(points, 'Araç', false);
    assert.ok(routes[0].distanceMeters > 55_000 && routes[0].distanceMeters < 70_000, String(routes[0].distanceMeters));
    // Hangi motordan geldiği önemli değil: aynı cetvelle ölçülünce hiçbir motorun ilk önerisi belirgin daha iyi olmamalı.
    for (const own of [await R.osrmRoutes(points, 'Araç', undefined, true), await R.valhallaRoutes(points, 'Araç', false, undefined, 12_000, true)]) {
      const better = -R.compareRoutes(routes[0], own[0], points[1]).score;
      assert.ok(better <= routes[0].roads.score * 0.02, `${own[0].source ?? 'OSRM'} ${Math.round(better)} sn daha iyi`);
    }
    const more = await R.findMoreRoutes(points, 'Araç', false, routes);
    const pick = more[R.recommendedRouteIndex(more)];
    assert.ok(more.every((route) => pick.roads.score <= route.roads.score * 1.01), 'önerilen en iyi puanlı');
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
