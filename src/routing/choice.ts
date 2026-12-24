import { distanceMeters, projectOnSegment } from './geo';
import type { GeoPoint } from './geo';
import { applyMeasure, roadProfile, traceRoads, turnPenalty, withRoads } from './roads';
import type { RoadProfile } from './roads';
import type { CalculatedRoute } from './types';

/*
 * ROTA SEÇİMİ (24 Aralık 2026): aynı yolculuk için iki motordan gelen rotalardan hangisi?
 *  1. Aynı yoldan giden kopyalar birleşir (25 m; eskiden 300 m içindeki ara sokak da "aynı güzergâh" sayılıyordu).
 *  2. Rotalar yalnız AYRILDIKLARI kesimde karşılaştırılır: ortak yol iki motorda farklı tahmin edilse de sonucu bozmaz.
 *  3. Fark belirgin değilse (ya da OSRM'in göremediği toprak yol olabilirse) o kesim gerçek yol kayıtlarıyla ölçülür.
 */

/** Bu kadar yakın giden iki çizgi aynı yoldadır (bölünmüş yolun iki şeridi dahil). */
const SAME_ROAD_M = 25;
const LEAD_WINDOW_M = 80;
/** Bundan kısa ayrılık (kavşak içi, kapı önü) sayılmaz. */
const MIN_SPLIT_M = 120;
/** Rotanın bittiği yerden hedefe kalan yürüyüş: 1,25 m/sn, kuş uçuşu × 1,3, 1,5 kat ağır. */
const WALK_S_PER_M = (1.3 / 1.25) * 1.5;

/**
 * B baştan (ya da sondan) kaç metre A ile aynı yoldan gidiyor? A üstündeki yer B'nin kat ettiği yolla birlikte ilerler;
 * rota kendi üstünden geçse de başka geçişe atlanmaz. Uzun rotanın ortasında 250 m'de bir bakmak yeter.
 */
function commonLead(a: GeoPoint[], metersA: Float64Array, b: GeoPoint[], metersB: Float64Array, fromEnd: boolean) {
  const countA = a.length;
  const countB = b.length;
  const totalA = metersA[countA - 1];
  const totalB = metersB[countB - 1];
  const pointA = (k: number) => a[fromEnd ? countA - 1 - k : k];
  const alongA = (k: number) => (fromEnd ? totalA - metersA[countA - 1 - k] : metersA[k]);
  const pointB = (k: number) => b[fromEnd ? countB - 1 - k : k];
  const alongB = (k: number) => (fromEnd ? totalB - metersB[countB - 1 - k] : metersB[k]);
  let segment = 0;
  let shift = 0;
  let common = 0;
  let checked = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < countB; index += 1) {
    const at = alongB(index);
    if (index < countB - 1 && at - checked < (at < 15_000 || at > totalB - 15_000 ? 40 : 250)) continue;
    checked = at;
    const target = at + shift;
    while (segment < countA - 2 && alongA(segment + 1) < target - LEAD_WINDOW_M) segment += 1;
    let best = Number.POSITIVE_INFINITY;
    let found = target;
    for (let k = segment; k < countA - 1 && alongA(k) <= target + LEAD_WINDOW_M; k += 1) {
      const projected = projectOnSegment(pointB(index), pointA(k), pointA(k + 1));
      if (projected.distance < best) { best = projected.distance; found = alongA(k) + (alongA(k + 1) - alongA(k)) * projected.t; }
    }
    if (best > SAME_ROAD_M) return common;
    shift = found - at;
    common = at;
  }
  return totalB;
}

/** İki rotanın ayrıldığı kesim (rota başından m): ortak baş `from`, birleşme `toA` / `toB`. Aynı yolsa null. */
export type RouteSplit = { from: number; toA: number; toB: number };

