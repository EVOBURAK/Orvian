import { t } from '../i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { AppState, Linking, Platform } from 'react-native';
import { isNavigationRunning } from '../navigation/chrome';
import { isChatOpen } from './social/messages';

/*
 * PUSH VE YEREL BİLDİRİMLER (8 Aralık 2026) — expo-notifications.
 *
 * Push: cihazın Expo push anahtarı topluluk sunucusuna kaydedilir (POST /v1/push-tokens). Sunucu arkadaşlık
 * isteği/kabulü, beğeni ve yorum olunca Expo Push API ile gönderir; uygulama kapalıyken de kilit ekranına düşer.
 * İzin ilk açılışta cihaz başına bir kez sorulur. Tercih Ayarlar › Bildirimler bölümünden değiştirilebilir.
 * Yerel: navigasyon arka plandayken varışta "Vardın" bildirimi.
 *
 * Yerel modül yalnız yeni native derlemede var (expo-notifications). Eski derlemede / Expo Go Android'de
 * bütün işlevler sessizce hiçbir şey yapmaz: `pushAvailable` false.
 */
type NotificationsModule = typeof import('expo-notifications');

/** Bildirime gömülen veri (sunucu `data` alanı ve yerel bildirimler). */
export type NotificationPayload =
  | { type: 'friend_request' | 'friend_accepted'; userId?: string }
  | { type: 'message'; userId?: string }
  | { type: 'like' | 'comment'; postId?: string }
  | { type: 'arrival' }
  /** Bir arkadaş Orvian Plus hediye etti. */
  | { type: 'plus_gift'; userId?: string }
  | { type: 'plus' }
  /** İşletme başvurusu sonuçlandı. */
  | { type: 'business' }
  | { type: 'test' }
  // Kişiye özel (smartNotifications.ts) ve sunucunun yeni türleri.
  | { type: 'friend_post'; postId?: string }
  | { type: 'group'; groupId?: string }
  | { type: 'digest' }
  | { type: 'place'; placeId?: string; lat?: number; lon?: number }
  | { type: 'nearby' | 'planned' }
  | { type: 'trip'; tripId?: string }
  /** Ortak gezi (16 Aralık 2026): eklenme, toplu değişiklik, silinme. `tripId` sunucudaki gezi kimliği. */
  | { type: 'shared_trip'; tripId?: string };

/** Kullanıcı tercihi: undefined = hiç sorulmadı, 'on' = açık, 'off' = kapattı / "Şimdi değil" dedi. */
export type PushPreference = 'on' | 'off' | undefined;
export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

const PREFERENCE_KEY = 'roamly.tool.push.preference';

let module: NotificationsModule | null | undefined;
function notifications(): NotificationsModule | null {
  if (module !== undefined) return module;
  module = null;
  if (Platform.OS === 'web') return null;
  // Expo Go Android'de push yok (SDK 53+); eski derlemede yerel modül yok.
  if (Platform.OS === 'android' && isRunningInExpoGo()) return null;
  if (!requireOptionalNativeModule('ExpoPushTokenManager') || !requireOptionalNativeModule('ExpoNotificationPermissionsModule')) return null;
  try { module = require('expo-notifications') as NotificationsModule; } catch { module = null; }
  return module;
}

export const pushAvailable = () => Boolean(notifications());
/** Yerel modül (yoksa null): kişisel bildirim zamanlayıcısı için. */
export const notificationsModule = () => notifications();

// ---- tercih (cihazda; hesaptan bağımsız)
let preference: PushPreference;
let preferenceLoaded: Promise<PushPreference> | undefined;
const preferenceListeners = new Set<(value: PushPreference) => void>();
export function loadPushPreference() {
  preferenceLoaded ??= AsyncStorage.getItem(PREFERENCE_KEY)
    .then((raw) => { preference = raw === '"on"' ? 'on' : raw === '"off"' ? 'off' : undefined; return preference; })
    .catch(() => undefined);
  return preferenceLoaded;
}
export function setPushPreference(value: Exclude<PushPreference, undefined>) {
  preference = value;
  preferenceLoaded = Promise.resolve(value);
  void AsyncStorage.setItem(PREFERENCE_KEY, JSON.stringify(value)).catch(() => undefined);
  for (const listener of preferenceListeners) listener(value);
}
export function onPushPreference(listener: (value: PushPreference) => void) {
  preferenceListeners.add(listener);
  return () => { preferenceListeners.delete(listener); };
}

