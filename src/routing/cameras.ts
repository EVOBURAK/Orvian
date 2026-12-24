import { snapAlongRoute } from './along';
import { speedCameraRows } from './data/speedCameras';
import { angleBetween, bearingBetween, distanceMeters } from './geo';
import type { GeoPoint } from './geo';
import type { SpeedCamera } from './session';
import type { CalculatedRoute } from './types';

/*
 * Rota üstündeki hız kameraları. İki kaynak birlikte:
 *  - Gömülü Türkiye seti (OSM; scripts/build-speed-cameras.mjs): internetsiz de çalışır.
 *  - Canlı (25 Aralık 2026): rota çizilince çevresi zaten soruluyor (services/trafficSignals); yanıttaki kameralar
 *    `learnCameras` ile eklenir. OSM'ye yeni işlenen kamera uygulama güncellemesi beklemeden uyarı verir.
 * Kamera rotaya 45 m'den yakın olmalı; yönü kayıtlıysa rotanın o noktadaki yönüne 70°'den yakın olmalı (karşı şeridi
 * denetleyen kamera için uyarı verilmez). Oturtma Rust çekirdeğinde (along.snapAlongRoute).
 */
type Row = readonly [latitude: number, longitude: number, maxspeed: number, direction: number];
export type FoundCamera = { point: GeoPoint; maxspeed?: number; direction?: number };

const NEAR_M = 45;
/** Aynı direkteki kamera iki kaynakta birkaç metre farklı olabilir. */
const TWIN_M = 30;
const LIVE_MAX = 600;
const live: Row[] = [];

export function speedCameraCount() { return speedCameraRows.length; }

const pointOf = (row: Row): GeoPoint => ({ latitude: row[0] / 1e5, longitude: row[1] / 1e5 });
const sameWay = (a: number, b: number) => a < 0 || b < 0 || angleBetween(a, b) <= 70;

/** Canlı kameraları ekler. Bilinen kamera atlanır; bilinende hız sınırı eksikse tamamlanır. Yeni bilgi geldiyse true. */
export function learnCameras(found: readonly FoundCamera[]) {
  let changed = false;
  for (const { point, maxspeed = 0, direction = -1 } of found) {
    const row: Row = [Math.round(point.latitude * 1e5), Math.round(point.longitude * 1e5), maxspeed, direction];
    const known = (other: Row) => Math.abs(other[0] - row[0]) < 30 && Math.abs(other[1] - row[1]) < 40
      && distanceMeters(pointOf(other), point) <= TWIN_M && sameWay(other[3], direction) && (other[2] > 0 || !maxspeed);
    if (speedCameraRows.some(known) || live.some(known)) continue;
    if (live.length >= LIVE_MAX) return changed;
    live.push(row);
    changed = true;
  }
  return changed;
}

export function camerasAlongRoute(route: CalculatedRoute): SpeedCamera[] {
  const coords = route.coordinates;
  if (coords.length < 2) return [];
  const rows = live.length ? [...speedCameraRows, ...live] : speedCameraRows;
  const out: Array<SpeedCamera & { along: number }> = [];
  for (const { item: [row, position], along, segment } of snapAlongRoute(coords, rows.map((row, position) => [row, position] as const), ([row]) => pointOf(row), NEAR_M)) {
    const [, , maxspeed, direction] = row;
    if (!sameWay(direction, bearingBetween(coords[segment], coords[segment + 1]))) continue;
    // Aynı direk iki kaynaktan geldiyse tek kamera; sınırı bilinen kalır.
    const twin = out.find((other) => Math.abs(other.along - along) <= TWIN_M && distanceMeters(other.point, pointOf(row)) <= TWIN_M);
    if (twin) { twin.maxspeed ??= maxspeed || undefined; continue; }
    out.push({ point: pointOf(row), maxspeed: maxspeed || undefined, id: 'cam-' + position, along });
  }
  return out.map(({ along: _along, ...camera }) => camera);
}
