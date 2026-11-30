import { File } from 'expo-file-system';
import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { provinces } from '../data/provinces';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/**
 * Google Haritalar Zaman Çizelgesi içe aktarma. Dosya yalnızca telefonda işlenir, hiçbir yere gönderilmez.
 * Desteklenen biçimler:
 *  - Android cihaz içi dışa aktarma (Timeline.json · "semanticSegments", latLng "38.61°, 27.42°")
 *  - iPhone dışa aktarma (location-history.json · dizi, "geo:38.61,27.42")
 *  - Eski Google Takeout "Semantic Location History" (timelineObjects · placeVisit · latitudeE7)
 *  - Eski Takeout Records.json (locations · latitudeE7, seyreltilerek)
 *  - GeoJSON (ör. Takeout kayıtlı yerler: features · Point)
 */
export type TravelPoint = { latitude: number; longitude: number; name?: string; at?: string };
export type TimelineFormat = 'android' | 'ios' | 'takeout' | 'records' | 'geojson' | 'unknown';

function valid(latitude: number, longitude: number) {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && !(latitude === 0 && longitude === 0);
}

function fromLatLngText(value: unknown): GeoPoint | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)/.exec(value.replace(/^geo:/, ''));
  if (!match) return undefined;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return valid(latitude, longitude) ? { latitude, longitude } : undefined;
}

function fromE7(lat: unknown, lon: unknown): GeoPoint | undefined {
  if (typeof lat !== 'number' || typeof lon !== 'number') return undefined;
  const latitude = lat / 1e7;
  const longitude = lon / 1e7;
  return valid(latitude, longitude) ? { latitude, longitude } : undefined;
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | undefined => (value && typeof value === 'object' && !Array.isArray(value) ? value as Json : undefined);

export function parseTimeline(text: string): { format: TimelineFormat; points: TravelPoint[] } {
  const data: unknown = JSON.parse(text);
  const points: TravelPoint[] = [];
  const root = asObject(data);

  // Android cihaz içi: semanticSegments[].visit.topCandidate.placeLocation.latLng
  if (root && Array.isArray(root.semanticSegments)) {
    for (const segment of root.semanticSegments as Json[]) {
      const candidate = asObject(asObject(asObject(segment)?.visit)?.topCandidate);
      const location = asObject(candidate?.placeLocation);
      const point = fromLatLngText(location?.latLng);
      if (point) points.push({ ...point, at: typeof segment.startTime === 'string' ? segment.startTime : undefined });
    }
    return { format: 'android', points };
  }

  // iPhone: [{ visit: { topCandidate: { placeLocation: "geo:lat,lon" } }, startTime }]
  if (Array.isArray(data)) {
    let ios = false;
    for (const item of data as Json[]) {
      const visit = asObject(asObject(item)?.visit);
      if (visit) {
        ios = true;
        const point = fromLatLngText(asObject(visit.topCandidate)?.placeLocation);
        if (point) points.push({ ...point, at: typeof item.startTime === 'string' ? item.startTime : undefined });
      }
    }
    if (ios) return { format: 'ios', points };
  }

  // Eski Takeout: timelineObjects[].placeVisit.location.latitudeE7
  if (root && Array.isArray(root.timelineObjects)) {
    for (const item of root.timelineObjects as Json[]) {
      const visit = asObject(asObject(item)?.placeVisit);
      const location = asObject(visit?.location);
      const point = fromE7(location?.latitudeE7, location?.longitudeE7);
      const duration = asObject(visit?.duration);
      if (point) points.push({ ...point, name: typeof location?.name === 'string' ? location.name : undefined, at: typeof duration?.startTimestamp === 'string' ? duration.startTimestamp : undefined });
    }
    return { format: 'takeout', points };
  }

  // Records.json: ham konum kayıtları; her 1 km'de bir nokta yeter.
  if (root && Array.isArray(root.locations)) {
    for (const item of root.locations as Json[]) {
      const point = fromE7(item?.latitudeE7, item?.longitudeE7);
      if (point) points.push(point);
    }
    return { format: 'records', points };
  }

  // GeoJSON: features[].geometry.coordinates [lon, lat]
  if (root && Array.isArray(root.features)) {
    for (const feature of root.features as Json[]) {
      const coordinates = asObject(feature?.geometry)?.coordinates;
      if (Array.isArray(coordinates) && valid(Number(coordinates[1]), Number(coordinates[0]))) {
        const properties = asObject(feature.properties);
        const location = asObject(properties?.location);
        points.push({ latitude: Number(coordinates[1]), longitude: Number(coordinates[0]), name: typeof location?.name === 'string' ? location.name : typeof properties?.Title === 'string' ? properties.Title : undefined });
      }
    }
    return { format: 'geojson', points };
  }

  return { format: 'unknown', points };
}

/** Yakın noktaları ~300 m ızgarada tekilleştirir; en fazla `limit` nokta tutar. */
export function compactPoints(points: TravelPoint[], limit = 4000) {
  const seen = new Map<string, TravelPoint>();
  for (const point of points) {
    const key = point.latitude.toFixed(3) + ',' + point.longitude.toFixed(3);
    if (!seen.has(key)) seen.set(key, { latitude: Number(point.latitude.toFixed(4)), longitude: Number(point.longitude.toFixed(4)), name: point.name, at: point.at });
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}

/** Ziyaret noktalarının 250 m yakınındaki yerler "gidildi" sayılır. */
export function matchVisitedPlaces(points: TravelPoint[], candidates: Place[], radius = 250) {
  const grid = new Map<string, TravelPoint[]>();
  for (const point of points) {
    const key = Math.floor(point.latitude * 50) + ':' + Math.floor(point.longitude * 50);
    const list = grid.get(key) ?? [];
    list.push(point);
    grid.set(key, list);
  }
  const ids = new Set<string>();
  for (const place of candidates) {
    const point = getPlaceCoordinates(place);
    if (!point) continue;
    const row = Math.floor(point.latitude * 50);
    const column = Math.floor(point.longitude * 50);
    outer: for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        for (const visit of grid.get((row + dr) + ':' + (column + dc)) ?? []) {
          if (distanceMeters(point, visit) <= radius) { ids.add(place.id); break outer; }
        }
      }
    }
  }
  return [...ids];
}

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

export type ImportResult = { format: TimelineFormat; total: number; kept: TravelPoint[]; abroad: number };

/** Sistem dosya seçicisini açar, seçilen dosyayı okur ve çözümler. Vazgeçilirse null. */
export async function pickTimelineFile(): Promise<ImportResult | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'application/geo+json', 'text/plain', '*/*'] });
  if (picked.canceled || !picked.result) return null;
  const file = picked.result;
  if (file.size > 150 * 1024 * 1024) throw new Error('Dosya çok büyük (150 MB üstü). Daha kısa bir tarih aralığını dışa aktarıp tekrar dene.');
  const { format, points } = parseTimeline(await file.text());
  if (format === 'unknown') throw new Error('Bu dosya bir Google Zaman Çizelgesi dosyasına benzemiyor.');
  const kept = compactPoints(points);
  const abroad = kept.filter((point) => point.latitude < 35.8 || point.latitude > 42.2 || point.longitude < 25.6 || point.longitude > 44.9).length;
  return { format, total: points.length, kept, abroad };
}
