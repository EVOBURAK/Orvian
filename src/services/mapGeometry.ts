import type { Region } from 'react-native-maps';
import type { Place } from '../data/places';
import type { GeoPoint } from './geocoding';
import { clusterIndexes, declutterMask, pickSpreadIndexes } from '../core';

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

export type Cluster = { id: string; count: number; point: GeoPoint; places: Place[] };

/*
 * İşaret hesapları Rust çekirdeğinde (core/orvian-core/src/markers.rs): ekran izdüşümü (Web Mercator), kutu çakışması,
 * ızgara seçimi, kümeler. Burada yalnız yer nesneleri ile sıralar arasında çeviri yapılır.
 */
const pointsOf = (items: ReadonlyArray<{ point: GeoPoint }>) => items.map(({ point }) => point);

/**
 * Uzaktan bakış: görünür alan 6×6 ızgaraya bölünür, ekranda 58 px'ten yakın kümeler birleşir (büyük önce, ağırlıklı merkez).
 */
export function clusterPlaces(items: Array<{ place: Place; point: GeoPoint }>, region: Region, width: number, height: number): Cluster[] {
  return clusterIndexes(region, width, height, pointsOf(items)).map(({ id, point, members }) => ({
    id, count: members.length, point, places: Array.from(members, (index) => items[index].place),
  }));
}

/** Sırayı koruyarak, ekranda bir öncekine binmeyen öğeleri tutar (önce gelen kazanır). */
export function declutter<T extends { place: Place; point: GeoPoint }>(items: T[], region: Region, width: number, height: number, box: number): T[] {
  const keep = declutterMask(region, width, height, box, box, pointsOf(items));
  return items.filter((_, index) => keep[index] === 1);
}

/**
 * Yoğun alanda işaret seçimi: görünür yerleri mutlak (dünyaya sabit) bir ızgaraya böler ve her hücreden sırayla
 * en önemlisini alır. Izgara yakınlaştırma düzeyine bağlı olduğu, ekran merkezine bağlı olmadığı için haritayı
 * kaydırınca işaretler yer değiştirmez/kaybolup çıkmaz (eskiden merkeze en yakın N yer gösteriliyordu).
 */
export function pickSpread<T extends { place: Place; point: GeoPoint }>(items: T[], region: Region, limit: number, priority: (place: Place) => number): T[] {
  if (items.length <= limit) return items;
  const picked = pickSpreadIndexes(pointsOf(items), items.map(({ place }) => place.id), Float64Array.from(items, ({ place }) => priority(place)), region.latitudeDelta, limit);
  return Array.from(picked, (index) => items[index]);
}
