import type { Place, PlaceCategory, PlaceKind } from '../data/places';
import type { IconName } from '../icons';
import { requestJson } from './request';

/**
 * Google Places API (New) · Nearby Search. İsteğe bağlı ve ücretli: EXPO_PUBLIC_GOOGLE_PLACES_KEY tanımlıysa çalışır.
 *
 * Google Maps Platform şartları gereği:
 *  - Sonuçlar yalnızca harita Google Maps iken gösterilir (Apple Haritalar üstünde gösterilmez).
 *  - Ad, puan, fotoğraf gibi içerik cihazda kalıcı saklanmaz; yalnızca bu oturumda bellekte tutulur.
 *  - Fotoğraflar Google ve fotoğrafçı atfıyla gösterilir.
 */
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type GooglePlace = {
  id: string;
  displayName?: { text?: string };
  location?: { latitude: number; longitude: number };
  primaryType?: string;
  rating?: number;
  userRatingCount?: number;
  editorialSummary?: { text?: string };
  googleMapsUri?: string;
  websiteUri?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  photos?: Array<{ name: string; authorAttributions?: Array<{ displayName?: string }> }>;
};

const key = process.env.EXPO_PUBLIC_GOOGLE_PLACES_KEY;
export const googlePlacesEnabled = Boolean(key);
const endpoint = 'https://places.googleapis.com/v1/places:searchNearby';
const fieldMask = [
  'places.id', 'places.displayName', 'places.location', 'places.primaryType', 'places.rating', 'places.userRatingCount',
  'places.editorialSummary', 'places.googleMapsUri', 'places.websiteUri', 'places.regularOpeningHours.weekdayDescriptions', 'places.photos',
].join(',');
const typeSets = [
  ['museum', 'historical_landmark', 'tourist_attraction', 'national_park', 'hiking_area'],
  ['museum', 'tourist_attraction'],
];
const cache = new Map<string, { expiresAt: number; places: Place[] }>();

const typeInfo: Record<string, { category: PlaceCategory; kind: PlaceKind; icon: IconName; label: string }> = {
  museum: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'library-outline', label: 'Müze' },
  historical_landmark: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Tarihî yer' },
  national_park: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Milli park' },
  hiking_area: { category: 'Yürüyüş', kind: 'Keşif adayı', icon: 'trail-sign-outline', label: 'Yürüyüş alanı' },
  tourist_attraction: { category: 'Manzara', kind: 'Gizli seyir noktası', icon: 'eye-outline', label: 'Gezilecek yer' },
};

/** Fotoğraf kaynağı: Places API (New) medya uç noktası. */
function photoUrl(name: string) {
  return 'https://places.googleapis.com/v1/' + name + '/media?maxWidthPx=640&key=' + encodeURIComponent(key ?? '');
}

export async function getGooglePlaces(area: Area, regionName: string, signal?: AbortSignal): Promise<Place[]> {
  if (!key || area.latitudeDelta > 3 || area.longitudeDelta > 4) return [];
  const radius = Math.max(500, Math.min(50_000, Math.round(Math.max(area.latitudeDelta, area.longitudeDelta) * 111_000 * 0.55)));
  const cacheKey = [area.latitude.toFixed(2), area.longitude.toFixed(2), radius].join(':');
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.places;

  let body: { places?: GooglePlace[] } = {};
  for (const includedTypes of typeSets) {
    try {
      body = await requestJson<{ places?: GooglePlace[] }>(endpoint, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldMask },
        body: JSON.stringify({
          includedTypes,
          maxResultCount: 20,
          languageCode: 'tr',
          rankPreference: 'POPULARITY',
          locationRestriction: { circle: { center: { latitude: area.latitude, longitude: area.longitude }, radius } },
        }),
      }, 8_000);
      break;
    } catch (error) {
      // Geçersiz tür hatasında daha dar bir tür listesiyle bir kez daha dene.
      if (signal?.aborted || !(error instanceof Error) || !/Servis yanıtı: 400$/.test(error.message)) throw error;
    }
  }

  const places = (body.places ?? []).flatMap((row): Place[] => {
    const name = row.displayName?.text?.trim();
    if (!name || !row.location) return [];
    const info = typeInfo[row.primaryType ?? ''] ?? typeInfo.tourist_attraction;
    const reviews = row.userRatingCount ?? 0;
    const lesserKnown = reviews < 50;
    const photo = row.photos?.[0];
    const rating = typeof row.rating === 'number' ? row.rating.toFixed(1).replace('.', ',') : undefined;
    return [{
      id: 'g-' + row.id,
      name,
      district: regionName,
      region: regionName,
      regionKeys: [regionName],
      country: '',
      category: info.category,
      kind: info.kind,
      description: row.editorialSummary?.text ?? info.label + '.',
      duration: '',
      coordinateLabel: row.location.latitude.toFixed(6) + ', ' + row.location.longitude.toFixed(6),
      verificationLabel: 'Google Maps · ' + info.label + (lesserKnown ? ' · az yorumlu' : ''),
      sourceUrl: row.googleMapsUri,
      icon: info.icon,
      color: info.category === 'Manzara' ? '#D2573F' : info.category === 'Tarih' ? '#8A5A22' : '#0E6B66',
      mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
      lesserKnown,
      typeLabel: info.label,
      imageUrl: photo ? photoUrl(photo.name) : undefined,
      details: {
        rating: rating ? rating + ' ★' + (reviews ? ' · ' + reviews.toLocaleString('tr-TR') + ' yorum' : '') : undefined,
        website: row.websiteUri,
        openingHours: row.regularOpeningHours?.weekdayDescriptions?.join(' · '),
        photoCredit: photo ? 'Fotoğraf: Google' + (photo.authorAttributions?.[0]?.displayName ? ' · ' + photo.authorAttributions[0].displayName : '') : undefined,
        googlePlaceId: row.id,
      },
    }];
  });
  if (cache.size >= 40) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, places });
  return places;
}
