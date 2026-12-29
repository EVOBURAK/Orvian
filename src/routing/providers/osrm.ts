import type { CalculatedRoute, GeoPoint, Lane, RouteMode, RouteStep } from '../types';
import { decodePolyline6 } from '../geo';
import { requestJson } from '../http';
import { keepSideOf, navigationPhrases, osrmManeuverCue } from '../maneuvers';
import type { NavigationCue } from '../maneuvers';
import { requestRoutes } from '../queue';
import { avoidsUnpaved, estimateFromSpeeds, withRoads } from '../roads';
import { osrmService } from './endpoint';

/** FOSSGIS OSRM (routing.openstreetmap.de): araç, bisiklet, yürüyüş profilleri. Şerit + tabela + çıkış bilgisi verir. */

type OSRMIntersection = { location?: number[]; lanes?: Array<{ indications?: string[]; valid?: boolean }> };
type OSRMStep = {
  name?: string; ref?: string; mode?: string; distance: number; duration: number; geometry?: string;
  destinations?: string; exits?: string;
  maneuver?: { type?: string; modifier?: string; exit?: number; location?: number[] };
  intersections?: OSRMIntersection[];
};
type OSRMRoute = { distance: number; duration: number; legs?: Array<{ steps?: OSRMStep[]; annotation?: { speed?: number[] } }> };
type OSRMResponse = { code?: string; routes?: OSRMRoute[] };

/** Talimat cümle başı büyük harfle: "hafif sağa dön." kartta küçük harfle görünüyordu (2 Aralık). */
function stepInstruction(step: OSRMStep, cue?: NavigationCue) {
  const text = rawInstruction(step, cue);
  return text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1);
}

function rawInstruction(step: OSRMStep, cue?: NavigationCue) {
  const action = step.maneuver?.type || 'continue';
  const turnWords: Record<string, string> = {
    left: 'sola dön', slight_left: 'hafif sola dön', sharp_left: 'keskin sola dön',
    right: 'sağa dön', slight_right: 'hafif sağa dön', sharp_right: 'keskin sağa dön',
    straight: 'düz devam et', uturn: 'U dönüşü yap',
  };
  const turn = step.maneuver?.modifier ? turnWords[step.maneuver.modifier.replaceAll(' ', '_')] : undefined;
  const road = step.name ? ' ' + step.name + ' yolunda' : '';
  const toward = step.destinations ? ' (' + towardText(step.destinations) + ' yönü)' : '';
  if (action === 'arrive') return 'Varış noktasına ulaştın.';
  if (action === 'depart') return 'Yola çık' + road + '.';
  if (action === 'roundabout' || action === 'rotary') return 'Dönel kavşakta ' + (step.maneuver?.exit ? step.maneuver.exit + '. çıkıştan' : 'çıkıştan') + ' devam et' + toward + '.';
  if (action === 'turn') return (turn || 'Dön') + road + '.';
  if (action === 'merge') return 'Yola katıl' + road + '.';
  if (action === 'off ramp') return (step.exits ? step.exits + ' numaralı çıkıştan' : 'Çıkıştan') + ' ayrıl' + toward + '.';
  if (action === 'fork') return (turn || 'Yol ayrımında yönünü koru') + toward + road + '.';
  if (action === 'continue') return (turn || 'Düz devam et') + road + '.';
  if (cue && cue !== 'continue') return navigationPhrases[cue];
  if (action === 'new name') return step.name ? step.name + ' yoluna devam et.' : 'Yoluna devam et.';
  return 'Düz devam et' + road + '.';
}

/** "D550: İzmir, Manisa" → "İzmir, Manisa" (yol numarası road alanında zaten var). */
function towardText(destinations: string) {
  const text = destinations.includes(':') ? destinations.split(':').slice(1).join(':') : destinations;
  return text.split(',').map((part) => part.trim()).filter(Boolean).slice(0, 2).join(', ');
}

/** Manevra kavşağına yaklaşırken şeritler: OSRM'de adımın ilk kavşağı (manevranın yapıldığı yer). */
function lanesOf(step: OSRMStep): Lane[] | undefined {
  const lanes = step.intersections?.[0]?.lanes;
  if (!lanes?.length || lanes.length < 2) return undefined;
  const parsed = lanes.map((lane) => ({ indications: lane.indications?.length ? lane.indications : ['straight'], valid: Boolean(lane.valid) }));
  // Hepsi geçerli ya da hiçbiri değilse şerit seçmek gerekmiyor: gösterme.
  const valid = parsed.filter((lane) => lane.valid).length;
  return valid > 0 && valid < parsed.length ? parsed : undefined;
}

/**
 * `startHeading`: gidiş yönü (derece). Verilirse başlangıç yalnız o yöne giden yola oturtulur (±60°). Yönsüz istekte
 * bölünmüş yolda/otoyolda başlangıç karşı şeride oturabiliyor, yeniden rota "U dönüşü yap" diye başlıyordu.
 */
