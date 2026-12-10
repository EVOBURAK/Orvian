import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { projectOnRoute as project, sampleRoute, walkCorridor } from './corridor';
import type { RouteSample } from './corridor';
import type { OverpassElement } from './osmPlaces';

/**
 * Rota üstü hizmetler: akaryakıt istasyonları, lezzet durakları, mola yerleri ve şarj noktaları.
 * OpenStreetMap'ten seçilen hizmet türü için rota boyunca küçük parçalar halinde yüklenir.
 */
export type ServiceKind = 'fuel' | 'food' | 'rest' | 'ev';
export type RoadService = {
  id: string;
  kind: ServiceKind;
  name: string;
  brand?: string;
  point: GeoPoint;
  /** Rotanın başından itibaren kaç metre sonra. */
  alongMeters: number;
  /** Rota çizgisine kuş uçuşu uzaklık. */
  offsetMeters: number;
  /** Gidiş yönüne göre: 1 sağda, -1 solda, 0 yolun üstünde. Araçla yalnız sağdakiler (ve üstündekiler) gösterilir. */
  side?: number;
  cuisine?: string;
  /** Yöresel / ev yemeği / kebap gibi “lezzet” işaretleri. */
  local?: boolean;
  openingHours?: string;
  fuels?: string[];
  phone?: string;
};

export const serviceMeta: Record<ServiceKind, { label: string; short: string; icon: 'car' | 'restaurant' | 'cafe' | 'flash'; color: string }> = {
  fuel: { label: 'Akaryakıt', short: 'Yakıt', icon: 'car', color: '#C2410C' },
  food: { label: 'Lezzet durakları', short: 'Lezzet', icon: 'restaurant', color: '#B4475A' },
  rest: { label: 'Mola yerleri', short: 'Mola', icon: 'cafe', color: '#6B5B3E' },
  ev: { label: 'Şarj noktaları', short: 'Şarj', icon: 'flash', color: '#2563EB' },
};

/** Türkiye'de yaygın akaryakıt markaları: OSM'deki farklı yazımları tek ada indirir. */
const brandNames: Array<[RegExp, string]> = [
  [/petrol\s*ofisi|^po$/i, 'Petrol Ofisi'], [/opet/i, 'Opet'], [/shell/i, 'Shell'], [/\bbp\b|british petroleum/i, 'BP'],
  [/\btotal/i, 'TotalEnergies'], [/aytemiz/i, 'Aytemiz'], [/lukoil/i, 'Lukoil'], [/türkiye petrolleri|\btp\b/i, 'Türkiye Petrolleri'],
  [/\bgo\b|gopet/i, 'GO'], [/\bmoil\b/i, 'Moil'], [/kadoil/i, 'Kadoil'], [/sunpet/i, 'Sunpet'], [/alpet/i, 'Alpet'], [/socar/i, 'SOCAR'],
  [/tesla/i, 'Tesla'], [/\bzes\b/i, 'ZES'], [/eşarj|esarj/i, 'Eşarj'], [/trugo/i, 'Trugo'], [/voltrun/i, 'Voltrun'],
];
export const fuelBrands = ['Petrol Ofisi', 'Opet', 'Shell', 'BP', 'TotalEnergies', 'Aytemiz', 'Türkiye Petrolleri', 'Lukoil'];

/** Ad ya da marka metninden bilinen markayı çıkarır ("Opet Akaryakıt" → "Opet"). */
export function normalizeBrand(raw: string | undefined) {
  if (!raw) return undefined;
  for (const [pattern, name] of brandNames) if (pattern.test(raw)) return name;
  return undefined;
}

function brandOf(tags: Record<string, string>) {
  const raw = tags.brand || tags.operator || tags.name || '';
  for (const [pattern, name] of brandNames) if (pattern.test(raw)) return name;
  return tags.brand || undefined;
}

const localCuisine = /turkish|regional|kebab|kebap|pide|lahmacun|köfte|kofte|kokoreç|kokorec|döner|doner|çorba|soup|börek|borek|gözleme|gozleme|manti|mantı|balık|fish|seafood|meze|ev yemekleri|home|lokanta|ocakbaşı/i;

/** Otoyol/devlet yolu tesisleri OSM'de çoğu zaman yalnızca adıyla belli olur ("… Dinlenme Tesisleri"). */
const restName = /dinlenme|mola\s*(yeri|tesis)|tesisleri|\btesisi\b|service area|rest area/i;

function classify(tags: Record<string, string>, wanted?: ServiceKind): ServiceKind | undefined {
  // Mola sekmesi istendiğinde akaryakıt/lokanta olarak işaretli büyük tesisler de mola yeri sayılır.
  if (wanted === 'rest' && (tags.highway === 'services' || tags.highway === 'rest_area' || restName.test(tags.name ?? ''))) return 'rest';
  if (tags.amenity === 'fuel') return 'fuel';
  if (tags.amenity === 'charging_station') return 'ev';
  if (tags.highway === 'services' || tags.highway === 'rest_area') return 'rest';
  if (tags.amenity === 'restaurant' || tags.amenity === 'fast_food' || tags.amenity === 'cafe') return 'food';
  return undefined;
}

