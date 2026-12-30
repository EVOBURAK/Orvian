/* Karanlık tema renk çevirisi: node --experimental-strip-types --no-warnings scripts/test-theme.mjs */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { calm, darkColor, darkImage, dual, dualImage, lightColor, lightImage, luminance, parseColor, pin, darkRing } from '../src/appearance/darkColors.ts';

const contrast = (a, b) => { const [x, y] = [luminance(parseColor(a)), luminance(parseColor(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const card = darkColor('#FFFFFF', 'fill');
const page = darkColor('#F8F5FE', 'fill');

assert.equal(darkColor(pin('#FFFFFF'), 'fill'), pin('#FFFFFF'), 'sabit renk çevrilmez');
const pair = dual('#FFFFFF', '#46366B');
assert.equal(darkColor(pair, 'fill'), calm('#46366B'));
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
// Karanlıkta mor kalmaz (kullanıcı isteği): hiçbir yazı, zemin ve çizgi mor tonda değildir; mavi düğmenin beyaz yazısı okunur.
const purple = (color) => {
  const { r, g, b } = parseColor(color);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 14) return false;
  const h = ((max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60);
  return h > 235 && h < 303;
};
for (const role of ['fill', 'text']) for (const color of uses[role]) assert.ok(!purple(darkColor(color, role)), `mor kaldı: ${role} ${color} → ${darkColor(color, role)}`);
assert.ok(!purple(calm('#A585FF')));
assert.ok(contrast('#FFFFFF', darkColor('#6B44C9', 'fill')) >= 4.5, 'düğme yazısı');
assert.equal(darkColor('#EE7623', 'fill'), '#EE7623', 'turuncu kalır');
// Aydınlıkta da mor yok (30 Aralık 2026): mor maviye döner, okunurluk aynı kalır; seçilen Lavanta ve sabit renk değişmez.
for (const role of ['fill', 'text']) for (const color of uses[role]) assert.ok(color === '#6A4E91' || !purple(lightColor(color)), `aydınlıkta mor kaldı: ${color} → ${lightColor(color)}`);
for (const color of uses.text) for (const back of ['#FFFFFF', '#F8F5FE', '#EDE4FB']) {
  if (contrast(color, back) >= 4.5) assert.ok(contrast(lightColor(color), lightColor(back)) >= 4.5, `aydınlıkta soluk: ${color} / ${back}`);
}
assert.ok(contrast('#FFFFFF', lightColor('#5B32B1')) >= 4.5 && contrast('#FFFFFF', lightColor('#6B44C9')) >= 4.5, 'aydınlıkta düğme yazısı');
assert.equal(lightColor('#EE7623'), '#EE7623');
assert.equal(lightColor('#FFFFFF'), '#FFFFFF');
assert.equal(lightColor(pin('#6B44C9')), pin('#6B44C9'), 'navigasyonun kendi rengi kalır');
assert.ok(!lightImage('linear-gradient(180deg, #FFFFFF 0%, #DCCEF859 100%)').includes('DCCEF8'));
// Gölgeyle çizilen ince çerçeve karanlıkta parlamaz; yumuşak gölge ve sabit renk olduğu gibi kalır.
const ring = darkRing('0 1px 4px #27194714, 0 0 0 1px #EDE9F7');
assert.ok(ring.startsWith('0 1px 4px #27194714, 0 0 0 1px ') && luminance(parseColor(ring.slice(ring.lastIndexOf('px ') + 3))) < 0.1, ring);
assert.equal(darkRing('0 0 0 2px ' + pin('#FFFFFF')), '0 0 0 2px ' + pin('#FFFFFF'));
console.log(`tema: ${uses.text.size} yazı rengi (en düşük ${lowest.toFixed(1)}:1), ${uses.fill.size} zemin · tamam`);
