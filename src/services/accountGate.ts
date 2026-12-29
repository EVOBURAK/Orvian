/*
 * HESAP KAPISI (28 Aralık 2026, kullanıcı: "hesapsız girince neredeyse her şey kısıtlı olsun").
 * Üye olmayan bakar, üye olan yapar. Hesapsız açık kalanlar: Keşfet, harita, arama, yer kartları, rota hesaplama ve
 * önizleme, acil durum araçları, ayarlar. Gerisi `accountNeeded('…')` ile hesap kartını açar.
 *  - Bunlar bilerek açık: App Store 5.1.1(v), hesapla ilgisi olmayan bölümleri girişe bağlayan uygulamayı reddediyor.
 *  - Navigasyon üyesiz üç yolculuk çalışır; yolda yeniden başlatmak ya da son adımı yürümek yeni yolculuk sayılmaz.
 *  - Üyesizken önceden kaydedilenler görünür ve silinebilir, hesap açılınca hesaba geçer (services/guestData.ts).
 */
export type AccountFeature = 'save' | 'visited' | 'plan' | 'trips' | 'assistant' | 'navigation' | 'offline' | 'spots'
  | 'ar' | 'tools' | 'share' | 'journey' | 'profile';

/** Kart en son açılan pencerede çizilir: components/Modal her pencereye bir ev sahibi koyar, en üstteki gösterir. */
export function gateHosts<T>() {
  const hosts: ((feature: T) => void)[] = [];
  return {
    add(host: (feature: T) => void) {
      hosts.push(host);
      return () => { const index = hosts.lastIndexOf(host); if (index >= 0) hosts.splice(index, 1); };
    },
    show: (feature: T) => hosts.at(-1)?.(feature),
  };
}
export const accountHosts = gateHosts<AccountFeature>();
let signIn: (() => void) | undefined;
let blocked: (() => void) | undefined;

/** Oturum durumunu AuthContext bildirir: üye olmadan kullanılıyorsa giriş ekranını açan işlev, değilse undefined. */
export function setAccountGate(openSignIn: (() => void) | undefined) { signIn = openSignIn; }
export const isGuest = () => Boolean(signIn);
export const openAccountScreen = () => signIn?.();
/** Kapı açılırken çağrılır (klavye kapanır, hafif titrer). */
export function onAccountGate(listener: () => void) { blocked = listener; }

/** Bu iş hesap istiyor ve oturum yoksa hesap kartını açar: `if (accountNeeded('save')) return;` */
export function accountNeeded(feature: AccountFeature): boolean {
  if (!signIn) return false;
  blocked?.();
  accountHosts.show(feature);
  return true;
}

/* ── Üyesiz navigasyon hakkı ── */
export const GUEST_DRIVES = 3;
export type GuestDrive = { latitude: number; longitude: number; at: number };
const SAME_TRIP_MS = 12 * 3_600_000;
/** ~500 m: aynı yere aynı gün yeniden başlatılan yolculuk tek sayılır. */
const SAME_PLACE = 0.005;

const sameTrip = (drive: GuestDrive, target: { latitude: number; longitude: number }, now: number) => now - drive.at < SAME_TRIP_MS
  && Math.abs(drive.latitude - target.latitude) < SAME_PLACE && Math.abs(drive.longitude - target.longitude) < SAME_PLACE;

export const guestDrivesLeft = (drives: readonly GuestDrive[]) => Math.max(0, GUEST_DRIVES - drives.length);
export function canDriveAsGuest(drives: readonly GuestDrive[], target: { latitude: number; longitude: number }, now = Date.now()) {
  return drives.length < GUEST_DRIVES || drives.some((drive) => sameTrip(drive, target, now));
}
export function withGuestDrive(drives: readonly GuestDrive[], target: { latitude: number; longitude: number }, now = Date.now()): GuestDrive[] {
  return drives.some((drive) => sameTrip(drive, target, now)) ? [...drives]
    : [...drives, { latitude: Number(target.latitude.toFixed(3)), longitude: Number(target.longitude.toFixed(3)), at: now }];
}