/** Çizginin noktalarına kadar biriken yol (m); yol ölçüsü yoksa (yaya, bisiklet) burada hesaplanıp saklanır. */
const lengths = new WeakMap<GeoPoint[], Float64Array>();
function metersOf(route: CalculatedRoute) {
  const known = roadProfile(route)?.meters ?? lengths.get(route.coordinates);
  if (known) return known;
  const meters = new Float64Array(route.coordinates.length);
  for (let index = 1; index < meters.length; index += 1) meters[index] = meters[index - 1] + distanceMeters(route.coordinates[index - 1], route.coordinates[index]);
  lengths.set(route.coordinates, meters);
  return meters;
}

export function splitRoutes(a: CalculatedRoute, b: CalculatedRoute): RouteSplit | null {
  if (a.coordinates.length < 2 || b.coordinates.length < 2) return null;
  const [metersA, metersB] = [metersOf(a), metersOf(b)];
  const totalA = metersA[metersA.length - 1];
  const totalB = metersB[metersB.length - 1];
  const lead = Math.min(commonLead(a.coordinates, metersA, b.coordinates, metersB, false), commonLead(b.coordinates, metersB, a.coordinates, metersA, false));
  if (lead >= Math.min(totalA, totalB) && Math.abs(totalA - totalB) < MIN_SPLIT_M) return null;
  const tail = Math.min(commonLead(a.coordinates, metersA, b.coordinates, metersB, true), commonLead(b.coordinates, metersB, a.coordinates, metersA, true));
  const from = Math.max(0, Math.min(lead, totalA - tail, totalB - tail));
  const split = { from, toA: Math.max(from, totalA - tail), toB: Math.max(from, totalB - tail) };
  return Math.max(split.toA, split.toB) - from < MIN_SPLIT_M ? null : split;
}

/** `next` baştan sona `current`'ın üstünden mi gidiyor? (Yeniden rotada sunucu "zaten doğru yoldasın" diyorsa true.) */
export function staysOn(current: CalculatedRoute, next: CalculatedRoute) {
  if (current.coordinates.length < 2 || next.coordinates.length < 2) return false;
  const meters = metersOf(next);
  return commonLead(current.coordinates, metersOf(current), next.coordinates, meters, false) >= meters[meters.length - 1] - MIN_SPLIT_M;
}

/** `next`'in sonunda `current` ile ortak giden payı (0–1): kullanıcının seçtiği yola dönen aday. */
export function sharedTail(current: CalculatedRoute, next: CalculatedRoute) {
  if (current.coordinates.length < 2 || next.coordinates.length < 2) return 0;
  const meters = metersOf(next);
  const total = meters[meters.length - 1];
  return total > 0 ? commonLead(current.coordinates, metersOf(current), next.coordinates, meters, true) / total : 0;
}

/** Artan dizide `value`'dan küçük/eşit son sıra. */
function indexAt(meters: Float64Array, value: number) {
  let low = 0;
  let high = meters.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (meters[middle] <= value) low = middle; else high = middle - 1;
  }
  return low;
}

type Slice = { from: number; to: number; meters: number };
function sliceOf(profile: RoadProfile, from: number, to: number): Slice {
  const first = indexAt(profile.meters, from);
  const last = Math.min(profile.meters.length - 1, indexAt(profile.meters, to) + (to < profile.meters[profile.meters.length - 1] ? 1 : 0));
  return { from: first, to: Math.max(first, last), meters: profile.meters[Math.max(first, last)] - profile.meters[first] };
}

/** Kesimdeki dönüş cezaları. */
function turnsWithin(route: CalculatedRoute, from: number, to: number) {
  const profile = roadProfile(route);
  const total = profile ? profile.meters[profile.meters.length - 1] : route.distanceMeters;
  const sum = route.steps.reduce((value, step) => value + step.distanceMeters, 0) || 1;
  const scale = total / sum;
  let along = 0;
  return turnPenalty(route.steps.filter((step) => {
    const at = along * scale;
    along += step.distanceMeters;
    return at >= from - 30 && at <= to + 30;
  }));
}

