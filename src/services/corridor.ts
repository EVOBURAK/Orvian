import type { Place } from '../data/places';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { makePlace, overpassQuery, queryEuropeanOverpass, selectWithCoordinates } from './osmPlaces';
import type { OverpassElement } from './osmPlaces';

export type RouteSample = { points: GeoPoint[]; along: number[]; total: number };
type CorridorLayer = 'fuel' | 'ev' | 'rest' | 'food' | 'services' | 'scenic' | 'signals';

// Tam eşleşen etiketler (amenity=restaurant gibi) Overpass'ın etiket dizinini kullanır ve hızlıdır. Eskiden lezzet ve
// mola için regex vardı: şehir içindeki parçada bütün işletmeler tek tek taranıyor, sunucu süresi aşılıp parça boş dönüyordu.
const filters: Record<CorridorLayer, readonly string[]> = {
  fuel: ['["amenity"="fuel"]'],
  ev: ['["amenity"="charging_station"]'],
  rest: ['["highway"="services"]', '["highway"="rest_area"]', '["amenity"="fuel"]["name"~"[Dd]inlenme|[Tt]esis"]', '["amenity"="restaurant"]["name"~"[Dd]inlenme|[Tt]esis"]'],
  food: ['["amenity"="restaurant"]["name"]', '["amenity"="fast_food"]["name"]', '["amenity"="cafe"]["name"]'],
  // Dört hizmet türü tek sorguda: sekme değişince ya da navigasyonda panel açılınca yeniden sorgu gerekmez.
  services: ['["amenity"="fuel"]', '["amenity"="charging_station"]', '["highway"="services"]', '["highway"="rest_area"]',
    '["amenity"="restaurant"]["name"]', '["amenity"="fast_food"]["name"]', '["amenity"="cafe"]["name"]'],
  // Yoldaki işaretler tek ifadede: trafik ışığı, hız kamerası, hemzemin geçit, kasis (25 Aralık 2026). Ölçüm: dört ayrı
  // filtre İstanbul'da 1,1 → 3,5–5,6 sn; aynı sonucu veren bu tek ifade 2,2–2,7 sn, diğer şehirlerde ışık sorgusuyla aynı.
  signals: ['[~"^(highway|railway|traffic_calming)$"~"^(traffic_signals|speed_camera|level_crossing|bump|hump|table|cushion|rumble_strip|yes)$"]'],
  scenic: [
    '["tourism"="viewpoint"]',
    '["natural"="waterfall"]["name"]',
    '["historic"~"^(castle|fort|ruins|archaeological_site|caravanserai|aqueduct|bridge|monument)$"]["name"]',
    '["tourism"="museum"]["name"]',
  ],
};
// Işıklar yolun üstündedir; sorgu çizgisi seyrek örneklendiği için 120 m pay, sonra rotaya 18 m ile süzülür (trafficSignals.ts).
const radiusMeters: Record<CorridorLayer, number> = { fuel: 700, ev: 4_000, rest: 1100, food: 950, services: 1000, scenic: 1500, signals: 120 };
const segmentCache = new Map<string, { expiresAt: number; items: OverpassElement[] }>();
const corridorSamples = new WeakMap<GeoPoint[], RouteSample>();

export function sampleRoute(route: GeoPoint[], count: number): RouteSample {
  if (!route.length) return { points: [], along: [], total: 0 };
  const points: GeoPoint[] = [];
  const along: number[] = [];
  const stride = Math.max(1, Math.ceil(route.length / count));
  let total = 0;
  for (let index = 0; index < route.length; index += 1) {
    if (index) total += distanceMeters(route[index - 1], route[index]);
    if (index % stride === 0 || index === route.length - 1) {
      points.push(route[index]);
      along.push(total);
    }
  }
  return { points, along, total };
}

function longitudeOffset(delta: number) {
  return ((delta + 540) % 360) - 180;
}

