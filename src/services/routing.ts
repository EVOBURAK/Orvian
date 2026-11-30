import type { GeoPoint } from './geocoding';
import { requestJson } from './request';
import { navigationPhrases, osrmManeuverCue, valhallaManeuverCue } from './navigationManeuvers';
import type { NavigationCue } from './navigationManeuvers';

export type RouteMode = 'Araç' | 'Bisiklet' | 'Yaya' | 'Trekking';
export type RouteStep = {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  location?: GeoPoint;
  road?: string;
  cue?: NavigationCue;
  waypoint?: boolean;
};
export type CalculatedRoute = {
  id: string;
  label: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: GeoPoint[];
  steps: RouteStep[];
  source?: 'Valhalla';
  /** Valhalla'dan geliyorsa: rotada ücretli kesim var mı (OSRM bu bilgiyi vermez). */
  hasToll?: boolean;
};

type OSRMStep = { name?: string; ref?: string; mode?: string; distance: number; duration: number; maneuver?: { type?: string; modifier?: string; exit?: number; location?: number[] } };
type OSRMResponse = {
  code?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: { coordinates?: number[][] };
    legs?: Array<{ steps?: OSRMStep[] }>;
  }>;
};

const routeCache = new Map<string, { expiresAt: number; routes: CalculatedRoute[] }>();
let lastRouteAt = 0;
let routeQueue: Promise<void> = Promise.resolve();

// İptal edilmiş (kullanıcı başka rota istedi) istekler sırada yer tutmaz: eskiden her biri yeni rotayı 1 sn geciktiriyordu.
function waitForRouteSlot(signal?: AbortSignal) {
  const next = routeQueue.then(async () => {
    if (signal?.aborted) return;
    const wait = Math.max(0, 1_000 - (Date.now() - lastRouteAt));
    if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
    if (!signal?.aborted) lastRouteAt = Date.now();
  });
  routeQueue = next.catch(() => undefined);
  return next;
}

function stepInstruction(step: OSRMStep, cue?: NavigationCue) {
  const action = step.maneuver?.type || 'continue';
  const turnWords: Record<string, string> = {
    left: 'sola dön', slight_left: 'hafif sola dön', sharp_left: 'keskin sola dön',
    right: 'sağa dön', slight_right: 'hafif sağa dön', sharp_right: 'keskin sağa dön',
    straight: 'düz devam et', uturn: 'U dönüşü yap',
  };
  const turn = step.maneuver?.modifier ? turnWords[step.maneuver.modifier.replaceAll(' ', '_')] : undefined;
  const road = step.name ? ' ' + step.name + ' yolunda' : '';
  if (action === 'arrive') return 'Varış noktasına ulaştın.';
  if (action === 'depart') return 'Yola çık' + road + '.';
  if (action === 'roundabout') return 'Dönel kavşakta ' + (step.maneuver?.exit ? step.maneuver.exit + '. çıkıştan' : 'çıkıştan') + ' devam et.';
  if (action === 'turn') return (turn || 'Dön') + road + '.';
  if (action === 'merge') return 'Yola katıl' + road + '.';
  if (action === 'fork') return (turn || 'Yol ayrımında yönünü koru') + road + '.';
  if (action === 'continue') return (turn || 'Düz devam et') + road + '.';
  if (cue && cue !== 'continue') return navigationPhrases[cue];
  if (action === 'new name') return step.name ? step.name + ' yoluna devam et.' : 'Yoluna devam et.';
  return 'Düz devam et' + road + '.';
}

