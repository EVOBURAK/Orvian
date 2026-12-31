import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfferTracker } from '../src/services/plusOffer.ts';

function fixture() {
  const data = new Map();
  return () => createOfferTracker({
    async getItem(key) { return data.get(key) ?? null; },
    async setItem(key, value) { data.set(key, value); },
  });
}

test('same session remounts count once, shown on second launch only', async () => {
  const launch = fixture();
  const first = launch();
  assert.deepEqual(await Promise.all([first.due('a'), first.due('a')]), [false, false]);
  assert.equal(await first.due('a'), false);
  const second = launch();
  assert.equal(await second.due('a'), true);
  const writing = second.shown('a');
  assert.equal(await second.due('a'), false);
  await writing;
  assert.equal(await launch().due('a'), false);
});

test('accounts are independent and an interrupted offer is still due', async () => {
  const launch = fixture();
  assert.equal(await launch().due('one'), false);
  const second = launch();
  assert.equal(await second.due('two'), false);
  assert.equal(await second.due('one'), true);
  const third = launch();
  assert.equal(await third.due('one'), true);
  await third.shown('one');
  assert.equal(await third.due('two'), true);
  assert.equal(await launch().due('one'), false);
});

test('storage failure cannot interrupt app startup or show on first visit', async () => {
  const fail = async () => { throw new Error('unavailable'); };
  const tracker = createOfferTracker({ getItem: fail, setItem: fail });
  assert.equal(await tracker.due('a'), false);
  await tracker.shown('a');
  assert.equal(await createOfferTracker({ getItem: async () => null, setItem: fail }).due('a'), false);
});
