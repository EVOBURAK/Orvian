import { Platform } from 'react-native';
import { currentLocale, t } from '../i18n';
import { notificationsModule, pushPermission } from './pushNotifications';

/*
 * DENEME HATIRLATMASI (1 Ocak 2027): kişi üyelik sayfasında isterse, ücretsiz deneme bitmeden iki gün önce telefon bir bildirim gösterir.
 * Yerel bildirimdir: sunucuya bir şey gitmez. Deneme iptal edilirse ya da istek kapatılırsa silinir.
 */
export const REMIND_KEY = 'plus.trialReminder';
export const REMIND_DAYS = 2;
const ID = 'orvian-deneme-bitiyor';

/** Bildirimin zamanı; geçmişte kalıyorsa undefined. */
export function remindAt(until: number, now = Date.now()) {
  const at = until - REMIND_DAYS * 86_400_000;
  return at > now + 60_000 ? at : undefined;
}

export async function syncTrialReminder({ wanted, trial, renews, until }: { wanted: boolean; trial?: boolean; renews: boolean; until?: number }) {
  const N = notificationsModule();
  if (!N) return;
  await N.cancelScheduledNotificationAsync(ID).catch(() => undefined);
  const at = wanted && trial && renews && until ? remindAt(until) : undefined;
  if (!at || (await pushPermission()) !== 'granted') return;
  const date = new Date(until!).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' });
  await N.scheduleNotificationAsync({
    identifier: ID,
    content: { title: t('Orvian Plus denemen bitiyor'), body: t('{date} tarihinde üyeliğin başlar. Devam etmek istemezsen şimdi iptal edebilirsin.', { date }), sound: 'orvian.wav', data: { type: 'plus' } },
    trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: new Date(at), ...(Platform.OS === 'android' ? { channelId: 'discovery-v2' } : null) },
  }).catch(() => undefined);
}
