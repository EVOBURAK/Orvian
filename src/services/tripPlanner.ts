import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import { insideProvince, provincePlateAt } from '../data/provinceLocation';
import { findProvince, provinces } from '../data/provinces';
import { popularityOf } from '../data/popularity';
import { catalogPlace, catalogTop, offlinePlacesIn } from '../data/turkeyPlaces';
import { isModernCity, isPaperCity, isPlainName, locationStatus } from './coordinateRefine';
import { planDay, planStopNameKey, refinePlanWithRoads } from './dayPlanner';
import type { DayPlan, PlanInterest, PlanMode } from './dayPlanner';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { placeFame } from './placeScope';

/*
 * GEZİNİN GÜNLERİNİ PLANLAMA (30 Aralık 2026)
 * Her gün bir bölgeye ayrılır. Eskiden bütün günler şehir merkezinin 35 km çevresinden seçiliyordu: bir haftalık Muğla
 * gezisinde Bodrum, Fethiye ve Dalyan hiç çıkmıyor, son günlere artık yerler kalıyordu. Şimdi her gün için merkez ve ilin
 * en bilinen, henüz gidilmeyen yerlerinin çevresi denenir; en dolu gün (yolu da hesaba katılarak) seçilir.
 */
export type TripPace = 'Sakin' | 'Dengeli' | 'Dolu';
export const tripPaces: Record<TripPace, { hours: number; stops: number }> = {
  Sakin: { hours: 5, stops: 4 }, Dengeli: { hours: 7, stops: 6 }, Dolu: { hours: 10, stops: 8 },
};
/** Beş iyi durak, yanına eklenmiş üç küçük camiden değerlidir. Dolu tempoda eşik gevşer. */
const fillAbove: Record<TripPace, number> = { Sakin: 0.4, Dengeli: 0.4, Dolu: 0.25 };
export type DraftDay = { origin: GeoPoint; plan: DayPlan };
export type DraftInput = {
  destination: string; point?: GeoPoint;
  /** Doldurulacak günlerin sırası. */
  targets: readonly number[];
  /** Gezide zaten olan ya da istenmeyen yerler. */
  taken?: readonly Place[];
  /** Kullanıcının kendi yerleri ve katalogda olanlar. */
  extra?: Iterable<Place>;
  visited?: Set<string>;
  interest?: PlanInterest; pace?: TripPace; mode?: PlanMode;
};

/** Gezinin ili: seçilen yerin konumundan, yoksa adından ("İzmir", "İzmir, Türkiye"). */
export function destinationProvince(destination: string, point?: GeoPoint) {
  const plate = point ? provincePlateAt(point) : undefined;
  if (plate) return provinces.find((item) => item.plate === plate);
  return destination.split(',').map(findProvince).find(Boolean);
}

/** Haritada adı gelişigüzel yazılmış seyir noktaları ve işletme plajları ("Balcony", "Mandalin Bodrum"): hazır plana girmez. */
const isAnonymousSpot = (place: Place) => place.id.startsWith('osm-') && !(place.details?.sitelinks) && /^(Seyir noktası|Plaj)$/.test(place.typeLabel ?? '');

const pause = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });

