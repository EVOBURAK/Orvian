import type { CalculatedRoute, GeoPoint, RouteMode, RouteStep } from '../types';
import { decodePolyline6 } from '../geo';
import { requestJson } from '../http';
import { serviceDown } from '../health';
import { keepSideOf, valhallaManeuverCue } from '../maneuvers';
import { requestRoutes, waitForServiceSlot } from '../queue';
import { avoidsUnpaved, estimateFromManeuvers, withRoads } from '../roads';
import { valhallaEndpoint } from './endpoint';

/** Valhalla (valhalla1.openstreetmap.de): yürüyüş/patika (eğime göre süre), ücretli yoldan kaçınma, ücret bilgisi. */

type ValhallaSign = { exit_number_elements?: Array<{ text?: string }>; exit_toward_elements?: Array<{ text?: string }>; exit_branch_elements?: Array<{ text?: string }> };
type ValhallaManeuver = {
  instruction: string; length: number; time: number; begin_shape_index?: number; end_shape_index?: number; street_names?: string[]; type?: number;
  roundabout_exit_count?: number; sign?: ValhallaSign; rough?: boolean;
};
type ValhallaTrip = { summary: { time: number; length: number; has_toll?: boolean }; legs: Array<{ shape: string; maneuvers?: ValhallaManeuver[] }> };
type ValhallaResponse = { trip?: ValhallaTrip; alternates?: Array<{ trip: ValhallaTrip }> };

/**
 * Araç ayarları (24 Aralık 2026, 164 gerçek yolculukta ölçüldü): tarla yolu ve yaşam sokağı istenmez, site/otopark içi
 * servis yolu 60 sn, her dönüş 10 sn sayılır. Varsayılan ayar mahalle aralarından kestirmeye çok kolay giriyordu.
 */
const DRIVING = { use_tracks: 0, use_living_streets: 0, service_penalty: 60, maneuver_penalty: 10 };

const texts = (items?: Array<{ text?: string }>) => (items ?? []).map((item) => item.text).filter(Boolean).slice(0, 2).join(', ') || undefined;

/**
 * `startHeading`: gidiş yönü (derece); başlangıç bu yöne giden yola oturtulur (bkz. osrmRoutes). Araçta toprak yol
 * istenmez (ayar açıksa); hedefe yalnız toprak yol gidiyorsa sınır kaldırılıp yeniden sorulur.
 * `realRoadEnd`: rota yere en yakın GERÇEK yolda (mahalle sokağı ve üstü) biter; tarla ve servis yoluna oturtulmaz.
 */
export async function valhallaRoutes(points: GeoPoint[], mode: RouteMode, tollFree: boolean, signal?: AbortSignal, timeoutMs = 20_000, alternatives = true, startHeading?: number, realRoadEnd = false): Promise<CalculatedRoute[]> {
  if (points.length < 2) throw new Error('Başlangıç ve varış konumlarını seç.');
  // Sunucu cevap vermiyorsa beklenmez (health.ts). Ücretsiz yol yalnız buradan gelir: o istek yine denenir.
  if (serviceDown('valhalla') && !tollFree) throw new Error('Rota servisi şu an cevap vermiyor.');
  const useAlternatives = alternatives && points.length === 2;
  const origin = valhallaEndpoint();
  const paved = mode === 'Araç' && avoidsUnpaved();
  const path = points.map(({ latitude, longitude }) => latitude + ',' + longitude).join(';');
  const heading = startHeading === undefined ? undefined : Math.round(((startHeading % 360) + 360) % 360);
  const key = 'valhalla:' + origin + ':' + mode + ':' + tollFree + ':' + paved + ':' + useAlternatives + ':' + path + ':' + (heading ?? '') + (realRoadEnd ? ':yol' : '');
  return requestRoutes(key, timeoutMs, signal, async (active) => {
    try {
      return await fetchRoutes(origin, points, mode, tollFree, useAlternatives, active, timeoutMs, heading, paved, realRoadEnd);
    } catch (error) {
      if (!paved || realRoadEnd || active.aborted || !(error instanceof NoRouteError)) throw error;
      await waitForServiceSlot('valhalla', active);
      return fetchRoutes(origin, points, mode, tollFree, useAlternatives, active, timeoutMs, heading, false);
    }
  });
}

class NoRouteError extends Error {}

async function fetchRoutes(origin: string, points: GeoPoint[], mode: RouteMode, tollFree: boolean, alternatives: boolean, signal: AbortSignal, timeoutMs: number,
  heading: number | undefined, paved: boolean, realRoadEnd = false) {
  const payload = {
    locations: points.map(({ latitude, longitude }, index) => ({
      lat: latitude, lon: longitude, type: 'break',
      ...(index === 0 && heading !== undefined ? { heading, heading_tolerance: 60 } : {}),
      ...(realRoadEnd && index === points.length - 1 ? { search_filter: { min_road_class: 'residential' } } : {}),
    })),
    costing: mode === 'Araç' ? 'auto' : mode === 'Bisiklet' ? 'bicycle' : 'pedestrian',
    // date_time gönderilmez: verilince sunucu alternatif rota üretmiyor (24 Aralık 2026 ölçümü: hep 0).
    costing_options: mode === 'Araç' ? { auto: {
      ...DRIVING,
      ...(paved ? { exclude_unpaved: true } : {}),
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
    }, timeoutMs, 'valhalla');
  } catch (error) {
    if (error instanceof Error && error.message === 'Servis yanıtı: 400') {
      throw new NoRouteError(tollFree ? 'Ücretli yol bilgisine göre uygun rota bulunamadı.' : mode === 'Araç' || mode === 'Bisiklet' ? 'Bu noktalar arasında rota bulunamadı.' : 'Bu noktalar arasında uygun yürüyüş rotası bulunamadı.');
    }
    throw error;
  }

  if (signal?.aborted) throw new Error('İptal edildi');
  const trips = [body.trip, ...(body.alternates ?? []).map((item) => item.trip)]
    .filter((trip): trip is ValhallaTrip => Boolean(trip && (!tollFree || trip.summary.has_toll !== true)));
  if (!trips.length) throw new NoRouteError(tollFree ? 'Ücretli yol bilgisine göre uygun rota bulunamadı.' : 'Bu noktalar arasında rota bulunamadı.');
  return trips.map((trip, index): CalculatedRoute => {
    const legShapes = trip.legs.map(({ shape }) => decodePolyline6(shape));
    const route: CalculatedRoute = {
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
    if (mode !== 'Araç') return route;
    // Yol ölçüsü: manevraların nokta aralıkları birleşik çizgide (ayaklar uç uca, ortak nokta tek).
    let base = 0;
    const spans = trip.legs.flatMap(({ maneuvers }, legIndex) => {
      const offset = base;
      base += legShapes[legIndex].length - 1;
      return (maneuvers ?? []).flatMap((step) => typeof step.begin_shape_index === 'number' && typeof step.end_shape_index === 'number' && step.end_shape_index > step.begin_shape_index
        ? [{ from: offset + step.begin_shape_index, to: offset + step.end_shape_index, seconds: step.time, rough: step.rough, ferry: step.type === 28 }] : []);
    });
    return spans.length ? withRoads(route, estimateFromManeuvers(route.coordinates, spans)) : route;
  });
}
