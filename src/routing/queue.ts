import type { CalculatedRoute } from './types';

const CACHE_LIFETIME_MS = 5 * 60_000;
const MAX_CACHED_ROUTES = 24;
const REQUEST_INTERVAL_MS = 1_000;
const routeCache = new Map<string, { expiresAt: number; routes: CalculatedRoute[] }>();

type PendingRoute = { controller: AbortController; result: Promise<CalculatedRoute[]>; subscribers: number };
const pending = new Map<string, PendingRoute>();
// Sıra servis başına (OSRM ve Valhalla ayrı sunucular). Eskiden tek ortak sıra vardı: alternatif yollar için atılan
// 3 istek arka arkaya 1'er sn bekliyor (Manisa → İzmir alternatifleri 3,1 sn), yeniden rota da onların arkasında
// kalabiliyordu (6 Aralık 2026 ölçümü). Sunucu başına saniyede en fazla bir istek kuralı korunuyor.
const slots = new Map<string, { lastAt: number; queue: Promise<void> }>();

function canceled() { return new Error('İptal edildi'); }

/** İki sağlayıcı için ortak istek sırası. İptal edilen istekler sırada yer tutmaz. */
function waitForRouteSlot(service: string, signal: AbortSignal) {
  let slot = slots.get(service);
  if (!slot) { slot = { lastAt: 0, queue: Promise.resolve() }; slots.set(service, slot); }
  const lane = slot;
  const next = lane.queue.then(async () => {
    if (signal.aborted) throw canceled();
    const wait = Math.max(0, REQUEST_INTERVAL_MS - (Date.now() - lane.lastAt));
    if (wait) await new Promise<void>((resolve) => {
      const resume = () => { clearTimeout(timer); signal.removeEventListener('abort', resume); resolve(); };
      const timer = setTimeout(resume, wait);
      signal.addEventListener('abort', resume);
    });
    if (signal.aborted) throw canceled();
    lane.lastAt = Date.now();
  });
  lane.queue = next.catch(() => undefined);
  return next;
}

/** Rota dışı istekler (süre tablosu) da aynı sunucu sırasına girer: saniyede en fazla bir istek. */
export function waitForServiceSlot(service: string, signal?: AbortSignal) {
  return waitForRouteSlot(service, signal ?? new AbortController().signal);
}

/** Yalnız testler için: önbellek ve servis sıraları baştan. */
export function resetQueue() { routeCache.clear(); pending.clear(); slots.clear(); }

/** Aynı isteği paylaş, her rota çağrısının iptalini ayrı işle. */
export function requestRoutes(
  key: string, timeoutMs: number, signal: AbortSignal | undefined, load: (signal: AbortSignal) => Promise<CalculatedRoute[]>,
): Promise<CalculatedRoute[]> {
  if (signal?.aborted) return Promise.reject(canceled());
  const cached = routeCache.get(key);
  if (cached) {
    routeCache.delete(key);
    if (cached.expiresAt > Date.now()) {
      routeCache.set(key, cached);
      return Promise.resolve(cached.routes);
    }
  }

  // Kısa süreli bir çağrının zaman aşımı, uzun süre tanınan çağrıyı kesmesin.
  const requestKey = key + ':' + timeoutMs;
  let entry = pending.get(requestKey);
  if (!entry) {
    const controller = new AbortController();
    const result = waitForRouteSlot(key.slice(0, key.indexOf(':')), controller.signal).then(() => {
      if (controller.signal.aborted) throw canceled();
      return load(controller.signal);
    }).then((routes) => {
      if (controller.signal.aborted) throw canceled();
      routeCache.delete(key);
      routeCache.set(key, { expiresAt: Date.now() + CACHE_LIFETIME_MS, routes });
      if (routeCache.size > MAX_CACHED_ROUTES) {
        const oldest = routeCache.keys().next().value;
        if (oldest !== undefined) routeCache.delete(oldest);
      }
      return routes;
    }).finally(() => {
      if (pending.get(requestKey)?.controller === controller) pending.delete(requestKey);
    });
    entry = { controller, result, subscribers: 0 };
    pending.set(requestKey, entry);
  }

  const request = entry;
  request.subscribers += 1;
  return new Promise((resolve, reject) => {
    let listening = true;
    function finish() {
      if (!listening) return false;
      listening = false;
      request.subscribers -= 1;
      signal?.removeEventListener('abort', abort);
      return true;
    }
    function abort() {
      if (!finish()) return;
      reject(canceled());
      if (request.subscribers === 0 && pending.get(requestKey) === request) {
        pending.delete(requestKey);
        request.controller.abort();
      }
    }
    signal?.addEventListener('abort', abort);
    void request.result.then((routes) => { if (finish()) resolve(routes); }, (error: unknown) => { if (finish()) reject(error); });
  });
}
