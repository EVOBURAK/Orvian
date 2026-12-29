import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { isInTurkey } from '../data/turkeyBorder';
import { cityHotels } from '../data/cityStarterPlaces';
import turkeyTrailSnapshot from '../data/turkeyTrailSnapshot.json';
import type { IconName } from '../icons';
import type { GeoPoint } from './geocoding';
import { compactElement, overpassQuery, queryEuropeanOverpass, selectWithCoordinates } from './osmPlaces';
import type { OverpassElement } from './osmPlaces';
import { distanceMeters } from './mapGeometry';
import { createTileLayer, tileBoxString } from './tileCache';
import { sameHotel } from './lodgingMatch';

type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

/** Şeffaf karo katmanları: altlık harita (otoyollar dahil) olduğu gibi kalır, üstüne çizilir. */
export const tileLayers = {
  hikingRoutes: { url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', credit: 'Yürüyüş rotaları © Waymarked Trails (CC BY-SA)' },
  cyclingRoutes: { url: 'https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png', credit: 'Bisiklet rotaları © Waymarked Trails (CC BY-SA)' },
  cycleInfra: { url: 'https://a.tile-cyclosm.openstreetmap.fr/cyclosm-lite/{z}/{x}/{y}.png', credit: 'Bisiklet yolları © CyclOSM · OpenStreetMap France' },
} as const;

export const detailedTrailSpan = 0.14;
export const markedTrailSpan = 0.30;
export const peakVisorTurkeyGuide = 'https://peakvisor.com/adm/turkey.html';

export type PathKind = 'hiking-route' | 'trail' | 'track' | 'steps' | 'cycleway';
export type MapPath = { id: string; kind: PathKind; coordinates: GeoPoint[]; name?: string };

/** Çizgi stilleri: patikalar toprak rengi kesikli, arazi yolları açık kahve, bisiklet yolları mavi. */
export const pathStyle: Record<PathKind, { color: string; width: number; dash?: number[]; label: string }> = {
  'hiking-route': { color: '#21694C', width: 4, label: 'İşaretli yürüyüş rotası' },
  trail: { color: '#B5522F', width: 3, dash: [6, 5], label: 'Patika' },
  track: { color: '#9C7A4B', width: 3, dash: [10, 5], label: 'Toprak yol' },
  steps: { color: '#B5522F', width: 3, dash: [2, 4], label: 'Merdiven' },
  cycleway: { color: '#2F6FD0', width: 4, label: 'Bisiklet yolu' },
};

function bbox(area: Area) {
  const south = area.latitude - area.latitudeDelta / 2;
  const north = area.latitude + area.latitudeDelta / 2;
  const west = area.longitude - area.longitudeDelta / 2;
  const east = area.longitude + area.longitudeDelta / 2;
  return [south, west, north, east].map((value) => value.toFixed(5)).join(',');
}

const pathCache = new Map<string, { expiresAt: number; paths: MapPath[] }>();

/** OpenStreetMap'in uygulamayla gelen Türkiye yürüyüş çizgileri. */
export function catalogTrails(area: Area): MapPath[] {
  const scale = turkeyTrailSnapshot.coordinateScale;
  const south = (area.latitude - area.latitudeDelta / 2) * scale;
  const north = (area.latitude + area.latitudeDelta / 2) * scale;
  const west = (area.longitude - area.longitudeDelta / 2) * scale;
  const east = (area.longitude + area.longitudeDelta / 2) * scale;
  return turkeyTrailSnapshot.routes.flatMap(({ name, ways }) => ways.flatMap((way): MapPath[] => {
    const [id, bottom, left, top, right] = way;
    if (top < south || bottom > north || right < west || left > east) return [];
    const coordinates: GeoPoint[] = [];
    for (let i = 5; i + 1 < way.length; i += 2) {
      coordinates.push({ latitude: way[i] / scale, longitude: way[i + 1] / scale });
    }
    return [{ id: 'way-' + id + '-0', kind: 'hiking-route', name, coordinates }];
  })).slice(0, 350);
}

function readPathSegments(geometry: OverpassElement['geometry']): GeoPoint[][] {
  const segments: GeoPoint[][] = [];
  let points: GeoPoint[] = [];
  function finish() {
    if (points.length < 2) return;
    const step = Math.max(1, Math.ceil((points.length - 1) / 60));
    segments.push(points.filter((_, index) => index % step === 0 || index === points.length - 1));
  }
  for (const point of geometry ?? []) {
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) {
      finish();
      points = [];
    } else {
      points.push({ latitude: point.lat, longitude: point.lon });
    }
  }
  finish();
  return segments;
}