export async function calculateOSMRoutes(points: GeoPoint[], mode: RouteMode, signal?: AbortSignal, alternatives = true): Promise<CalculatedRoute[]> {
  if (points.length < 2) throw new Error('Başlangıç ve varış konumlarını seç.');
  const key = mode + ':' + (alternatives ? 'alt:' : 'one:') + points.map((point) => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5)).join(';');
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.routes;

  await waitForRouteSlot(signal);
  if (signal?.aborted) throw new Error('İptal edildi');
  const profile = mode === 'Araç' ? 'routed-car' : mode === 'Bisiklet' ? 'routed-bike' : 'routed-foot';
  const path = points.map((point) => point.longitude.toFixed(6) + ',' + point.latitude.toFixed(6)).join(';');
  const url = 'https://routing.openstreetmap.de/' + profile + '/route/v1/driving/' + path
    + '?alternatives=' + (alternatives && points.length === 2 ? '3' : 'false') + '&steps=true&overview=full&geometries=geojson';
  const body = await requestJson<OSRMResponse>(url, {
    signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' },
  }, 12_000);
  if (body.code !== 'Ok' || !body.routes?.length) throw new Error('Bu noktalar arasında rota bulunamadı.');
  const routes = body.routes.map((item, index): CalculatedRoute => ({
    id: 'route-' + index,
    label: index === 0 ? 'Önerilen' : 'Alternatif ' + index,
    distanceMeters: item.distance,
    durationSeconds: item.duration,
    coordinates: (item.geometry?.coordinates ?? []).map(([longitude, latitude]) => ({ latitude, longitude })),
    steps: (item.legs ?? []).flatMap((leg, legIndex, legs) => (leg.steps ?? []).map((step, stepIndex, steps) => {
      const cue = osrmManeuverCue(step.maneuver, step.mode, steps[stepIndex - 1]?.mode);
      const position = step.maneuver?.location;
      return {
        instruction: stepInstruction(step, cue),
        distanceMeters: step.distance,
        durationSeconds: step.duration,
        location: position?.length === 2 ? { latitude: position[1], longitude: position[0] } : undefined,
        road: [step.ref, step.name].filter(Boolean).join(' · ') || undefined,
        cue,
        waypoint: legIndex < legs.length - 1 && step.maneuver?.type === 'arrive',
      };
    })),
  }));
  routeCache.set(key, { expiresAt: Date.now() + 5 * 60 * 1000, routes });
  return routes;
}

type ValhallaTrip = {
  summary: { time: number; length: number; has_toll?: boolean };
  legs: Array<{ shape: string; maneuvers?: Array<{ instruction: string; length: number; time: number; begin_shape_index?: number; street_names?: string[]; type?: number; roundabout_exit_count?: number }> }>;
};
type ValhallaResponse = { trip?: ValhallaTrip; alternates?: Array<{ trip: ValhallaTrip }> };

function decodePolyline6(shape: string): GeoPoint[] {
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  function readDelta() {
    let result = 0;
    let shift = 0;
    let value: number;
    do {
      if (index >= shape.length || shift > 30) throw new Error('Rota çizgisi okunamadı.');
      value = shape.charCodeAt(index++) - 63;
      result |= (value & 31) << shift;
      shift += 5;
    } while (value >= 32);
    return (result & 1) === 1 ? ~(result >>> 1) : result >>> 1;
  }
  const points: GeoPoint[] = [];
  while (index < shape.length) {
    latitude += readDelta();
    longitude += readDelta();
    points.push({ latitude: latitude / 1e6, longitude: longitude / 1e6 });
  }
  return points;
}

const definiteFailure = (error: unknown, signal?: AbortSignal) =>
  Boolean(signal?.aborted || (error instanceof Error && /rota bulunamadı|konumlarını seç|yürüyüş rotası bulunamadı/i.test(error.message)));

/**
 * `alternatives: false`: yalnızca en iyi rota (navigasyonda yeniden rota için: daha küçük cevap, daha hızlı).
 *
 * Servis seçimi 1 Aralık 2026'da gerçek isteklerle ölçülerek değiştirildi:
 *  - Araç: eskiden önce Valhalla kullanılıyordu ve rotayı sürekli uzatıyordu (Manisa → Sardes 66,3 km / OSRM 63,1 km;
 *    Manisa → Aigai 52,6 km / OSRM 46,9 km, %12 uzun). Artık önce OSRM; Valhalla'nın rotaları (ücret bilgisiyle)
 *    findMoreRoutes ile alternatif olarak eklenir. Ücretli yoldan kaçınma yalnız Valhalla'da var.
 *  - Yaya: OSRM yürüyüş profili yokuşu hesaba katmıyor, süreleri gerçek dışı (Ayder → Yukarı Kavrun 8,5 km yokuş
 *    için 40 dk = saatte 12,7 km). Mesafe iki serviste aynı; artık önce Valhalla (eğime göre süre: 217 dk), OSRM yedek.
 *  - Trekking (patika): Valhalla, patika ve toprak yolları tercih eder; Valhalla düşerse OSRM yürüyüş yedeği.
 */
