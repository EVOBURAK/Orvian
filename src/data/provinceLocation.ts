import type { GeoPoint } from '../services/geocoding';

type Vertex = [longitude: number, latitude: number];
type Polygon = Vertex[][];
type Boundary = [plate: number, bounds: [west: number, south: number, east: number, north: number], polygons: Polygon[]];

function insideRing({ latitude, longitude }: GeoPoint, ring: Vertex[]) {
  let inside = false;
  for (let i = 0, previous = ring.length - 1; i < ring.length; previous = i++) {
    const [x, y] = ring[i];
    const [lastX, lastY] = ring[previous];
    if ((y > latitude) !== (lastY > latitude) && longitude < ((lastX - x) * (latitude - y)) / (lastY - y) + x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Simplified ADM1 geometry from geoBoundaries/OpenStreetMap, bundled for offline badge matching. */
export function provincePlateAt(point: GeoPoint) {
  const { latitude, longitude } = point;
  if (latitude < 35.8 || latitude > 42.2 || longitude < 25.5 || longitude > 45.1) return undefined;
  const boundaries = require('./provinceBoundaries.json') as Boundary[];
  for (const [plate, [west, south, east, north], polygons] of boundaries) {
    if (longitude < west || longitude > east || latitude < south || latitude > north) continue;
    if (polygons.some(([outer, ...holes]) => insideRing(point, outer) && !holes.some((hole) => insideRing(point, hole)))) return plate;
  }
  return undefined;
}

export type ProvinceShape = {
  plate: number;
  /** [batı, güney, doğu, kuzey] */
  bounds: [number, number, number, number];
  /** Her parçanın dış halkası ([boylam, enlem]): haritadaki gri örtünün delikleri. */
  rings: Vertex[][];
  polygons: Polygon[];
};
let shapes: Map<number, ProvinceShape> | undefined;

/** İlin sınırı (şehir odağı, 3 Aralık 2026: haritada ilin dışı gri, kamera ille sınırlı). */
export function provinceShape(plate: number): ProvinceShape | undefined {
  if (!shapes) {
    const boundaries = require('./provinceBoundaries.json') as Boundary[];
    shapes = new Map(boundaries.map(([id, bounds, polygons]) => [id, { plate: id, bounds, polygons, rings: polygons.map(([outer]) => outer) }]));
  }
  return shapes.get(plate);
}

/** Nokta bu ilin sınırları içinde mi? */
export function insideProvince(point: GeoPoint, plate: number) {
  const shape = provinceShape(plate);
  if (!shape) return false;
  const [west, south, east, north] = shape.bounds;
  if (point.longitude < west || point.longitude > east || point.latitude < south || point.latitude > north) return false;
  return shape.polygons.some(([outer, ...holes]) => insideRing(point, outer) && !holes.some((hole) => insideRing(point, hole)));
}

/**
 * Noktanın gerçek ili (3 Aralık 2026). Yerlere eskiden haritada o an TARANAN bölgenin adı il olarak yazılıyordu:
 * Manisa'dan bakınca İzmir Saat Kulesi "Manisa" oluyor, gezi otomatik planı Manisa gezisine İzmir'deki yerleri
 * koyuyordu. İl sınırı dışındaysa (deniz, yurt dışı) yedek ad döner.
 */
export function provinceNameAt(point: GeoPoint, fallback: string) {
  const plate = provincePlateAt(point);
  return plate ? provinceNames()[plate] ?? fallback : fallback;
}
let names: Record<number, string> | undefined;
function provinceNames() {
  if (!names) names = Object.fromEntries((require('./provinces') as typeof import('./provinces')).provinces.map((item) => [item.plate, item.name]));
  return names;
}
