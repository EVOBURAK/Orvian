import { Accuracy, getCurrentPositionAsync, getForegroundPermissionsAsync, getLastKnownPositionAsync, requestForegroundPermissionsAsync, watchPositionAsync } from 'expo-location';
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
 * istenir; sürekli akış da öyle. Son bilinen konum en çok 1,5 sn beklenir. iOS'ta böyle bir pencere yok: doğrudan çağrılır.
 */
const android = Platform.OS === 'android';
const LAST_KNOWN_MS = 1_500;

const gps = (options: LocationOptions): LocationOptions =>
  android ? { ...options, accuracy: Math.max(options.accuracy ?? Accuracy.Balanced, Accuracy.High), mayShowUserSettingsDialog: false } : options;

/*
 * Android, izin verilmiş olsa bile istekte görünmez bir izin penceresi açar: uygulama bir an arka plana düşer, isteyen
 * bileşen sökülüp yeniden kurulur ve yeniden isterdi (sonsuz döngü; Keşfet'in bütün hesapları yarıda kesiliyordu).
 * Bu yüzden önce durum okunur; reddedilen izin de hemen ardından bir daha sorulmaz.
 */
let answeredAt = 0;
/** Konum izni var mı? `ask`: yoksa ve sorulabiliyorsa pencere açılır. */
export async function locationAllowed(ask: boolean) {
  const current = await getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (!ask || !current.canAskAgain || Date.now() - answeredAt < 10_000) return false;
  try { return (await requestForegroundPermissionsAsync()).granted; } finally { answeredAt = Date.now(); }
}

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

/**
 * Sürekli konum. Android'de her zaman GPS dahil (pencere yok). Eskiden "Dengeli" başlayıp 8 sn'de konum gelmezse GPS'e
 * geçiyordu; ama Dengeli akış önbellekten tek bir konum verip sonra hiç güncellenmeyebiliyor (Wi-Fi/baz konumu yoksa):
 * "konum geldi" sayıldığı için GPS'e hiç geçilmiyor, haritadaki konum 40 km geride kalıyordu (2 Aralık, emülatör ölçümü).
 * Akış yalnız harita ekranı öndeyken açık; mesafe eşiği (distanceInterval) dururken gereksiz bildirimi zaten keser.
 */
export function watchPosition(options: LocationOptions, callback: LocationCallback, onError?: LocationErrorCallback): Promise<LocationSubscription> {
  return watchPositionAsync(gps(options), callback, onError);
}