type Part = { score: number; seconds: number };
function partOf(route: CalculatedRoute, from: number, to: number, target?: GeoPoint): Part {
  const profile = roadProfile(route);
  if (!profile) return { score: route.durationSeconds, seconds: route.durationSeconds };
  const slice = sliceOf(profile, from, to);
  const walk = target ? distanceMeters(route.coordinates[route.coordinates.length - 1], target) * WALK_S_PER_M : 0;
  return {
    score: profile.weighted[slice.to] - profile.weighted[slice.from] + turnsWithin(route, from, to) + walk,
    seconds: profile.seconds[slice.to] - profile.seconds[slice.from],
  };
}

/** Rotanın tamamının puanı (s eşdeğeri): yol cinsi, dönüşler ve bitişten hedefe kalan yürüyüş dahil. Ölçüsüz rotada süre + yürüyüş. */
export function routeCost(route: CalculatedRoute, target?: GeoPoint) {
  if (roadProfile(route)) return partOf(route, 0, Number.POSITIVE_INFINITY, target).score;
  return route.durationSeconds + (target ? distanceMeters(route.coordinates[route.coordinates.length - 1], target) * WALK_S_PER_M : 0);
}

/** `b`, `a`'ya göre kaç puan / saniye farklı? (eksi: b daha iyi) */
export function compareRoutes(a: CalculatedRoute, b: CalculatedRoute, target?: GeoPoint, split = splitRoutes(a, b)) {
  if (!split) return { score: 0, seconds: 0 };
  const left = partOf(a, split.from, split.toA, target);
  const right = partOf(b, split.from, split.toB, target);
  return { score: right.score - left.score, seconds: right.seconds - left.seconds };
}

/** Aynı yoldan giden kopyaları eler: ilk gelen (OSRM: şerit ve tabela bilgisi var) kalır; ücret ve toprak yol bilgisi ona geçer. */
export function distinctRoutes(routes: CalculatedRoute[]) {
  const kept: CalculatedRoute[] = [];
  for (const route of routes) {
    const twin = kept.findIndex((other) => other === route || splitRoutes(other, route) === null);
    if (twin < 0) { kept.push(route); continue; }
    const own = kept[twin];
    if (own.hasToll === undefined && route.hasToll !== undefined) kept[twin] = { ...own, hasToll: route.hasToll };
    const suspect = route.roads?.unpavedMeters ?? 0;
    if (own.roads && suspect > Math.max(own.roads.unpavedMeters, own.roads.suspectMeters ?? 0)) kept[twin] = { ...kept[twin], roads: { ...own.roads, suspectMeters: suspect } };
  }
  return kept;
}

/**
 * Rotaları tek ölçeğe getirir ve iyiden kötüye dizer. Süre ve puan farkı yalnız ayrılan kesimden gelir;
 * iki motorun ortak yoldaki tahmin farkı sıralamayı da ekrandaki süreleri de oynatmaz.
 */
export function rankRoutes(routes: CalculatedRoute[], target?: GeoPoint): CalculatedRoute[] {
  if (!routes.length || routes.some((route) => !route.roads)) return routes;
  // Ölçek OSRM rotasından: parça parça hız + kavşak sıklığı, Valhalla'nın manevra ortalamasından daha isabetli.
  const base = routes.find((route) => route.source !== 'Valhalla') ?? routes[0];
  const own = partOf(base, 0, Number.POSITIVE_INFINITY, target);
  const scaled = routes.map((route, order) => {
    const difference = route === base ? { score: 0, seconds: 0 } : compareRoutes(base, route, target);
    const seconds = Math.max(1, own.seconds + difference.seconds);
    const score = own.score + difference.score;
    const ranked = rescale(route, seconds, score);
    if (target) ranked.roads!.walkMeters = distanceMeters(route.coordinates[route.coordinates.length - 1], target);
    return { route: ranked, order, score };
  });
  return scaled.sort((a, b) => a.score - b.score || a.order - b.order).map(({ route }) => route);
}

