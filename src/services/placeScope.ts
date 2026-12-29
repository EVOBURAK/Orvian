import { distanceMeters } from './mapGeometry';
import { catalogTwins, curatedPlaceIds, getPlaceCoordinates, type Place } from '../data/places';
import { provincePlateAt, provincePlatesOf } from '../data/provinceLocation';
import { findProvince, provinces } from '../data/provinces';
import { lowerTr } from '../data/turkishCase';
import { isPaperCity } from './coordinateRefine';
import type { GeoPoint } from './geocoding';

export type PlaceTheme = 'Karışık' | 'Tarih' | 'Doğa' | 'Müze' | 'Manzara';
export type PlanOrigin = { point: GeoPoint; name: string; current?: boolean };
export type BrowseLens = 'Tümü' | 'Tarih' | 'Doğa' | 'Müze' | 'Manzara' | 'Az bilinen' | 'Kaydedilen';
export function placeMatches(place: Place, theme: PlaceTheme) {
  switch (theme) {
    case 'Müze': return /müze/.test(lowerTr((place.typeLabel ?? '') + ' ' + place.name));
    case 'Tarih': return place.category === 'Tarih' || place.category === 'Mimari miras';
    case 'Doğa': return place.category === 'Doğa' || place.category === 'Yürüyüş';
    case 'Manzara': return place.category === 'Manzara';
    default: return true;
  }
}

export function lensFor(intent: string): BrowseLens {
  switch (intent) {
    case 'history': return 'Tarih';
    case 'nature': return 'Doğa';
    case 'views': return 'Manzara';
    case 'museums': return 'Müze';
    case 'hidden': return 'Az bilinen';
    case 'saved': return 'Kaydedilen';
    default: return 'Tümü';
  }
}

export function provinceFor(point: GeoPoint) {
  const plate = provincePlateAt(point);
  return provinces.find(p => p.plate === plate);
}

// Sınırdaki ilçelerde en yakın il merkezi komşu ilde olabilir. Tüm adayları tek çekirdek çağrısında süz.
export function inProvince(pool: Place[], plate?: number) {
  if (!plate) return pool;
  const points: GeoPoint[] = [], valid: Place[] = [];
  for (const place of pool) {
    const point = getPlaceCoordinates(place);
    if (!point) continue;
    points.push(point);
    valid.push(place);
  }
  const plates = provincePlatesOf(points);
  return valid.filter((place, i) => plates[i] === plate || (!plates[i] && findProvince(place.region)?.plate === plate));
}

export function resolvePlanOrigin({ selected, focus, current, fallback }: {
  selected?: PlanOrigin; focus?: { plate: number; center: GeoPoint; name: string };
  current?: GeoPoint; fallback: PlanOrigin;
}): PlanOrigin {
  if (selected) return selected;
  if (focus && (!current || provincePlateAt(current) !== focus.plate)) return {point: focus.center, name: focus.name};
  if (current) return {point: current, current: true, name: 'Konumum'};
  return fallback;
}

const markedPlace = (place: Place, saved: ReadonlySet<string>, visited: ReadonlySet<string>) => saved.has(place.id) || visited.has(place.id);
const recognised = (place: Place) => curatedPlaceIds.has(place.id) || Boolean(place.details?.unesco) || (place.details?.sitelinks ?? 0) >= 5;
const twinIds: ReadonlySet<string> = new Set(catalogTwins.values());
const twinKey = (place: Place) => catalogTwins.get(place.id) ?? (twinIds.has(place.id) ? place.id : lowerTr(place.name.trim()));
/** Elle seçilmiş yerlerin ve bazı UNESCO kayıtlarının noktası yaklaşıktır (Efes'in UNESCO kaydı 2,2 km yanda). */
const roughPoint = (place: Place) => curatedPlaceIds.has(place.id) || Boolean(place.details?.unesco);

/**
 * Aynı yerin iki kaydını (seçki + gömülü veri, UNESCO kaydı + antik kent) tek satıra indirir: "Göbeklitepe" ve "Efes"
 * listede arka arkaya iki kez çıkıyordu. Kalan satır en bilinen kayıttır; seçkinin tanıtım yazısı ve UNESCO bilgisi ona
 * geçer. Sıradan adaşlar ("Ulu Cami", "Atatürk Anıtı") birleşmez; kaydedilmiş ya da gezilmiş kayıt hiç gizlenmez.
 */
