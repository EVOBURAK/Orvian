import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import type { CalculatedRoute, RouteStep } from './routing';
import { isArrivalCue } from './navigationManeuvers';
import type { NavigationCue } from './navigationManeuvers';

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
};

export function buildNav(route: CalculatedRoute): NavModel {
  const coords = route.coordinates;
  const cumulative = [0];
  for (let index = 1; index < coords.length; index += 1) cumulative.push(cumulative[index - 1] + distanceMeters(coords[index - 1], coords[index]));
  const total = cumulative[cumulative.length - 1] ?? 0;
  const sum = route.steps.reduce((acc, step) => acc + step.distanceMeters, 0) || 1;
  const scale = total / sum;
  const coordinateKey = (point: GeoPoint) => point.latitude.toFixed(6) + ',' + point.longitude.toFixed(6);
  const coordinateIndexes = new Map<string, number[]>();
  coords.forEach((point, index) => {
    const key = coordinateKey(point);
    const indexes = coordinateIndexes.get(key);
    if (indexes) indexes.push(index);
    else coordinateIndexes.set(key, [index]);
  });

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

/** Küçük mesafelerde yeterince doğru düzlemsel izdüşüm (metre). */
function projectOnSegment(point: GeoPoint, a: GeoPoint, b: GeoPoint) {
  const k = Math.cos((point.latitude * Math.PI) / 180) * 111_320;
  const ax = a.longitude * k; const ay = a.latitude * 110_540;
  const bx = b.longitude * k; const by = b.latitude * 110_540;
  const px = point.longitude * k; const py = point.latitude * 110_540;
  const dx = bx - ax; const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2)) : 0;
  const x = ax + t * dx; const y = ay + t * dy;
  return { t, distance: Math.hypot(px - x, py - y), point: { latitude: y / 110_540, longitude: x / k } };
}

export function bearingBetween(a: GeoPoint, b: GeoPoint) {
  const toRad = Math.PI / 180;
  const y = Math.sin((b.longitude - a.longitude) * toRad) * Math.cos(b.latitude * toRad);
  const x = Math.cos(a.latitude * toRad) * Math.sin(b.latitude * toRad)
    - Math.sin(a.latitude * toRad) * Math.cos(b.latitude * toRad) * Math.cos((b.longitude - a.longitude) * toRad);
  return ((Math.atan2(y, x) / toRad) + 360) % 360;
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
  const previous = context.previousAlong;
  const speed = Math.max(0, context.speed ?? 0);
  const reach = Math.max(150, speed * Math.max(1, context.seconds ?? 1) * 2 + 80);
  const heading = context.heading !== undefined && context.heading >= 0 && speed > 3 ? context.heading : undefined;
  const search = (from: number, to: number) => {
    let best = { segment: 0, distance: Number.POSITIVE_INFINITY, score: Number.POSITIVE_INFINITY, t: 0, point: coords[0] };
    for (let index = Math.max(0, from); index < Math.min(coords.length - 1, to); index += 1) {
      const projected = projectOnSegment(point, coords[index], coords[index + 1]);
      // Kaba eleme: mesafe zaten en iyi skordan büyükse cezaları hesaplamaya gerek yok.
      if (projected.distance >= best.score) continue;
      let score = projected.distance;
      if (previous !== undefined) {
        const along = cumulative[index] + (cumulative[index + 1] - cumulative[index]) * projected.t;
        const delta = along - previous;
        if (delta < -40) score += Math.min(250, (-delta - 40) * 0.6);
        else if (delta > reach) score += Math.min(250, (delta - reach) * 0.15);
      }
      if (heading !== undefined && cumulative[index + 1] - cumulative[index] > 2) {
        const bearing = bearingBetween(coords[index], coords[index + 1]);
        if (Math.abs(((heading - bearing + 540) % 360) - 180) > 100) score += 70;
      }
      if (score < best.score) best = { segment: index, ...projected, score };
    }
    return best;
  };
  let best = search(hint - 20, hint + 400);
  if (best.distance > 120) {
    const global = search(0, coords.length);
    if (global.score < best.score) best = global;
  }
  const segmentLength = (cumulative[best.segment + 1] ?? cumulative[best.segment]) - cumulative[best.segment];
  const along = cumulative[best.segment] + segmentLength * best.t;
  return progressAt(model, along, best.point ?? point, best.segment, best.distance);
}

export function progressAt(model: NavModel, along: number, snapped: GeoPoint, segment: number, offset: number): NavProgress {
  const { steps, stepStarts, total, coords } = model;
  let stepIndex = 0;
  while (stepIndex + 1 < stepStarts.length && stepStarts[stepIndex + 1] <= along) stepIndex += 1;
  const nextStart = stepStarts[stepIndex + 1] ?? total;
  const step = steps[stepIndex];
  const stepLength = Math.max(1, nextStart - (stepStarts[stepIndex] ?? 0));
  const inStep = step ? step.durationSeconds * Math.max(0, nextStart - along) / stepLength : 0;
  const later = steps.slice(stepIndex + 1).reduce((acc, item) => acc + item.durationSeconds, 0);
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
 * Rotadan çıkıldı mı? Konum doğruluğu ve kipe göre tolerans. `wasOff` verilirse histerezis uygulanır:
 * rotadan çıkmış sayılan konum, toleransın %70'ine dönmeden "rotada" sayılmaz (sınırda gidip gelme olmaz).
 */
export function isOffRoute(progress: NavProgress, accuracy = 15, walking = false, wasOff = false) {
  const tolerance = (walking ? 35 : 55) + Math.min(60, Math.max(0, accuracy));
  return progress.offset > (wasOff ? tolerance * 0.7 : tolerance);
}

/** Hıza göre kamera yakınlığı: şehir içinde yakın, otoyolda daha geniş. */
export function followZoom(speedMs?: number) {
  const kmh = (speedMs ?? 0) * 3.6;
  if (kmh > 90) return { zoom: 15.2, altitude: 1400 };
  if (kmh > 55) return { zoom: 16, altitude: 800 };
  return { zoom: 17, altitude: 420 };
}

/** "350 m", "1,2 km" — manevra mesafesi için yuvarlanmış gösterim. */
export function maneuverDistance(meters: number) {
  if (meters >= 1000) return (meters / 1000).toFixed(meters >= 10_000 ? 0 : 1).replace('.', ',') + ' km';
  if (meters >= 100) return Math.round(meters / 50) * 50 + ' m';
  return Math.max(0, Math.round(meters / 10) * 10) + ' m';
}