export async function draftTripDays(input: DraftInput, signal: AbortSignal): Promise<Map<number, DraftDay>> {
  const { destination, targets, interest = 'Karışık', pace = 'Dengeli', mode = 'Araç', visited } = input;
  const { hours, stops } = tripPaces[pace];
  // "Karadeniz", "Ege": bölgenin bütün illeri; günler batıdan doğuya dizilir.
  const wide = provinces.filter((item) => item.region === destination);
  const city = wide.length ? undefined : destinationProvince(destination, input.point);
  const origin = input.point ?? city?.point;
  const days = new Map<number, DraftDay>();
  if (!origin || !targets.length) return days;

  const eligible = new Map<string, Place>();
  if (!wide.length) for (const place of offlinePlacesIn({ ...origin, latitudeDelta: 0.9, longitudeDelta: 1.15 }, destination, 3000)) {
    if (!city || place.region === city.name) eligible.set(place.id, place);
  }
  await pause();
  if (signal.aborted) return days;
  const plates = wide.length ? wide.map((item) => item.plate) : city ? [city.plate] : [];
  if (plates.length) for (const index of catalogTop({ plates, minLinks: 2 }, wide.length ? 700 : 350)) {
    const place = catalogPlace(index);
    if (place && !eligible.has(place.id)) eligible.set(place.id, place);
  }
  for (const place of input.extra ?? []) {
    const at = getPlaceCoordinates(place);
    if (wide.length ? !at || !plates.includes(provincePlateAt(at) ?? 0) : city && !(at && insideProvince(at, city.plate)) && !eligible.has(place.id)) continue;
    eligible.set(place.id, place);
  }
  const used = new Set<string>();
  const usedNames = new Set<string>();
  const usedPoints: GeoPoint[] = [];
  // Gezilen büyük ören yerinin içindekiler (Efes'teki Celsus Kütüphanesi) başka güne ayrıca yazılmaz.
  const walkedSites: GeoPoint[] = [];
  const take = (place: Place) => {
    used.add(place.id);
    usedNames.add(planStopNameKey(place.name));
    const at = getPlaceCoordinates(place);
    if (at) usedPoints.push(at);
  };
  input.taken?.forEach(take);
  const pool = [...eligible.values()].filter((place) => interest === 'Manzara' || !isAnonymousSpot(place)).map((place) => ({ place, key: planStopNameKey(place.name) }));
  // Günün kurulabileceği yerler: en bilinenler (şehrin kendisi olan "antik kent" kayıtları sayılmaz).
  const famous = pool.filter(({ place }) => popularityOf(place) >= 30 && !isPaperCity(place) && !isPlainName(place))
    .flatMap(({ place, key }) => {
      const at = getPlaceCoordinates(place);
      return at && !(place.typeLabel === 'Antik kent' && isModernCity(place.id, at)) ? [{ place, key, at, fame: placeFame(place) }] : [];
    }).sort((a, b) => b.fame - a.fame).slice(0, 160);
  const apart = mode === 'Yaya' ? 4_000 : 18_000;
  // İlin adıyla gidilen gezide uzak ilçeler de gezilir; "Bodrum" gibi bir yer seçildiyse çevresinde kalınır.
  const reach = wide.length ? 5_000 : city && findProvince(destination)?.plate === city.plate ? 300 : 70;

  for (const day of targets) {
    if (signal.aborted) return days;
    const anchors: GeoPoint[] = wide.length ? [] : [origin];
    for (const { place, key, at } of famous) {
      if (anchors.length >= (targets.length > 1 || wide.length ? 5 : 1)) break;
      if (used.has(place.id) || usedNames.has(key) || (reach === 70 && distanceMeters(origin, at) > 70_000) || anchors.some((other) => distanceMeters(other, at) < apart)) continue;
      anchors.push(at);
    }
    const free = pool.filter(({ place, key }) => {
      if (used.has(place.id) || usedNames.has(key)) return false;
      const at = walkedSites.length ? getPlaceCoordinates(place) : undefined;
      return !at || !walkedSites.some((site) => distanceMeters(site, at) < 900);
    }).map(({ place }) => place);
    let best: (DraftDay & { value: number }) | undefined;
    for (const anchor of anchors) {
      const km = distanceMeters(origin, anchor) / 1000;
      // Gidiş dönüş yolu günden düşer (dağ yolu dahil ~65 km/sa); uzakta geceleneceği için gün yarımdan kısa sayılmaz.
      const left = wide.length || km < 15 ? hours : Math.max(Math.min(hours, 4.5), hours - (2 * km * 1.3) / 65);
      const plan = planDay(anchor, free, { hours: left, mode, interest, visited, maxStops: stops, fillAbove: fillAbove[pace], excludedPoints: usedPoints,
        strictInterest: interest !== 'Karışık', approximate: (place) => locationStatus(place) === 'approximate' });
      if (!plan.stops.length) continue;
      // Dördüncü kuvveti alınır: Efes'li bir gün, şehir içindeki altı küçük camili günden değerlidir.
      const value = plan.stops.reduce((sum, { place }) => sum + (6 + placeFame(place)) ** 4, 0) * Math.max(0.35, 1 - km / reach);
      if (!best || value > best.value) best = { origin: anchor, plan, value };
      await pause();
      if (signal.aborted) return days;
    }
    if (!best) break;
    best.plan.stops.forEach(({ place, point, visitMin }) => {
      take(place);
      if (visitMin >= 150 && /^(Antik kent|Ören yeri)$/.test(place.typeLabel ?? '')) walkedSites.push(point);
    });
    days.set(day, { origin: best.origin, plan: best.plan });
  }
  // Günler yol sırasına girer: bölge gezisi batıdan başlar, şehir gezisi merkezden; sonraki gün hep en yakın bölge.
  const left = [...days.values()];
  const ordered: DraftDay[] = [];
  let here = wide.length ? undefined : origin;
  if (wide.length) left.sort((a, b) => a.origin.longitude - b.origin.longitude);
  while (left.length) {
    const from = here;
    const next = !from || wide.length ? 0 : left.reduce((near, item, index) => distanceMeters(from, item.origin) < distanceMeters(from, left[near].origin) ? index : near, 0);
    here = left[next].origin;
    ordered.push(...left.splice(next, 1));
  }
  return new Map([...days.keys()].map((day, index) => [day, ordered[index]]));
}

/** Günlerin durak sırasını gerçek yol süresiyle düzeltir; ağ yoksa taslak olduğu gibi kalır. */
export async function refineDraft(days: ReadonlyMap<number, DraftDay>, mode: PlanMode, signal: AbortSignal, onDay: (day: number, plan: DayPlan) => void) {
  for (const [day, draft] of days) {
    if (signal.aborted) return;
    if (draft.plan.stops.length < 2) continue;
    const better = await refinePlanWithRoads(draft.origin, draft.plan, { mode, hours: 24 }, signal).catch(() => undefined);
    if (signal.aborted) return;
    // Yoldan ulaşılamayan durak taslakta kalsın diye yalnız eksiksiz sonuç alınır.
    if (better?.roads && better.stops.length === draft.plan.stops.length) onDay(day, better);
  }
}