const footwayTypes = new Set(['path', 'footway', 'track', 'bridleway', 'steps', 'pedestrian']);

/**
 * Yürüyüş ilişkileri daha geniş ölçekte, tekil patikalar ise yakın görünümde gösterilir.
 * Geometri yalnızca görünür alan için istenir ve iki veri kümesindeki ortak yollar bir kez çizilir.
 */
export async function getPaths(area: Area, kinds: { trails: boolean; cycling: boolean }, signal?: AbortSignal): Promise<MapPath[]> {
  const span = Math.max(area.latitudeDelta, area.longitudeDelta);
  if (!Number.isFinite(span) || span <= 0 || span > markedTrailSpan + 1e-6) return [];
  const detailed = span <= detailedTrailSpan + 1e-6;
  if (!kinds.trails && (!kinds.cycling || !detailed)) return [];
  const box = bbox(area);
  const bounds = '(' + box + ')';
  const key = box + ':' + kinds.trails + kinds.cycling + detailed;
  const cached = pathCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.paths;
  const routes = kinds.trails
    ? 'relation["type"="route"]["route"~"^(hiking|foot)$"]' + bounds + '->.hikes;'
      + '.hikes out body 32;way(r.hikes)' + bounds + ';out tags geom' + bounds + ' 150;'
    : '';
  const local = detailed ? [
    kinds.trails ? 'way["highway"~"^(path|footway|track|bridleway|steps|pedestrian)$"]' + bounds + ';' : '',
    kinds.cycling ? 'way["highway"="cycleway"]' + bounds + ';way["highway"]["cycleway"~"^(track|lane)$"]' + bounds
      + ';way["highway"]["bicycle"="designated"]' + bounds + ';' : '',
  ].join('') : '';
  const query = '[out:json][timeout:15];' + routes + (local ? '(' + local + ');out tags geom' + bounds + ' 260;' : '');
  const turkeyViewport = area.latitude >= 35 && area.latitude <= 43 && area.longitude >= 25 && area.longitude <= 45;
  const regional = turkeyViewport ? await queryEuropeanOverpass(query, signal, 7_000).catch((error) => {
    if (signal?.aborted) throw error;
    return undefined;
  }) : undefined;
  const body = Array.isArray(regional?.elements) && (!regional.remark || regional.elements.length)
    ? regional : await overpassQuery(query, signal, 18_000);
  const members = new Map<number, string>();
  const ways = new Map<number, OverpassElement>();
  for (const element of body.elements ?? []) {
    if (element.type === 'relation') {
      const name = element.tags?.['name:tr'] || element.tags?.name || element.tags?.ref || '';
      for (const member of element.members ?? []) {
        if (member.type === 'way' && !members.has(member.ref)) members.set(member.ref, name);
      }
    } else if (element.type === 'way' && element.geometry?.length && !ways.has(element.id)) {
      ways.set(element.id, element);
    }
  }
  const paths = Array.from(ways.values()).flatMap((element): MapPath[] => {
    const tags = element.tags ?? {};
    const highway = tags.highway;
    const signed = kinds.trails && members.has(element.id);
    const footAccess = tags.foot || tags.access;
    const walkingAllowed = footAccess !== 'private' && footAccess !== 'no';
    const bicycle = kinds.cycling && detailed
      && (highway === 'cycleway' || tags.cycleway === 'track' || tags.cycleway === 'lane' || tags.bicycle === 'designated');
    const localFootway = kinds.trails && detailed && footwayTypes.has(highway);
    const kind: PathKind | undefined = signed && walkingAllowed ? 'hiking-route' : bicycle ? 'cycleway'
      : localFootway && walkingAllowed ? highway === 'track' ? 'track' : highway === 'steps' ? 'steps' : 'trail' : undefined;
    if (!kind) return [];
    const name = members.get(element.id) || tags['name:tr'] || tags.name;
    // Sınır boyunda komşu ülkenin patikaları da aynı karede geliyor: yalnız Türkiye'dekiler çizilir.
    return readPathSegments(element.geometry).filter((coordinates) => isInTurkey(coordinates[coordinates.length >> 1])).map((coordinates, index) => ({
      id: 'way-' + element.id + '-' + index, kind, coordinates, name,
    }));
  }).slice(0, 350);
  if (pathCache.size >= 30) {
    const oldest = pathCache.keys().next().value;
    if (oldest !== undefined) pathCache.delete(oldest);
  }
  pathCache.set(key, { expiresAt: Date.now() + (body.remark ? 60_000 : 15 * 60 * 1000), paths });
  return paths;
}

