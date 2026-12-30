import { AppState } from 'react-native';
import { api, apiEnabled } from './social/api';

/**
 * Sponsorlu içeriğin işletmeye verilen raporu için sayaç (30 Aralık 2026): "kaç kez görüldü, kaç kez yol tarifi alındı".
 * Yalnız içeriğin kimliği, olay ve adet gider; hesap, cihaz ve konum gitmez (auth: false). Bellekte birikir, toplu gönderilir.
 */
export type SponsorEvent = 'view' | 'open' | 'route' | 'web' | 'call' | 'code';
const FLUSH_MS = 25_000, VIEW_GAP_MS = 10 * 60_000;
const waiting = new Map<string, number>();
const seen = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;

function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (!waiting.size) return;
  const items = [...waiting].slice(0, 40).map(([key, n]) => { const [t, e] = key.split('|'); return { t, e, n }; });
  waiting.clear();
  // Kaybolursa yeniden denenmez: sayı biraz eksik kalır, kullanıcının internetini harcamaz.
  void api('/v1/sponsor-events', { method: 'POST', body: { items }, auth: false, timeoutMs: 8000 }).catch(() => undefined);
}

/** `id`: 'sponsor-…' (haritadaki işletme), 'ad-…' (banner), 'partner-…' (ortaklık) ya da 'biz-…' (işletme profili). Aynı şeyi 10 dakikada bir kez "görüldü" sayar. */
export function countSponsor(id: string, event: SponsorEvent) {
  const target = id.startsWith('sponsor-') ? 'place:' + id.slice(8) : id.startsWith('ad-') ? 'ad:' + id.slice(3) : id.startsWith('partner-') ? 'partner:' + id.slice(8)
    : id.startsWith('biz-') ? 'biz:' + id.slice(4) : undefined;
  if (!apiEnabled || !target || id === 'ad-orvian-partner') return;
  const key = target + '|' + event;
  if (event === 'view') {
    const now = Date.now();
    if (now - (seen.get(key) ?? 0) < VIEW_GAP_MS) return;
    seen.set(key, now);
  }
  waiting.set(key, (waiting.get(key) ?? 0) + 1);
  timer ??= setTimeout(flush, FLUSH_MS);
}

AppState.addEventListener('change', (state) => { if (state !== 'active') flush(); });
