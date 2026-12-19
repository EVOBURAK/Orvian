import type { GeoPoint } from '../services/geocoding';
import { flatPoints, requireCore } from '../core/native';

type Vertex = [longitude: number, latitude: number];
type Polygon = Vertex[][];
type Boundary = [plate: number, bounds: [west: number, south: number, east: number, north: number], polygons: Polygon[]];

/*
 * İl sınırı testleri Rust çekirdeğinde (core/orvian-core/src/provinces.rs, aynı ışın testi). Sınırlar ilk kullanımda
 * bir kez yüklenir: [il sayısı, (plaka, kutu×4, poligon sayısı, (halka sayısı, (nokta sayısı, boylam, enlem…)…)…)…].
 */
let coreLoaded = false;
function core() {
  const native = requireCore();
  if (!coreLoaded) {
    const boundaries = require('./provinceBoundaries.json') as Boundary[];
    let size = 1;
    for (const [, , polygons] of boundaries) {
      size += 6;
      for (const rings of polygons) { size += 1; for (const ring of rings) size += 1 + ring.length * 2; }
    }
    const data = new Float64Array(size);
    let at = 0;
    data[at++] = boundaries.length;
    for (const [plate, bounds, polygons] of boundaries) {
      data[at++] = plate;
      data.set(bounds, at); at += 4;
      data[at++] = polygons.length;
      for (const rings of polygons) {
        data[at++] = rings.length;
        for (const ring of rings) {
          data[at++] = ring.length;
          for (const [x, y] of ring) { data[at++] = x; data[at++] = y; }
        }
      }
    }
    if (native.provincesLoad(data) !== boundaries.length) throw new Error('Orvian çekirdeği: il sınırları yüklenemedi');
    coreLoaded = true;
  }
  return native;
}
const single = new Float64Array(2);
const plateOut = new Uint32Array(1);
const insideOut = new Uint8Array(1);

/** Simplified ADM1 geometry from geoBoundaries/OpenStreetMap, bundled for offline badge matching. */
export function provincePlateAt(point: GeoPoint) {
  single[0] = point.latitude;
  single[1] = point.longitude;
  if (core().provincePlates(single, plateOut) !== 0) throw new Error('Orvian çekirdeği: il testi başarısız');
  return plateOut[0] || undefined;
}

/** Noktaların illeri (tek çağrı); il dışı 0. */
export function provincePlatesOf(points: readonly GeoPoint[]): Uint32Array {
  const out = new Uint32Array(points.length);
  if (points.length && core().provincePlates(flatPoints(points), out) !== 0) throw new Error('Orvian çekirdeği: il testi başarısız');
  return out;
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
  if (!Number.isInteger(plate) || plate <= 0) return false;
  single[0] = point.latitude;
  single[1] = point.longitude;
  if (core().insideProvince(plate, single, insideOut) !== 0) throw new Error('Orvian çekirdeği: il testi başarısız');
  return insideOut[0] === 1;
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

/** One native crossing per tile; preserve the same per-point fallback as provinceNameAt. */
export function provinceNamesAt(points: readonly GeoPoint[], fallback: string) {
  const plates = provincePlatesOf(points);
  const names = provinceNames();
  return Array.from(plates, (plate) => plate ? names[plate] ?? fallback : fallback);
}

let names: Record<number, string> | undefined;
function provinceNames() {
  if (!names) names = Object.fromEntries((require('./provinces') as typeof import('./provinces')).provinces.map((item) => [item.plate, item.name]));
  return names;
}