const lodgingTypes: Record<string, { label: string; icon: IconName }> = {
  hotel: { label: 'Otel', icon: 'bed-outline' },
  motel: { label: 'Motel', icon: 'bed-outline' },
  guest_house: { label: 'Pansiyon', icon: 'home-outline' },
  hostel: { label: 'Hostel', icon: 'people-outline' },
  apartment: { label: 'Apart', icon: 'business-outline' },
  chalet: { label: 'Dağ evi', icon: 'home-outline' },
  alpine_hut: { label: 'Dağ kulübesi', icon: 'home-outline' },
  camp_site: { label: 'Kamp alanı', icon: 'bonfire-outline' },
};

export function catalogLodging(area: Area) {
  return cityHotels.filter((place) => {
    const point = getPlaceCoordinates(place);
    return point && Math.abs(point.latitude - area.latitude) <= area.latitudeDelta / 2
      && Math.abs(point.longitude - area.longitude) <= area.longitudeDelta / 2;
  });
}

// Konaklama da karo karo yüklenir ve cihazda kalır (eskiden tüm görünüm tek sorguydu; büyük şehirde sunucu süresi
// doluyor, "konaklama yerleri" dakikalarca aranıyordu).
const lodgingTiles = createTileLayer<OverpassElement>({
  // v2 (15 Aralık): karo sınırı 300 → 1.500 (Sultanahmet'i içeren karoda 1.000'den fazla tesis var; eski karolar eksik).
  id: 'osm-stays-v2',
  tileSize: 0.15,
  ttlMs: 5 * 24 * 60 * 60 * 1000,
  maxAgeMs: 45 * 24 * 60 * 60 * 1000,
  maxStored: 160,
  concurrency: 2,
  retryMs: 25_000,
  fetchTile: async (box) => {
    const query = '[out:json][timeout:25];' + selectWithCoordinates('nwr["tourism"~"^(' + Object.keys(lodgingTypes).join('|') + ')$"]["name"]('
      + tileBoxString(box) + ');', 1_500);
    const body = await overpassQuery(query, undefined, 20_000, 6_000);
    // Süresi dolmuş/yarım cevap önbelleğe yazılıp günlerce eksik gösterilmesin: hata sayılır, karo sonra yeniden denenir.
    if (body.remark && (!body.elements?.length || /runtime error|timed out|out of memory/i.test(body.remark))) throw new Error('Overpass: ' + body.remark);
    return (body.elements ?? []).map(compactElement);
  },
});

function lodgingPlace(element: OverpassElement, regionName: string): Place | undefined {
  const tags = element.tags ?? {};
  const point = element.center ?? (element.lat !== undefined && element.lon !== undefined ? { lat: element.lat, lon: element.lon } : undefined);
  const info = lodgingTypes[tags.tourism ?? ''];
  const name = tags['name:tr'] || tags.name;
  if (!info || !point || !name) return undefined;
  const stars = tags.stars && /^[1-7]S?$/.test(tags.stars) ? tags.stars.replace('S', ' (üstün)') : undefined;
  return {
    id: 'stay-' + element.type + '-' + element.id,
    name,
    district: tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || regionName,
    region: regionName,
    regionKeys: [regionName],
    country: '',
    category: 'Konaklama',
    kind: 'Keşif adayı',
    description: info.label + (stars ? ' · ' + stars + ' yıldız' : '') + (tags.rooms ? ' · ' + tags.rooms + ' oda' : '') + '.',
    duration: '',
    coordinateLabel: point.lat.toFixed(6) + ', ' + point.lon.toFixed(6),
    verificationLabel: 'OpenStreetMap · ' + info.label,
    sourceUrl: 'https://www.openstreetmap.org/' + element.type + '/' + element.id,
    icon: info.icon,
    color: '#6A55B0',
    mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
    typeLabel: info.label,
    details: {
      stars,
      website: tags.website || tags['contact:website'],
      phone: tags.phone || tags['contact:phone'],
      wheelchair: tags.wheelchair === 'yes' || tags.wheelchair === 'limited' || tags.wheelchair === 'no' ? tags.wheelchair : undefined,
    },
  };
}

