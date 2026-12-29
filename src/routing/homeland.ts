import type { CalculatedRoute, GeoPoint, RouteMode } from './types';
import { distanceMeters } from './geo';
import { requestJson } from './http';
import { osrmService } from './providers/endpoint';
import { waitForServiceSlot } from './queue';

/*
 * YURT İÇİNDE KAL (30 Aralık 2026). Kaş'ın merkez noktası, araçla yalnız limandan girilebilen bir sokağa oturuyor; iki
 * motor da oraya Marmaris → Rodos → Meis → Kaş feribotlarıyla varıyordu (447 km, 9 sa 53 dk; doğrusu 439 km, 5 saat).
 * İki motorda da sınırı ya da feribotu yasaklayan bir ayar işe yaramıyor (OSRM `exclude=ferry` bu sunucuda yok, Valhalla
 * `exclude_ferry` sonucu değiştirmiyor). Çözüm: iki ucu da Türkiye'de olan rota yurt dışına uğruyorsa uç nokta en yakın
 * başka sokağa oturtulup yeniden sorulur; bulunan sokak hatırlanır (yeniden rotada ek istek olmaz).
 */
type Home = (point: GeoPoint) => boolean;
let home: Home | undefined;
/** Uygulama verir (services/routing.ts): nokta ülkenin içinde mi? Verilmezse denetim yapılmaz. */
export function setHomeCountry(inside: Home | undefined) { home = inside; }

/** En çok bu kadar sokak denenir; hepsi de dışarı çıkıyorsa ilk sonuç kalır. */
const MAX_TRIES = 4;
/** Yedek sokak uca en çok bu kadar uzak olabilir (m). */
const MAX_SHIFT_M = 400;

const moved = new Map<string, GeoPoint>();
const keyOf = (point: GeoPoint, mode: RouteMode) => mode + point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5);

/** Daha önce yedek sokağı bulunmuş uçları onunla değiştirir. */
export function settledPoints(points: GeoPoint[], mode: RouteMode) {
  return moved.size ? points.map((point) => moved.get(keyOf(point, mode)) ?? point) : points;
}

/** Rota, ülke dışındaki bir iskeleye ya da yola uğruyor mu? (Adım başlarına bakılır: denizin ortası sayılmaz.) */
export function leavesHome(route: CalculatedRoute) {
  const inside = home;
  return Boolean(inside && route.steps.some((step) => step.location && !inside(step.location)));
}

/** Uçları yurt içinde olan bir yolculukta yurt dışına uğrayan rotaları atar (hepsi öyleyse dokunmaz). */
export function keepHome(routes: CalculatedRoute[], points: GeoPoint[]) {
  const inside = home;
  if (!inside || !routes.length || !points.every(inside)) return routes;
  const kept = routes.filter((route) => !leavesHome(route));
  return kept.length ? kept : routes;
}

type Nearest = { code?: string; waypoints?: Array<{ name?: string; distance?: number; location?: [number, number] }> };

/** Noktanın çevresindeki öbür sokaklar: yakından uzağa, her addan bir tane (ilki zaten denenen sokak). */
async function otherStreets(point: GeoPoint, mode: RouteMode, signal?: AbortSignal) {
  await waitForServiceSlot('osrm', signal);
  const profile = mode === 'Araç' ? 'routed-car' : mode === 'Bisiklet' ? 'routed-bike' : 'routed-foot';
  const body = await requestJson<Nearest>(osrmService(profile, 'nearest') + point.longitude.toFixed(6) + ',' + point.latitude.toFixed(6) + '?number=30',
    { signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' } }, 6_000, 'osrm');
  const names = new Set<string>();
  const streets: GeoPoint[] = [];
  for (const { name = '', distance = 0, location } of body.waypoints ?? []) {
    if (location?.length !== 2 || distance > MAX_SHIFT_M || names.has(name)) continue;
    names.add(name);
    streets.push({ latitude: location[1], longitude: location[0] });
  }
  return streets.slice(1, 1 + MAX_TRIES);
}

/** `calculate` ile rotayı hesaplar; yurt dışına uğruyorsa varışı, olmazsa başlangıcı komşu sokağa alıp yeniden dener. */
export async function stayHome(points: GeoPoint[], mode: RouteMode, signal: AbortSignal | undefined,
  calculate: (points: GeoPoint[]) => Promise<CalculatedRoute[]>): Promise<CalculatedRoute[]> {
  const start = settledPoints(points, mode);
  const first = keepHome(await calculate(start), points);
  if (!home || !first.length || !points.every(home) || !leavesHome(first[0])) return first;
  for (const index of [points.length - 1, 0]) {
    const streets = await otherStreets(points[index], mode, signal).catch(() => []);
    for (const street of streets) {
      if (signal?.aborted) throw new Error('İptal edildi');
      if (distanceMeters(street, start[index]) < 5) continue;
      const routes = keepHome(await calculate(start.map((point, at) => (at === index ? street : point))).catch(() => []), points);
      if (!routes.length || leavesHome(routes[0])) continue;
      if (moved.size > 200) moved.clear();
      moved.set(keyOf(points[index], mode), street);
      return routes;
    }
  }
  if (signal?.aborted) throw new Error('İptal edildi');
  return first;
}
