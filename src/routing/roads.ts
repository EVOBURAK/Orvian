import type { GeoPoint } from './geo';
import { distanceMeters, encodePolyline6 } from './geo';
import { requestJson } from './http';
import { valhallaService } from './providers/endpoint';
import { serviceDown } from './health';
import { waitForServiceSlot } from './queue';
import type { CalculatedRoute, RouteStep } from './types';

/*
 * YOL ÖLÇÜSÜ (24 Aralık 2026): rotaları TEK cetvelle karşılaştırır.
 * Kullanıcı: "bazen eski yollara atıyor, toprak yollara; mahalle aralarında saçmalıyor."
 *
 * Ölçüm (164 gerçek Türkiye yolculuğu, iki motorun kaynak koduyla birlikte): OSRM'in araç profili tarla yolunu
 * (highway=track) 10 km/sa ile KULLANIYOR, stabilize köy yolunu asfaltla aynı hızda sayıyor, üstünde 90 yazan eski ilçe
 * yolunu bölünmüş yolla bir tutuyor; Valhalla kırsal yolları çok yavaş sayıp otoyola dolanıyor (Manisa → Kaymakçı 63
 * yerine 84 km). İki motorun süreleri birbiriyle karşılaştırılamaz; eskiden OSRM iyimser olduğu için hep kazanıyordu.
 *
 * Bu dosya her rota için gerçekçi bir süre ve bir puan çıkarır (düşük = iyi):
 *  - Hızlı tahmin (ek istek yok): OSRM parça hızı yol sınıfını, kavşak sıklığı şehir içini ele verir. Tablo, aynı
 *    yolların gerçek sınıf/zemin kayıtlarıyla uydurulmuştur; görülmemiş yolculukta ortanca hata %7, 18 şehirlerarası
 *    yolculukta bilinen süreye oranı 0,98 ± 0,07 (OSRM şehir içinde %20–45 iyimserdi).
 *  - Kesin ölçü (`traceRoads`): çizgi Valhalla `trace_attributes` ile OSM yollarına oturtulur; sınıf, zemin, tarla yolu,
 *    kıvrım ve hız sınırı gerçek kayıttan gelir. Yalnız iki rotanın AYRILDIĞI kesimde sorulur.
 * Puan = süre × yol cinsi çarpanı + km başına 20 sn + dönüş başına 12 sn + U dönüşü 120 sn. Toprak yol 2,5 kat ağır:
 * kısa bir stabilize kesim için 50 km dolaşılmaz, ama yakın bir asfalt varken de toprağa girilmez.
 */

export type RoadSummary = {
  /** Gerçekçi süre (s). */
  seconds: number;
  /** Karşılaştırma puanı (s eşdeğeri, düşük = iyi). */
  score: number;
  /** Toprak, stabilize ve tarla yolu (m). */
  unpavedMeters: number;
  /** Mahalle arası ve servis yolu (m). */
  sideMeters: number;
  /** 'tahmin': rota yanıtından; 'iz': (ayrıldığı kesim) gerçek yol kayıtlarından. */
  source: 'tahmin' | 'iz';
  /** Aynı yoldan giden öbür motorun gördüğü toprak yol (m): OSRM stabilize yolu bilmez, ölçülmesi gerektiğini gösterir. */
  suspectMeters?: number;
  /** Rotanın sonundan hedefe kuş uçuşu kalan (m): son ayak yürüyüşü. */
  walkMeters?: number;
};

/** Toprak yoldan kaçın (Ayarlar › Rota ve navigasyon; varsayılan açık). */
let avoidUnpaved = true;
export function setAvoidUnpaved(value: boolean) { avoidUnpaved = value; }
export function avoidsUnpaved() { return avoidUnpaved; }
/** Toprak yolun puan çarpanı. */
const unpavedFactor = () => (avoidUnpaved ? UNPAVED_FACTOR : 1.2);

const PER_KM_S = 20;
const TURN_S = 12;
const U_TURN_S = 120;
const UNPAVED_FACTOR = 2.5;
const FERRY_WAIT_S = 600;

