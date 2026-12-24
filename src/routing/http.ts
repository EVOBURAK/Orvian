import { reportService } from './health';

/**
 * Zaman aşımı ve iptal destekli JSON isteği (yalnız platformun `fetch`'i; React Native ve Node'da aynı). `service`
 * verilirse sonuç servis sağlığına yazılır (health.ts): cevap vermeyen sunucu bir süre sorulmaz.
 */
export async function requestJson<T>(url: string, options: RequestInit = {}, timeoutMs = 18_000, service?: string): Promise<T> {
  const controller = new AbortController();
  const source = options.signal;
  const cancel = () => controller.abort();
  if (source?.aborted) cancel();
  source?.addEventListener('abort', cancel);
  const timeout = setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    // 4xx de cevaptır (rota yok vb.): sunucu ayakta. 429 ve 5xx: dinlensin.
    if (service) reportService(service, response.ok || (response.status < 500 && response.status !== 429));
    if (!response.ok) throw new Error('Servis yanıtı: ' + response.status);
    return await response.json() as T;
  } catch (error) {
    if (service && !source?.aborted && !(error instanceof Error && error.message.startsWith('Servis yanıtı'))) reportService(service, false);
    throw error;
  } finally {
    clearTimeout(timeout);
    source?.removeEventListener('abort', cancel);
  }
}
