import assert from 'node:assert/strict';
import test from 'node:test';
import { blankBudget, moneyInput, tripBudget, packingHints } from '../src/services/tripPrep.ts';

test('budget deducts fixed costs once, rounds down and reports a deficit', () => {
  assert.deepEqual(tripBudget({ total: '12600', transport: '1800', stays: '4200', people: 2 }, 3), { left: 6600, daily: 1100 });
  assert.deepEqual(tripBudget({ ...blankBudget, total: '100' }, 3), { left: 100, daily: 33.33 });
  assert.deepEqual(tripBudget({ ...blankBudget, total: '30,40', transport: '30,50' }, 3), { left: -.1, daily: 0 });
  assert.deepEqual(tripBudget(blankBudget, 0), { left: 0, daily: 0 });
});
test('decimal keyboards and unsupported pastes', () => {
  for (const raw of ['١٢٫٣٤', '12.34', '12,34', '۱۲٫۳۴']) assert.equal(moneyInput(raw), '12,34');
  for (const raw of ['100,009', '1.200,00', '-5', '1e3']) assert.equal(moneyInput(raw), undefined);
});
test('packing suggestions depend on trip length, season and stops', () => {
  const summer = packingHints('2027-07-01', 5, true);
  const winter = packingHints('2027-01-05', 1, false);
  for (const item of ['Güneş kremi', 'Yürüyüş ayakkabısı', 'Taşınabilir şarj cihazı', 'Yedek kıyafet']) {
    assert(summer.includes(item));
    assert(!winter.includes(item));
  }
  assert(winter.includes('Yağmurluk'));
});