export async function osrmRoutes(points: GeoPoint[], mode: RouteMode, signal?: AbortSignal, alternatives = true, timeoutMs = 12_000, startHeading?: number): Promise<CalculatedRoute[]> {
  if (points.length < 2) throw new Error('Başlangıç ve varış konumlarını seç.');
  const useAlternatives = alternatives && points.length === 2;
  const path = points.map((point) => point.longitude.toFixed(6) + ',' + point.latitude.toFixed(6)).join(';');
  const heading = startHeading === undefined ? undefined : Math.round(((startHeading % 360) + 360) % 360);
  const bearings = heading === undefined ? '' : '&bearings=' + heading + ',60' + ';'.repeat(points.length - 1);
  const key = 'osrm:' + mode + ':' + useAlternatives + ':' + avoidsUnpaved() + ':' + path + bearings;
  return requestRoutes(key, timeoutMs, signal, (active) => fetchRoutes(path + '?', bearings, mode, useAlternatives, active, timeoutMs));
}

/**
 * Rota çizgisi adımların çizgilerinden kurulur: `overview=full` aynı çizgiyi ikinci kez indiriyordu (24 Aralık ölçümü:
 * 216 rotanın 216'sında birebir aynı). Parça hızları (annotations=speed) ve kavşak yerleri yol ölçüsüne girer (roads.ts).
 */
function readGeometry(route: OSRMRoute) {
  const coordinates: GeoPoint[] = [];
  const crossings: number[] = [];
  const ferries: Array<{ from: number; to: number; seconds: number }> = [];
  for (const leg of route.legs ?? []) {
    for (const step of leg.steps ?? []) {
      if (!step.geometry || (step.maneuver?.type === 'arrive' && coordinates.length)) continue;
      const line = decodePolyline6(step.geometry);
      const start = Math.max(0, coordinates.length - 1);
      for (let index = coordinates.length ? 1 : 0; index < line.length; index += 1) coordinates.push(line[index]);
      let cursor = 0;
      for (const { location } of step.intersections ?? []) {
        if (location?.length !== 2) continue;
        let at = cursor;
        while (at < line.length && (Math.abs(line[at].latitude - location[1]) > 2e-6 || Math.abs(line[at].longitude - location[0]) > 2e-6)) at += 1;
        if (at >= line.length) continue;
        cursor = at;
        crossings.push(start + at);
      }
      if (step.mode === 'ferry') ferries.push({ from: start, to: coordinates.length - 1, seconds: step.duration });
    }
  }
  return { coordinates, crossings, ferries };
}

async function fetchRoutes(path: string, bearings: string, mode: RouteMode, alternatives: boolean, signal: AbortSignal, timeoutMs: number) {
  const profile = mode === 'Araç' ? 'routed-car' : mode === 'Bisiklet' ? 'routed-bike' : 'routed-foot';
  const url = osrmService(profile, 'route') + path
    + 'alternatives=' + (alternatives ? '3' : 'false') + '&steps=true&overview=false&geometries=polyline6' + (mode === 'Araç' ? '&annotations=speed' : '') + bearings;
  const body = await requestJson<OSRMResponse>(url, { signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' } }, timeoutMs, 'osrm');
  if (signal?.aborted) throw new Error('İptal edildi');
  if (body.code !== 'Ok' || !body.routes?.length) throw new Error('Bu noktalar arasında rota bulunamadı.');
  return body.routes.map((item, index): CalculatedRoute => {
    const { coordinates, crossings, ferries } = readGeometry(item);
    const route = toRoute(item, index, coordinates);
    if (mode !== 'Araç') return route;
    const speeds = (item.legs ?? []).flatMap((leg) => leg.annotation?.speed ?? []);
    // Hız dizisi çizgiyle birebir değilse (beklenmeyen yanıt) servisin kendi süresi kalır.
    return speeds.length === coordinates.length - 1 ? withRoads(route, estimateFromSpeeds(coordinates, speeds, crossings, ferries)) : route;
  });
}

function toRoute(item: OSRMRoute, index: number, coordinates: GeoPoint[]): CalculatedRoute {
  return {
    id: 'route-' + index,
    label: index === 0 ? 'Önerilen' : 'Alternatif ' + index,
    distanceMeters: item.distance,
    durationSeconds: item.duration,
    coordinates,
    steps: (item.legs ?? []).flatMap((leg, legIndex, legs) => (leg.steps ?? []).map((step, stepIndex, steps): RouteStep => {
      const cue = osrmManeuverCue(step.maneuver, step.mode, steps[stepIndex - 1]?.mode);
      const position = step.maneuver?.location;
      const roundabout = step.maneuver?.type === 'roundabout' || step.maneuver?.type === 'rotary';
      return {
        instruction: stepInstruction(step, cue),
        distanceMeters: step.distance,
        durationSeconds: step.duration,
        location: position?.length === 2 ? { latitude: position[1], longitude: position[0] } : undefined,
        road: [step.ref, step.name].filter(Boolean).join(' · ') || undefined,
        cue,
        waypoint: legIndex < legs.length - 1 && step.maneuver?.type === 'arrive',
        lanes: lanesOf(step),
        keepSide: keepSideOf(cue),
        toward: step.destinations ? towardText(step.destinations) : undefined,
        exit: step.exits?.split(';')[0] || (roundabout && step.maneuver?.exit ? String(step.maneuver.exit) : undefined),
      };
    })),
  };
}