// ---- Hızlı tahmin: OSRM parça hızı (km/sa) × kavşak sıklığı (kavşak/km, ±2 km) → gerçekçi hız (km/sa)
const CROSSINGS = [1, 2.5, 4, 6, 8.5, 12];
const SPEED_TABLE: ReadonlyArray<readonly [number, readonly number[]]> = [
  [8, [8, 8, 8, 8, 8, 8]],
  [10, [12, 12, 12, 12, 11, 11]],
  [15, [15, 14, 13, 12, 11, 11]],
  [25, [40, 34, 28, 26, 23, 20]],
  [30, [42, 36, 32, 29, 28, 26]],
  [40, [46, 45, 43, 39, 36, 29]],
  [55, [66, 64, 55, 46, 39, 31]],
  [65, [71, 64, 52, 45, 39, 35]],
  [72, [86, 78, 68, 54, 45, 36]],
  [85, [92, 90, 80, 68, 55, 50]],
  [100, [108, 100, 93, 68, 55, 51]],
];
/** Kavşak sıklığı bu yarıçapta (m) ölçülür. */
const CROSSING_WINDOW_M = 2_000;

/** Tablodan hız (km/sa): iki yönde doğrusal ara değer. */
export function estimateSpeed(osrmKmh: number, crossingsPerKm: number) {
  let column = 0;
  let across = 0;
  if (crossingsPerKm >= CROSSINGS[CROSSINGS.length - 1]) column = CROSSINGS.length - 1;
  else if (crossingsPerKm > CROSSINGS[0]) {
    while (CROSSINGS[column + 1] < crossingsPerKm) column += 1;
    across = (crossingsPerKm - CROSSINGS[column]) / (CROSSINGS[column + 1] - CROSSINGS[column]);
  }
  const at = (row: readonly number[]) => row[column] + (across > 0 ? (row[column + 1] - row[column]) * across : 0);
  if (osrmKmh <= SPEED_TABLE[0][0]) return at(SPEED_TABLE[0][1]);
  for (let index = 1; index < SPEED_TABLE.length; index += 1) {
    const [speed, row] = SPEED_TABLE[index];
    if (osrmKmh > speed) continue;
    const [before, previous] = SPEED_TABLE[index - 1];
    const low = at(previous);
    return low + (at(row) - low) * ((osrmKmh - before) / (speed - before));
  }
  return at(SPEED_TABLE[SPEED_TABLE.length - 1][1]);
}

/**
 * Rotanın her noktasına kadar biriken yol, süre, puan ve kötü yol. Kesim puanı (iki rotanın ayrıldığı yer) buradan
 * çıkar. Rota nesnesine konmaz (kaydedilen gezileri şişirmesin): çizgi dizisine bağlı, çizgiyle birlikte bellekten düşer.
 */
export type RoadProfile = {
  meters: Float64Array;
  seconds: Float64Array;
  /** Süre × yol cinsi + km payı (dönüş cezaları hariç). */
  weighted: Float64Array;
  unpaved: Float64Array;
  side: Float64Array;
};
const profiles = new WeakMap<GeoPoint[], RoadProfile>();

export function roadProfile(route: CalculatedRoute) { return profiles.get(route.coordinates); }

function emptyProfile(length: number): RoadProfile {
  return {
    meters: new Float64Array(length), seconds: new Float64Array(length), weighted: new Float64Array(length),
    unpaved: new Float64Array(length), side: new Float64Array(length),
  };
}

