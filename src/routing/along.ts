import { kernels } from './kernels';
import type { GeoPoint } from './geo';

/*
 * Noktaları rota çizgisine oturtur (hız kameraları, trafik ışıkları…). Hesap Rust çekirdeğinde (core/orvian-core/src/along.rs):
 * rota parçaları 0,01°'lik ızgaraya dizilir, her nokta yalnız kendi ve komşu hücrelerdeki parçalara bakar.
 * Dönüş: rotaya `nearM`'den yakın noktalar, rota başından uzaklık (along) sırasıyla.
 */
export type Snapped<T> = { item: T; along: number; offset: number; segment: number };

export function snapAlongRoute<T>(coords: GeoPoint[], items: T[], pointOf: (item: T) => GeoPoint, nearM: number): Array<Snapped<T>> {
  if (coords.length < 2 || !items.length) return [];
  return kernels().snapAlong(coords, items.map(pointOf), nearM).map(([index, along, offset, segment]) => ({ item: items[index], along, offset, segment }));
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