export async function calculateRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal?: AbortSignal, options: { alternatives?: boolean } = {}) {
  const tollFree = mode === 'Araç' && avoidTolls;
  const alternatives = options.alternatives ?? true;
  if (tollFree) return calculateValhallaRoutes(points, mode, true, signal, 20_000, alternatives);
  if (mode === 'Araç' || mode === 'Bisiklet') {
    try {
      return await calculateOSMRoutes(points, mode, signal, alternatives);
    } catch (error) {
      // OSRM yavaş/kapalıysa (rota "yok" değilse) aynı rotayı Valhalla ile hesapla.
      if (definiteFailure(error, signal)) throw error;
      return calculateValhallaRoutes(points, mode, false, signal, 20_000, alternatives);
    }
  }
  try {
    return await calculateValhallaRoutes(points, mode, false, signal, mode === 'Trekking' ? 20_000 : 8_000, alternatives);
  } catch (error) {
    if (signal?.aborted) throw error;
    // Valhalla patikada yol bulamazsa da OSRM yürüyüş ağıyla bir kez dene (farklı yol ağı yorumu).
    try {
      return await calculateOSMRoutes(points, 'Yaya', signal, alternatives);
    } catch {
      throw error;
    }
  }
}

async function calculateValhallaRoutes(points: GeoPoint[], mode: RouteMode, tollFree: boolean, signal?: AbortSignal, timeoutMs = 20_000, alternatives = true) {
  if (points.length < 2) throw new Error('Başlangıç ve varış konumlarını seç.');
  const key = 'valhalla:' + mode + ':' + tollFree + ':' + alternatives + ':' + JSON.stringify(points);
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.routes;

  await waitForRouteSlot(signal);
  if (signal?.aborted) throw new Error('İptal edildi');
  const payload = {
    locations: points.map(({ latitude, longitude }) => ({ lat: latitude, lon: longitude, type: 'break' })),
    costing: mode === 'Araç' ? 'auto' : mode === 'Bisiklet' ? 'bicycle' : 'pedestrian',
    date_time: mode === 'Araç' ? { type: 0 } : undefined,
    costing_options: mode === 'Araç' ? { auto: {
      ignore_access: false, ignore_oneways: false, ignore_restrictions: false, ignore_closures: false,
      ...(tollFree ? { exclude_tolls: true, use_tolls: 0 } : {}),
    } }
      : mode === 'Bisiklet' ? { bicycle: { bicycle_type: 'Hybrid' } }
        : { pedestrian: mode === 'Trekking' ? { max_hiking_difficulty: 2 } : {} },
    units: 'kilometers',
    language: 'tr-TR',
    alternates: alternatives && points.length === 2 ? 2 : 0,
  };
  const endpoint = process.env.EXPO_PUBLIC_VALHALLA_URL || 'https://valhalla1.openstreetmap.de/route';
  let body: ValhallaResponse;
  try {
    body = await requestJson<ValhallaResponse>(endpoint + '?json=' + encodeURIComponent(JSON.stringify(payload)), {
      signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' },
    }, timeoutMs);
  } catch (error) {
    if (error instanceof Error && error.message === 'Servis yanıtı: 400') {
      throw new Error(tollFree ? 'Ücretli yol bilgisine göre uygun rota bulunamadı.' : mode === 'Araç' || mode === 'Bisiklet' ? 'Bu noktalar arasında rota bulunamadı.' : 'Bu noktalar arasında uygun yürüyüş rotası bulunamadı.');
    }
    throw error;
  }

  const trips = [body.trip, ...(body.alternates ?? []).map((item) => item.trip)]
    .filter((trip): trip is ValhallaTrip => Boolean(trip && (!tollFree || trip.summary.has_toll !== true)));
  if (!trips.length) throw new Error(tollFree ? 'Ücretli yol bilgisine göre uygun rota bulunamadı.' : 'Bu noktalar arasında rota bulunamadı.');
  const routes: CalculatedRoute[] = trips.map((trip, index) => ({
    id: 'valhalla-' + index,
    label: index === 0 ? 'Önerilen' : 'Alternatif ' + index,
    distanceMeters: trip.summary.length * 1000,
    durationSeconds: trip.summary.time,
    coordinates: trip.legs.flatMap(({ shape }, legIndex) => decodePolyline6(shape).slice(legIndex === 0 ? 0 : 1)),
    steps: trip.legs.flatMap(({ shape, maneuvers }, legIndex) => {
      const legShape = decodePolyline6(shape);
      return (maneuvers ?? []).map((step) => ({
        instruction: step.instruction, distanceMeters: step.length * 1000, durationSeconds: step.time,
        location: typeof step.begin_shape_index === 'number' ? legShape[step.begin_shape_index] : undefined,
        road: step.street_names?.join(' · ') || undefined,
        cue: valhallaManeuverCue(step.type, step.roundabout_exit_count),
        waypoint: legIndex < trip.legs.length - 1 && (step.type === 4 || step.type === 5 || step.type === 6),
      }));
    }),
    source: 'Valhalla',
    hasToll: trip.summary.has_toll === true,
  }));
  routeCache.set(key, { expiresAt: Date.now() + 5 * 60 * 1000, routes });
  return routes;
}