/** Project onto line segments, since a road or a highway can have very sparse shape points. */
export function projectOnRoute(point: GeoPoint, sample: RouteSample, maxOffset = Number.POSITIVE_INFINITY) {
  if (sample.points.length === 1) return { along: 0, offset: distanceMeters(point, sample.points[0]), side: 0 };
  const scaleX = 111_320 * Math.cos(point.latitude * Math.PI / 180);
  const scaleY = 110_540;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestAlong = 0;
  let nearestCross = 0;
  for (let index = 1; index < sample.points.length; index += 1) {
    const a = sample.points[index - 1];
    const b = sample.points[index];
    const y = (point.latitude - a.latitude) * scaleY;
    const dy = (b.latitude - a.latitude) * scaleY;
    if (y < Math.min(0, dy) - maxOffset || y > Math.max(0, dy) + maxOffset) continue;
    const x = longitudeOffset(point.longitude - a.longitude) * scaleX;
    const dx = longitudeOffset(b.longitude - a.longitude) * scaleX;
    if (x < Math.min(0, dx) - maxOffset || x > Math.max(0, dx) + maxOffset) continue;
    const lengthSquared = dx * dx + dy * dy;
    const ratio = lengthSquared ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared)) : 0;
    const distance = (x - dx * ratio) ** 2 + (y - dy * ratio) ** 2;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestAlong = sample.along[index - 1] + ratio * (sample.along[index] - sample.along[index - 1]);
      // Gidiş yönüne göre taraf: vektörel çarpım > 0 → solda, < 0 → sağda (x doğu, y kuzey).
      nearestCross = dx * y - dy * x;
    }
  }
  const offset = Math.sqrt(nearestDistance);
  /** 1: yolun sağı, -1: solu, 0: tam üstünde (taraf belirsiz). */
  const side = offset < 12 ? 0 : nearestCross < 0 ? 1 : -1;
  return { along: nearestAlong, offset, side };
}

function pointAt(sample: RouteSample, meters: number) {
  if (meters <= 0) return sample.points[0];
  if (meters >= sample.total) return sample.points[sample.points.length - 1];
  let low = 1;
  let high = sample.along.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sample.along[middle] < meters) low = middle + 1;
    else high = middle;
  }
  const a = sample.points[low - 1];
  const b = sample.points[low];
  const part = sample.along[low] - sample.along[low - 1];
  const ratio = part ? (meters - sample.along[low - 1]) / part : 0;
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * ratio,
    longitude: longitudeOffset(a.longitude + longitudeOffset(b.longitude - a.longitude) * ratio),
  };
}

// Avrupa akaryakıt aynası bir kez cevap vermezse 10 dk kullanılmaz: eskiden her parçada 5 sn beklenip sonra
// asıl sunucuya geçiliyordu (450 km'lik rotada dakikalarca gecikme).
let europeanFuelOffUntil = 0;
async function getEuropeanFuel(points: GeoPoint[], query: string, signal?: AbortSignal, allowEmpty = false, timeoutMs?: number) {
  if (Date.now() < europeanFuelOffUntil) return undefined;
  const inCoverage = points.every(({ latitude, longitude }) => latitude >= 35 && latitude <= 72 && longitude >= -12 && longitude <= 45);
  if (!inCoverage) return undefined;
  try {
    const result = await queryEuropeanOverpass(query, signal, timeoutMs);
    // Işık sorgusunda boş sonuç da cevaptır (kırsal yolda ışık yok); yavaş yedek sunuculara gidilmez.
    return result?.elements?.length || (allowEmpty && result?.elements) ? result : undefined;
  } catch {
    if (!signal?.aborted) europeanFuelOffUntil = Date.now() + 10 * 60_000;
    return undefined;
  }
}

async function fetchSegment(points: GeoPoint[], layer: CorridorLayer, signal?: AbortSignal, background = false) {
  const line = points.map((point) => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5)).join(',');
  const key = layer + ':' + line;
  const cached = segmentCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const around = (radius: number) => '(around:' + radius + ',' + line + ')';
  // Şarj noktaları çoğu zaman yolun biraz içinde (kasaba, AVM, otel): 4 km çevrede aranır. Diğerleri yol kenarında.
  const radiusOf = (filter: string) => (filter.includes('charging_station') ? 4_000 : radiusMeters[layer]);
  const query = '[out:json][timeout:18];' + selectWithCoordinates(filters[layer].map((filter) => (layer === 'signals' ? 'node' : 'nwr') + filter + around(radiusOf(filter)) + ';').join(''),
    layer === 'signals' ? 1500 : layer === 'services' ? 400 : 250);
  // Yol üstü hizmetler de hızlı Avrupa/Türkiye sunucusundan (6 Aralık'a kadar yalnız akaryakıt ve ışıklar oradan geliyordu;
  // hizmetler cevap vermeyen genel sunuculara gidip "yüklenemedi" kalıyordu). Boş cevap da cevaptır (kırsal yol).
  const regional = layer !== 'scenic' ? await getEuropeanFuel(points, query, signal, layer !== 'fuel', layer === 'signals' ? 8_000 : undefined) : undefined;
  const response = regional ?? await overpassQuery(query, signal, 20_000, 3_000, { background });
  const items = response.elements ?? [];
  segmentCache.set(key, { expiresAt: Date.now() + 30 * 60_000, items });
  if (segmentCache.size > 100) {
    const oldest = segmentCache.keys().next().value;
    if (oldest !== undefined) segmentCache.delete(oldest);
  }
  return items;
}

