import type { CalculatedRoute, GeoPoint, RouteMode } from './types';
import { osrmRoutes } from './providers/osrm';
import { valhallaRoutes } from './providers/valhalla';

const definiteFailure = (error: unknown, signal?: AbortSignal) =>
  Boolean(signal?.aborted || (error instanceof Error && /rota bulunamadı|konumlarını seç|yürüyüş rotası bulunamadı/i.test(error.message)));

const primarySingleTimeout = 7_000;
const fallbackSingleTimeout = 12_000;

/**
 * Rota hesapla. `alternatives: false`: yalnız en iyi rota (navigasyonda yeniden rota için).
 *
 * Servis seçimi 1 Aralık 2026'da gerçek isteklerle ölçülerek belirlendi:
 *  - Araç/Bisiklet: önce OSRM. Valhalla araçta sürekli uzun (Manisa → Aigai 52,6 / 46,9 km); onun rotaları
 *    findMoreRoutes ile ücret bilgisiyle alternatif olur. Ücretli yoldan kaçınma yalnız Valhalla'da.
 *  - Yaya/Trekking: önce Valhalla (eğime göre süre: 8,5 km yokuşa 217 dk; OSRM 40 dk diyordu), OSRM yedek.
 */
export async function calculateRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal?: AbortSignal, options: { alternatives?: boolean; heading?: number } = {}) {
  const heading = options.heading;
  // Yönlü istek (yeniden rota) bulamazsa yönsüz bir kez daha denenir: yanlış ölçülmüş bir yön rotasız bırakmasın.
  if (heading !== undefined) {
    try {
      return await routeWith(points, mode, avoidTolls, signal, options.alternatives ?? true, heading);
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return routeWith(points, mode, avoidTolls, signal, options.alternatives ?? true, undefined);
}

async function routeWith(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal: AbortSignal | undefined, alternatives: boolean, heading: number | undefined) {
  const tollFree = mode === 'Araç' && avoidTolls;
  if (tollFree) return dropDetours(await valhallaRoutes(points, mode, true, signal, 20_000, alternatives, heading));
  if (mode === 'Araç' || mode === 'Bisiklet') {
    // İki noktalı rota (ilk önizleme, yeniden rota): OSRM takılırsa yedeğe daha çabuk geç.
    const singleLeg = points.length === 2;
    try {
      return dropDetours(await osrmRoutes(points, mode, signal, alternatives, singleLeg ? primarySingleTimeout : undefined, heading));
    } catch (error) {
      if (definiteFailure(error, signal)) throw error;
      return dropDetours(await valhallaRoutes(points, mode, false, signal, singleLeg ? fallbackSingleTimeout : 20_000, alternatives, heading));
    }
  }
  try {
    return dropDetours(await valhallaRoutes(points, mode, false, signal, mode === 'Trekking' ? 20_000 : 8_000, alternatives, heading));
  } catch (error) {
    if (signal?.aborted) throw error;
    try {
      return dropDetours(await osrmRoutes(points, 'Yaya', signal, alternatives, undefined, heading));
    } catch {
      throw error;
    }
  }
}

/**
 * En hızlı rotadan %50'den uzun süren seçenekleri at (ilk rota her zaman kalır). 6 Aralık 2026 ölçümü: İstanbul →
 * Ankara 443 km'lik rotanın yanında 742 km'lik "Ücretsiz yol" öneriliyordu.
 */
export function dropDetours(routes: CalculatedRoute[]) {
  if (routes.length < 2) return routes;
  const fastest = Math.min(...routes.map((route) => route.durationSeconds));
  return routes.filter((route, index) => index === 0 || route.durationSeconds <= fastest * 1.5);
}

/** İki rota aynı güzergâh mı? B'nin noktalarının %88'i A'ya 300 m'den yakınsa aynı sayılır. */
export function sameCorridor(a: CalculatedRoute, b: CalculatedRoute) {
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
 * "Güvenli ve kısa" önerisi (9 Aralık 2026): kullanıcı bir seçenek seçmedikçe kendiliğinden seçilen rota.
 * Eskiden her zaman ilk gelen (OSRM'nin en hızlı) rota seçiliydi; çok az daha hızlı ama belirgin uzun ya da köy
 * içlerinden kıvrılan bir yol önerilebiliyordu. Trafik verisi yok; bu yüzden puan ölçülebilen şeylerden:
 *  - süre (asıl ölçüt), + km başına 20 sn (kısa yol, yakıt),
 *  - manevra yoğunluğu: her dönüş 12 sn, U dönüşü 120 sn (karmaşık, ara sokaklardan geçen rota daha riskli),
 *  - adsız yol payı: adı olmayan yollar çoğu zaman tarla/orman yolu; payı başına 15 dk'ya kadar ceza.
 * Ücret bilgisi puana girmez (ücretli yoldan kaçınma ayrı bir anahtar). Eşitlikte ilk rota kalır.
 */
// Gerçek dönüşler (düz devam, şerit koru, varış, sesli bildirimler sayılmaz).
const turnCues = new Set<string>(['left', 'right', 'slight-left', 'slight-right', 'sharp-left', 'sharp-right', 'roundabout', 'fork-left', 'fork-right', 'end-left', 'end-right']);

export function recommendedRouteIndex(routes: readonly CalculatedRoute[], mode: RouteMode = 'Araç') {
  if (routes.length < 2) return 0;
  const perKm = mode === 'Araç' ? 20 : 0;
  let best = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  routes.forEach((route, index) => {
    let turns = 0;
    let uTurns = 0;
    let unnamed = 0;
    for (const step of route.steps) {
      if (step.cue === 'u-turn') uTurns += 1;
      else if (step.cue && turnCues.has(step.cue)) turns += 1;
      if (!step.road?.trim() && step.distanceMeters > 150) unnamed += step.distanceMeters;
    }
    const unnamedShare = route.distanceMeters > 0 ? Math.min(1, unnamed / route.distanceMeters) : 0;
    const score = route.durationSeconds + (route.distanceMeters / 1000) * perKm + turns * 12 + uTurns * 120 + unnamedShare * 900;
    // %1'den küçük farklar gürültü: önerilen yol gereksiz yere oynamasın.
    if (score < bestScore * 0.99) { best = index; bestScore = score; }
    else if (index === 0) bestScore = score;
  });
  return best;
}

/**
 * İlk tek rota gösterildikten sonra OSRM alternatiflerini ve Valhalla seçeneklerini tamamla.
 * Araçta ücretli olmayan bir seçenek de aranır; aynı güzergâhın kopyaları elenir. En fazla 4 rota.
 */
export async function findMoreRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, base: CalculatedRoute[], signal?: AbortSignal, options: { osrmAlternativesIncluded?: boolean } = {}) {
  if (points.length !== 2 || (mode !== 'Araç' && mode !== 'Bisiklet') || !base.length) return labelRoutes(base);
  const tollFree = mode === 'Araç' && avoidTolls;
  const requests: Array<Promise<CalculatedRoute[]>> = [];
  // İlk istek OSRM alternatiflerini zaten getirdiyse (uygulama böyle soruyor) aynı isteği yeniden atma.
  if (!tollFree && !options.osrmAlternativesIncluded && base.length === 1 && base[0].source !== 'Valhalla') requests.push(osrmRoutes(points, mode, signal));
  requests.push(valhallaRoutes(points, mode, tollFree, signal));
  if (mode === 'Araç' && !avoidTolls) requests.push(valhallaRoutes(points, mode, true, signal));
  const settled = await Promise.allSettled(requests);
  const merged = [...base];
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const route of result.value) {
      if (avoidTolls && route.hasToll) continue;
      const twin = merged.find((existing) => sameCorridor(existing, route));
      if (twin) { if (twin.hasToll === undefined && route.hasToll !== undefined) merged[merged.indexOf(twin)] = { ...twin, hasToll: route.hasToll }; continue; }
      if (merged.length < 4) merged.push({ ...route, id: 'more-' + merged.length });
    }
  }
  if (signal?.aborted) throw new Error('İptal edildi');
  return labelRoutes(dropDetours(merged));
}
