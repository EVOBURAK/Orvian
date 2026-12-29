// node --experimental-strip-types --no-warnings scripts/test-ar.mjs
// Yaya AR'ın hesabı: gerçek bir telefon duruşundan (yön, eğim, yatma) iki sistemin vereceği sensör değerleri üretilir,
// uygulamanın bulduğu yön ve ekrandaki yer bununla karşılaştırılır. Rota: 60 m kuzeye, sonra sağa (doğuya) 60 m.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const original = Module._load;
Module._load = function load(request, parent, main) {
  if (request === 'react-native') return { StyleSheet: { create: (styles) => styles }, View: 'View' };
  if (request === 'expo-status-bar') return { StatusBar: () => null };
  return original.call(this, request, parent, main);
};
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (module, file) => module._compile(ts.transpile(readFileSync(file, 'utf8'),
    { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, file), file);
}
const AR = require(path.join(root, 'src/services/walkingArGuidance.ts'));
const { ArrowMesh } = require(path.join(root, 'src/components/navigation/ArArrow.tsx'));
const { distanceMeters } = require(path.join(root, 'src/routing/geo.ts'));

const RAD = Math.PI / 180;
const G = 9.80665;
/** Sınamaların başlangıç saati (ms). */
const T0 = 1_000_000;
const DECLINATION = 6;
/** Türkiye'de yerin manyetik alanı: 48 µT, 57° aşağı, 6° doğu (doğu, kuzey, yukarı). */
const FIELD = [48 * Math.cos(57 * RAD) * Math.sin(DECLINATION * RAD), 48 * Math.cos(57 * RAD) * Math.cos(DECLINATION * RAD), -48 * Math.sin(57 * RAD)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const diff = (a, b) => ((a - b + 540) % 360) - 180;

/** Telefonun eksenleri (dünyada): kamera `heading` yönünde, ufka göre `elevation`, sağ kenarı `roll` derece yukarıda. */
function axes({ heading, elevation = 0, roll = 0 }) {
  const h = heading * RAD, e = elevation * RAD, r = roll * RAD;
  const forward = [Math.sin(h) * Math.cos(e), Math.cos(h) * Math.cos(e), Math.sin(e)];
  const right = [Math.cos(h), -Math.sin(h), 0];
  const up = cross(right, forward);
  return { x: right.map((v, i) => v * Math.cos(r) + up[i] * Math.sin(r)), y: up.map((v, i) => v * Math.cos(r) - right[i] * Math.sin(r)), z: forward.map((v) => -v) };
}
const inDevice = (frame, v) => ({ x: dot(v, frame.x), y: dot(v, frame.y), z: dot(v, frame.z) });

/** Expo'nun iki sistemde verdiği değerler (yerel kaynaktan: iOS yerçekimi aşağı; Android ivme − 2 × yerçekimi). `shake`: g. */
function sensors(pose, ios, shake = [0, 0, 0]) {
  const frame = axes(pose);
  const gravityUp = inDevice(frame, [0, 0, 1]);
  const own = inDevice(frame, shake);
  const scale = (v, k) => ({ x: v.x * k, y: v.y * k, z: v.z * k });
  const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  return {
    // iOS CMAccelerometer = kendi ivmesi + yerçekimi (dik telefonda y = −1), Android = tepki (y = +1), g.
    accelerometer: ios ? minus(own, gravityUp) : { x: own.x + gravityUp.x, y: own.y + gravityUp.y, z: own.z + gravityUp.z },
    acceleration: scale(own, G),
    including: scale(minus(own, gravityUp), G),
    magnetic: inDevice(frame, FIELD),
  };
}
/** İki duruş arasındaki dönüş hızı, expo-sensors'ın alfa/beta/gama düzeninde (derece/sn). */
function rate(from, to, seconds, ios) {
  const a = axes(from), b = axes(to);
  const spin = [0, 0, 0];
  for (const key of ['x', 'y', 'z']) cross(a[key], b[key]).forEach((v, i) => { spin[i] += v / 2 / seconds; });
  const v = inDevice(a, spin), k = 1 / RAD;
  return ios ? { alpha: v.z * k, beta: v.y * k, gamma: v.x * k } : { alpha: v.x * k, beta: v.y * k, gamma: v.z * k };
}

/** Sensör akışı: `pose(t)`, t saniye. `motion: false` jiroskopsuz telefon (yalnız ivmeölçer). */
function run(tracker, pose, { ios = true, seconds = 3, step = 25, motion = true, magnetEvery = 50, field = (v) => v, shake = () => [0, 0, 0], from = T0, compass, each } = {}) {
  for (let ms = from; ms <= from + seconds * 1000; ms += step) {
    const now = pose((ms - from) / 1000);
    const values = sensors(now, ios, shake(ms / 1000));
    if (motion) {
      tracker.rotate(AR.rateFromMotion(rate(pose((ms - from - step) / 1000), now, step / 1000, ios), ios), ms);
      tracker.gravity(AR.upFromMotion(values.including, values.acceleration), ms, true);
    } else tracker.gravity(AR.upFromAccelerometer(values.accelerometer, ios), ms, false);
    if (ms % magnetEvery === 0) { const value = field(values.magnetic, ms); if (value) tracker.magnetic(value, ms); }
    if (compass && ms % 200 === 0) { const value = compass(now, ms); if (value) tracker.compass(value, ms); }
    const reading = tracker.read(ms);
    each?.(reading, now, ms);
  }
  return from + seconds * 1000;
}

const POSES = [
  ['dik, kuzey', { heading: 0 }], ['dik, doğu', { heading: 90 }], ['30° öne eğik, güneybatı', { heading: 225, elevation: -30 }],
  ['20° yukarı, batı', { heading: 270, elevation: 20 }], ['yana yatık 40°', { heading: 135, elevation: -10, roll: 40 }],
  ['ters yana yatık, kuzey', { heading: 359, elevation: -20, roll: -70 }], ['yan tutuş', { heading: 60, elevation: -5, roll: 90 }],
];
for (const ios of [true, false]) for (const motion of [true, false]) {
  test(`yön: ${ios ? 'iOS' : 'Android'}, ${motion ? 'jiroskoplu' : 'yalnız ivmeölçer'}`, () => {
    for (const [name, pose] of POSES) {
      const tracker = AR.createArTracker(T0);
      const at = run(tracker, () => pose, { ios, motion });
      const reading = tracker.read(at);
      assert.equal(reading.status, 'ready', name);
      assert.ok(Math.abs(diff(reading.heading, pose.heading)) < 0.5, `${name}: yön ${reading.heading.toFixed(1)}`);
      assert.ok(Math.abs(reading.elevation - (pose.elevation ?? 0)) < 0.5, `${name}: eğim ${reading.elevation.toFixed(1)}`);
      assert.ok(Math.abs(diff(reading.roll, pose.roll ?? 0)) < 0.5, `${name}: yatma ${reading.roll.toFixed(1)}`);
    }
  });
}

test('gerçek kuzey: sistem vermezse (iOS −1) Türkiye sabiti, verirse ölçülen fark; iki kez eklenmez', () => {
  const read = (trueHeading) => {
    const tracker = AR.createArTracker(T0);
    const at = run(tracker, () => ({ heading: 0, elevation: -15 }), { compass: () => ({ trueHeading, magHeading: 354, accuracy: 3 }) });
    return tracker.read(at);
  };
  assert.ok(Math.abs(diff(read(-1).heading, 0)) < 0.5);
  assert.ok(Math.abs(diff(read(0).heading, 0)) < 0.5);
  assert.ok(Math.abs(diff(read(4).heading, 4)) < 0.5, 'ölçülen sapma 10° ise yön 4°');
  assert.equal(read(-1).weak, false);
});

test('yürürken titreme ve dönüşte gecikme', () => {
  // Adım sarsıntısı 2 Hz, ±0,3 g; pusula gürültüsü ±2 µT.
  const shake = (t) => [0.15 * Math.sin(t * 13), 0.1 * Math.cos(t * 12.5), 0.3 * Math.sin(t * 12.6)];
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const field = (v) => ({ x: v.x + random() * 2, y: v.y + random() * 2, z: v.z + random() * 2 });
  for (const [name, options, jitter, lag] of [
    ['iOS', { ios: true }, 1.5, 2], ['Android 5 Hz pusula', { ios: false, magnetEvery: 200 }, 1.5, 2], ['yalnız ivmeölçer', { ios: false, motion: false }, 6, 35],
  ]) {
    const tracker = AR.createArTracker(T0);
    let worst = 0, step = 0, previous;
    const at = run(tracker, () => ({ heading: 358, elevation: -12 }), { ...options, seconds: 8, shake, field, each: (reading, pose, ms) => {
      if (ms < T0 + 3000) return;
      worst = Math.max(worst, Math.abs(diff(reading.heading, pose.heading)));
      if (previous !== undefined) step = Math.max(step, Math.abs(diff(reading.heading, previous)));
      previous = reading.heading;
    } });
    let behind = 0;
    // Bir saniyede 90° dönüş, 0°'den geçerek.
    run(tracker, (t) => ({ heading: (358 + 90 * Math.max(0, Math.min(1, t)) + 360) % 360, elevation: -12 }), { ...options, from: at, seconds: 1.5, shake, field,
      each: (reading, pose) => { behind = Math.max(behind, Math.abs(diff(reading.heading, pose.heading))); } });
    console.log(`  ${name}: en büyük sapma ${worst.toFixed(1)}°, kareler arası ${step.toFixed(2)}°, 90°/sn dönüşte gecikme ${behind.toFixed(1)}°`);
    assert.ok(worst < jitter, `${name}: titreme ${worst.toFixed(1)}°`);
    assert.ok(behind < lag, `${name}: gecikme ${behind.toFixed(1)}°`);
  }
});

test('iPhone pusulası kalibre değilken (manyetik alan 0) sistem yönü kullanılır, yanlış "karşıya tut" uyarısı çıkmaz', () => {
  const pose = { heading: 80, elevation: -20 };
  const zero = () => ({ x: 0, y: 0, z: 0 });
  const tracker = AR.createArTracker(T0);
  const at = run(tracker, () => pose, { field: zero, compass: () => ({ trueHeading: -1, magHeading: 74, accuracy: 2 }) });
  assert.equal(tracker.read(at).status, 'ready');
  assert.ok(Math.abs(diff(tracker.read(at).heading, 80)) < 0.5);
  // Telefon dikleşip 60° dönünce jiroskop taşır.
  const later = run(tracker, (t) => ({ heading: 80 + 60 * Math.min(1, t), elevation: -20 + 20 * Math.min(1, t) }), { from: at, seconds: 2, field: zero,
    
    // Telefon tam dikken sistemin yönü anlamsızdır (burada 200°): kullanılmamalı.
    compass: ({ heading, elevation }) => ({ trueHeading: -1, magHeading: elevation < -5.8 ? heading - DECLINATION : 200, accuracy: 2 }) });
  assert.ok(Math.abs(diff(tracker.read(later).heading, 140)) < 1.5, String(tracker.read(later).heading));

  const blind = AR.createArTracker(T0);
  const seen = new Set();
  run(blind, () => ({ heading: 80 }), { field: zero, each: (reading) => seen.add(reading.status) });
  assert.deepEqual([...seen], ['loading', 'calibrating']);
});

test('uyarılar takılı kalmaz', () => {
  // Kuzeye bakan, kıpırdamayan Android: pusula olayı hiç gelmez.
  const still = AR.createArTracker(T0);
  assert.equal(still.read(run(still, () => ({ heading: 0 }), { ios: false, seconds: 1 })).status, 'ready');

  // Doğruluk 0 ama alan yerin alanı kadar: ok görünür, yalnız kalibrasyon önerilir; düzelince öneri biter.
  const low = AR.createArTracker(T0);
  let at = run(low, () => ({ heading: 0 }), { ios: false, compass: () => ({ trueHeading: 6, magHeading: 0, accuracy: 0 }) });
  assert.deepEqual([low.read(at).status, low.read(at).weak], ['ready', true]);
  at = run(low, () => ({ heading: 0 }), { ios: false, from: at, seconds: 1, compass: () => ({ trueHeading: 0, magHeading: 354, accuracy: 3 }) });
  assert.deepEqual([low.read(at).status, low.read(at).weak], ['ready', false]);

  // Hiç yön yok: kalibrasyon istenir, 20 sn sonra "kullanılamıyor" denir; pusula gelince kendiliğinden düzelir.
  const none = AR.createArTracker(T0);
  const seen = [];
  at = run(none, () => ({ heading: 40, elevation: -5 }), { seconds: 24, field: () => undefined, compass: () => ({ trueHeading: -1, magHeading: -1, accuracy: 0 }),
    each: ({ status }) => { if (seen.at(-1) !== status) seen.push(status); } });
  assert.deepEqual(seen, ['loading', 'calibrating', 'unavailable']);
  at = run(none, () => ({ heading: 40, elevation: -5 }), { from: at, seconds: 2 });
  assert.equal(none.read(at).status, 'ready');
  assert.ok(Math.abs(diff(none.read(at).heading, 40)) < 1);

  // Hiç hareket ölçümü yok.
  assert.equal(AR.createArTracker(T0).read(T0 + 1_000).status, 'loading');
  assert.equal(AR.createArTracker(T0).read(T0 + 6_000).status, 'unavailable');
});

test('yere bakınca "karşıya tut", sınırda gidip gelmez, kalkınca yön doğru', () => {
  const tracker = AR.createArTracker(T0);
  let at = run(tracker, () => ({ heading: 10, elevation: -82 }));
  assert.equal(tracker.read(at).status, 'tilt');
  const seen = [];
  // −75,5° çevresinde titreyen el (sınır 75,5° ve 69,5°).
  at = run(tracker, (t) => ({ heading: 10, elevation: -75.5 + 2 * Math.sin(t * 6) }), { from: at, seconds: 4, each: ({ status }) => { if (seen.at(-1) !== status) seen.push(status); } });
  assert.deepEqual(seen, ['tilt']);
  at = run(tracker, (t) => ({ heading: 10, elevation: -75 + 60 * Math.min(1, t) }), { from: at, seconds: 2 });
  assert.equal(tracker.read(at).status, 'ready');
  assert.ok(Math.abs(diff(tracker.read(at).heading, 10)) < 2);
});

test('metal yanında (alan 200 µT, 90° sapık) yön savrulmaz', () => {
  const tracker = AR.createArTracker(T0);
  let at = run(tracker, () => ({ heading: 0, elevation: -10 }));
  at = run(tracker, () => ({ heading: 0, elevation: -10 }), { from: at, seconds: 1, field: () => ({ x: 200, y: 0, z: 0 }) });
  assert.ok(Math.abs(diff(tracker.read(at).heading, 0)) < 25, String(tracker.read(at).heading));
});

/* ── Rota ve ekran ── */

const START = { latitude: 38.6, longitude: 27.43 };
const at = (e, n) => ({ latitude: START.latitude + n / 110_540, longitude: START.longitude + e / (111_320 * Math.cos(START.latitude * RAD)) });
function modelOf(points) {
  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) cumulative.push(cumulative[i - 1] + distanceMeters(points[i - 1], points[i]));
  return { coords: points, cumulative, total: cumulative.at(-1) };
}
const model = modelOf([at(0, 0), at(0, 60), at(60, 60)]);
const turnAlong = model.cumulative[1];
const W = 390, H = 844;
const scene = (pose, along, extra = {}) => AR.buildScene({ model, along, turnAlong, finalLeg: false, pose: { elevation: -10, roll: 0, ...pose }, width: W, height: H, ...extra });
const points = (triangles) => triangles.flatMap(({ a, b, c }) => [a, b, c]);
const middle = (triangles) => { const xs = points(triangles).map(({ x }) => x); return (Math.min(...xs) + Math.max(...xs)) / 2; };
/** Okun ucu ve kuyruğu: mavi yüzün uç üçgeninin tepesi, gövdenin ilk iki köşesi. */
const tipOf = (triangles, prefix) => triangles.find(({ key }) => key === prefix + 'th').b;
const tailOf = (triangles, prefix) => { const { a, b } = triangles.find(({ key }) => key === prefix + 't0a'); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

test('önde giden ok ekranda doğru tarafta', () => {
  const ahead = scene({ heading: 0 }, 10);
  assert.ok(ahead.inView && ahead.lead.length && !ahead.compass.length);
  assert.ok(Math.abs(middle(ahead.lead)) < 2 && Math.abs(tipOf(ahead.lead, 'l').x) < 2);
  assert.ok(tipOf(ahead.lead, 'l').y < tailOf(ahead.lead, 'l').y, 'uç ileride, yani yukarıda');
  // Telefon sola bakınca yol sağda kalır.
  assert.ok(middle(scene({ heading: 350 }, 10).lead) > 60);
  assert.ok(middle(scene({ heading: 10 }, 10).lead) < -60);
});

test('dönüş tabelası ve oku', () => {
  const far = scene({ heading: 0 }, 35);
  assert.ok(far.turnSign && Math.abs(far.turnSign.x) < 1 && far.turnSign.y < far.turnSign.footY);
  assert.ok(tipOf(far.turn, 't').x > 20, 'dönüş okunun ucu sağda');
  // Köşeye 14 m kala tabela ve ok, 8 m ilerisi yeni sokağın içinde kalsa da silinmez.
  for (let toTurn = 44; toTurn > 4; toTurn -= 1) {
    const now = scene({ heading: 0 }, turnAlong - toTurn);
    assert.ok(now.inView && now.turn.length && (now.turnSign !== undefined), toTurn + ' m kala dönüş oku yok');
  }
  // Köşede ok yeni sokağa geçer: hâlâ eski yöne bakana "sağa çevir", dönene düz ok.
  const corner = scene({ heading: 0 }, turnAlong - 2);
  assert.ok(!corner.inView && AR.arEdge(corner).side === 'right');
  const turned = scene({ heading: 90 }, turnAlong - 2);
  assert.ok(turned.inView && turned.lead.length && Math.abs(middle(turned.lead)) < 5);
});

test('yan yatırınca tabela ekranın çizim açısıyla yerinde kalır', () => {
  // Ufuktaki bir nokta, telefon hangi açıyla yatarsa yatsın gerçek izdüşümüne düşmeli.
  const focal = (H / 2) / Math.tan(34 * RAD);
  for (const roll of [-80, -30, 0, 25, 90, 170]) {
    const pose = { heading: 8, elevation: -10, roll };
    const sign = scene(pose, 35).turnSign;
    const frame = axes(pose);
    const world = [0, turnAlong - 35, 2.6 - AR.AR_EYE_HEIGHT];
    const real = inDevice(frame, world);
    const x = focal * real.x / -real.z, y = -focal * real.y / -real.z;
    const c = Math.cos(roll * RAD), s = Math.sin(roll * RAD);
    assert.ok(Math.hypot(sign.x * c - sign.y * s - x, sign.x * s + sign.y * c - y) < 1.5, roll + '°');
  }
});

test('yol kadraj dışındayken ok her duruşta ekranda ve yolu gösterir', () => {
  for (let heading = 0; heading < 360; heading += 15) for (const elevation of [-70, -45, -10, 0, 30, 60]) {
    const now = scene({ heading, elevation }, 10);
    if (now.inView) { assert.ok(now.lead.length); continue; }
    assert.ok(now.compass.length && !now.lead.length && !now.turn.length, `${heading}°/${elevation}°: ok yok`);
    assert.ok(points(now.compass).every(({ x, y }) => Math.abs(x) < W / 2 && Math.abs(y) < H / 2), `${heading}°/${elevation}°: ok ekran dışında`);
    const tip = tipOf(now.compass, 'c'), tail = tailOf(now.compass, 'c');
    const turn = diff(0, heading);
    if (Math.abs(turn) >= 15 && Math.abs(turn) <= 165) assert.equal(Math.sign(tip.x - tail.x), Math.sign(turn), `${heading}°: ok ters tarafta`);
    if (Math.abs(turn) < 60) assert.ok(tip.y < tail.y); else if (Math.abs(turn) > 120) assert.ok(tip.y > tail.y, 'arkadaki yol için ok geriye bakar');
  }
});

test('kadraj sınırında ve tam arkada gidip gelmez', () => {
  let inView, flips = 0;
  for (let i = 0; i < 200; i += 1) {
    const now = scene({ heading: 341.4 + 0.8 * Math.sin(i) }, 10, { wasInView: inView });
    if (inView !== undefined && now.inView !== inView) flips += 1;
    inView = now.inView;
  }
  assert.ok(flips <= 1, flips + ' kez değişti');
  let edge = AR.arEdge({ inView: false, turnAngle: 170 });
  assert.deepEqual(edge, { side: 'right', behind: true });
  for (const turnAngle of [178, -179, -170, 175]) edge = AR.arEdge({ inView: false, turnAngle }, edge);
  assert.equal(edge.side, 'right');
  assert.equal(AR.arEdge({ inView: false, turnAngle: -100 }, edge).side, 'left');
  assert.equal(AR.arEdge({ inView: false, turnAngle: 30 }), undefined);
  assert.equal(AR.arEdge({ inView: true, turnAngle: 90 }, edge), undefined);
});

test('varış işareti ve rotaya dönüş', () => {
  const end = AR.buildScene({ model, along: 90, finalLeg: true, pose: { heading: 90, elevation: -8 }, width: W, height: H });
  assert.ok(end.arrival && Math.abs(end.arrival.x) < 2 && !end.turnSign);
  assert.equal(scene({ heading: 0 }, 5).arrival, undefined);
  // 30 m batıya sapmış, rota doğuda; telefon kuzeye bakıyor.
  const back = scene({ heading: 0 }, 20, { back: { from: at(-30, 20), to: at(0, 20) } });
  assert.ok(Math.abs(back.turnAngle - 90) < 0.5 && back.compass.length && !back.dots.length && !back.turnSign);
  assert.ok(tipOf(back.compass, 'c').x > tailOf(back.compass, 'c').x);
});

test('GPS arasında ilerleme: durunca geri çekilir, yeni rotada eskiyi göstermez', () => {
  const walker = AR.createArWalker();
  let last = 0, biggest = 0;
  for (let ms = 0; ms <= 10_000; ms += 33) {
    if (ms % 990 === 0) walker.update(model, { along: 5 + ms / 1000 * 1.4 }, ms);
    const now = walker.at(ms);
    if (ms > 3000) { biggest = Math.max(biggest, Math.abs(now - last)); assert.ok(Math.abs(now - (5 + ms / 1000 * 1.4)) < 0.8, ms + ': ' + now); }
    last = now;
  }
  assert.ok(biggest < 0.12, 'kareler arası en büyük adım ' + biggest.toFixed(2) + ' m');
  const stop = last;
  for (let ms = 10_033; ms <= 16_000; ms += 33) { if (ms % 990 < 33) walker.update(model, { along: 19 }, ms); last = walker.at(ms); }
  assert.ok(Math.abs(last - 19) < 0.05, `durunca ${last.toFixed(2)} (${stop.toFixed(2)})`);
  const other = { ...model };
  walker.update(other, { along: 2 }, 16_100);
  assert.ok(Math.abs(walker.at(16_100) - 2) < 0.01);
});

test('ok karanlık temada da aynı renk', () => {
  const { darkColor } = require(path.join(root, 'src/appearance/darkColors.ts'));
  for (const { color } of [...scene({ heading: 0 }, 50).turn, ...scene({ heading: 0 }, 10).lead]) assert.equal(darkColor(color, 'line'), color);
});

/* ── Üçgenlerin ekrana oturması ── */

const apply = ({ transform }, [x, y]) => [...transform].reverse().reduce(([px, py], item) => {
  const [[kind, value]] = Object.entries(item);
  if (kind === 'translateX') return [px + value, py];
  if (kind === 'translateY') return [px, py + value];
  if (kind === 'scaleX') return [px * value, py];
  if (kind === 'scaleY') return [px, py * value];
  const angle = parseFloat(value), c = Math.cos(angle), s = Math.sin(angle);
  return [px * c - py * s, px * s + py * c];
}, [x, y]);
const flat = (style) => Object.assign({}, ...[style].flat());

test('çizilen üçgenler hesaplananla aynı yerde (en çok 1,2 px), hiçbiri ters ölçekli değil', () => {
  let count = 0;
  for (const heading of [350, 0, 12, 90, 200]) for (const along of [10, 40, 50, 57]) {
    const now = scene({ heading, roll: 0 }, along);
    const triangles = [...now.turn, ...now.lead, ...now.compass];
    for (const [index, element] of ArrowMesh.type({ triangles, limit: 1e9 }).props.children.entries()) {
      const outer = flat(element.props.style), inner = flat(element.props.children.props.style);
      assert.ok(outer.transform[3].scaleX > 0 && outer.transform[4].scaleY > 0);
      assert.deepEqual(inner.transformOrigin, [0, 0, 0]);
      const drawn = [[0, 0], [100, 0], [0, 100]].map((corner) => apply(outer, apply(inner, corner)));
      const { a, b, c } = triangles[index];
      for (const corner of [a, b, c]) {
        const error = Math.min(...drawn.map(([x, y]) => Math.hypot(x - corner.x, y - corner.y)));
        assert.ok(error < 1.2, `${triangles[index].key}: ${error.toFixed(2)} px`);
      }
      count += 1;
    }
  }
  console.log(`  ${count} üçgen; karede en çok ${Math.max(...[10, 40, 50, 57].map((along) => { const now = scene({ heading: 0 }, along); return now.turn.length + now.lead.length; }))}`);
});
