import type { GeoPoint } from '../routing';
import { queryEuropeanOverpass } from './osmPlaces';

/**
 * Bir yerin çevresindeki herkese açık otoparklar (OpenStreetMap, ovp.dresel.systems). Rota varışı için aday olarak
 * routing/arrival.chooseArrival'a verilir: ören yeri ya da saray gibi yolun ulaşmadığı yerlerde rota en yakın arka
 * sokak yerine ziyaretçi otoparkında biter. Ağ yavaşsa boş döner (rota yine hesaplanır), sonuç bellekte tutulur.
 */
const cache = new Map<string, GeoPoint[]>();

export async function parkingNear(target: GeoPoint, signal?: AbortSignal, radius = 900): Promise<GeoPoint[]> {
  const key = target.latitude.toFixed(4) + ',' + target.longitude.toFixed(4);
  const known = cache.get(key);
  if (known) return known;
  const around = '(around:' + radius + ',' + target.latitude.toFixed(5) + ',' + target.longitude.toFixed(5) + ')';
  const query = '[out:json][timeout:8];nwr' + around + '["amenity"="parking"]["access"!~"^(private|no|customers|permit|delivery)$"];out center 40;';
  try {
    const body = await queryEuropeanOverpass(query, signal, 3_500);
    const points = (body?.elements ?? []).flatMap((item) => {
      const latitude = item.lat ?? item.center?.lat;
      const longitude = item.lon ?? item.center?.lon;
      return latitude === undefined || longitude === undefined ? [] : [{ latitude, longitude }];
    });
    cache.set(key, points);
    return points;
  } catch {
    return [];
  }
}
