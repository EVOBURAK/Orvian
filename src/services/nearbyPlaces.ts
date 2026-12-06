import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { distanceMeters } from './mapGeometry';
import { getOpenStreetMapPlaces } from './osmPlaces';
import { getWikidataPlaces } from './wikidataPlaces';
import { getOpenTripMapPlaces, openTripMapEnabled } from './openTripMap';
import { getGooglePlaces, googlePlacesEnabled } from './googlePlaces';
import { requestJson } from './request';
import { collapseTwins } from './coordinateRefine';
import { areaTouchesTurkey, isInTurkey } from '../data/turkeyBorder';

type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type WikipediaPage = {
  pageid: number;
  title: string;
  coordinates?: Array<{ lat: number; lon: number }>;
  categories?: Array<{ title: string }>;
};
type WikipediaResponse = { query?: { pages?: WikipediaPage[] } };
const wikiCache = new Map<string, { expires: number; places: Place[] }>();

function toPlace(page: WikipediaPage, region: string): Place | undefined {
  const point = page.coordinates?.[0];
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return undefined;
  const categories = (page.categories ?? []).map(({ title }) => title).join(' ');
  if (/^Battle of |^Siege of |^List of |Category:(Cities|Towns|Villages|Districts) in /i.test(page.title + ' ' + categories)) return undefined;

  const historical = /\b(museum|museums|monasteries|archaeological sites|castles|historic sites|ancient theatres|temples)\b/i.test(page.title + ' ' + categories);
  const natural = /\b(mountains|waterfalls|national parks|nature reserves|caves)\b/i.test(categories);
  if (!historical && !natural) return undefined;
  return {
    id: 'wiki-en-' + page.pageid,
    name: page.title,
    district: region,
    region,
    regionKeys: [region],
    country: '',
    category: historical ? 'Tarih' : 'Doğa',
    kind: historical ? 'Bilinen tarihî yer' : 'Keşif adayı',
    description: '',
    duration: '',
    icon: historical ? 'business-outline' : 'leaf-outline',
    color: historical ? '#B8661A' : '#3E8B4E',
    coordinateLabel: point.lat.toFixed(5) + ', ' + point.lon.toFixed(5),
    verificationLabel: 'Wikipedia · makalede belirtilen konum',
    sourceUrl: 'https://en.wikipedia.org/?curid=' + page.pageid,
    mapX: 0.5,
    mapY: 0.5,
    worldX: 0.5,
    worldY: 0.5,
  };
}

async function wikipediaNearby(area: Area, region: string, signal?: AbortSignal) {
  const radius = Math.max(500, Math.min(10_000, Math.round(Math.max(area.latitudeDelta, area.longitudeDelta) * 56_000)));
  const coordinate = area.latitude.toFixed(3) + '|' + area.longitude.toFixed(3);
  const key = [coordinate, radius, region].join(':');
  const cached = wikiCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.places;
  const url = 'https://en.wikipedia.org/w/api.php?action=query&generator=geosearch&ggsnamespace=0&ggslimit=30'
    + '&prop=coordinates%7Ccategories&cllimit=max&clshow=!hidden&format=json&formatversion=2'
    + '&ggscoord=' + encodeURIComponent(coordinate) + '&ggsradius=' + radius;
  const body = await requestJson<WikipediaResponse>(url, { signal, headers: { 'User-Agent': 'RoamlyPrototype/1.0' } }, 8_000);
  const places = (body.query?.pages ?? []).flatMap((page) => {
    const place = toPlace(page, region);
    return place ? [place] : [];
  });
  if (wikiCache.size >= 50) {
    const oldest = wikiCache.keys().next().value;
    if (oldest !== undefined) wikiCache.delete(oldest);
  }
  wikiCache.set(key, { places, expires: Date.now() + 10 * 60 * 1000 });
  return places;
}

const normalized = new Map<string, string>();
function normalize(name: string) {
  let key = normalized.get(name);
  if (key === undefined) {
    if (normalized.size >= 20_000) normalized.clear();
    // toLocaleLowerCase('tr-TR') ile aynı (I → ı, İ → i), ama Android'de Java'ya gitmeden.
    key = name.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase().replace(/[^a-z0-9çğıöşüâîû]+/g, '');
    normalized.set(name, key);
  }
  return key;
}

// Birleştirme ızgarası: 0,005° (~550 m) hücreler. 400 m içindeki ikiz, en fazla komşu hücrede olabilir.
const MERGE_CELL = 0.005;
const cellOf = (value: number) => Math.floor(value / MERGE_CELL);

