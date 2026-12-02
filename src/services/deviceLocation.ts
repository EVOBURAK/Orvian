import { Accuracy, getCurrentPositionAsync, getLastKnownPositionAsync, watchPositionAsync } from 'expo-location';
import type {
  LocationCallback, LocationErrorCallback, LocationLastKnownOptions, LocationObject, LocationOptions, LocationSubscription,
} from 'expo-location';
import { Platform } from 'react-native';

/*
 * CİHAZ KONUMU (2 Aralık 2026; Android emülatöründe sahte GPS ile bulunan hatalar).
 *
 * expo-location Android'de konum isterken varsayılan olarak Google'ın "Konum Doğruluğu" penceresini açıyor
 * (mayShowUserSettingsDialog). Ölçülen sonuçlar:
 *  - "Hayır" denirse istek hata veriyordu → rota "Konumun alınamadı" ile duruyor; navigasyonun sürekli konum akışı
 *    (watchPositionAsync) hiç başlamıyor, hata sessizce yutuluyordu: araç ilerlese de ekran yerinde sayıyordu.
 *  - Pencere cevaplanmadan uygulama 12 sn'de vazgeçiyor ama pencere açık kalıyor, sonradan alakasız bir anda (ana
 *    ekranın üstünde bile) çıkıyordu.
 *  - "Dengeli" doğruluk Android'de Wi-Fi/baz konumu demek; o kaynak tam da bu ayara bağlı: ayar kapalıysa GPS hiç
 *    açılmıyor, istek hiç sonuçlanmıyordu.
 *  - getLastKnownPositionAsync ("anında" olması gereken adım) ~10 sn sürüp boş dönebiliyordu.
 * Çözüm: Android'de pencere hiç gösterilmez (GPS onsuz çalışır). Tek seferlik konum en az "Yüksek" doğrulukla (GPS)
 * istenir. Sürekli akış istenen doğrulukla başlar; 8 sn'de tek konum gelmezse kendiliğinden GPS'e geçer. Son bilinen
 * konum en çok 1,5 sn beklenir. iOS'ta böyle bir pencere yok: doğrudan çağrılır.
 */
const android = Platform.OS === 'android';
const UPGRADE_AFTER_MS = 8_000;
const LAST_KNOWN_MS = 1_500;

const quiet = (options: LocationOptions): LocationOptions => android ? { ...options, mayShowUserSettingsDialog: false } : options;
const gps = (options: LocationOptions): LocationOptions =>
  android ? { ...options, accuracy: Math.max(options.accuracy ?? Accuracy.Balanced, Accuracy.High), mayShowUserSettingsDialog: false } : options;

/** Tek seferlik konum (Android'de GPS dahil, pencere yok). */
export function currentPosition(options: LocationOptions): Promise<LocationObject> {
  return getCurrentPositionAsync(gps(options));
}

/** Cihazın son bilinen konumu; en çok 1,5 sn beklenir (gelmezse null). */
export function lastKnownPosition(options: LocationLastKnownOptions): Promise<LocationObject | null> {
  return Promise.race([
    getLastKnownPositionAsync(options).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), LAST_KNOWN_MS)),
  ]);
}

/** Sürekli konum. Android'de istenen doğrulukla başlar; 8 sn'de konum gelmezse GPS'e geçer. */
export async function watchPosition(options: LocationOptions, callback: LocationCallback, onError?: LocationErrorCallback): Promise<LocationSubscription> {
  if (!android) return watchPositionAsync(options, callback, onError);
  let received = false;
  let removed = false;
  let upgraded: LocationSubscription | undefined;
  const first = await watchPositionAsync(quiet(options), (location) => { received = true; callback(location); }, onError);
  const needsUpgrade = (options.accuracy ?? Accuracy.Balanced) < Accuracy.High;
  const timer = needsUpgrade ? setTimeout(() => {
    if (received || removed) return;
    first.remove();
    void watchPositionAsync(gps(options), callback, onError).then((subscription) => {
      if (removed) subscription.remove(); else upgraded = subscription;
    }).catch(() => undefined);
  }, UPGRADE_AFTER_MS) : undefined;
  return {
    remove() {
      removed = true;
      if (timer) clearTimeout(timer);
      first.remove();
      upgraded?.remove();
    },
  };
}