function rescale(route: CalculatedRoute, seconds: number, score: number): CalculatedRoute {
  const factor = route.durationSeconds > 0 ? seconds / route.durationSeconds : 1;
  return {
    ...route, durationSeconds: seconds,
    steps: Math.abs(factor - 1) < 0.005 ? route.steps : route.steps.map((step) => ({ ...step, durationSeconds: step.durationSeconds * factor })),
    roads: { ...route.roads!, seconds, score },
  };
}

/** OSRM yanıtında toprak zemin görünmez (yalnız tarla yolu görünür): bu rota kayıtlardan doğrulanmalı mı? */
const mayHideDirt = (route: CalculatedRoute) => route.source !== 'Valhalla';

/** Hedefin önündeki toprak yol rotanın sonundadır: son bu kadarı ölçülür. */
const END_WINDOW_M = 60_000;

/** Rotanın son kesimini gerçek yol kayıtlarıyla ölçer (tek istek). Servis yoksa aynı rota döner. */
export async function measureEnd(route: CalculatedRoute, signal?: AbortSignal): Promise<CalculatedRoute> {
  const profile = roadProfile(route);
  if (!profile) return route;
  const total = profile.meters[profile.meters.length - 1];
  const slice = sliceOf(profile, Math.max(0, total - END_WINDOW_M), total);
  const result = await traceRoads(route.coordinates, slice.from, slice.to, slice.meters, signal);
  return result ? withRoads(route, applyMeasure(profile, slice.from, slice.to, result), 'iz') : route;
}

/**
 * En iyi iki rotanın ayrıldığı kesimi gerçek yol kayıtlarıyla ölçer (en çok 3 istek, saniyede bir) ve sıralamayı
 * yeniler. Ölçülen rakip geriye düşünce onun yerine gelen ölçülmemiş rota da ölçülür. Dönüş: yeni sıralama (iyi → kötü);
 * servis yoksa ya da ölçmeye gerek yoksa aynı liste.
 */
export async function verifyRoutes(ranked: CalculatedRoute[], target?: GeoPoint, signal?: AbortSignal): Promise<CalculatedRoute[]> {
  let list = ranked;
  let budget = 3;
  const done = new Set<GeoPoint[]>();
  for (let round = 0; round < 3 && list.length > 1 && budget > 0; round += 1) {
    const [best, rival] = list;
    if (!best.roads || !rival.roads) return list;
    const split = splitRoutes(best, rival);
    if (!split) return list;
    if (done.has(best.coordinates) && done.has(rival.coordinates)) return list;
    const lead = partOf(best, split.from, split.toA, target);
    const gap = compareRoutes(best, rival, target, split).score;
    // Açık ara iyiyse sormaya değmez. OSRM'de eşik yüksek: görünmeyen toprak yol puanı 2,5 katına çıkarabilir.
    if (gap > lead.score * (mayHideDirt(best) && !done.has(best.coordinates) ? 1.5 : 0.35)) return list;
    const measure = async (route: CalculatedRoute, to: number) => {
      if (done.has(route.coordinates) || budget <= 0) return route;
      const profile = roadProfile(route);
      if (!profile) return route;
      const slice = sliceOf(profile, split.from, to);
      budget -= 1;
      const result = await traceRoads(route.coordinates, slice.from, slice.to, slice.meters, signal);
      if (!result) return undefined;
      done.add(route.coordinates);
      const next = withRoads(route, applyMeasure(profile, slice.from, slice.to, result), 'iz');
      return result.tollMeters > 200 && next.hasToll === undefined ? { ...next, hasToll: true } : next;
    };
    const checkedBest = await measure(best, split.toA);
    if (!checkedBest || signal?.aborted) return list;
    let checkedRival: CalculatedRoute | undefined = rival;
    const after = compareRoutes(checkedBest, rival, target, split).score;
    if (after < partOf(checkedBest, split.from, split.toA, target).score * 0.3) checkedRival = await measure(rival, split.toB);
    if (signal?.aborted) return list;
    list = rankRoutes([checkedBest, checkedRival ?? rival, ...list.slice(2)], target);
    if (list[0].coordinates === best.coordinates && list[1].coordinates === rival.coordinates) return list;
  }
  return list;
}
