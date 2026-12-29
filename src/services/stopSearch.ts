import type { Place, PlaceCategory } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import type { IconName } from '../icons';
import { planStopNameKey } from './dayPlanner';
import type { LocationResult } from './geocoding';
import { distanceMeters } from './mapGeometry';

/*
 * GEZİYE HER YER EKLENEBİLSİN (28 Aralık 2026)
 * Durak seçici yalnız uygulamanın bildiği yerleri arıyordu: lokanta, otel, sokak ve yurt dışı gezisindeki hiçbir yer
 * bulunamıyordu. Adres aramasının (Photon) sonucu burada durağa dönüşür.
 */
const categories: Record<string, PlaceCategory> = {
  'restaurant-outline': 'Lezzet', 'cafe-outline': 'Lezzet', 'bed-outline': 'Konaklama', 'leaf-outline': 'Doğa',
};
const osmKinds: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };

export function stopFromLocation(location: LocationResult): Place {
  const { latitude, longitude } = location.point;
  const osm = /^photon-([NWR])(\d+)$/.exec(location.id);
  const label = location.label ?? 'Konum';
  return {
    id: location.id, name: location.name, district: location.area ?? '', region: location.area?.split(' · ').at(-1) ?? '', regionKeys: [],
    country: location.country || 'Türkiye', category: categories[location.icon ?? ''] ?? 'Tarih', kind: 'Keşif adayı', typeLabel: label,
    description: '', duration: '',
    coordinateLabel: Math.abs(latitude).toFixed(6) + '° ' + (latitude < 0 ? 'S' : 'N') + ' · ' + Math.abs(longitude).toFixed(6) + '° ' + (longitude < 0 ? 'W' : 'E'),
    verificationLabel: 'OpenStreetMap · ' + label,
    sourceUrl: osm ? 'https://www.openstreetmap.org/' + osmKinds[osm[1]] + '/' + osm[2] : undefined,
    icon: (location.icon ?? 'location-outline') as IconName, color: '#6341B5', mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
  };
}

/** Listede zaten duran yer: aynı ad, en çok 500 m ara. */
export function sameStop(a: Place, b: Place) {
  if (planStopNameKey(a.name) !== planStopNameKey(b.name)) return false;
  const from = getPlaceCoordinates(a);
  const to = getPlaceCoordinates(b);
  return !from || !to || distanceMeters(from, to) < 500;
}