/** Bilgisi zengin olan kazanır (yıldız, web sitesi, telefon). */
function lodgingRichness(place: Place) {
  const details = place.details ?? {};
  return (details.stars ? 4 : 0) + (details.website ? 2 : 0) + (details.phone ? 1 : 0) + (place.id.startsWith('stay-') ? 0.5 : 0);
}

/**
 * Aynı otelin kopyaları tek (10 Aralık 2026, ölçüldü): OSM'de çok otel hem nokta hem bina olarak işaretli, hazır katalog
 * da aynı oteli bir kez daha getiriyordu.
 * 15 Aralık: ad karşılaştırması gevşek (services/lodgingMatch): "Hotel Grand Yavuz" = "Grand Yavuz", "Aşkın" = "Askın".
 * Sultanahmet'te 33 çift daha ikiz çıkıyordu. Izgara (~330 m) ile yalnız komşu hücreler karşılaştırılır.
 */
const DEDUPE_CELL = 0.003;
export function dedupeLodging(list: Place[]) {
  const cells = new Map<string, Array<{ place: Place; point: GeoPoint; index: number }>>();
  const out: Place[] = [];
  for (const place of list) {
    const point = getPlaceCoordinates(place);
    if (!point) continue;
    const cx = Math.floor(point.longitude / DEDUPE_CELL);
    const cy = Math.floor(point.latitude / DEDUPE_CELL);
    let same: { place: Place; point: GeoPoint; index: number } | undefined;
    for (let dx = -1; dx <= 1 && !same; dx += 1) {
      for (let dy = -1; dy <= 1 && !same; dy += 1) {
        same = cells.get((cx + dx) + ':' + (cy + dy))?.find((other) => sameHotel(place.name, other.place.name, distanceMeters(point, other.point)));
      }
    }
    if (same) {
      if (lodgingRichness(place) > lodgingRichness(same.place)) { out[same.index] = place; same.place = place; }
      continue;
    }
    const key = cx + ':' + cy;
    const entry = { place, point, index: out.length };
    out.push(place);
    cells.set(key, [...(cells.get(key) ?? []), entry]);
  }
  return out;
}

/**
 * Hazır (GeoNames) otel kataloğundan yalnız canlı OSM'de karşılığı OLMAYANLAR (15 Aralık, ölçüldü): Bodrum merkezinde
 * katalogdaki 8 otelden 7'sinin adı OSM'de yok ama 5'i bir OSM konaklamasının 150 m yakınında (aynı tesis, eski ad ya da
 * kapanmış). Canlı veri gelince: 40 m içinde bir tesis varsa ya da adı benziyorsa katalog kaydı gösterilmez.
 */
function uncovered(offline: Place[], live: Place[]) {
  if (!live.length) return offline;
  const livePoints = live.flatMap((place) => { const point = getPlaceCoordinates(place); return point ? [{ place, point }] : []; });
  return offline.filter((place) => {
    const point = getPlaceCoordinates(place);
    if (!point) return false;
    return !livePoints.some((other) => {
      const gap = distanceMeters(point, other.point);
      return gap < 40 || sameHotel(place.name, other.place.name, gap);
    });
  });
}

/**
 * Şehir konaklama listesi (3 Aralık 2026): bölgenin tamamı TEK sorguyla Avrupa/Türkiye Overpass sunucusuna
 * (ovp.dresel.systems; Manisa merkezi 0,7 sn). Karo karo yükleme yanıt vermeyen sunuculara da dağıtıldığı için
 * liste dakikalarca "güncelleniyor"da kalıyordu. Bu sunucu yoksa/hata verirse karo yüklemesine düşer.
 */
