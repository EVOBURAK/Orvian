import type { IconName } from '../icons';
import { gateHosts } from './accountGate';

/*
 * UYGULAMA İÇİ BİLDİRİM (30 Aralık 2026, kullanıcı isteği: "uygulama içindeyken bildirim düşürmesin, uygulama içinden olsun").
 * Uygulama açıkken telefonun kendi afişi çıkmaz (pushNotifications.ts); aynı bilgi üstten kayan bu kartla gelir. Kart en son
 * açılan pencerede çizilir (components/Modal her pencereye bir ev sahibi koyar). Navigasyonda gösterilmez: manevra kartını örter.
 */
export type InAppNotice = {
  id: string; title: string; detail?: string;
  /** Kişiden geldiyse fotoğrafı (yoksa adının baş harfleri), değilse simge. */
  person?: { name: string; avatar?: string | null }; icon?: IconName;
  /** Orvian Plus uyarısı: rozetle çizilir, dokununca kart bulunduğu pencerede açılır (pencere kapanmaz). */
  plus?: boolean;
  onPress?: () => void;
};
export const noticeHosts = gateHosts<InAppNotice | undefined>();
const seen = new Set<string>();
/** Aynı olay hem telefon bildirimi hem liste tazelemesiyle gelebilir: `id` bir kez gösterilir. */
export function showNotice(notice: InAppNotice) {
  if (seen.has(notice.id)) return;
  seen.add(notice.id);
  if (seen.size > 60) seen.delete(seen.values().next().value!);
  noticeHosts.show(notice);
}
export const hideNotice = () => noticeHosts.show(undefined);
