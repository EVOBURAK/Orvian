import { searchCatalog } from '../data/searchCatalog';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/**
 * Rotanın geçtiği şehir ve ilçeler (ör. Manisa → İstanbul: Akhisar, Kırkağaç, Soma, Balıkesir, Susurluk,
 * Karacabey, Bursa, Gemlik, Orhangazi, Yalova/Gebze …). Uygulamadaki GeoNames kataloğundan, internetsiz hesaplanır.
 * Büyük şehirler rotadan daha uzakta olsa da (çevre yolundan geçilir) listeye girer; küçük yerler yalnızca yola yakınsa.
 */
export type RouteTown = {
  id: string;
  name: string;
  province: string;
  point: GeoPoint;
  population: number;
  /** Başlangıçtan rota boyunca uzaklık. */
  alongMeters: number;
  /** Rota çizgisine uzaklık. */
  offsetMeters: number;
  role: 'start' | 'via' | 'end';
};

function provinceName(area: string) {
  return area.replace(/ Province$/, '').replace(/^Istanbul$/, 'İstanbul').replace(/^Izmir$/, 'İzmir');
}

/** Rota üstündeki yerleşimin yola ne kadar yakın olması gerektiği (nüfusa göre). */
function reach(population: number) {
  if (population >= 500_000) return 12_000;
  if (population >= 100_000) return 7_000;
  if (population >= 30_000) return 4_000;
  return 2_500;
}

function sample(route: GeoPoint[], count: number) {
  const step = Math.max(1, Math.floor(route.length / count));
  const points: GeoPoint[] = [];
  const along: number[] = [];
  let total = 0;
  let previous = route[0];
  for (let index = 0; index < route.length; index += 1) {
    total += distanceMeters(previous, route[index]);
    previous = route[index];
    if (index % step === 0 || index === route.length - 1) { points.push(route[index]); along.push(total); }
  }
  return { points, along, total };
}

export function townsAlongRoute(route: GeoPoint[], options: { minPopulation?: number; limit?: number } = {}): RouteTown[] {
  if (route.length < 2) return [];
  const minPopulation = options.minPopulation ?? 8_000;
  const line = sample(route, 1200);
  let south = 90; let north = -90; let west = 180; let east = -180;
  for (const point of line.points) {
    south = Math.min(south, point.latitude); north = Math.max(north, point.latitude);
    west = Math.min(west, point.longitude); east = Math.max(east, point.longitude);
  }
  const pad = 0.15;
  const found: RouteTown[] = [];
  for (const [, id, name, , area, latitude, longitude, population] of searchCatalog.cities) {
    if (population < minPopulation) continue;
    if (latitude < south - pad || latitude > north + pad || longitude < west - pad || longitude > east + pad) continue;
    const point = { latitude, longitude };
    let best = { along: 0, offset: Number.POSITIVE_INFINITY };
    for (let index = 0; index < line.points.length; index += 1) {
      const offset = distanceMeters(point, line.points[index]);
      if (offset < best.offset) best = { along: line.along[index], offset };
    }
    if (best.offset > reach(population)) continue;
    found.push({ id: 'town-' + id, name: provinceName(name), province: provinceName(area), point, population, alongMeters: Math.round(best.along), offsetMeters: Math.round(best.offset), role: 'via' });
  }
  // Büyük şehrin mahalle/ilçe kayıtlarını (ör. İstanbul ilçeleri) ve birbirine çok yakın yerleri tekilleştir: büyük olan kalır.
  found.sort((a, b) => b.population - a.population);
  const kept: RouteTown[] = [];
  for (const town of found) {
    const radius = (other: RouteTown) => other.population >= 1_000_000 ? 15_000 : other.population >= 200_000 ? 8_000 : 5_000;
    if (kept.some((other) => distanceMeters(other.point, town.point) < radius(other))) continue;
    kept.push(town);
  }
  kept.sort((a, b) => a.alongMeters - b.alongMeters);
  if (kept.length) {
    if (kept[0].alongMeters < Math.min(8_000, line.total * 0.08)) kept[0] = { ...kept[0], role: 'start' };
    const last = kept.length - 1;
    if (last > 0 && line.total - kept[last].alongMeters < Math.min(15_000, line.total * 0.1)) kept[last] = { ...kept[last], role: 'end' };
  }
  const limit = options.limit ?? 30;
  if (kept.length <= limit) return kept;
  // Çok uzun rotada: başlangıç/varış + nüfusça en büyükler, rota sırasıyla.
  const ends = kept.filter((town) => town.role !== 'via');
  const vias = kept.filter((town) => town.role === 'via').sort((a, b) => b.population - a.population).slice(0, limit - ends.length);
  return [...ends, ...vias].sort((a, b) => a.alongMeters - b.alongMeters);
}