// ---- kurulum: ön planda gösterim + Android kanalları
let configured = false;
/** Uygulama açılırken bir kez. Uygulama açıkken telefon afiş göstermez, ses çalmaz: bilgi uygulamanın kendi kartıyla gelir (onForegroundNotice). */
export function configureNotifications() {
  const N = notifications();
  if (!N || configured) return;
  configured = true;
  N.setNotificationHandler({
    // Navigasyonda uygulama kartı da çıkmaz: bildirim kaybolmasın diye sessizce telefonun listesinde bekler.
    handleNotification: async (notification) => ({ shouldShowBanner: false, shouldPlaySound: false, shouldSetBadge: false,
      shouldShowList: isNavigationRunning() && !openChatMessage(notification.request.content.data) }),
  });
  if (Platform.OS === 'android') {
    void N.setNotificationChannelAsync('social-v2', {
      name: t('Topluluk'), description: t('Arkadaşlık istekleri, beğeniler ve yorumlar'),
      sound: 'orvian.wav', importance: N.AndroidImportance.HIGH, lightColor: '#1F4FB8', vibrationPattern: [0, 180, 120, 180],
    }).catch(() => undefined);
    void N.setNotificationChannelAsync('discovery-v2', {
      name: t('Keşif ve hatırlatmalar'), description: t('Günün keşfi, hafta sonu önerileri, gezi hatırlatmaları'),
      sound: 'orvian.wav', importance: N.AndroidImportance.DEFAULT, lightColor: '#EE7623',
    }).catch(() => undefined);
    void N.setNotificationChannelAsync('navigation-v2', {
      name: t('Navigasyon'), description: t('Arka planda varış bildirimi'),
      sound: 'orvian.wav', importance: N.AndroidImportance.HIGH, lightColor: '#1F4FB8',
    }).catch(() => undefined);
  }
}

// ---- izin
export async function pushPermission(): Promise<PushPermission> {
  const N = notifications();
  if (!N) return 'unavailable';
  try {
    const status = await N.getPermissionsAsync();
    if (status.granted || status.ios?.status === N.IosAuthorizationStatus.PROVISIONAL) return 'granted';
    return status.canAskAgain ? 'undetermined' : 'denied';
  } catch { return 'unavailable'; }
}

/** İzni iste. Daha önce reddedildiyse sistem sormaz: 'denied' döner (Ayarlar'a yönlendir). */
export async function requestPushPermission(): Promise<PushPermission> {
  const N = notifications();
  if (!N) return 'unavailable';
  configureNotifications();
  const current = await pushPermission();
  if (current !== 'undetermined') return current;
  try {
    const status = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
    return status.granted || status.ios?.status === N.IosAuthorizationStatus.PROVISIONAL ? 'granted' : status.canAskAgain ? 'undetermined' : 'denied';
  } catch { return 'unavailable'; }
}

export function openSystemNotificationSettings() {
  void Linking.openSettings().catch(() => undefined);
}

/** Expo push anahtarı. İzin yoksa, simülatörde ya da Android'de FCM (google-services.json) kurulmamışsa undefined. */
export async function expoPushToken(): Promise<string | undefined> {
  const N = notifications();
  if (!N || (await pushPermission()) !== 'granted') return undefined;
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
    ?? Constants.easConfig?.projectId;
  if (!projectId) return undefined;
  try {
    return (await N.getExpoPushTokenAsync({ projectId })).data;
  } catch (error) {
    if (__DEV__) console.warn('Push anahtarı alınamadı', error);
    return undefined;
  }
}

// ---- dokunma
export type NotificationTap = { id: string; data: Partial<NotificationPayload> };
/**
 * Bildirime dokunulunca çağrılır. Uygulama bildirimle açıldıysa (soğuk başlangıç) o bildirim de bir kez iletilir.
 * Aynı bildirim iki kez işlenmez (ekran yeniden kurulsa bile).
 */
