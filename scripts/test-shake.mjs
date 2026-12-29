// node --experimental-strip-types scripts/test-shake.mjs
// Sallama algılayıcıları: gerçek sallama açar; yürüyüş, koşu, yol sarsıntısı, masaya bırakma ve düşme açmaz.
// İkinci bölüm: navigasyonda temayı değiştiren "iki kez salla"; araçtaki çukur, kasis ve titreşim onu açmamalı.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDoubleShakeDetector, createShakeDetector, DOUBLE_SHAKE_SAMPLE_MS, SHAKE_SAMPLE_MS } from '../src/services/shake.ts';

let seed = 11;
const noise = (size) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 2 * size;
/** `signal(sn)` yerçekimi hariç ivme (g); telefon `tilt` kadar eğik. İlk sallamanın saniyesi ya da null. */
function run(signal, seconds = 6, { tilt = 0.6, phase = 0 } = {}) {
  const shaken = createShakeDetector();
  for (let ms = 0; ms < seconds * 1000; ms += SHAKE_SAMPLE_MS) {
    const t = (ms + phase + noise(6)) / 1000;
    const [x, y, z] = signal(t);
    if (shaken(x + noise(0.04), y + Math.sin(tilt) + noise(0.04), z + Math.cos(tilt) + noise(0.04), ms)) return ms / 1000;
  }
  return null;
}
const wave = (hz, t) => Math.sin(2 * Math.PI * hz * t);
const phases = Array.from({ length: 24 }, (_, i) => i * 11);
const count = (signal, seconds) => phases.filter((phase) => run(signal, seconds, { phase, tilt: phase / 90 }) !== null).length;

test('sallama 1,5 saniye içinde algılanır', () => {
  for (const [hz, power] of [[3.2, 2.2], [4, 2], [4.5, 2.5], [5.5, 3], [3, 3.5]]) {
    const shake = (t) => t < 1 ? [0, 0, 0] : [power * wave(hz, t), 0.4 * power * wave(hz, t + 0.02), 0.2 * wave(hz * 2, t)];
    const hits = phases.map((phase) => run(shake, 4, { phase }));
    const ok = hits.filter((at) => at !== null && at < 2.6).length;
    assert.ok(ok >= phases.length - 1, `${hz} Hz, ${power} g: ${ok}/${phases.length}`);
  }
});
test('yürüyüş ve merdiven açmaz', () => {
  assert.equal(count((t) => [0.15 * wave(1, t), 0.2 * wave(2, t), 0.45 * wave(2, t)], 12), 0);
  assert.equal(count((t) => [0.25 * wave(1.2, t), 0.3 * wave(2.4, t), 0.8 * Math.max(0, wave(2.4, t)) - 0.25], 12), 0);
});
test('elde koşu açmaz', () => {
  // Her adımda yukarı doğru 2 g darbe, ardından boşlukta -0,9 g; kol salınımı 0,8 g.
  const stride = (t) => { const p = (t * 2.7) % 1; return p < 0.35 ? 2 * Math.sin(Math.PI * p / 0.35) : -0.9; };
  assert.equal(count((t) => [0.8 * wave(1.35, t), 0.3 * wave(2.7, t), stride(t)], 12), 0);
});
test('bozuk yol açmaz', () => {
  assert.equal(count((t) => [0.3 * wave(7, t), 0.3 * wave(5, t), 0.9 * wave(6, t)], 12), 0);
});
test('masaya bırakma, düşme ve tek sert hareket açmaz', () => {
  const bump = (t, at, power, width) => Math.abs(t - at) < width ? power * Math.cos(Math.PI * (t - at) / (2 * width)) : 0;
  assert.equal(count((t) => [0, 0, bump(t, 2, 4, 0.05) - bump(t, 2.09, 1.6, 0.04)]), 0);
  assert.equal(count((t) => [0, 0, t > 2 && t < 2.35 ? -1 : bump(t, 2.4, 7, 0.05) - bump(t, 2.5, 2, 0.05)]), 0);
  assert.equal(count((t) => [bump(t, 2, 2.2, 0.12) - bump(t, 2.26, 2, 0.12), 0, 0]), 0);
});
test('açıldıktan sonra 2,5 saniye dinlenir', () => {
  const shaken = createShakeDetector(); const at = [];
  for (let ms = 0; ms < 6000; ms += SHAKE_SAMPLE_MS) if (shaken(2.5 * wave(4, ms / 1000), 0, 1, ms)) at.push(ms);
  assert.ok(at.length >= 2 && at[1] - at[0] >= 2_500, at.join());
});

