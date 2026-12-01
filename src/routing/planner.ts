import type { CalculatedRoute, GeoPoint, RouteMode } from './types';
import { osrmRoutes } from './providers/osrm';
import { valhallaRoutes } from './providers/valhalla';

const definiteFailure = (error: unknown, signal?: AbortSignal) =>
  Boolean(signal?.aborted || (error instanceof Error && /rota bulunamadı|konumlarını seç|yürüyüş rotası bulunamadı/i.test(error.message)));

/**
 * Rota hesapla. `alternatives: false`: yalnız en iyi rota (navigasyonda yeniden rota için).
 *
 * Servis seçimi 1 Aralık 2026'da gerçek isteklerle ölçülerek belirlendi:
 *  - Araç/Bisiklet: önce OSRM. Valhalla araçta sürekli uzun (Manisa → Aigai 52,6 / 46,9 km); onun rotaları
 *    findMoreRoutes ile ücret bilgisiyle alternatif olur. Ücretli yoldan kaçınma yalnız Valhalla'da.
 *  - Yaya/Trekking: önce Valhalla (eğime göre süre: 8,5 km yokuşa 217 dk; OSRM 40 dk diyordu), OSRM yedek.
 */
export async function calculateRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal?: AbortSignal, options: { alternatives?: boolean } = {}) {
  const tollFree = mode === 'Araç' && avoidTolls;
  const alternatives = options.alternatives ?? true;
  if (tollFree) return valhallaRoutes(points, mode, true, signal, 20_000, alternatives);
  if (mode === 'Araç' || mode === 'Bisiklet') {
    try {
      return await osrmRoutes(points, mode, signal, alternatives);
    } catch (error) {
      if (definiteFailure(error, signal)) throw error;
      return valhallaRoutes(points, mode, false, signal, 20_000, alternatives);
    }
  }
  try {
    return await valhallaRoutes(points, mode, false, signal, mode === 'Trekking' ? 20_000 : 8_000, alternatives);
  } catch (error) {
    if (signal?.aborted) throw error;
    try {
      return await osrmRoutes(points, 'Yaya', signal, alternatives);
    } catch {
      throw error;
    }
  }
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
 * Daha fazla alternatif yol: OSRM uzun rotalarda çoğu zaman tek rota döndürür. Valhalla'dan 2 alternatif
 * (araçta ayrıca ücretli yolu olmayan bir seçenek) istenir; aynı güzergâhın kopyaları elenir. En fazla 4 rota.
 */
export async function findMoreRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, base: CalculatedRoute[], signal?: AbortSignal) {
  if (points.length !== 2 || (mode !== 'Araç' && mode !== 'Bisiklet') || !base.length) return labelRoutes(base);
  const requests: Array<Promise<CalculatedRoute[]>> = [valhallaRoutes(points, mode, mode === 'Araç' && avoidTolls, signal)];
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
  return labelRoutes(merged);
}
