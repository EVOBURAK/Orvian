import { useSyncExternalStore } from 'react';

/*
 * UYGULAMA İÇİ GÜNCELLEME KURALI (30 Aralık 2026, kullanıcı kararı): güncelleme sessizce iner ve sonraki açılışta gelir.
 * Zorunlu ekran yalnız acil güncellemede çıkar. Acil: yayınlarken `ORVIAN_OTA_URGENT=<ISO zaman>` verilir (app.config.js
 * bunu güncellemenin bildirimine yazar); o andan önce üretilmiş sürümü çalıştıran telefon hemen güncellenir. Aynı zaman
 * sonraki birkaç yayında da verilmeli: telefon yalnız en son yayını görür, arada kalan acil işareti kaçırır.
 */
export function urgentSince(manifest: unknown): number {
  const extra = (manifest as { extra?: { expoClient?: { extra?: { urgentSince?: unknown } } } } | undefined)?.extra?.expoClient?.extra;
  const at = typeof extra?.urgentSince === 'string' ? Date.parse(extra.urgentSince) : NaN;
  return Number.isFinite(at) ? at : 0;
}

/** `running`: çalışan sürümün üretildiği an. Bilinmiyorsa acil güncelleme uygulanır. */
export function mustUpdate(manifest: unknown, running: Date | null | undefined) {
  const since = urgentSince(manifest);
  return since > 0 && (!running || running.getTime() < since);
}

/** Uzun aradan sonra dönen kişiye uygulama zaten yeni açılmış gibidir; hazır sürüm o an açılır. */
export const RESUME_AFTER_MS = 60 * 60_000;

// İnmiş, açılmayı bekleyen sürüm: Ayarlar › Hakkında'da "Şimdi aç" satırı.
let apply: (() => void) | undefined;
const watchers = new Set<() => void>();
export function offerUpdate(next: (() => void) | undefined) {
  if (next === apply) return;
  apply = next;
  watchers.forEach((watch) => watch());
}
const subscribe = (watch: () => void) => { watchers.add(watch); return () => { watchers.delete(watch); }; };
export const useReadyUpdate = () => useSyncExternalStore(subscribe, () => apply, () => apply);
