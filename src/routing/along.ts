import { distanceMeters, projectOnSegment } from './geo';
import type { GeoPoint } from './geo';

/*
 * Noktaları rota çizgisine oturtur (hız kameraları, trafik ışıkları…): rota parçaları 0,01°'lik ızgaraya dizilir, her
 * nokta yalnız kendi ve komşu hücrelerdeki parçalara bakar (563 km'lik rotada bile birkaç ms).
 * Dönüş: rotaya `nearM`'den yakın noktalar, rota başından uzaklık (along) sırasıyla.
 */
const CELL = 0.01;

export type Snapped<T> = { item: T; along: number; offset: number; segment: number };

export function snapAlongRoute<T>(coords: GeoPoint[], items: T[], pointOf: (item: T) => GeoPoint, nearM: number): Array<Snapped<T>> {
  if (coords.length < 2 || !items.length) return [];
  const cells = new Map<string, number[]>();
  const cumulative = new Float64Array(coords.length);
  for (let i = 0; i < coords.length - 1; i += 1) {
    const a = coords[i];
    const b = coords[i + 1];
    cumulative[i + 1] = cumulative[i] + distanceMeters(a, b);
    for (let y = Math.floor(Math.min(a.latitude, b.latitude) / CELL); y <= Math.floor(Math.max(a.latitude, b.latitude) / CELL); y += 1) {
      for (let x = Math.floor(Math.min(a.longitude, b.longitude) / CELL); x <= Math.floor(Math.max(a.longitude, b.longitude) / CELL); x += 1) {
        const key = y + ':' + x;
        const list = cells.get(key);
        if (list) list.push(i); else cells.set(key, [i]);
      }
    }
  }
  const found: Array<Snapped<T>> = [];
  for (const item of items) {
    const point = pointOf(item);
    const y = Math.floor(point.latitude / CELL);
    const x = Math.floor(point.longitude / CELL);
    let best: { segment: number; distance: number; t: number } | undefined;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        for (const segment of cells.get((y + dy) + ':' + (x + dx)) ?? []) {
          const projected = projectOnSegment(point, coords[segment], coords[segment + 1]);
          if (projected.distance <= nearM && (!best || projected.distance < best.distance)) best = { segment, distance: projected.distance, t: projected.t };
        }
      }
    }
    if (!best) continue;
    const along = cumulative[best.segment] + (cumulative[best.segment + 1] - cumulative[best.segment]) * best.t;
    found.push({ item, along, offset: best.distance, segment: best.segment });
  }
  return found.sort((a, b) => a.along - b.along);
}

/** Aynı kavşaktaki birden çok noktayı (her yaklaşım yönüne bir ışık) tek noktaya indirir. */
export function clusterAlong<T>(list: Array<Snapped<T>>, gapM: number): Array<Snapped<T>> {
  const out: Array<Snapped<T>> = [];
  for (const entry of list) {
    const last = out[out.length - 1];
    if (last && entry.along - last.along < gapM) continue;
    out.push(entry);
  }
  return out;
}