const handled = new Set<string>();
export function onNotificationTap(listener: (tap: NotificationTap) => void) {
  const N = notifications();
  if (!N) return () => undefined;
  configureNotifications();
  type Tap = import('expo-notifications').NotificationResponse;
  let alive=true;
  let pending:Tap|undefined;
  let frame:number|undefined;
  const flush=()=>{
    if(!alive || !pending || frame!==undefined || AppState.currentState!=='active')return;
    frame=requestAnimationFrame(()=>{
      frame=undefined;
      if(!alive || !pending || AppState.currentState!=='active')return;
      const request=pending.notification.request;
      pending=undefined;
      if(handled.has(request.identifier))return;
      listener({id:request.identifier,data:(request.content.data??{}) as NotificationTap['data']});
      handled.add(request.identifier);
      if(handled.size>80)handled.delete(handled.values().next().value!);
      try {
        if(N.getLastNotificationResponse()?.notification.request.identifier===request.identifier)
          N.clearLastNotificationResponse();
      }catch{ /* Older binary: the in-memory set still deduplicates deliveries. */ }
    });
  };
  const deliver=(response:Tap|null)=>{
    if(!alive || !response || response.actionIdentifier!==N.DEFAULT_ACTION_IDENTIFIER ||
      handled.has(response.notification.request.identifier))return;
    pending=response;flush();
  };
  const subscription=N.addNotificationResponseReceivedListener(deliver);
  const app=AppState.addEventListener('change',flush);
  try{deliver(N.getLastNotificationResponse());}
  catch{void N.getLastNotificationResponseAsync().then(r=>{if(!pending)deliver(r);}).catch(()=>undefined);}
  return ()=>{alive=false;subscription.remove();app.remove();if(frame!==undefined)cancelAnimationFrame(frame);};
}

/** Açık sohbetin kişisinden gelen mesaj zaten ekrandadır. */
function openChatMessage(data: unknown) {
  const message = data as Partial<NotificationPayload> | undefined;
  return message?.type === 'message' && isChatOpen(message.userId);
}
/** Uygulama öndeyken bildirim gelince (ör. açık sohbeti ya da listeyi hemen tazelemek için). */
export function onNotificationReceived(listener: (data: Partial<NotificationPayload>) => void) {
  const N = notifications();
  if (!N) return () => undefined;
  const subscription = N.addNotificationReceivedListener(({ request }) => listener((request.content.data ?? {}) as Partial<NotificationPayload>));
  return () => subscription.remove();
}
export type ForegroundNotice = NotificationTap & { title: string; body: string };
/** Uygulama öndeyken gelen bildirim (push ya da zamanlanmış): uygulama kendi kartını gösterir. */
export function onForegroundNotice(listener: (notice: ForegroundNotice) => void) {
  const N = notifications();
  if (!N) return () => undefined;
  const subscription = N.addNotificationReceivedListener(({ request: { identifier, content } }) => {
    if (AppState.currentState !== 'active' || openChatMessage(content.data)) return;
    listener({ id: identifier, data: (content.data ?? {}) as NotificationTap['data'], title: content.title ?? '', body: content.body ?? '' });
  });
  return () => subscription.remove();
}

// ---- yerel bildirimler
/** Navigasyon arka plandayken varış: uygulama öndeyse (ekranda varış kartı zaten var) gösterilmez. */
export function notifyArrivalInBackground(destination: string) {
  const N = notifications();
  if (!N || AppState.currentState === 'active') return;
  void (async () => {
    if ((await loadPushPreference()) === 'off' || (await pushPermission()) !== 'granted') return;
    configureNotifications();
    await N.scheduleNotificationAsync({
      content: { title: t('Vardın'), body: (destination || t('Hedef')) + ' · '+t('Navigasyon tamamlandı'), sound: 'orvian.wav', data: { type: 'arrival' } },
      trigger: Platform.OS === 'android' ? { channelId: 'navigation-v2' } : null,
    });
  })().catch(() => undefined);
}
