/** Zaman aşımı ve iptal destekli JSON isteği (yalnız platformun `fetch`'i; React Native ve Node'da aynı). */
export async function requestJson<T>(url: string, options: RequestInit = {}, timeoutMs = 18_000): Promise<T> {
  const controller = new AbortController();
  const source = options.signal;
  const cancel = () => controller.abort();
  if (source?.aborted) cancel();
  source?.addEventListener('abort', cancel);
  const timeout = setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error('Servis yanıtı: ' + response.status);
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
    source?.removeEventListener('abort', cancel);
  }
}
