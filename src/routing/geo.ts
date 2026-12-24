/**
 * Rota modülünün coğrafya hesapları. Bağımsızlık kuralı: src/routing yalnız kendi klasöründen içe aktarır
 * (React, React Native, uygulama verisi yok) — bkz. scripts/check-routing-independence.mjs.
 */
export type GeoPoint = { latitude: number; longitude: number };
import { kernels } from './kernels';

/** OSRM ve Valhalla rota çizgileri: koordinat farkları 6 basamak hassasiyetle kodlanır. Çözme Rust çekirdeğinde. */
export function decodePolyline6(shape: string): GeoPoint[] {
  return kernels().decodePolyline6(shape);
}

/** `decodePolyline6`'nın tersi (yol kaydı isteği için rota kesimi). */
export function encodePolyline6(points: readonly GeoPoint[]) {
  let out = '';
  let previousLatitude = 0;
  let previousLongitude = 0;
  const push = (delta: number) => {
    let value = delta < 0 ? ~(delta << 1) : delta << 1;
    while (value >= 32) { out += String.fromCharCode((32 | (value & 31)) + 63); value >>= 5; }
    out += String.fromCharCode(value + 63);
  };
  for (const point of points) {
    const latitude = Math.round(point.latitude * 1e6);
    const longitude = Math.round(point.longitude * 1e6);
    push(latitude - previousLatitude);
    push(longitude - previousLongitude);
    previousLatitude = latitude;
    previousLongitude = longitude;
  }
  return out;
}

function longitudeDifference(a: number, b: number) {
  return ((a - b + 540) % 360) - 180;
}

/** İki nokta arası büyük daire mesafesi (m). */
export function distanceMeters(a: GeoPoint, b: GeoPoint) {
  const radians = Math.PI / 180;
  const latitude = (a.latitude - b.latitude) * radians;
  const longitude = longitudeDifference(a.longitude, b.longitude) * radians;
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** A'dan B'ye yön (derece, kuzeyden saat yönünde). */
export function bearingBetween(a: GeoPoint, b: GeoPoint) {
  const toRad = Math.PI / 180;
  const y = Math.sin((b.longitude - a.longitude) * toRad) * Math.cos(b.latitude * toRad);
  const x = Math.cos(a.latitude * toRad) * Math.sin(b.latitude * toRad)
    - Math.sin(a.latitude * toRad) * Math.cos(b.latitude * toRad) * Math.cos((b.longitude - a.longitude) * toRad);
  return ((Math.atan2(y, x) / toRad) + 360) % 360;
}

/** Noktadan `bearing` yönünde `meters` ötesi (kısa mesafe). */
export function pointAhead(point: GeoPoint, bearing: number, meters: number): GeoPoint {
  const angle = (bearing * Math.PI) / 180;
  return {
    latitude: point.latitude + (meters * Math.cos(angle)) / 111_195,
    longitude: point.longitude + (meters * Math.sin(angle)) / (111_195 * Math.cos((point.latitude * Math.PI) / 180)),
  };
}

/** İki yön arasındaki en küçük açı (0–180). */
export function angleBetween(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** Küçük mesafelerde yeterince doğru düzlemsel izdüşüm (metre). */
export function projectOnSegment(point: GeoPoint, a: GeoPoint, b: GeoPoint) {
  const k = Math.cos((point.latitude * Math.PI) / 180) * 111_320;
  const ax = a.longitude * k; const ay = a.latitude * 110_540;
  const bx = b.longitude * k; const by = b.latitude * 110_540;
  const px = point.longitude * k; const py = point.latitude * 110_540;
  const dx = bx - ax; const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2)) : 0;
  const x = ax + t * dx; const y = ay + t * dy;
  return { t, distance: Math.hypot(px - x, py - y), point: { latitude: y / 110_540, longitude: x / k } };
}

/** Douglas–Peucker sadeleştirme (tolerans metre). */
export function simplifyLine(points: GeoPoint[], tolerance: number): GeoPoint[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1; keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let worst = -1; let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const d = projectOnSegment(points[i], points[start], points[end]).distance;
      if (d > worst) { worst = d; index = i; }
    }
    if (worst > tolerance && index > 0) { keep[index] = 1; stack.push([start, index], [index, end]); }
  }
  return points.filter((_, i) => keep[i]);
}
