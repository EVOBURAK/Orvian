import type { CalculatedRoute } from './types';

/** Rota sonuçları önbelleği (5 dk) ve ücretsiz sunucular için ortak istek sırası (saniyede en fazla 1). */
export const routeCache = new Map<string, { expiresAt: number; routes: CalculatedRoute[] }>();

let lastRouteAt = 0;
let routeQueue: Promise<void> = Promise.resolve();

// İptal edilmiş (kullanıcı başka rota istedi) istekler sırada yer tutmaz: eskiden her biri yeni rotayı 1 sn geciktiriyordu.
export function waitForRouteSlot(signal?: AbortSignal) {
  const next = routeQueue.then(async () => {
    if (signal?.aborted) return;
    const wait = Math.max(0, 1_000 - (Date.now() - lastRouteAt));
    if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
    if (!signal?.aborted) lastRouteAt = Date.now();
  });
  routeQueue = next.catch(() => undefined);
  return next;
}