/**
 * Rotayı parçalara bölüp her parçanın çevresini sorgular (2 paralel). Başarısız parça ikiye bölünüp bir kez daha
 * denenir (daha küçük alan, sunucu süresine sığar). `background`: kullanıcının beklemediği katmanlar (manzara);
 * yol üstü hizmetler kullanıcı beklediği için önceliklidir.
 */
export async function walkCorridor(route: GeoPoint[], layer: CorridorLayer, signal: AbortSignal | undefined,
  onSegment: (elements: OverpassElement[], sample: RouteSample) => void, options: { background?: boolean; fromAlong?: number } = {}) {
  const background = options.background ?? layer === 'scenic';
  const fine = corridorSamples.get(route) ?? sampleRoute(route, 1300);
  corridorSamples.set(route, fine);
  if (fine.points.length < 2 || !fine.total) return 0;
  const segments: GeoPoint[][] = [];
  const segmentLength = layer === 'scenic' ? 34_000 : layer === 'signals' ? 12_000 : layer === 'services' || layer === 'food' ? 20_000 : 26_000;
  const firstLength = layer === 'scenic' ? 22_000 : layer === 'signals' ? 4_000 : 8_000;
  const slice = (from: number, to: number) => {
    const inner = fine.points.filter((_, index) => fine.along[index] > from && fine.along[index] < to);
    const stride = Math.max(1, Math.ceil(inner.length / 36));
    segments.push([pointAt(fine, from), ...inner.filter((_, index) => index % stride === 0), pointAt(fine, to)]);
  };
  // Önce bulunduğun yerden ileriye (ilk parça kısa: ilk sonuçlar birkaç saniyede gelir), geride kalan yol en sona.
  // Eskiden hep rotanın başından taranıyordu: yolun ortasındayken önündeki yerler en son geliyordu.
  const start = Math.max(0, Math.min(fine.total, (options.fromAlong ?? 0) - 300));
  for (let from = start; from < fine.total; ) {
    const to = Math.min(fine.total, from + (from === start ? firstLength : segmentLength));
    slice(from, to);
    from = to;
  }
  for (let to = start; to > 0; ) {
    const from = Math.max(0, to - segmentLength);
    slice(from, to);
    to = from;
  }

  let next = 0;
  let successes = 0;
  const worker = async () => {
    while (next < segments.length && !signal?.aborted) {
      const segment = segments[next++];
      try {
        const elements = await fetchSegment(segment, layer, signal, background);
        if (signal?.aborted) return;
        successes += 1;
        onSegment(elements, fine);
      } catch {
        if (signal?.aborted) return;
        // Parçayı ikiye böl ve yeniden dene.
        if (segment.length >= 4) {
          const middle = Math.floor(segment.length / 2);
          for (const half of [segment.slice(0, middle + 1), segment.slice(middle)]) {
            try {
              const elements = await fetchSegment(half, layer, signal, background);
              if (signal?.aborted) return;
              successes += 1;
              onSegment(elements, fine);
            } catch {
              if (signal?.aborted) return;
            }
          }
        }
      }
    }
  };
  await Promise.all([worker(), worker()]);
  if (signal?.aborted) throw new Error('İstek iptal edildi.');
  if (!successes) throw new Error('Rota çevresi yüklenemedi.');
  /** Yüklenemeyen parça sayısı (0: rota boyunca tamam). */
  return segments.length - Math.min(segments.length, successes);
}

/** Rota boyunca manzara ve tarih noktaları. */
export async function getScenicAlongRoute(route: GeoPoint[], signal?: AbortSignal, onPartial?: (places: Place[]) => void): Promise<Place[]> {
  if (route.length < 2) return [];
  const byId = new Map<string, Place>();
  await walkCorridor(route, 'scenic', signal, (elements, sample) => {
    for (const element of elements) {
      const tags = element.tags ?? {};
      const latitude = element.lat ?? element.center?.lat;
      const longitude = element.lon ?? element.center?.lon;
      if (typeof latitude !== 'number' || typeof longitude !== 'number' || projectOnRoute({ latitude, longitude }, sample, 1_700).offset > 1_700) continue;
      const named = tags.name || tags['name:tr'] ? element : { ...element, tags: { ...tags, name: 'Yol kenarı seyir noktası' } };
      const place = makePlace(named, 'Rota üstü');
      if (place) byId.set(place.id, { ...place, district: tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || 'Rota üstü' });
    }
    onPartial?.(Array.from(byId.values()));
  });
  return Array.from(byId.values());
}
