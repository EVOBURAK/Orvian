import type { Place, PlaceCategory, PlaceKind } from '../data/places';
import type { IconName } from '../icons';
import { requestJson } from './request';

/**
 * OpenTripMap: OpenStreetMap ve Wikidata üzerine kurulmuş turistik yer veritabanı.
 * Her kayıtta popülerlik puanı (rate) var; 1 = az bilinen, 3 = çok bilinen, "h" = miras listesinde.
 * İsteğe bağlı: EXPO_PUBLIC_OPENTRIPMAP_KEY tanımlı değilse hiç çağrılmaz.
 */
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type OtmPlace = { xid: string; name: string; rate?: number | string; kinds?: string; wikidata?: string; point?: { lon: number; lat: number } };

const key = process.env.EXPO_PUBLIC_OPENTRIPMAP_KEY;
const cache = new Map<string, { expiresAt: number; places: Place[] }>();

export const openTripMapEnabled = Boolean(key);

function classify(kinds: string): { category: PlaceCategory; kind: PlaceKind; icon: IconName; label: string } {
  if (/museums/.test(kinds)) return { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'library-outline', label: 'Müze' };
  if (/view_points/.test(kinds)) return { category: 'Manzara', kind: 'Gizli seyir noktası', icon: 'eye-outline', label: 'Seyir noktası' };
  if (/waterfalls/.test(kinds)) return { category: 'Doğa', kind: 'Keşif adayı', icon: 'water-outline', label: 'Şelale' };
  if (/caves/.test(kinds)) return { category: 'Doğa', kind: 'Keşif adayı', icon: 'moon-outline', label: 'Mağara' };
  if (/archaeology|fortifications|historic/.test(kinds)) return { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: /fortifications/.test(kinds) ? 'Kale' : 'Tarihî yer' };
  if (/architecture|religion/.test(kinds)) return { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Tarihî yapı' };
  return { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Doğal alan' };
}

export async function getOpenTripMapPlaces(area: Area, regionName: string, signal?: AbortSignal): Promise<Place[]> {
  if (!key || area.latitudeDelta > 3 || area.longitudeDelta > 4) return [];
  const radius = Math.max(1_000, Math.min(50_000, Math.round(Math.max(area.latitudeDelta, area.longitudeDelta) * 111_000 * 0.6)));
  const cacheKey = [area.latitude.toFixed(2), area.longitude.toFixed(2), radius].join(':');
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.places;
  const url = 'https://api.opentripmap.com/0.1/tr/places/radius?radius=' + radius + '&lon=' + area.longitude.toFixed(5) + '&lat=' + area.latitude.toFixed(5)
    + '&kinds=historic,cultural,natural,architecture&rate=1&format=json&limit=300&apikey=' + encodeURIComponent(key);
  const rows = await requestJson<OtmPlace[]>(url, { signal, headers: { Accept: 'application/json' } }, 8_000);
  const places = (Array.isArray(rows) ? rows : []).flatMap((row): Place[] => {
    if (!row.name?.trim() || !row.point) return [];
    const info = classify(row.kinds ?? '');
    const rate = String(row.rate ?? '1');
    const lesserKnown = rate.startsWith('1');
    return [{
      id: 'otm-' + row.xid,
      name: row.name.trim(),
      district: regionName,
      region: regionName,
      regionKeys: [regionName],
      country: '',
      category: info.category,
      kind: info.kind,
      description: info.label + (lesserKnown ? ' · az bilinen.' : '.'),
      duration: '',
      coordinateLabel: row.point.lat.toFixed(5) + ', ' + row.point.lon.toFixed(5),
      verificationLabel: 'OpenTripMap · ' + info.label + (lesserKnown ? ' · az bilinen' : ''),
      sourceUrl: row.wikidata ? 'https://www.wikidata.org/wiki/' + row.wikidata : 'https://opentripmap.com/tr/card/' + row.xid,
      icon: info.icon,
      color: info.category === 'Manzara' ? '#D2573F' : info.category === 'Doğa' ? '#0E6B66' : '#8A5A22',
      mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
      lesserKnown,
      typeLabel: info.label,
      details: { popularity: rate },
    }];
  });
  if (cache.size >= 60) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, places });
  return places;
}
