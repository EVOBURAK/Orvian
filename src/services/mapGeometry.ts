import type { Region } from 'react-native-maps';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import type { GeoPoint } from './geocoding';

export const worldRegion: Region = { latitude: 25, longitude: 8, latitudeDelta: 120, longitudeDelta: 355 };
export const turkeyRegion: Region = { latitude: 39.2, longitude: 35.3, latitudeDelta: 13, longitudeDelta: 20 };

function longitudeDifference(a: number, b: number) {
  return ((a - b + 540) % 360) - 180;
}

export function inViewport(point: GeoPoint, region: Region) {
  return Math.abs(point.latitude - region.latitude) <= region.latitudeDelta * 0.56
    && Math.abs(longitudeDifference(point.longitude, region.longitude)) <= region.longitudeDelta * 0.56;
}

export function distanceMeters(a: GeoPoint, b: GeoPoint) {
  const radians = Math.PI / 180;
  const latitude = (a.latitude - b.latitude) * radians;
  const longitude = longitudeDifference(a.longitude, b.longitude) * radians;
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function scenicStopsAlong(points: GeoPoint[], candidates: Place[], excluded: Set<string>) {
  if (points.length < 2) return [];
  return candidates.flatMap((place) => {
    if (excluded.has(place.id) || place.category !== 'Manzara' || /\bdemo\b/i.test(place.coordinateLabel)) return [];
    const point = getPlaceCoordinates(place);
    if (!point) return [];
    const distance = points.reduce((closest, routePoint) => Math.min(closest, distanceMeters(point, routePoint)), Infinity);
    return distance <= 2500 ? [{ place, distance }] : [];
  }).sort((a, b) => a.distance - b.distance).slice(0, 3).map(({ place }) => place);
}

export function groupPlaces(items: Array<{ place: Place; point: GeoPoint }>) {
  const groups = new Map<string, { name: string; count: number; point: GeoPoint }>();
  for (const { place, point } of items) {
    const key = place.region;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { name: key, count: 1, point });
  }
  return Array.from(groups.values());
}

export type Cluster = { id: string; count: number; point: GeoPoint; places: Place[] };

/** Görünür alanı ızgaraya bölüp yakın yerleri tek balonda toplar. */
export function clusterPlaces(items: Array<{ place: Place; point: GeoPoint }>, region: Region, cells = 6): Cluster[] {
  const south = region.latitude - region.latitudeDelta / 2;
  const west = region.longitude - region.longitudeDelta / 2;
  const cellLat = region.latitudeDelta / cells;
  const cellLon = region.longitudeDelta / cells;
  const groups = new Map<string, { sumLat: number; sumLon: number; places: Place[] }>();
  for (const { place, point } of items) {
    const row = Math.floor((point.latitude - south) / cellLat);
    const column = Math.floor((((point.longitude - west) % 360) + 360) % 360 / cellLon);
    const key = row + ':' + column;
    const group = groups.get(key) ?? { sumLat: 0, sumLon: 0, places: [] };
    group.sumLat += point.latitude;
    group.sumLon += point.longitude;
    group.places.push(place);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, group]) => ({
    id: key,
    count: group.places.length,
    point: { latitude: group.sumLat / group.places.length, longitude: group.sumLon / group.places.length },
    places: group.places,
  }));
}

/**
 * Rota boyunca durulabilecek yerler: önce seyir noktaları, sonra az bilinenler, sonra rotaya en yakın olanlar.
 * Rotadaki konumuna göre (başlangıçtan uzaklık) sıralanmış döner.
 */
export function stopsAlongRoute(points: GeoPoint[], candidates: Place[], excluded: Set<string>, limit = 8) {
  if (points.length < 2) return [];
  const step = Math.max(1, Math.floor(points.length / 300));
  const sampled = points.filter((_, index) => index % step === 0);
  // Hız: önce rotayı ~2 km taşan kutunun dışındakiler elenir, kalanlarda düzlemsel (kareli) mesafe kullanılır.
  // Eskiden her yer × her rota noktası için küresel formül çalışıyordu (~750 bin hesap, panelde takılma).
  let south = 90; let north = -90; let west = 180; let east = -180;
  for (const point of sampled) {
    south = Math.min(south, point.latitude); north = Math.max(north, point.latitude);
    west = Math.min(west, point.longitude); east = Math.max(east, point.longitude);
  }
  const padLat = 0.02; const kx = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const padLon = 0.02 / Math.max(0.2, kx);
  const xs = sampled.map((point) => point.longitude * 111_320 * kx);
  const ys = sampled.map((point) => point.latitude * 111_320);
  const scored = candidates.flatMap((place) => {
    if (excluded.has(place.id) || /\bdemo\b/i.test(place.coordinateLabel)) return [];
    const point = getPlaceCoordinates(place);
    if (!point || point.latitude < south - padLat || point.latitude > north + padLat || point.longitude < west - padLon || point.longitude > east + padLon) return [];
    const px = point.longitude * 111_320 * kx; const py = point.latitude * 111_320;
    let best = Infinity;
    let at = 0;
    for (let index = 0; index < xs.length; index += 1) {
      const dx = xs[index] - px; const dy = ys[index] - py;
      const distance = dx * dx + dy * dy;
      if (distance < best) { best = distance; at = index; }
    }
    best = Math.sqrt(best);
    if (best > 2000) return [];
    const priority = (place.category === 'Manzara' ? 0 : 1) + (place.lesserKnown ? 0 : 0.5) + best / 4000;
    return [{ place, distance: best, at, priority }];
  });
  const unique = [...new Map(scored.map((item) => [item.place.id, item])).values()];
  return unique.sort((a, b) => a.priority - b.priority).slice(0, limit).sort((a, b) => a.at - b.at);
}

/**
 * Yoğun alanda işaret seçimi: görünür yerleri mutlak (dünyaya sabit) bir ızgaraya böler ve her hücreden sırayla
 * en önemlisini alır. Izgara yakınlaştırma düzeyine bağlı olduğu, ekran merkezine bağlı olmadığı için haritayı
 * kaydırınca işaretler yer değiştirmez/kaybolup çıkmaz (eskiden merkeze en yakın N yer gösteriliyordu).
 */
export function pickSpread<T extends { place: Place; point: GeoPoint }>(items: T[], region: Region, limit: number, priority: (place: Place) => number): T[] {
  if (items.length <= limit) return items;
  const target = Math.max(region.latitudeDelta, 0.0005) / 10;
  const cell = Math.pow(2, Math.round(Math.log2(target)));
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = Math.floor(item.point.latitude / cell) + ':' + Math.floor(item.point.longitude / cell);
    const list = groups.get(key);
    if (list) list.push(item); else groups.set(key, [item]);
  }
  const lists = [...groups.entries()].map(([key, list]) => ({
    key,
    list: list.sort((a, b) => priority(a.place) - priority(b.place) || (a.place.id < b.place.id ? -1 : a.place.id > b.place.id ? 1 : 0)),
  })).sort((a, b) => priority(a.list[0].place) - priority(b.list[0].place) || (a.key < b.key ? -1 : 1));
  const out: T[] = [];
  for (let rank = 0; out.length < limit; rank += 1) {
    let added = false;
    for (const { list } of lists) {
      if (rank >= list.length) continue;
      out.push(list[rank]);
      added = true;
      if (out.length >= limit) break;
    }
    if (!added) break;
  }
  return out;
}