function fuelsOf(tags: Record<string, string>) {
  const out: string[] = [];
  if (tags['fuel:diesel'] === 'yes') out.push('Dizel');
  if (tags['fuel:octane_95'] === 'yes' || tags['fuel:octane_97'] === 'yes') out.push('Benzin');
  if (tags['fuel:lpg'] === 'yes') out.push('LPG');
  if (tags['fuel:cng'] === 'yes') out.push('CNG');
  return out.length ? out : undefined;
}

const maxOffset: Record<ServiceKind, number> = { fuel: 650, ev: 4_500, rest: 1100, food: 1300 };

/** Bir OSM kaydının hangi hizmet türlerine girdiği (büyük tesis hem akaryakıt hem mola olabilir). */
function kindsOf(tags: Record<string, string>): ServiceKind[] {
  const kinds: ServiceKind[] = [];
  if (tags.amenity === 'fuel') kinds.push('fuel');
  if (tags.amenity === 'charging_station') kinds.push('ev');
  if (tags.highway === 'services' || tags.highway === 'rest_area' || ((tags.amenity === 'fuel' || tags.amenity === 'restaurant') && restName.test(tags.name ?? ''))) kinds.push('rest');
  if ((tags.amenity === 'restaurant' || tags.amenity === 'fast_food' || tags.amenity === 'cafe') && tags.name) kinds.push('food');
  return kinds;
}

function toService(element: OverpassElement, fine: RouteSample, wanted?: ServiceKind, exact = false): RoadService | undefined {
  const tags = element.tags ?? {};
  const kind = exact ? wanted : classify(tags, wanted);
  const latitude = element.lat ?? element.center?.lat;
  const longitude = element.lon ?? element.center?.lon;
  if (!kind || typeof latitude !== 'number' || typeof longitude !== 'number') return undefined;
  const point = { latitude, longitude };
  const { along, offset, side } = project(point, fine, maxOffset[kind]);
  // Köşe örnekleri yüzünden koridor dışına taşanları ele.
  if (offset > maxOffset[kind]) return undefined;
  const brand = kind === 'fuel' || kind === 'ev' ? brandOf(tags) : undefined;
  const cuisine = tags.cuisine?.replace(/_/g, ' ').replace(/;/g, ', ');
  const name = tags['name:tr'] || tags.name || brand || serviceMeta[kind].label.replace(/ları$|leri$/, '');
  return {
    id: 'svc-' + (kind === 'fuel' ? '' : kind + '-') + element.type + '-' + element.id,
    kind,
    name,
    brand: brand && brand !== name ? brand : undefined,
    point,
    alongMeters: Math.round(along),
    offsetMeters: Math.round(offset),
    side,
    cuisine,
    local: kind === 'food' && (localCuisine.test(tags.cuisine ?? '') || localCuisine.test(tags.name ?? '')),
    openingHours: tags.opening_hours,
    fuels: kind === 'fuel' ? fuelsOf(tags) : undefined,
    phone: tags.phone || tags['contact:phone'],
  };
}