export function formatDistance(meters: number) {
  return meters >= 1_000 ? (meters / 1_000).toFixed(meters >= 10_000 ? 0 : 1) + ' km' : Math.round(meters / 10) * 10 + ' m';
}

export function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return minutes + ' dk';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours + ' sa' + (remainder ? ' ' + remainder + ' dk' : '');
}

/** Yol tarifi adımı için ikon: talimat metninden (OSRM ve Valhalla Türkçe çıktıları) dönüş yönü çıkarılır. */
export function stepIcon(instruction: string): 'navigate' | 'flag' | 'arrow-back' | 'arrow-forward' | 'arrow-up' | 'return-down-back' | 'sync' | 'git-merge-outline' | 'git-branch-outline' {
  const text = instruction.toLocaleLowerCase('tr-TR');
  if (/varış|ulaştın|hedef/.test(text)) return 'flag';
  if (/yola çık|başlayın|^başla/.test(text)) return 'navigate';
  if (/u dönüşü|geri dön/.test(text)) return 'return-down-back';
  if (/kavşak|döner/.test(text)) return 'sync';
  if (/sola|soldan|sol /.test(text)) return 'arrow-back';
  if (/sağa|sağdan|sağ /.test(text)) return 'arrow-forward';
  if (/katıl/.test(text)) return 'git-merge-outline';
  if (/ayrım|çatal/.test(text)) return 'git-branch-outline';
  return 'arrow-up';
}

/** Şimdi yola çıkılırsa tahmini varış saati. */
export function arrivalTime(seconds: number, from = new Date()) {
  const arrival = new Date(from.getTime() + seconds * 1000);
  const sameDay = arrival.toDateString() === from.toDateString();
  const time = String(arrival.getHours()).padStart(2, '0') + ':' + String(arrival.getMinutes()).padStart(2, '0');
  return sameDay ? time : time + ' (+' + Math.round((arrival.getTime() - from.getTime()) / 86_400_000) + ' gün)';
}

