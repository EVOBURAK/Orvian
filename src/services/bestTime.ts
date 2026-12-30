import type { CalculatedRoute } from '../routing/types';
import { isNightDriving } from './drivingAdvisories';
import type { GeoPoint } from './geocoding';
import { forecastAt, hazardMeta, routeForecast, type HazardKind, type RouteForecast } from './tripInsights';

/*
 * EN İYİ KALKIŞ SAATİ (30 Aralık 2026): önümüzdeki 36 saatin her saati için yolculuk baştan sona canlandırılır.
 *  - Hava: her ~45 km'ye VARILACAK saatteki tahmin (kar, buz, fırtına, sis, sağanak, rüzgâr, yağmur).
 *  - Işık: yolun ne kadarı karanlıkta geçiyor. Gece yarısı ile 06:00 arası ayrıca yorgunluk sayılır.
 *  - Yoğun saat: hafta içi sabah ve akşam çıkışında büyükşehirden kalkmak ya da oraya varmak. Canlı trafik değildir, saatin alışılmış hâlidir.
 * Puan 0-100; ağ dışında saf hesaptır (scripts/test-plus-tools.mjs).
 */
const HOUR = 3_600_000;
export const BEST_WINDOW_HOURS = 36;
const cost: Record<HazardKind, number> = { ice: 46, snow: 40, storm: 36, fog: 26, heavyRain: 22, wind: 15, rain: 8 };

export type DepartureReason = HazardKind | 'dark' | 'late' | 'rush';
export type Departure = { at: number; score: number; reasons: DepartureReason[] };
export type RouteEnds = { /** Kalkış ve varış büyükşehir içinde mi. */ busyStart: boolean; busyFinish: boolean };

/** Sabah ve akşam çıkışında belirgin yavaşlayan şehirler: merkez ve yarıçap (km). */
const busyCities: ReadonlyArray<readonly [number, number, number]> = [
  [41.03, 28.97, 45], [39.93, 32.86, 25], [38.42, 27.14, 25], [40.19, 29.06, 18], [36.89, 30.7, 18], [37, 35.32, 15], [37.87, 32.48, 13], [37.07, 37.38, 13], [40.77, 29.93, 15],
];
export const inBusyCity = ({ latitude, longitude }: GeoPoint) => busyCities.some(([lat, lon, km]) =>
  Math.hypot((latitude - lat) * 111.3, (longitude - lon) * 111.3 * Math.cos(lat * Math.PI / 180)) < km);

function rushHour(at: number) {
  const date = new Date(at);
  const day = date.getDay(), hour = date.getHours() + date.getMinutes() / 60;
  return day > 0 && day < 6 && ((hour >= 7 && hour < 9.5) || (hour >= 16.5 && hour < 19.5));
}

export function scoreDeparture(forecast: RouteForecast, at: number, seconds: number, ends: RouteEnds): Departure | undefined {
  const points = forecastAt(forecast, at);
  // Tahmin yolun bir bölümünü kapsamıyorsa o saat karşılaştırılmaz.
  if (points.length < forecast.samples.length) return undefined;
  const worst = new Map<HazardKind, number>();
  let weather = 0, peak = 0, dark = 0, late = 0;
  for (const point of points) {
    const here = Math.max(0, ...point.hazards.map((kind) => cost[kind]));
    weather += here / points.length;
    peak = Math.max(peak, here);
    for (const kind of point.hazards) worst.set(kind, (worst.get(kind) ?? 0) + 1);
    const time = new Date(at + point.atSeconds * 1000);
    if (isNightDriving(time, point.point)) dark += 1 / points.length;
    if (time.getHours() < 6) late += 1 / points.length;
  }
  const rush = (ends.busyStart && rushHour(at) ? 12 : 0) + (ends.busyFinish && rushHour(at + seconds * 1000) ? 12 : 0);
  const score = Math.round(Math.max(0, 100 - weather - peak * 0.5 - dark * 14 - late * 16 - rush));
  const reasons: DepartureReason[] = [...worst.keys()].sort((a, b) => hazardMeta[a].rank - hazardMeta[b].rank);
  if (late > 0.25) reasons.push('late'); else if (dark > 0.4) reasons.push('dark');
  if (rush) reasons.push('rush');
  return { at, score, reasons: reasons.slice(0, 3) };
}

/** Şimdi, sonra her saat başı. En iyisi en yüksek puanlıdır; 3 puandan küçük fark için beklenmez, erken olan seçilir. */
export function rankDepartures(forecast: RouteForecast, now: number, seconds: number, ends: RouteEnds) {
  const first = Math.ceil(now / HOUR) * HOUR;
  const times = [now, ...Array.from({ length: BEST_WINDOW_HOURS }, (_, index) => first + index * HOUR).filter((at) => at - now > 20 * 60_000)];
  const hours = times.flatMap((at) => scoreDeparture(forecast, at, seconds, ends) ?? []);
  const top = Math.max(...hours.map((hour) => hour.score));
  const best = hours.find((hour) => hour.score >= top - 3);
  return best ? { hours, best } : undefined;
}

export async function bestDepartures(route: CalculatedRoute, signal?: AbortSignal) {
  const ends = { busyStart: inBusyCity(route.coordinates[0]), busyFinish: inBusyCity(route.coordinates[route.coordinates.length - 1]) };
  const now = Date.now();
  const forecast = await routeForecast(route, now + BEST_WINDOW_HOURS * HOUR + route.durationSeconds * 1000, signal);
  return rankDepartures(forecast, now, route.durationSeconds, ends);
}
