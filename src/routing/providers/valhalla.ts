import type { CalculatedRoute, GeoPoint, RouteMode, RouteStep } from '../types';
import { decodePolyline6 } from '../geo';
import { requestJson } from '../http';
import { keepSideOf, valhallaManeuverCue } from '../maneuvers';
import { requestRoutes } from '../queue';

/** Valhalla (valhalla1.openstreetmap.de): yürüyüş/patika (eğime göre süre), ücretli yoldan kaçınma, ücret bilgisi. */

type ValhallaSign = { exit_number_elements?: Array<{ text?: string }>; exit_toward_elements?: Array<{ text?: string }>; exit_branch_elements?: Array<{ text?: string }> };
type ValhallaManeuver = {
  instruction: string; length: number; time: number; begin_shape_index?: number; street_names?: string[]; type?: number;
  roundabout_exit_count?: number; sign?: ValhallaSign;
};
type ValhallaTrip = { summary: { time: number; length: number; has_toll?: boolean }; legs: Array<{ shape: string; maneuvers?: ValhallaManeuver[] }> };
type ValhallaResponse = { trip?: ValhallaTrip; alternates?: Array<{ trip: ValhallaTrip }> };

/** Sunucu adresi uygulamadan verilebilir (EXPO_PUBLIC_VALHALLA_URL); modül ortam değişkeni okumaz. */
let endpoint = 'https://valhalla1.openstreetmap.de/route';
export function setValhallaEndpoint(url?: string) { if (url) endpoint = url; }
/** Aynı sunucunun başka servisleri için (ör. sources_to_targets süre matrisi). */
export function valhallaService(name: string) { return endpoint.replace(/\/route\/?$/, '') + '/' + name; }

const texts = (items?: Array<{ text?: string }>) => (items ?? []).map((item) => item.text).filter(Boolean).slice(0, 2).join(', ') || undefined;

/** `startHeading`: gidiş yönü (derece); başlangıç bu yöne giden yola oturtulur (bkz. osrmRoutes). */
export async function valhallaRoutes(points: GeoPoint[], mode: RouteMode, tollFree: boolean, signal?: AbortSignal, timeoutMs = 20_000, alternatives = true, startHeading?: number): Promise<CalculatedRoute[]> {
  if (points.length < 2) throw new Error('Başlangıç ve varış konumlarını seç.');
  const useAlternatives = alternatives && points.length === 2;
  const origin = endpoint;
  const path = points.map(({ latitude, longitude }) => latitude + ',' + longitude).join(';');
  const heading = startHeading === undefined ? undefined : Math.round(((startHeading % 360) + 360) % 360);
  const key = 'valhalla:' + origin + ':' + mode + ':' + tollFree + ':' + useAlternatives + ':' + path + ':' + (heading ?? '');
  return requestRoutes(key, timeoutMs, signal, (active) => fetchRoutes(origin, points, mode, tollFree, useAlternatives, active, timeoutMs, heading));
}

async function fetchRoutes(origin: string, points: GeoPoint[], mode: RouteMode, tollFree: boolean, alternatives: boolean, signal: AbortSignal, timeoutMs: number, heading?: number) {
  const payload = {
    locations: points.map(({ latitude, longitude }, index) => ({
      lat: latitude, lon: longitude, type: 'break',
      ...(index === 0 && heading !== undefined ? { heading, heading_tolerance: 60 } : {}),
    })),
    costing: mode === 'Araç' ? 'auto' : mode === 'Bisiklet' ? 'bicycle' : 'pedestrian',
    date_time: mode === 'Araç' ? { type: 0 } : undefined,
    costing_options: mode === 'Araç' ? { auto: {
      ignore_access: false, ignore_oneways: false, ignore_restrictions: false, ignore_closures: false,
      ...(tollFree ? { exclude_tolls: true, use_tolls: 0 } : {}),
    } }
      : mode === 'Bisiklet' ? { bicycle: { bicycle_type: 'Hybrid' } }
        // Patika: zorluk 2'ye kadar (ölçüm: use_tracks:1 Sardes'te yolu 3,15 → 4,82 km uzatıyordu, eklenmedi).
        : { pedestrian: mode === 'Trekking' ? { max_hiking_difficulty: 2 } : {} },
    units: 'kilometers',
    language: 'tr-TR',
    alternates: alternatives ? 2 : 0,
  };
  let body: ValhallaResponse;
  try {
    body = await requestJson<ValhallaResponse>(origin + '?json=' + encodeURIComponent(JSON.stringify(payload)), {
      signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' },
    }, timeoutMs);
  } catch (error) {
    if (error instanceof Error && error.message === 'Servis yanıtı: 400') {
      throw new Error(tollFree ? 'Ücretli yol bilgisine göre uygun rota bulunamadı.' : mode === 'Araç' || mode === 'Bisiklet' ? 'Bu noktalar arasında rota bulunamadı.' : 'Bu noktalar arasında uygun yürüyüş rotası bulunamadı.');
    }
    throw error;
  }

  if (signal?.aborted) throw new Error('İptal edildi');
  const trips = [body.trip, ...(body.alternates ?? []).map((item) => item.trip)]
    .filter((trip): trip is ValhallaTrip => Boolean(trip && (!tollFree || trip.summary.has_toll !== true)));
  if (!trips.length) throw new Error(tollFree ? 'Ücretli yol bilgisine göre uygun rota bulunamadı.' : 'Bu noktalar arasında rota bulunamadı.');
  return trips.map((trip, index): CalculatedRoute => {
    const legShapes = trip.legs.map(({ shape }) => decodePolyline6(shape));
    return {
      id: 'valhalla-' + index,
      label: index === 0 ? 'Önerilen' : 'Alternatif ' + index,
      distanceMeters: trip.summary.length * 1000,
      durationSeconds: trip.summary.time,
      coordinates: legShapes.flatMap((shape, legIndex) => legIndex === 0 ? shape : shape.slice(1)),
      steps: trip.legs.flatMap(({ maneuvers }, legIndex) => (maneuvers ?? []).map((step): RouteStep => {
        const cue = valhallaManeuverCue(step.type, step.roundabout_exit_count);
        return {
          keepSide: keepSideOf(cue),
          // Valhalla'nın Türkçe talimatı bazen küçük harfle başlıyor ("sola dönün").
          instruction: step.instruction.charAt(0).toLocaleUpperCase('tr-TR') + step.instruction.slice(1),
          distanceMeters: step.length * 1000, durationSeconds: step.time,
          location: typeof step.begin_shape_index === 'number' ? legShapes[legIndex][step.begin_shape_index] : undefined,
          road: step.street_names?.join(' · ') || undefined,
          cue,
          waypoint: legIndex < trip.legs.length - 1 && (step.type === 4 || step.type === 5 || step.type === 6),
          toward: texts(step.sign?.exit_toward_elements) ?? texts(step.sign?.exit_branch_elements),
          exit: texts(step.sign?.exit_number_elements) ?? (step.roundabout_exit_count ? String(step.roundabout_exit_count) : undefined),
        };
      })),
      source: 'Valhalla',
      hasToll: trip.summary.has_toll === true,
    };
  });
}
