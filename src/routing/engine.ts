import { bearingBetween, distanceMeters } from './geo';
import type { GeoPoint } from './geo';
import type { CalculatedRoute, RouteStep } from './types';
import { isArrivalCue } from './maneuvers';
import { kernels } from './kernels';
import type { NavigationCue } from './maneuvers';
export { bearingBetween } from './geo';
export { maneuverDistance } from './format';

/**
 * Uygulama içi adım adım navigasyon motoru. Saf fonksiyonlar: konumu rotaya oturtur,
 * kalan mesafe/süreyi, sıradaki manevrayı ve rotadan çıkışı hesaplar.
 */
export type NavModel = {
  coords: GeoPoint[];
  cumulative: number[];
  total: number;
  steps: RouteStep[];
  /** Her adımın rotadaki başlangıç mesafesi (m). */
  stepStarts: number[];
  duration: number;
};

export type NavProgress = {
  /** Rotaya oturtulmuş konum. */
  snapped: GeoPoint;
  /** Snapped noktanın bulunduğu segmentin indeksi (bir sonraki aramada ipucu). */
  segment: number;
  along: number;
  /** Rota çizgisine uzaklık. */
  offset: number;
  stepIndex: number;
  /** Sıradaki manevraya kalan mesafe. */
  toManeuver: number;
  next?: RouteStep;
  after?: RouteStep;
  remainingMeters: number;
  remainingSeconds: number;
  /** Rotanın o noktadaki yönü (derece, kuzeyden saat yönünde). */
  bearing: number;
  arrived: boolean;
  arrivalCue?: NavigationCue;
  waypoint?: number;
  offRoute?: boolean;
  /** Rota servisinin ham kalan süresi (s); `remainingSeconds` buna göre sürüşünden öğrenilerek düzeltilir (eta.ts). */
  routeSeconds?: number;
  /** GPS yokken (tünel) son hızla tahmin edilen konum. */
  estimated?: boolean;
};

const laterStepDurations = new WeakMap<RouteStep[], number[]>();

function getLaterStepDurations(steps: RouteStep[]) {
  const cached = laterStepDurations.get(steps);
  if (cached) return cached;
  const durations = new Array<number>(steps.length);
  let seconds = 0;
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    durations[index] = seconds;
    seconds += steps[index].durationSeconds;
  }
  laterStepDurations.set(steps, durations);
  return durations;
}

export function buildNav(route: CalculatedRoute): NavModel {
  const coords = route.coordinates;
  const cumulative = [0];
  for (let index = 1; index < coords.length; index += 1) cumulative.push(cumulative[index - 1] + distanceMeters(coords[index - 1], coords[index]));
  const total = cumulative[cumulative.length - 1] ?? 0;
  const sum = route.steps.reduce((acc, step) => acc + step.distanceMeters, 0) || 1;
  const scale = total / sum;
  const coordinateKey = (point: GeoPoint) => point.latitude.toFixed(6) + ',' + point.longitude.toFixed(6);
  const coordinateIndexes = new Map<string, number[]>();
  for (const step of route.steps) {
    if (step.location) coordinateIndexes.set(coordinateKey(step.location), []);
  }
  if (coordinateIndexes.size) coords.forEach((point, index) => coordinateIndexes.get(coordinateKey(point))?.push(index));

  let distance = 0;
  let previous = 0;
  const stepStarts = route.steps.map((step) => {
    const estimated = Math.min(total, Math.max(previous, distance * scale));
    distance += step.distanceMeters;
    const matches = step.location && coordinateIndexes.get(coordinateKey(step.location));
    let start: number | undefined;
    for (const index of matches ?? []) {
      const candidate = cumulative[index];
      if (candidate >= previous && (start === undefined || Math.abs(candidate - estimated) < Math.abs(start - estimated))) {
        start = candidate;
      }
    }
    previous = start ?? estimated;
    return previous;
  });
  return { coords, cumulative, total, steps: route.steps, stepStarts, duration: route.durationSeconds };
}

/** Oturtmayı kararlı kılan bağlam: önceki ilerleme, GPS yönü/hızı ve son konumdan bu yana geçen süre. */
export type LocateContext = { previousAlong?: number; heading?: number; speed?: number; seconds?: number };

/**
 * Konumu rotaya oturtur. `hint` önceki segment: önce çevresine bakılır, bulunamazsa tüm rota taranır.
 * Yalnızca "en yakın parça" seçilmez: rota kendi üstünden geçtiğinde (kavşak döngüsü, aynı yoldan dönüş,
 * otoyolun karşı şeridi) GPS'in rotanın ileri/geri bir kısmına sıçramaması için
 *  - geriye sıçrama ve hızla açıklanamayacak ileri sıçrama cezalandırılır,
 *  - araç hareket hâlindeyken gidiş yönüne ters parçalar cezalandırılır.
 * Dönen `offset` her zaman gerçek uzaklıktır (rotadan çıkış kararı için).
 */