/** OSRM yanıtından: `speeds` parça başına m/sn, `crossings` kavşakların nokta sıraları (artan), `ferries` feribot aralıkları. */
export function estimateFromSpeeds(coordinates: GeoPoint[], speeds: ArrayLike<number>, crossings: readonly number[],
  ferries: ReadonlyArray<{ from: number; to: number; seconds: number }> = []): RoadProfile {
  const profile = emptyProfile(coordinates.length);
  const { meters, seconds, weighted, unpaved, side } = profile;
  for (let index = 1; index < coordinates.length; index += 1) meters[index] = meters[index - 1] + distanceMeters(coordinates[index - 1], coordinates[index]);
  const total = meters[coordinates.length - 1] ?? 0;
  const badFactor = unpavedFactor();
  let left = 0;
  let right = 0;
  let ferry = 0;
  for (let index = 1; index < coordinates.length; index += 1) {
    const length = meters[index] - meters[index - 1];
    const middle = (meters[index] + meters[index - 1]) / 2;
    while (left < crossings.length && meters[crossings[left]] <= middle - CROSSING_WINDOW_M) left += 1;
    while (right < crossings.length && meters[crossings[right]] <= middle + CROSSING_WINDOW_M) right += 1;
    while (ferry < ferries.length && ferries[ferry].to < index) ferry += 1;
    const boat = ferry < ferries.length && index > ferries[ferry].from ? ferries[ferry] : undefined;
    let spent: number;
    let factor = 1;
    if (boat) {
      const span = Math.max(1, meters[boat.to] - meters[boat.from]);
      spent = (boat.seconds + FERRY_WAIT_S) * (length / span);
    } else {
      const kmh = (speeds[index - 1] ?? 0) * 3.6;
      const window = (Math.min(total, middle + CROSSING_WINDOW_M) - Math.max(0, middle - CROSSING_WINDOW_M)) / 1000;
      spent = length / (estimateSpeed(kmh, window > 0 ? (right - left) / window : 0) / 3.6);
      if (kmh < 12) { factor = badFactor; unpaved[index] = length; }
      else if (kmh < 17.5) { factor = 1.5; side[index] = length; }
      else if (kmh < 27.5) { factor = 1.25; side[index] = length; }
      else if (kmh < 45) factor = 1.08;
      else if (kmh < 60) factor = 1.03;
    }
    seconds[index] = seconds[index - 1] + spent;
    weighted[index] = weighted[index - 1] + spent * factor + (length / 1000) * PER_KM_S;
    unpaved[index] += unpaved[index - 1];
    side[index] += side[index - 1];
  }
  return profile;
}

/**
 * Valhalla yanıtından: manevra başına süre ve uzunluk. Valhalla şehir içinde gerçekçi, kırsalda ağır (il yolu 37,
 * köy yolu 19 km/sa): uzun manevralarda (yol dışı, > 1,5 km) hız gerçekçi değere çekilir.
 */
export function estimateFromManeuvers(coordinates: GeoPoint[], maneuvers: ReadonlyArray<{ from: number; to: number; seconds: number; rough?: boolean; ferry?: boolean }>): RoadProfile {
  const profile = emptyProfile(coordinates.length);
  const { meters, seconds, weighted, unpaved, side } = profile;
  for (let index = 1; index < coordinates.length; index += 1) meters[index] = meters[index - 1] + distanceMeters(coordinates[index - 1], coordinates[index]);
  const badFactor = unpavedFactor();
  let current = 0;
  for (let index = 1; index < coordinates.length; index += 1) {
    while (current < maneuvers.length - 1 && maneuvers[current].to < index) current += 1;
    const maneuver = maneuvers[current];
    const length = meters[index] - meters[index - 1];
    const span = maneuver ? Math.max(1, meters[Math.min(coordinates.length - 1, maneuver.to)] - meters[maneuver.from]) : 1;
    const own = maneuver && maneuver.seconds > 0 ? (span / maneuver.seconds) * 3.6 : 30;
    const open = Math.max(0, Math.min(1, (span - 1_500) / 4_500));
    // Kırsal: 19 → 36, 29 → 47, 37 → 60, 49 → 72, 86 → 92, 113 → 114; şehir içi: 16 → 17, 24 → 28, 27 → 32.
    const rural = own < 86 ? 15 + own * 1.13 - Math.max(0, own - 49) * 0.35 : own + 4;
    const urban = own < 20 ? own * 1.05 : own * 1.15;
    const kmh = maneuver?.ferry ? own : Math.max(6, urban + (rural - urban) * open);
    const spent = maneuver?.ferry ? maneuver.seconds * (length / span) + FERRY_WAIT_S * (length / span) : length / (kmh / 3.6);
    let factor = 1;
    if (!maneuver?.ferry) {
      if (own < 12) { factor = 1.5; side[index] = length; }
      else if (own < 19 && open < 0.5) { factor = 1.25; side[index] = length; }
      else if (own < 30) factor = 1.06;
      if (maneuver?.rough) { factor = Math.max(factor, 1 + (badFactor - 1) * 0.5); unpaved[index] = length * 0.5; }
    }
    seconds[index] = seconds[index - 1] + spent;
    weighted[index] = weighted[index - 1] + spent * factor + (length / 1000) * PER_KM_S;
    unpaved[index] += unpaved[index - 1];
    side[index] += side[index - 1];
  }
  return profile;
}

