import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openInTurkey, cents, settle } from '../src/features/journey/logic.ts';
import { movieHtml } from '../src/features/journey/movieHtml.ts';
test('Kuruş, geçersiz tutar ve eşit bölünemeyen masraflar', () => {
  assert.equal(cents(' 123,45 '), 12345);
  for (const s of ['0.999', '1e6', '-2', '7,2,2', 'NaN', '']) assert.equal(cents(s), null);
  for (let n = 2; n < 16; n++) {
    const people = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
    const rows = people.map((payer, i) => ({ payer, title: 'pay', amount: i * 1327 + 244 }));
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const debt = settle(people, rows);
    const balances = rows.map((r) => r.amount);
    for (const d of debt) {
      assert.ok(d.amount > 0);
      balances[people.indexOf(d.from)] += d.amount;
      balances[people.indexOf(d.to)] -= d.amount;
    }
    assert.equal(
      balances.reduce((a, b) => a + b),
      total,
    );
    assert.ok(Math.max(...balances) - Math.min(...balances) <= 1);
  }
});
test('Türkiye saati, gece yarısı ve belirsiz açılış saatleri', () => {
  const check = (hours, iso, expected) => assert.equal(openInTurkey(hours, new Date(iso)), expected);
  check('Mo-Fr 09:00-17:00', '2026-12-14T06:00Z', true);
  check('Mo-Fr 09:00-17:00', '2026-12-14T14:00Z', false);
  check('Mo-Fr 09:00-17:00', '2026-12-19T09:00Z', false);
  check('Fr 22:00-02:00', '2026-12-18T22:00Z', true);
  check('Fr 22:00-02:00', '2026-12-18T23:00Z', false);
  check('Mo-Fr 09:00-17:00; PH off', '2026-12-14T06:00Z', undefined);
});
test('Anı filmi kodu ve kullanıcı başlıkları birbirinden ayrılır', () => {
  const html = movieHtml(['aGVsbG8='], '</script><script>problem()</script>', []);
  assert.equal(html.match(/<script>/g).length, 1);
  new Function(html.split('<script>')[1].split('</script>')[0]);
});
