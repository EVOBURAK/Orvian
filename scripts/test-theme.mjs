/* Karanlık tema renk çevirisi: node --experimental-strip-types --no-warnings scripts/test-theme.mjs */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { darkColor, darkImage, dual, dualImage, luminance, parseColor, pin } from '../src/appearance/darkColors.ts';

const contrast = (a, b) => { const [x, y] = [luminance(parseColor(a)), luminance(parseColor(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const card = darkColor('#FFFFFF', 'fill');
const page = darkColor('#F8F5FE', 'fill');

assert.equal(darkColor(pin('#FFFFFF'), 'fill'), pin('#FFFFFF'), 'sabit renk çevrilmez');
const pair = dual('#FFFFFF', '#46366B');
assert.equal(darkColor(pair, 'fill'), '#46366B');
assert.equal(dual('#FFFFFF', '#46366B'), pair, 'aynı çift aynı anahtar');
assert.notEqual(dual('#FFFFFF', '#123456'), pair, 'aynı açık renk iki ayrı koyuya gidebilir');
assert.equal(darkColor(dual('#FFFFFF', '#123456'), 'text'), '#123456');
assert.deepEqual(parseColor(pair), { r: 255, g: 255, b: 255, a: 1 }, 'aydınlıkta renk aynı kalır');
assert.equal(darkImage(dualImage('linear-gradient(180deg, #FFF 0%, #EEE 100%)', 'x')), 'x');
assert.ok(!darkImage('linear-gradient(180deg, #F0EAFF 0%, #F5F4FC 100%)').includes('#F0EAFF'));
assert.ok(luminance(parseColor(page)) < luminance(parseColor(card)), 'kart sayfadan açık');
assert.equal(darkColor('#00000099', 'fill'), '#00000099', 'fotoğraf perdesi kalır');
assert.equal(darkColor('#FFFFFF', 'text'), '#FFFFFF', 'beyaz yazı kalır');
assert.equal(darkColor('transparent', 'fill'), 'transparent');

// Uygulamadaki her yazı rengi, karanlık kartta ve sayfada okunur; her açık zemin açık yazıyı taşır.
const uses = { fill: new Set(), text: new Set() };
for (const file of readdirSync('src', { recursive: true })) {
  if (!/\.tsx?$/.test(file) || /vendor|veyora|appearance|navigation[\\/]/.test(file)) continue;
  for (const [, key, color] of readFileSync('src/' + file, 'utf8').matchAll(/\b(backgroundColor|color)\s*[:=]\s*\{?\s*'(#[0-9A-Fa-f]{6})'/g)) uses[key === 'color' ? 'text' : 'fill'].add(color.toUpperCase());
}
let lowest = 99;
for (const color of uses.text) {
  const value = contrast(darkColor(color, 'text'), card);
  assert.ok(value >= 4.5, `yazı ${color} → ${darkColor(color, 'text')} kontrast ${value.toFixed(2)}`);
  lowest = Math.min(lowest, value);
}
const ink = darkColor('#1C1035', 'text');
for (const color of uses.fill) {
  if (luminance(parseColor(color)) < 0.6) continue;
  const value = contrast(ink, darkColor(color, 'fill'));
  assert.ok(value >= 7, `zemin ${color} → ${darkColor(color, 'fill')} kontrast ${value.toFixed(2)}`);
}
console.log(`tema: ${uses.text.size} yazı rengi (en düşük ${lowest.toFixed(1)}:1), ${uses.fill.size} zemin · tamam`);