/** Rotanın `segment` parçasının `point` noktasından sonrası, yol ölçüsüyle birlikte (yeniden rota ve daha hızlı yol karşılaştırması). */
export function routeFrom(route: CalculatedRoute, point: GeoPoint, segment: number, along: number, seconds: number): CalculatedRoute {
  const coordinates = [point, ...route.coordinates.slice(segment + 1)];
  let start = 0;
  const steps: RouteStep[] = [];
  const total = route.steps.reduce((sum, step) => sum + step.distanceMeters, 0);
  for (const step of route.steps) {
    const end = start + step.distanceMeters;
    if (start >= along) steps.push(step);
    else if (end > along) steps.push({ ...step, distanceMeters: end - along, cue: undefined });
    start = end;
  }
  const rest: CalculatedRoute = { ...route, coordinates, steps, durationSeconds: seconds, distanceMeters: Math.max(0, total - along) };
  const profile = profiles.get(route.coordinates);
  if (profile && coordinates.length > 1) {
    const next = emptyProfile(coordinates.length);
    const span = profile.meters[segment + 1] - profile.meters[segment];
    const t = span > 0 ? Math.max(0, Math.min(1, (along - profile.meters[segment]) / span)) : 0;
    for (const key of ['meters', 'seconds', 'weighted', 'unpaved', 'side'] as const) {
      const source = profile[key];
      const base = source[segment] + (source[segment + 1] - source[segment]) * t;
      for (let index = 1; index < coordinates.length; index += 1) next[key][index] = source[segment + index] - base;
    }
    profiles.set(coordinates, next);
  }
  return rest;
}

// Gerçek dönüşler (düz devam, şerit koru, varış, sesli bildirimler sayılmaz).
const turnCues = new Set<string>(['left', 'right', 'slight-left', 'slight-right', 'sharp-left', 'sharp-right', 'roundabout', 'fork-left', 'fork-right', 'end-left', 'end-right']);

export function isTurnCue(cue: RouteStep['cue']) { return Boolean(cue && (turnCues.has(cue) || cue.startsWith('roundabout-'))); }

/** Dönüş cezası (s). */
export function turnPenalty(steps: readonly RouteStep[]) {
  let sum = 0;
  for (const step of steps) {
    if (step.cue === 'u-turn') sum += U_TURN_S;
    else if (isTurnCue(step.cue)) sum += TURN_S;
  }
  return sum;
}

/** Profili rotaya işler: süre gerçekçi modelden, adım süreleri aynı ölçekte. */
export function withRoads(route: CalculatedRoute, profile: RoadProfile, source: RoadSummary['source'] = 'tahmin'): CalculatedRoute {
  profiles.set(route.coordinates, profile);
  const last = route.coordinates.length - 1;
  const seconds = profile.seconds[last] ?? route.durationSeconds;
  return {
    ...route,
    durationSeconds: seconds,
    steps: stepsWithDurations(route, profile),
    roads: {
      seconds, source,
      score: (profile.weighted[last] ?? 0) + turnPenalty(route.steps),
      unpavedMeters: profile.unpaved[last] ?? 0,
      sideMeters: profile.side[last] ?? 0,
    },
  };
}