/** İki büyük kaynağı birleştirir: aynı yeri iki kez göstermez, Wikidata'daki makale bağlantısını korur. */
function merge(primary: Place[], secondary: Place[], options: { idOnly?: boolean } = {}) {
  if (!secondary.length) return primary;
  const result = [...primary];
  const keys = result.map((item) => normalize(item.name));
  const sameName = (a: string, b: string) => a === b || (Boolean(a) && Boolean(b) && (a.includes(b) || b.includes(a)));
  // Eskiden her yeni kayıt TÜM listeyle karşılaştırılıyordu (1500 × 1000 ≈ 1,5 milyon karşılaştırma, 350 ms'de bir).
  // Şimdi yalnız yakın hücrelerdeki kayıtlara bakılır.
  const grid = new Map<string, number[]>();
  const index = (position: number) => {
    const point = getPlaceCoordinates(result[position]);
    if (!point) return;
    const key = cellOf(point.latitude) + ':' + cellOf(point.longitude);
    const bucket = grid.get(key);
    if (bucket) bucket.push(position); else grid.set(key, [position]);
  };
  for (let position = 0; position < result.length; position += 1) index(position);
  for (const place of secondary) {
    const key = normalize(place.name);
    const point = getPlaceCoordinates(place);
    let twin = -1;
    if (point) {
      const y = cellOf(point.latitude);
      const x = cellOf(point.longitude);
      search: for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          for (const candidate of grid.get((y + dy) + ':' + (x + dx)) ?? []) {
            if (!sameName(keys[candidate], key)) continue;
            const other = getPlaceCoordinates(result[candidate]);
            if (other && distanceMeters(other, point) < 400) { twin = candidate; break search; }
          }
        }
      }
    }
    if (twin === -1) { result.push(place); keys.push(key); index(result.length - 1); continue; }
    const existing = result[twin];
    if (options.idOnly) {
      // Google içeriği başka kaynağın kaydına kopyalanmaz; yalnızca saklanabilir place_id eklenir.
      result[twin] = { ...existing, details: { ...existing.details, googlePlaceId: place.details?.googlePlaceId } };
      continue;
    }
    result[twin] = {
      ...existing,
      sourceUrl: /wikipedia\.org/.test(existing.sourceUrl ?? '') ? existing.sourceUrl : place.sourceUrl ?? existing.sourceUrl,
      imageUrl: existing.imageUrl ?? place.imageUrl,
      details: existing.details || place.details ? { ...place.details, ...existing.details, unesco: existing.details?.unesco || place.details?.unesco } : undefined,
      lesserKnown: Boolean(existing.lesserKnown && place.lesserKnown),
      description: existing.description.length >= place.description.length ? existing.description : place.description,
    };
  }
  return result;
}

/**
 * Görünür alan için tüm kaynakları aynı anda sorgular ve sonuçları GELDİKÇE verir:
 * en hızlı kaynak cevap verdiği anda liste dolmaya başlar, diğerleri geldikçe birleştirilir.
 * Biri yanıt vermezse diğerleriyle devam edilir; OpenStreetMap ve Wikidata ikisi de çökerse Wikipedia'ya düşülür.
 */
export type SourceKey = 'osm' | 'wiki' | 'otm' | 'google';

/** Kullanıcıya gösterilecek, o an etkin kaynaklar. */
export function activeSources(google: boolean): SourceKey[] {
  return ['osm', 'wiki', ...(openTripMapEnabled ? ['otm' as const] : []), ...(google && googlePlacesEnabled ? ['google' as const] : [])];
}

export const sourceNames: Record<SourceKey, string> = { osm: 'OpenStreetMap', wiki: 'Wikidata', otm: 'OpenTripMap', google: 'Google' };

export async function findNearbyPlaces(
  area: Area, region: string, signal?: AbortSignal,
  options: { google?: boolean; onPartial?: (places: Place[]) => void; onSource?: (source: SourceKey, ok: boolean) => void } = {},
) {
  // Şimdilik yalnız Türkiye: sınır dışındaki alan hiç taranmaz (ağ isteği yok), sınırdaki alandan yalnız içerisi gelir.
  if (!areaTouchesTurkey(area)) return [];
  const inside = (place: Place) => { const point = getPlaceCoordinates(place); return !point || isInTurkey(point); };
  const results: { osm: Place[]; wiki: Place[]; otm: Place[]; google: Place[] } = { osm: [], wiki: [], otm: [], google: [] };
  const combine = () => collapseTwins(merge(merge(merge(results.osm, results.wiki), results.otm), results.google, { idOnly: true })).filter(inside);
  // Karolar tek tek geldikçe harita güncellenir; birleştirme pahalı olduğu için en sık 350 ms'de bir.
  let lastEmit = 0;
  let trailing: ReturnType<typeof setTimeout> | undefined;
  const emit = () => {
    if (signal?.aborted) return;
    const now = Date.now();
    if (now - lastEmit >= 350) { lastEmit = now; options.onPartial?.(combine()); return; }
    if (!trailing) trailing = setTimeout(() => { trailing = undefined; lastEmit = Date.now(); if (!signal?.aborted) options.onPartial?.(combine()); }, 350 - (now - lastEmit));
  };
  signal?.addEventListener('abort', () => { if (trailing) clearTimeout(trailing); });
  // Karoların bir kısmı gelmediyse kaynak "eksik" sayılır: alan kısa süre sonra yeniden taranır (gelenler önbellekte).
  const incomplete = { osm: false, wiki: false, otm: false, google: false };
  const partial = (key: SourceKey) => ({
    onPartial: (places: Place[]) => { results[key] = places; emit(); },
    onComplete: (info: { failedTiles: number }) => { incomplete[key] = info.failedTiles > 0; },
  });
  const track = <K extends SourceKey>(key: K, task: Promise<Place[]>) => task.then((places) => {
    results[key] = places;
    if (!signal?.aborted) {
      options.onSource?.(key, !incomplete[key]);
      if (places.length) emit();
    }
    return places;
  }, (error: unknown) => {
    if (!signal?.aborted) options.onSource?.(key, false);
    throw error;
  });
  const [osm, wikidata] = await Promise.allSettled([
    track('osm', getOpenStreetMapPlaces(area, region, signal, partial('osm'))),
    track('wiki', getWikidataPlaces(area, region, signal, partial('wiki'))),
    track('otm', getOpenTripMapPlaces(area, region, signal)),
    // Google yerleri yalnızca Google haritası üzerinde gösterilebilir.
    track('google', options.google ? getGooglePlaces(area, region, signal) : Promise.resolve([])),
  ]);
  if (signal?.aborted) throw new Error('Yer araması iptal edildi.');
  if (osm.status === 'rejected' && wikidata.status === 'rejected' && !results.otm.length && !results.google.length) {
    return (await wikipediaNearby(area, region, signal)).filter(inside);
  }
  if (trailing) { clearTimeout(trailing); trailing = undefined; }
  return combine();
}
