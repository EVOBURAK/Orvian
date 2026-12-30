import type { AccountMark } from './accounts';
import { api } from './api';
import { t } from '../../i18n';

/*
 * BİLDİRİMLER (8 Aralık 2026): arkadaşlık isteği, isteğin kabul edildi, gönderine beğeni ve yorum.
 * Sunucu son 30 günü hesaplar (GET /v1/notifications); uygulama öndeyken 45 sn'de bir yoklanır. Yeni gelen bildirim
 * ekranın üstünde kısa bir afişle gösterilir. Kilit ekranı bildirimi (push): services/pushNotifications.ts +
 * sunucu /v1/push-tokens (expo-notifications yerel modül: yeni derleme ister, OTA ile gelmez).
 */
export type NotificationUser = { id: string; name: string; handle: string; avatar: string | null; plus?: boolean; biz?: string; mark?: AccountMark };
export type RemoteNotification = {
  id: string;
  type: 'friend_request' | 'friend_accepted' | 'like' | 'comment';
  at: number;
  user: NotificationUser;
  post?: { id: string; title: string | null; photo: string | null };
  text?: string;
};

export async function fetchNotifications(signal?: AbortSignal) {
  return (await api<{ notifications: RemoteNotification[] }>('/v1/notifications', { signal, timeoutMs: 12_000 })).notifications;
}

export function notificationText(item: RemoteNotification) {
  const title = item.post?.title;
  switch (item.type) {
    case 'friend_request': return t('sana arkadaşlık isteği gönderdi');
    case 'friend_accepted': return t('arkadaşlık isteğini kabul etti');
    case 'like': return title ? t('“{title}” gönderini beğendi', { title }) : t('gönderini beğendi');
    case 'comment': return (title ? t('“{title}” gönderine yorum yaptı', { title }) : t('gönderine yorum yaptı')) + (item.text ? ': ' + item.text : '');
    default: return '';
  }
}

export function timeAgo(at: number, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return t('şimdi');
  if (minutes < 60) return t('{n} dk', { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('{n} sa', { n: hours });
  const days = Math.round(hours / 24);
  return days < 7 ? t('{n} g', { n: days }) : t('{n} hf', { n: Math.round(days / 7) });
}