/** Adım süreleri: adımın kapladığı yol boyunca profilin süresi. */
function stepsWithDurations(route: CalculatedRoute, profile: RoadProfile) {
  const { meters, seconds } = profile;
  const total = meters[meters.length - 1] ?? 0;
  const sum = route.steps.reduce((value, step) => value + step.distanceMeters, 0);
  if (!(sum > 0) || !(total > 0)) return route.steps;
  const scale = total / sum;
  let cursor = 0;
  let distance = 0;
  const timeAt = (along: number) => {
    while (cursor < meters.length - 2 && meters[cursor + 1] < along) cursor += 1;
    const length = meters[cursor + 1] - meters[cursor];
    const t = length > 0 ? Math.max(0, Math.min(1, (along - meters[cursor]) / length)) : 0;
    return seconds[cursor] + (seconds[cursor + 1] - seconds[cursor]) * t;
  };
  let before = 0;
  return route.steps.map((step) => {
    distance += step.distanceMeters * scale;
    const after = timeAt(Math.min(total, distance));
    const durationSeconds = Math.max(0, after - before);
    before = after;
    return { ...step, durationSeconds };
  });
}

// ---- Kesin ölçü: yol kayıtları
type TraceEdge = {
  length: number; speed?: number; speed_limit?: number | string; road_class?: string; use?: string; surface?: string;
  density?: number; curvature?: number; toll?: boolean;
};
/** [kır, şehir] km/sa: kavşak ve yavaşlamalar dahil gerçekçi ortalama. */
const CLASS_SPEEDS: Readonly<Record<string, readonly [number, number]>> = {
  motorway: [116, 82], trunk: [92, 55], primary: [74, 34], secondary: [66, 29], tertiary: [50, 26],
  unclassified: [38, 21], residential: [24, 18], service_other: [14, 11],
};
const CLASS_FACTORS: Readonly<Record<string, number>> = {
  motorway: 1, trunk: 1, primary: 1, secondary: 1.03, tertiary: 1.08, unclassified: 1.2, residential: 1.3, service_other: 1.5,
};
const UNPAVED_SPEEDS: Readonly<Record<string, number>> = { compacted: 40, dirt: 28, gravel: 25, path: 8, impassable: 5 };
const yards = new Set(['driveway', 'alley', 'parking_aisle']);

/** Yol kaydından gerçekçi hız (km/sa). */
export function edgeSpeed(edge: TraceEdge) {
  const [rural, urban] = CLASS_SPEEDS[edge.road_class ?? ''] ?? CLASS_SPEEDS.unclassified;
  const town = Math.max(0, Math.min(1, ((edge.density ?? 0) - 2) / 7));
  let kmh = rural + (urban - rural) * town;
  if (edge.use === 'ferry') return Math.max(5, edge.speed ?? 14);
  if (edge.use === 'ramp' || edge.use === 'turn_channel') kmh = Math.min(kmh, town > 0.5 ? 30 : 45);
  if (edge.use === 'living_street') kmh = 10;
  if (edge.use === 'track') kmh = 12;
  if (edge.use && yards.has(edge.use)) kmh = 9;
  if (typeof edge.speed_limit === 'number' && edge.speed_limit > 0) kmh = Math.min(kmh, edge.speed_limit * 0.95);
  // Kıvrımlı dağ yolu (curvature 0–15). Zaten yavaş gidilen yolu (tarla yolu 12) kıvrım daha da yavaşlatmaz.
  const bend = edge.curvature ?? 0;
  if (town < 0.6 && bend > 2) kmh = Math.max(Math.min(kmh, 14), kmh * Math.max(0.5, 1 - 0.045 * (bend - 2)));
  const soft = edge.surface ? UNPAVED_SPEEDS[edge.surface] : undefined;
  if (soft) kmh = Math.min(kmh, soft);
  if (edge.surface === 'paved_rough') kmh *= 0.85;
  return Math.max(4, kmh);
}

export type RoadMeasure = { meters: number; seconds: number; weighted: number; unpavedMeters: number; sideMeters: number; tollMeters: number };

export function measureEdges(edges: readonly TraceEdge[]): RoadMeasure {
  const badFactor = unpavedFactor();
  const out: RoadMeasure = { meters: 0, seconds: 0, weighted: 0, unpavedMeters: 0, sideMeters: 0, tollMeters: 0 };
  for (const edge of edges) {
    const length = edge.length * 1000;
    if (!(length > 0)) continue;
    const seconds = length / (edgeSpeed(edge) / 3.6);
    const soft = edge.use === 'track' || Boolean(edge.surface && UNPAVED_SPEEDS[edge.surface]);
    let factor = CLASS_FACTORS[edge.road_class ?? ''] ?? 1.2;
    if (edge.use === 'ferry') factor = 1;
    if (edge.use === 'living_street' || (edge.use && yards.has(edge.use))) factor = Math.max(factor, 1.5);
    if (soft) { factor = Math.max(factor, badFactor); out.unpavedMeters += length; }
    else if (edge.road_class === 'residential' || edge.road_class === 'service_other' || edge.use === 'living_street') out.sideMeters += length;
    if (edge.toll) out.tollMeters += length;
    out.meters += length;
    out.seconds += seconds;
    out.weighted += seconds * factor + (length / 1000) * PER_KM_S;
  }
  return out;
}

