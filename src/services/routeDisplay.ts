import type { GeoPoint } from './geocoding';
import type { NavProgress } from '../routing';
import { simplifyIndexes } from '../core';

/**
 * Haritaya çizilecek rota çizgisini sadeleştirir (Douglas–Peucker). OSRM "tam" geometri verir: Manisa–İstanbul
 * gibi bir rotada on binlerce nokta. Aynı çizgi kenar + renk + geçilen kısım olarak birkaç kez çizildiğinden harita
 * ağırlaşır. Ekranda fark edilmeyecek sapma payıyla (kısa rotada ~3 m, uzunda ~25 m) birkaç yüz noktaya indirilir.
 * Navigasyon hesapları her zaman TAM geometriyle yapılır; bu yalnızca çizim içindir.
 * Dönen `indexes`, tutulan noktaların özgün sıradaki yerleridir (geçilen/kalan ayrımı için).
 */
export type DisplayLine = { points: GeoPoint[]; indexes: number[] };

const overviews = new WeakMap<GeoPoint[], DisplayLine>();
const fitCoordinates = new WeakMap<GeoPoint[], GeoPoint[]>();

/** Alternatifler eklenirken değişmeyen rotaların çizim geometrisini yeniden hesaplama. */
export function routeOverview(points: GeoPoint[]): DisplayLine {
  const existing = overviews.get(points);
  if (existing) return existing;
  const line = simplifyForDisplay(points);
  overviews.set(points, line);
  return line;
}

/** Harita sığdırması çizginin tamamıyla aynı kutuyu kullanır. Tarih çizgisini aşan rotayı koru. */
export function routeFitCoordinates(points: GeoPoint[]): GeoPoint[] {
  if (points.length <= 2) return points;
  const cached = fitCoordinates.get(points);
  if (cached) return cached;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const point of points) {
    south = Math.min(south, point.latitude);
    west = Math.min(west, point.longitude);
    north = Math.max(north, point.latitude);
    east = Math.max(east, point.longitude);
  }
  const fit = east - west > 180 ? points : [{ latitude: south, longitude: west }, { latitude: north, longitude: east }];
  fitCoordinates.set(points, fit);
  return fit;
}

/**
 * `toleranceMeters` verilmezse rota uzunluğuna göre seçilir (60 km → 3 m, 500 km → 25 m); navigasyonun yakın görünümü
 * için 3 m ver. Hesap Rust çekirdeğinde (core/orvian-core/src/simplify.rs).
 */
export function simplifyForDisplay(points: GeoPoint[], toleranceMeters?: number): DisplayLine {
  if (points.length <= 200) return { points, indexes: points.map((_, index) => index) };
  const indexes = simplifyIndexes(points, toleranceMeters);
  return { points: indexes.map((index) => points[index]), indexes };
}

/** Navigasyonda: geçilen ve kalan kısım (sadeleştirilmiş çizgiden), ayrım noktası araç konumu. */
export function splitDisplayLine(line: DisplayLine, segment: number, at?: GeoPoint) {
  let low = 0;
  let high = line.indexes.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (line.indexes[middle] <= segment) low = middle + 1;
    else high = middle;
  }
  const travelled = line.points.slice(0, low);
  const remaining = line.points.slice(low);
  if (at) {
    travelled.push(at);
    remaining.unshift(at);
  }
  return { travelled, remaining };
}

/** İşaret her konumu izler. Çizginin ayrımı, anlamlı mesafe kat edilince yeniden gönderilir. */
export function shouldUpdateDisplayProgress(previous: NavProgress, next: NavProgress, walking: boolean) {
  return next.arrived !== previous.arrived || (next.offset < 40) !== (previous.offset < 40)
    || (next.segment === 0) !== (previous.segment === 0)
    || Math.abs(next.along - previous.along) >= (walking ? 2 : 6);
}
