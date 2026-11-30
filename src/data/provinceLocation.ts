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