const LODGING_LIMIT = 3_000;

export async function getAreaLodging(area: Area, regionName: string, signal?: AbortSignal, onPartial?: (places: Place[]) => void,
  options: { hotelsOnly?: boolean } = {}): Promise<Place[]> {
  const offline = catalogLodging(area);
  onPartial?.(offline);
  const types = options.hotelsOnly ? ['hotel'] : Object.keys(lodgingTypes);
  const south = area.latitude - area.latitudeDelta / 2, north = area.latitude + area.latitudeDelta / 2;
  const west = area.longitude - area.longitudeDelta / 2, east = area.longitude + area.longitudeDelta / 2;
  // 15 Aralık 2026 (ölçüldü): sınır 600'dü; İstanbul'un görünen alanında 1.656 otel noktası var, sunucu ilk 600'ü (kimlik
  // sırasıyla, yani haritada rastgele) döndürüyor, otellerin üçte ikisi hiç görünmüyordu. Sınır 3.000; yine de dolarsa
  // sonuç eksik sayılır ve karo karo yüklemeye geçilir (her karo kendi bölgesini eksiksiz getirir).
  const query = '[out:json][timeout:25];' + selectWithCoordinates('nwr["tourism"~"^(' + types.join('|') + ')$"]["name"]('
    + [south, west, north, east].map((value) => value.toFixed(4)).join(',') + ');', LODGING_LIMIT);
  // 16 Aralık 2026 (ölçüldü): Avrupa sunucusu arada 200 + HTML hata sayfası döndürüyor (JSON değil); hemen yeniden
  // sorulunca cevap veriyor. Karo yüklemesine düşmeden önce bir kez daha denenir.
  const ask = () => queryEuropeanOverpass(query, signal, 25_000);
  try {
    const body = await ask().catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return new Promise((resolve) => setTimeout(resolve, 700)).then(ask);
    });
    const nodes = body?.elements?.filter((element) => element.type === 'node').length ?? 0;
    const truncated = nodes >= LODGING_LIMIT || (body?.elements?.length ?? 0) - nodes >= LODGING_LIMIT;
    if (body && !truncated && !(body.remark && /runtime error|timed out|out of memory/i.test(body.remark))) {
      const live = (body.elements ?? []).flatMap((element) => { const place = lodgingPlace(element, regionName); return place ? [place] : []; });
      return dedupeLodging([...live, ...uncovered(offline, live)]);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  return getLodging(area, regionName, signal, onPartial);
}

/** Görünür alandaki oteller, pansiyonlar, hosteller ve kamp alanları (OpenStreetMap). Karolar geldikçe `onPartial`. */
export async function getLodging(area: Area, regionName: string, signal?: AbortSignal, onPartial?: (places: Place[]) => void): Promise<Place[]> {
  if (area.latitudeDelta > 1) return [];
  const offline = catalogLodging(area);
  const found = new Map<string, Place>();
  const inView = (place: Place) => {
    const point = getPlaceCoordinates(place);
    return Boolean(point && Math.abs(point.latitude - area.latitude) <= area.latitudeDelta / 2 && Math.abs(point.longitude - area.longitude) <= area.longitudeDelta / 2);
  };
  const combined = () => {
    const live = Array.from(found.values()).filter(inView);
    return dedupeLodging([...live, ...uncovered(offline, live)]);
  };
  const add = (elements: OverpassElement[]) => {
    for (const element of elements) {
      const id = element.type + '/' + element.id;
      if (found.has(id)) continue;
      const place = lodgingPlace(element, regionName);
      if (place) found.set(id, place);
    }
  };
  try {
    const result = await lodgingTiles.load(area, { signal, maxTiles: 30, onTile: (elements) => { add(elements); onPartial?.(combined()); } });
    add(result.items);
  } catch (error) {
    // Ağ yoksa elde kalan (önbellek + hazır otel kataloğu) gösterilir.
    if (signal?.aborted || (!found.size && !offline.length)) throw error;
  }
  return combined();
}