/* ── İki kez sallama ── */
function doubles(signal, seconds = 5, { tilt = 0.9, phase = 0, step = DOUBLE_SHAKE_SAMPLE_MS } = {}) {
  const shaken = createDoubleShakeDetector(), at = [];
  for (let ms = 0; ms < seconds * 1000; ms += step) {
    const t = (ms + phase + noise(4)) / 1000;
    const [x, y, z] = signal(t);
    if (shaken(x + noise(0.04), y + Math.sin(tilt) + noise(0.04), z + Math.cos(tilt) + noise(0.04), ms)) at.push(ms / 1000);
  }
  return at;
}
/** Durgundan durguna `times` sallama: telefon yana gidip gelir (yer değiştirme (1-cos)/2). `peak`: en güçlü itme (g). */
const shakes = (times, hz, peak, start = 1) => (t) => {
  const p = (t - start) * hz;
  if (p < 0 || p > times) return [0, 0, 0];
  const ease = Math.min(1, p / 0.18, (times - p) / 0.18);
  const push = peak * Math.cos(2 * Math.PI * p) * (0.55 + 0.45 * ease);
  return [push, 0.35 * push, 0.12 * push];
};
const doubleCount = (signal, seconds) => phases.map((phase) => doubles(signal, seconds, { phase: phase / 3, tilt: phase / 90 }).length);

test('iki kez sallama tek değişim yapar', () => {
  for (const [hz, peak] of [[2.6, 2], [3.2, 2.2], [4, 2.4], [5, 3], [3.5, 3.5]]) {
    const hits = doubleCount(shakes(2, hz, peak), 4);
    assert.ok(hits.filter((n) => n === 1).length >= phases.length - 2, `${hz} Hz ${peak} g: ${hits.join('')}`);
    assert.ok(hits.every((n) => n <= 1), `${hz} Hz ${peak} g: ${hits.join('')}`);
  }
});
test('üç, dört, altı sallama da tek değişimdir; ara verilen iki hareket iki değişimdir', () => {
  for (const times of [3, 4, 6]) assert.ok(doubleCount(shakes(times, 3.6, 2.6), 5).every((n) => n === 1), String(times));
  const twice = (t) => t < 3 ? shakes(2, 3.6, 2.6)(t) : shakes(2, 3.6, 2.6, 3.4)(t);
  assert.ok(doubleCount(twice, 6).filter((n) => n === 2).length >= phases.length - 2);
});
test('tek sallama ve telefonu tutucuya takıp çıkarma temayı değiştirmez', () => {
  assert.ok(doubleCount(shakes(1, 3.4, 3), 4).every((n) => n === 0));
  const jerk = (t, at, power) => Math.abs(t - at) < 0.07 ? power * Math.cos(Math.PI * (t - at) / 0.14) : 0;
  assert.ok(doubleCount((t) => [jerk(t, 1, 2.4) - jerk(t, 1.2, 1.9), jerk(t, 2.4, 2) - jerk(t, 2.55, 1.6), 0], 5).every((n) => n === 0));
});
test('araçta çukur, kasis, taşlı yol ve tutucu titreşimi temayı değiştirmez', () => {
  const ring = (t, at, power, hz, fade) => t < at ? 0 : power * Math.exp(-(t - at) / fade) * Math.cos(2 * Math.PI * hz * (t - at));
  // Çukur: 3 g'ye varan darbe, süspansiyonda (2-4 Hz) ve tutucuda (9-14 Hz) sönen titreşim.
  for (const [power, hz, fade] of [[3, 3, 0.16], [2.6, 4, 0.14], [3, 10, 0.25], [2.4, 13, 0.4]]) {
    const hits = doubleCount((t) => [0.1 * wave(5, t), ring(t, 1.2, power, hz, fade) + ring(t, 1.55, power * 0.7, hz, fade), 0.4 * ring(t, 1.2, power, hz, fade)], 5);
    assert.ok(hits.every((n) => n === 0), `çukur ${power} g ${hz} Hz: ${hits.join('')}`);
  }
  // Kasis: ön ve arka teker.
  assert.ok(doubleCount((t) => [0, ring(t, 1, 1.3, 2, 0.3) + ring(t, 1.5, 1.2, 2, 0.3), 0], 5).every((n) => n === 0), 'kasis');
  // Taşlı yol ve gevşek tutucu: sürekli hızlı titreşim.
  for (const [hz, power] of [[6, 1], [8.5, 1.5], [11, 1.8], [16, 1.6]]) {
    const hits = doubleCount((t) => [0.2 * wave(hz * 0.7, t), power * wave(hz, t), 0.3 * wave(hz * 1.3, t)], 8);
    assert.ok(hits.every((n) => n === 0), `titreşim ${hz} Hz ${power} g: ${hits.join('')}`);
  }
});
test('yürürken ve koşarken temayı değiştirmez', () => {
  assert.ok(doubleCount((t) => [0.25 * wave(1.2, t), 0.3 * wave(2.4, t), 0.8 * Math.max(0, wave(2.4, t)) - 0.25], 12).every((n) => n === 0));
  const stride = (t) => { const p = (t * 2.7) % 1; return p < 0.35 ? 2 * Math.sin(Math.PI * p / 0.35) : -0.9; };
  assert.ok(doubleCount((t) => [0.8 * wave(1.35, t), 0.3 * wave(2.7, t), stride(t)], 12).every((n) => n === 0));
});
