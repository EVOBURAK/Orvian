// Uygulama içi güncelleme kuralı: node --experimental-strip-types scripts/test-update.mjs
import assert from 'node:assert/strict';
import { mustUpdate, urgentSince } from '../src/services/updateUrgency.ts';

const manifest = (at) => ({ extra: { expoClient: { extra: { urgentSince: at } } } });
const old = new Date('2026-12-29T10:00:00Z'), fresh = new Date('2026-12-31T10:00:00Z');
assert.equal(mustUpdate(undefined, old), false);
assert.equal(mustUpdate({ extra: {} }, old), false, 'işaretsiz güncelleme sessiz');
assert.equal(mustUpdate(manifest('bozuk'), old), false);
assert.equal(mustUpdate(manifest('2026-12-30T10:00:00Z'), old), true, 'hatalı sürümdeki telefon');
assert.equal(mustUpdate(manifest('2026-12-30T10:00:00Z'), fresh), false, 'düzeltilmiş sürümdeki telefon');
assert.equal(mustUpdate(manifest('2026-12-30T10:00:00Z'), null), true);
assert.equal(urgentSince(manifest('2026-12-30T10:00:00Z')), Date.parse('2026-12-30T10:00:00Z'));
console.log('güncelleme kuralı: tamam');
