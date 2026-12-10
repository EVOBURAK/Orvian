import { provinces } from '../data/provinces';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/**
 * Konum noktaları (otomatik check-in'in bıraktığı ~300 m'lik izler). Google Zaman Çizelgesi dosyası içe aktarma
 * 3 Aralık 2026 sadeleştirmesinde kaldırıldı; yalnız nokta türü ve il eşlemesi kaldı.
 */
export type TravelPoint = { latitude: number; longitude: number; name?: string; at?: string };

const radians = Math.PI / 180;

function unitVector({ latitude, longitude }: GeoPoint) {
  const lat = latitude * radians;
  const lon = longitude * radians;
  const horizontal = Math.cos(lat);
  return { x: horizontal * Math.cos(lon), y: horizontal * Math.sin(lon), z: Math.sin(lat) };
}

const provinceVectors = provinces.map((item) => ({ ...unitVector(item.point), name: item.name, point: item.point }));

/** Noktaları en yakın il merkezine eşler (Türkiye sınırları içinde, 120 km'ye kadar). */
export function provincesFromPoints(points: GeoPoint[]) {
  const names = new Set<string>();
  for (const point of points) {
    if (point.latitude < 35.8 || point.latitude > 42.2 || point.longitude < 25.6 || point.longitude > 44.9) continue;
    const { x, y, z } = unitVector(point);
    let best = provinceVectors[0];
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const item of provinceVectors) {
      // Birim vektörlerin çarpımı küresel uzaklıkla ters sıralanır.
      const score = x * item.x + y * item.y + z * item.z;
      const difference = score - bestScore;
      if (difference > 1e-13 || (Math.abs(difference) <= 1e-13 && distanceMeters(point, item.point) < distanceMeters(point, best.point))) {
        best = item;
        bestScore = score;
      }
    }
    if (distanceMeters(point, best.point) < 120_000) names.add(best.name);
    if (names.size === provinceVectors.length) break;
  }
  return names;
}