/** Alternatifin önerilene göre farkı: "+6 dk", "−3 dk", "aynı". */
export function durationDelta(seconds: number, baseline: number) {
  const minutes = Math.round((seconds - baseline) / 60);
  if (minutes === 0) return 'aynı süre';
  return (minutes > 0 ? '+' : '−') + formatDuration(Math.abs(minutes) * 60);
}

/** İki rota aynı güzergâh mı? B'nin noktalarının %88'i A'ya 300 m'den yakınsa aynı sayılır. */
function sameCorridor(a: CalculatedRoute, b: CalculatedRoute) {
  if (Math.abs(a.distanceMeters - b.distanceMeters) > Math.max(a.distanceMeters, b.distanceMeters) * 0.12) return false;
  const thin = (points: GeoPoint[], count: number) => {
    const step = Math.max(1, Math.floor(points.length / count));
    return points.filter((_, index) => index % step === 0);
  };
  const reference = thin(a.coordinates, 500);
  const probe = thin(b.coordinates, 40);
  const cosine = Math.cos(((a.coordinates[0]?.latitude ?? 0) * Math.PI) / 180);
  const near = (point: GeoPoint) => reference.some((other) => {
    const dLat = (point.latitude - other.latitude) * 111_320;
    const dLon = (point.longitude - other.longitude) * 111_320 * cosine;
    return dLat * dLat + dLon * dLon < 300 * 300;
  });
  return probe.filter(near).length >= probe.length * 0.88;
}

/** Rotalara anlamlı adlar: En hızlı, En kısa, Ücretsiz yol, Alternatif n. İlk (önerilen) rota yerinde kalır. */
export function labelRoutes(routes: CalculatedRoute[]): CalculatedRoute[] {
  if (routes.length < 2) return routes.map((route) => ({ ...route, label: 'Önerilen' }));
  const fastest = routes.reduce((best, route) => (route.durationSeconds < best.durationSeconds ? route : best));
  const shortest = routes.reduce((best, route) => (route.distanceMeters < best.distanceMeters ? route : best));
  const someToll = routes.some((route) => route.hasToll === true);
  let other = 0;
  return routes.map((route) => {
    let label: string;
    if (route === fastest) label = 'En hızlı';
    else if (route === shortest && shortest.distanceMeters < fastest.distanceMeters * 0.98) label = 'En kısa';
    else if (someToll && route.hasToll === false) label = 'Ücretsiz yol';
    else label = 'Alternatif ' + (other += 1);
    return { ...route, label };
  });
}

/**
 * Daha fazla alternatif yol: OSRM uzun rotalarda çoğu zaman tek rota döndürür. Valhalla'dan 2 alternatif
 * (araçta ayrıca ücretli yolu olmayan bir seçenek) istenir; aynı güzergâhın kopyaları elenir. En fazla 4 rota.
 * Yalnızca ara durak yokken (iki nokta) çalışır; hata olursa eldeki rotalar aynen döner.
 */
export async function findMoreRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, base: CalculatedRoute[], signal?: AbortSignal) {
  if (points.length !== 2 || (mode !== 'Araç' && mode !== 'Bisiklet') || !base.length) return labelRoutes(base);
  const requests: Array<Promise<CalculatedRoute[]>> = [calculateValhallaRoutes(points, mode, mode === 'Araç' && avoidTolls, signal)];
  if (mode === 'Araç' && !avoidTolls) requests.push(calculateValhallaRoutes(points, mode, true, signal));
  const settled = await Promise.allSettled(requests);
  const merged = [...base];
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const route of result.value) {
      if (avoidTolls && route.hasToll) continue;
      // Ücret bilgisini aynı güzergâhtaki OSRM rotasına da aktar.
      const twin = merged.find((existing) => sameCorridor(existing, route));
      if (twin) { if (twin.hasToll === undefined && route.hasToll !== undefined) merged[merged.indexOf(twin)] = { ...twin, hasToll: route.hasToll }; continue; }
      if (merged.length < 4) merged.push({ ...route, id: 'more-' + merged.length });
    }
  }
  if (signal?.aborted) throw new Error('İptal edildi');
  return labelRoutes(merged);
}
