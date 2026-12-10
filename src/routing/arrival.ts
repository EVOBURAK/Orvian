import { distanceMeters } from './geo';
import type { GeoPoint } from './geo';
import { travelMatrix } from './matrix';
import { calculateRoutes } from './planner';
import { valhallaRoutes } from './providers/valhalla';
import type { CalculatedRoute, RouteMode } from './types';

/*
 * VARIŞ NOKTASI SEÇİMİ (8 Aralık 2026, rota denetimi: scripts/audit-routes.mjs).
 * Rota servisleri varışı yere EN YAKIN yola oturtur. Ören yeri, saray, göl gibi yolun ulaşmadığı yerlerde bu en yakın
 * yol çoğu zaman arka sokak ya da girişi olmayan bir yol oluyor:
 *   Şanlıurfa → Göbeklitepe  OSRM 25,9 km / 46 dk, yere 706 m kala bitiyordu (Valhalla ziyaretçi yoluna 19,6 km)
 *   Sultanahmet → Topkapı     5,0 km ve 2,9 km'lik tur (Divanyolu otoparkına 2,2 km)
 * Çözüm: adaylar birleştirilir — OSRM'in bitişi, Valhalla'nın bitişi (farklı yola oturabiliyor) ve yakındaki herkese
 * açık otoparklar (uygulama verir). Adaylar tek süre tablosu isteğiyle "sürüş + kalan yürüyüş" süresine göre sıralanır;
 * en iyi adaylara GERÇEK rota hesaplanıp karşılaştırılır (OSRM bazı erişim yollarını bilmiyor: Göbeklitepe'de Valhalla'nın
 * yoluna OSRM yine 26 km'lik dolambaçla gidiyordu; o zaman Valhalla rotası kullanılır). Yürüyüş 1,5 kat ağır sayılır.
 */

/** Rota bu kadar yakında bitiyorsa varış zaten yerinde: hiçbir şey yapılmaz. */
export const ARRIVAL_SNAP_OK_METERS = 150;
const MAX_ACCESS_METERS = 1_000;
const WALK_SPEED = 1.25; // m/sn
const WALK_WEIGHT = 1.5;
const WALK_DETOUR = 1.3; // kuş uçuşu → yürüme yolu

export type ArrivalChoice = {
  /** Rotanın yeni varış noktası (yol üstünde). */
  point: GeoPoint;
  /** Rotanın bitişinden yere kuş uçuşu mesafe (m). */
  walkMeters: number;
  kind: 'otopark' | 'yol';
  /** Yeni rotalar (ilk = önerilen). */
  routes: CalculatedRoute[];
};

const walkSeconds = (meters: number) => (meters * WALK_DETOUR / WALK_SPEED) * WALK_WEIGHT;
const cost = (route: CalculatedRoute, target: GeoPoint) => route.durationSeconds + walkSeconds(distanceMeters(route.coordinates[route.coordinates.length - 1], target));

/**
 * `first`: varışa doğrudan hesaplanmış önerilen rota. `accessPoints`: yerin çevresindeki otopark adayları (isteğe bağlı,
 * ağdan gelir; gelmezse yalnız iki motorun bitişi karşılaştırılır). Belirgin biçimde daha iyi bir varış yoksa null.
 */
export async function chooseArrival(
  start: GeoPoint, target: GeoPoint, first: CalculatedRoute, mode: RouteMode, signal?: AbortSignal,
  accessPoints?: (signal?: AbortSignal) => Promise<GeoPoint[]>, alternatives = true,
): Promise<ArrivalChoice | null> {
  if (mode !== 'Araç' || first.coordinates.length < 2) return null;
  const directEnd = first.coordinates[first.coordinates.length - 1];
  if (distanceMeters(target, directEnd) <= ARRIVAL_SNAP_OK_METERS) return null;

  const [valhalla, access] = await Promise.allSettled([
    first.source === 'Valhalla' ? Promise.resolve([] as CalculatedRoute[]) : valhallaRoutes([start, target], 'Araç', false, signal, 6_000, false),
    accessPoints ? accessPoints(signal) : Promise.resolve([] as GeoPoint[]),
  ]);
  if (signal?.aborted) return null;
  const valhallaRoute = valhalla.status === 'fulfilled' ? valhalla.value[0] : undefined;
  const candidates: Array<{ point: GeoPoint; kind: ArrivalChoice['kind']; route?: CalculatedRoute }> = [];
  const add = (point: GeoPoint | undefined, kind: ArrivalChoice['kind'], route?: CalculatedRoute) => {
    if (!point || distanceMeters(point, target) > MAX_ACCESS_METERS) return;
    if (distanceMeters(point, directEnd) < 40 || candidates.some((item) => distanceMeters(item.point, point) < 40)) return;
    candidates.push({ point, kind, route });
  };
  add(valhallaRoute?.coordinates[valhallaRoute.coordinates.length - 1], 'yol', valhallaRoute);
  if (access.status === 'fulfilled') {
    const nearest = [...access.value].sort((a, b) => distanceMeters(a, target) - distanceMeters(b, target)).slice(0, 6);
    for (const point of nearest) add(point, 'otopark');
  }
  if (!candidates.length) return null;

  // Ön eleme: tek süre tablosu isteğiyle (Valhalla) adayları sırala; en iyi ikisine gerçek rota.
  const matrix = await travelMatrix([start, directEnd, ...candidates.map((item) => item.point)], 'Araç', signal, 5_000);
  if (signal?.aborted) return null;
  const ranked = candidates
    .map((item, index) => ({ ...item, estimate: (matrix.durations[0]?.[index + 2] ?? Number.POSITIVE_INFINITY) + walkSeconds(distanceMeters(item.point, target)) }))
    .filter((item) => Number.isFinite(item.estimate))
    .sort((a, b) => a.estimate - b.estimate)
    .slice(0, 2);

  const baseline = cost(first, target);
  let best: ArrivalChoice | null = null;
  let bestCost = baseline - Math.max(60, baseline * 0.08); // belirgin kazanç yoksa servisin kendi seçimi kalır
  for (const item of ranked) {
    if (signal?.aborted) return null;
    const options: CalculatedRoute[][] = [];
    const osrm = await calculateRoutes([start, item.point], 'Araç', false, signal, { alternatives }).catch(() => null);
    if (osrm?.length) options.push(osrm);
    // OSRM o noktaya da dolambaçla gidiyorsa Valhalla'nın kendi rotası (aday Valhalla'nın bitişiyse hazır).
    if (!osrm?.length || cost(osrm[0], target) >= bestCost) {
      const other = item.route ? [item.route] : await valhallaRoutes([start, item.point], 'Araç', false, signal, 8_000, alternatives).catch(() => null);
      if (other?.length) options.push(other);
    }
    for (const routes of options) {
      const value = cost(routes[0], target);
      if (value < bestCost) {
        bestCost = value;
        const end = routes[0].coordinates[routes[0].coordinates.length - 1];
        best = { point: item.point, kind: item.kind, routes, walkMeters: Math.round(distanceMeters(end, target)) };
      }
    }
  }
  return best;
}