function mergeTwins<T extends { place: Place }>(rows: T[], saved: ReadonlySet<string>, visited: ReadonlySet<string>): T[] {
  const groups = new Map<string, number[]>();
  rows.forEach(({ place }, index) => {
    const key = twinKey(place);
    const group = groups.get(key);
    if (group) group.push(index); else groups.set(key, [index]);
  });
  const hidden = new Set<number>();
  const replaced = new Map<number, T>();
  for (const group of groups.values()) {
    if (group.length < 2 || !group.some((index) => recognised(rows[index].place))) continue;
    const links = (index: number) => rows[index].place.details?.sitelinks ?? 0;
    const marked = (index: number) => markedPlace(rows[index].place, saved, visited);
    const order = [...group].sort((a, b) => Number(marked(b)) - Number(marked(a)) || links(b) - links(a));
    for (const [position, index] of order.entries()) {
      if (position === 0 || marked(index)) continue;
      const { place } = rows[index];
      const point = getPlaceCoordinates(place);
      const leader = order.slice(0, position).find((other) => {
        const kept = rows[other].place;
        const place2 = !hidden.has(other) && getPlaceCoordinates(kept);
        return place2 && point && (recognised(kept) || recognised(place))
          && distanceMeters(point, place2) <= (roughPoint(kept) || roughPoint(place) ? 3_000 : 400);
      });
      if (leader === undefined) continue;
      hidden.add(index);
      const kept = (replaced.get(leader) ?? rows[leader]).place;
      const written = curatedPlaceIds.has(place.id);
      const unesco = Boolean(place.details?.unesco) && !kept.details?.unesco;
      if (written || unesco) replaced.set(leader, { ...rows[leader], place: {
        ...kept,
        ...(written ? { name: place.name, description: place.description, duration: place.duration } : null),
        ...(unesco ? { details: { ...kept.details, unesco: true } } : null),
      } });
    }
  }
  return hidden.size ? rows.flatMap((row, index) => hidden.has(index) ? [] : [replaced.get(index) ?? row]) : rows;
}

// The local GeoNames starter list and live OSM data can describe the same attraction.
// Only collapse exact names within a short walk. Keep user history attached to its original ID.
export function distinctPlaces<T extends { place: Place }>(
  source: T[], saved: ReadonlySet<string>, visited: ReadonlySet<string>,
): T[] {
  const rows = mergeTwins(source, saved, visited);
  const starters = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.place.id.startsWith('gn-')) continue;
    const name = lowerTr(row.place.name.trim());
    const group = starters.get(name);
    if (group) group.push(row);
    else starters.set(name, [row]);
  }
  if (!starters.size) return rows;
  const hidden = new Set<T>();
  const marked = (row: T) => markedPlace(row.place, saved, visited);
  for (const row of rows) {
    if (!row.place.id.startsWith('osm-')) continue;
    const candidates = starters.get(lowerTr(row.place.name.trim()));
    if (!candidates) continue;
    const point = getPlaceCoordinates(row.place);
    if (!point) continue;
    for (const other of candidates) {
      const nearby = getPlaceCoordinates(other.place);
      if (!nearby || distanceMeters(point, nearby) > 120) continue;
      if (!marked(other)) hidden.add(other);
      else if (!marked(row)) hidden.add(row);
    }
  }
  return hidden.size ? rows.filter(row => !hidden.has(row)) : rows;
}

/**
 * Bilinirlik (28 Aralık 2026). Şehir listeden seçilince "merkeze en yakın" sıralama anlamsızdı: İstanbul'da ilk sırada
 * merkeze en yakın mescit ve sur burcu çıkıyordu. Ölçü Vikipedi'deki dil sayısıdır (log ölçekli: 141 ile 87 dil arasındaki
 * fark, 2 ile 20 arasındakinden küçüktür); elle seçilmiş yerler, UNESCO ve tescil ayrıca öne alır.
 */
export function placeFame(place: Place) {
  const details = place.details;
  const links = 10 * Math.log2(1 + Math.max(0, details?.sitelinks ?? 0)) * (isPaperCity(place) ? .4 : 1);
  const known = curatedPlaceIds.has(place.id) ? Math.max(48, links) : place.lesserKnown ? links * .6 : links;
  return known + (details?.unesco ? 15 : 0) + (details?.heritageRef ? 3 : 0)
    + 2 * (Number.parseInt(details?.popularity ?? '', 10) || 0) + (place.imageUrl || place.photoUri ? 3 : 0);
}

/** En bilinenden başlayarak; eşitlikte yakın olan önce. */
export function famousFirst<T extends { place: Place; distance: number }>(rows: readonly T[]): T[] {
  return rows.map(row => ({row, fame: placeFame(row.place)}))
    .sort((a, b) => b.fame - a.fame || a.row.distance - b.row.distance).map(({row}) => row);
}

/** Seçilen yerin çevresi: 15 km içindeki en yakın yerler. */
export function placesNear(selected: Place, candidates: readonly Place[], limit = 8): Place[] {
  const center = getPlaceCoordinates(selected);
  if (!center) return [];
  return candidates.flatMap((place) => {
    if (place.id === selected.id) return [];
    const point = getPlaceCoordinates(place);
    if (!point || Math.abs(point.latitude - center.latitude) > .136) return [];
    const distance = distanceMeters(center, point);
    return distance < 15_000 ? [{ place, distance }] : [];
  }).sort((a, b) => a.distance - b.distance).slice(0, limit).map(({ place }) => place);
}