export function locate(model: NavModel, point: GeoPoint, hint = 0, context: LocateContext = {}): NavProgress {
  const { coords, cumulative } = model;
  // Parçasız rota (tek nokta): oturtulamaz, rotadan uzak sayılır (eski davranış).
  if (coords.length < 2) return progressAt(model, 0, coords[0] ?? point, 0, Infinity);
  // Arama Rust çekirdeğinde (core/orvian-core/src/locate.rs); ilerleme hesabı burada.
  const found = kernels().locate(coords, point, hint, context);
  const length = (cumulative[found.segment + 1] ?? cumulative[found.segment]) - cumulative[found.segment];
  return progressAt(model, cumulative[found.segment] + length * found.t, found.point, found.segment, found.distance);
}

export function progressAt(model: NavModel, along: number, snapped: GeoPoint, segment: number, offset: number): NavProgress {
  const { steps, stepStarts, total, coords } = model;
  let stepIndex = 0;
  let stop = stepStarts.length;
  while (stepIndex + 1 < stop) {
    const middle = Math.floor((stepIndex + stop) / 2);
    if (stepStarts[middle] <= along) stepIndex = middle;
    else stop = middle;
  }
  const nextStart = stepStarts[stepIndex + 1] ?? total;
  const step = steps[stepIndex];
  const stepLength = Math.max(1, nextStart - (stepStarts[stepIndex] ?? 0));
  const inStep = step ? step.durationSeconds * Math.max(0, nextStart - along) / stepLength : 0;
  const later = steps.length ? getLaterStepDurations(steps)[stepIndex] : 0;
  const remainingMeters = Math.max(0, total - along);
  const a = coords[segment];
  const b = coords[Math.min(coords.length - 1, segment + 1)];
  const lastCue = steps.at(-1)?.cue;
  const waypoint = [stepIndex, stepIndex - 1, stepIndex + 1].find((index) =>
    steps[index]?.waypoint && Math.abs(stepStarts[index] - along) <= 22 && offset <= 30,
  );
  return {
    snapped, segment, along, offset, stepIndex,
    toManeuver: Math.max(0, nextStart - along),
    next: steps[stepIndex + 1],
    after: steps[stepIndex + 2],
    remainingMeters,
    remainingSeconds: steps.length ? inStep + later : model.duration * (remainingMeters / Math.max(1, total)),
    bearing: a && b ? bearingBetween(a, b) : 0,
    // Varış: rotanın sonuna 40 m kala (hedef yol kenarından biraz içerideyse de) — eskiden 30 m / 35 m'lik dar eşik
    // yüzünden hedefin önünde durunca "Vardın" hiç gelmeyebiliyordu.
    arrived: remainingMeters < 40 && offset < 60,
    arrivalCue: isArrivalCue(lastCue) ? lastCue : undefined,
    waypoint,
  };
}

/**
 * Rota başından `along` metredeki nokta ve parçası (tünelde konum tahmini için). İkili arama, rota uzunluğuna kırpılır.
 */
export function pointAt(model: NavModel, along: number): { point: GeoPoint; segment: number } {
  const { coords, cumulative, total } = model;
  if (coords.length < 2) return { point: coords[0], segment: 0 };
  const target = Math.max(0, Math.min(total, along));
  let low = 0;
  let high = coords.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (cumulative[middle] <= target) low = middle;
    else high = middle - 1;
  }
  const a = coords[low];
  const b = coords[low + 1];
  const length = cumulative[low + 1] - cumulative[low];
  const t = length > 0 ? (target - cumulative[low]) / length : 0;
  return {
    point: { latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t },
    segment: low,
  };
}

/**
 * Rotadan çıkıldı mı? Konum doğruluğu ve kipe göre tolerans. `wasOff` verilirse histerezis uygulanır:
 * rotadan çıkmış sayılan konum, toleransın %70'ine dönmeden "rotada" sayılmaz (sınırda gidip gelme olmaz).
 */
export function isOffRoute(progress: NavProgress, accuracy = 15, walking = false, wasOff = false) {
  const tolerance = (walking ? 35 : 55) + Math.min(60, Math.max(0, accuracy));
  return progress.offset > (wasOff ? tolerance * 0.7 : tolerance);
}

/**
 * Hıza göre kamera yakınlığı: şehir içinde yakın, otoyolda daha geniş. `toManeuver` verilirse kavşağa yaklaşırken
 * kamera kendiliğinden yakınlaşır (dönüşün kendisi görünsün): ~250 m kala yakın plan, otoyol çıkışına 700 m kala orta plan.
 */
export function followZoom(speedMs?: number, toManeuver?: number) {
  const kmh = (speedMs ?? 0) * 3.6;
  const base = kmh > 90 ? { zoom: 15.2, altitude: 1400 } : kmh > 55 ? { zoom: 16, altitude: 800 } : { zoom: 17, altitude: 420 };
  if (toManeuver === undefined) return base;
  if (toManeuver <= 250 && kmh < 100) return { zoom: 17.6, altitude: 300 };
  if (toManeuver <= 700 && base.zoom < 16) return { zoom: 16, altitude: 800 };
  return base;
}
