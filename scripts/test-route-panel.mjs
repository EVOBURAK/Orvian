// Yol tarifi paneli: haritadaki süre balonlarının yeri. node --experimental-strip-types scripts/test-route-panel.mjs
import assert from 'node:assert/strict';
import { balloonPoints } from '../src/services/routeBalloons.ts';

const line = (...pairs) => pairs.map(([longitude, latitude]) => ({ latitude, longitude }));
const start = { latitude: 38.6, longitude: 27 }, finish = { latitude: 38.6, longitude: 28 };
// Düz yol ve ortada kuzeye açılan ikinci yol.
const straight = line([27, 38.6], [28, 38.6]);
const north = line([27, 38.6], [27.3, 38.6], [27.5, 38.8], [27.7, 38.6], [28, 38.6]);

const one = balloonPoints([straight], 0, [start, finish]);
assert.ok(Math.abs(one[0].longitude - 27.5) < 0.03, 'tek yolda balon ortada');

const two = balloonPoints([straight, north], 0, [start, finish]);
assert.ok(two[1].latitude > 38.76, 'ikinci yolun balonu ayrıldığı yerde');
assert.ok(two[0].latitude === 38.6 && Math.abs(two[0].longitude - 27.5) > 0.05, 'seçili yolun balonu öbüründen uzakta');

const same = balloonPoints([straight, straight], 0, [start, finish]);
assert.equal(same[1], undefined, 'aynı yoldan giden seçeneğe balon konmaz');
assert.ok(same[0]);

const stop = { latitude: 38.6, longitude: 27.5 };
assert.ok(Math.abs(balloonPoints([straight], 0, [start, stop, finish])[0].longitude - 27.5) > 0.2, 'balon durağın üstüne binmez');
assert.deepEqual(balloonPoints([], 0, []), []);
assert.equal(balloonPoints([line([27, 38])], 0, [])[0], undefined, 'tek noktalı çizgi');
console.log('yol tarifi paneli: 8 denetim tamam');