const TRACE_ATTRIBUTES = ['edge.length', 'edge.speed', 'edge.speed_limit', 'edge.road_class', 'edge.use', 'edge.surface', 'edge.density', 'edge.curvature', 'edge.toll'];
/** Sunucu 200 km'den uzun çizgiyi reddediyor. */
const TRACE_MAX_M = 190_000;
const measured = new Map<string, RoadMeasure>();

/**
 * Çizginin [from, to] nokta aralığını yol kayıtlarıyla ölçer. Servis yoksa/başarısızsa undefined (rota tahminle kalır).
 * Aynı kesim yeniden sorulmaz.
 */
export async function traceRoads(coordinates: GeoPoint[], from: number, to: number, meters: number, signal?: AbortSignal, timeoutMs = 5_000): Promise<RoadMeasure | undefined> {
  if (to - from < 1 || meters > TRACE_MAX_M || serviceDown('valhalla')) return undefined;
  const shape = encodePolyline6(coordinates.slice(from, to + 1));
  const key = (avoidUnpaved ? '1' : '0') + shape;
  const known = measured.get(key);
  if (known) return known;
  try {
    await waitForServiceSlot('valhalla', signal);
    const body = await requestJson<{ edges?: TraceEdge[] }>(valhallaService('trace_attributes'), {
      method: 'POST', signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' },
      body: JSON.stringify({ encoded_polyline: shape, costing: 'auto', shape_match: 'walk_or_snap', filters: { attributes: TRACE_ATTRIBUTES, action: 'include' } }),
    }, timeoutMs, 'valhalla');
    if (!body.edges?.length) return undefined;
    const result = measureEdges(body.edges);
    // Eşleşme çizgiyi tutmuyorsa (kopuk iz) ölçü güvenilmez.
    if (Math.abs(result.meters - meters) > Math.max(150, meters * 0.08)) return undefined;
    measured.set(key, result);
    if (measured.size > 60) { const oldest = measured.keys().next().value; if (oldest !== undefined) measured.delete(oldest); }
    return result;
  } catch {
    return undefined;
  }
}

/** Profilin [from, to] aralığını ölçülen değerlerle ölçekler (aralık dışı tahmin olarak kalır). */
export function applyMeasure(profile: RoadProfile, from: number, to: number, measure: RoadMeasure): RoadProfile {
  const next: RoadProfile = {
    meters: profile.meters, seconds: Float64Array.from(profile.seconds), weighted: Float64Array.from(profile.weighted),
    unpaved: Float64Array.from(profile.unpaved), side: Float64Array.from(profile.side),
  };
  const length = profile.meters[to] - profile.meters[from];
  if (!(length > 0)) return next;
  const stretch = (source: Float64Array, target: Float64Array, value: number) => {
    const before = source[to] - source[from];
    const start = source[from];
    const shift = value - before;
    for (let index = from + 1; index < target.length; index += 1) {
      if (index > to) target[index] = source[index] + shift;
      else {
        // Tahminin dağılımı korunur (süre nerede yoğunsa orada); tahmin sıfırsa yola göre dağıtılır.
        const share = before > 0 ? (source[index] - start) / before : (profile.meters[index] - profile.meters[from]) / length;
        target[index] = start + value * share;
      }
    }
  };
  stretch(profile.seconds, next.seconds, measure.seconds);
  stretch(profile.weighted, next.weighted, measure.weighted);
  stretch(profile.unpaved, next.unpaved, measure.unpavedMeters);
  stretch(profile.side, next.side, measure.sideMeters);
  return next;
}