/** Sıralar ve aynı tesisteki yinelenen kayıtları (ör. hem nokta hem alan) atar. */
function tidy(items: RoadService[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const sorted = Array.from(byId.values()).sort((a, b) => a.alongMeters - b.alongMeters);
  return sorted.filter((item, index) => !sorted.slice(Math.max(0, index - 6), index)
    .some((other) => other.kind === item.kind && other.name === item.name && distanceMeters(other.point, item.point) < 150));
}

/**
 * Dört hizmet türünü (akaryakıt, lezzet, mola, şarj) birlikte, parça başına tek sorguyla getirir.
 * `fromAlong`: rotada bulunduğun yer (m). Tarama oradan ileriye başlar; ilk parça kısadır, ilk sonuçlar hemen gelir.
 * Her parça gelince `onPartial` ile o ana kadarki liste verilir; yalnızca hiçbir parça gelmezse hata fırlatılır.
 */
export async function getRoadServices(route: GeoPoint[], signal?: AbortSignal, onPartial?: (items: RoadService[]) => void, fromAlong = 0): Promise<{ items: RoadService[]; missing: number }> {
  if (route.length < 2) return { items: [], missing: 0 };
  let collected: RoadService[] = [];
  const missing = await walkCorridor(route, 'services', signal, (elements, sample) => {
    const found = elements.flatMap((element) => kindsOf(element.tags ?? {})
      .flatMap((kind) => { const item = toService(element, sample, kind, true); return item ? [item] : []; }));
    collected = tidy([...collected, ...found]);
    onPartial?.(collected);
  }, { fromAlong });
  return { items: collected, missing };
}

/**
 * Araçla gidişte yolun SOL tarafındaki tesisler elenir (kullanıcı isteği: "biz sağdan gidiyoruz, soldaki bizi
 * ilgilendirmiyor"). Bölünmüş yolda karşı şeride geçilemez; tek şeritli yolda da sola dönüş zahmetli. Şarj
 * noktaları kasaba içinde olabildiği için 1 km'den uzaktaki şarjlar tarafından bağımsız kalır.
 */
export function onDrivingSide(item: RoadService) {
  if (item.side === undefined || item.side >= 0) return true;
  return item.kind === 'ev' && item.offsetMeters > 1000;
}

/**
 * Yeniden rota hesaplanınca eldeki hizmetleri yeni rotaya göre konumlar: "kaç km sonra" yeni rotadan ölçülür,
 * yeni rotadan uzak kalanlar atılır. Böylece yeni sorgu gelene kadar liste boş kalmaz.
 */
export function reprojectServices(items: RoadService[], route: GeoPoint[]) {
  if (!items.length || route.length < 2) return [];
  const fine = sampleRoute(route, 900);
  return tidy(items.flatMap((item) => {
    const { along, offset, side } = project(item.point, fine, maxOffset[item.kind]);
    return offset > maxOffset[item.kind] ? [] : [{ ...item, alongMeters: Math.round(along), offsetMeters: Math.round(offset), side }];
  }));
}

export function mergeServices(base: RoadService[], fresh: RoadService[]) {
  return tidy([...base, ...fresh]);
}

/** Lezzet duraklarını öne çıkarır: yöresel olanlar ve yemek yerleri kafelerden önce gelir; yolculuğu ~her 30 km'de bir noktaya yayar. */
export function pickHighlights(items: RoadService[], kind: ServiceKind, limit = 30) {
  const list = items.filter((item) => item.kind === kind);
  if (kind !== 'food') return list.slice(0, limit);
  const score = (item: RoadService) => (item.local ? 0 : 1) + (item.offsetMeters > 600 ? 0.5 : 0);
  const buckets = new Map<number, RoadService[]>();
  for (const item of list) {
    const bucket = Math.floor(item.alongMeters / 30_000);
    buckets.set(bucket, [...(buckets.get(bucket) ?? []), item]);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0])
    .flatMap(([, bucket]) => bucket.sort((a, b) => score(a) - score(b)).slice(0, 3))
    .slice(0, limit);
}

const rank = (item: RoadService) => (item.local ? 0 : 0.6) + item.offsetMeters / 1000;

/**
 * Listeyi rota boyunca eşit aralıklara yayar: her aralıktan yola en yakın (lezzette yöresel) olanı seçer.
 * Eskiden rotanın başındaki ilk N nokta gösteriliyordu; uzun rotada sonrası hiç görünmüyordu.
 */
export function spreadAlong(items: RoadService[], limit: number) {
  const sorted = [...items].sort((a, b) => a.alongMeters - b.alongMeters);
  if (sorted.length <= limit) return sorted;
  const start = sorted[0].alongMeters;
  const span = Math.max(1, sorted[sorted.length - 1].alongMeters - start);
  const buckets = new Map<number, RoadService>();
  for (const item of sorted) {
    const bucket = Math.min(limit - 1, Math.floor(((item.alongMeters - start) / span) * limit));
    const best = buckets.get(bucket);
    if (!best || rank(item) < rank(best)) buckets.set(bucket, item);
  }
  return [...buckets.values()].sort((a, b) => a.alongMeters - b.alongMeters);
}

export type ServiceViewport = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

/**
 * Haritada gösterilecek hizmetler: ekrandaki (ve hemen çevresindeki) noktaların hepsi (en çok `near`),
 * artı rotanın tamamına yayılmış bir özet (uzaklaşınca bütün rota boyunca işaret görünür).
 */
export function servicesForMap(items: RoadService[], viewport: ServiceViewport, near = 40, overview = 24) {
  const padLat = viewport.latitudeDelta * 0.6;
  const padLon = viewport.longitudeDelta * 0.6;
  const inView = items.filter((item) => Math.abs(item.point.latitude - viewport.latitude) <= padLat
    && Math.abs(((item.point.longitude - viewport.longitude + 540) % 360) - 180) <= padLon);
  const close = spreadAlong(inView, near);
  const ids = new Set(close.map((item) => item.id));
  return [...close, ...spreadAlong(items, overview).filter((item) => !ids.has(item.id))];
}

/** Konuma göre "sıradaki" hizmet: gidilen mesafeden sonra gelen ilk N. */
export function upcoming(items: RoadService[], kind: ServiceKind, travelledMeters: number, count = 3) {
  const ahead: RoadService[] = [];
  for (const item of items) {
    if (item.kind !== kind || item.alongMeters <= travelledMeters + 35) continue;
    ahead.push(item);
    if (ahead.length >= count) break;
  }
  return ahead;
}
