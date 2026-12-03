import { provinces } from '../data/provinces';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/**
 * Konum noktaları (otomatik check-in'in bıraktığı ~300 m'lik izler). Google Zaman Çizelgesi dosyası içe aktarma
 * 3 Aralık 2026 sadeleştirmesinde kaldırıldı; yalnız nokta türü ve il eşlemesi kaldı.
 */
export type TravelPoint = { latitude: number; longitude: number; name?: string; at?: string };
/** Noktaları en yakın il merkezine eşler (Türkiye sınırları içinde, 120 km'ye kadar). */
export function provincesFromPoints(points: GeoPoint[]) {
  const names = new Set<string>();
  for (const point of points) {
    if (point.latitude < 35.8 || point.latitude > 42.2 || point.longitude < 25.6 || point.longitude > 44.9) continue;
    let best: { name: string; distance: number } | null = null;
    for (const item of provinces) {
      const distance = distanceMeters(point, item.point);
      if (!best || distance < best.distance) best = { name: item.name, distance };
    }
    if (best && best.distance < 120_000) names.add(best.name);
  }
  return names;
}
