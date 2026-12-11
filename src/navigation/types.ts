import type { Place } from '../data/places';

export type DirectionsTarget = { name: string; latitude: number; longitude: number };
/** Şehir odağı: haritada yalnız bu il (plaka). `stays`: otel listesiyle aç. `request`: aynı il yeniden istenebilsin. */
/** Keşfet'teki "Rota Önerileri": haritada gün planı bu ilgiyle açılır. */
export type DayPlanRequest = { interest: 'Karışık' | 'Tarih' | 'Doğa'; mode?: 'Araç' | 'Yaya'; request: number };
export type CityFocusRequest = { plate: number; tripId?: string; stays?: boolean; request: number };

export type RootTabParamList = {
  'Ana Menü': undefined;
  /** `directionsTo`: uygulamanın kendi haritasında, bulunduğun yerden bu noktaya rota hesaplanır. */
  Harita: { focusPlace?: Place; focusRequest?: number; focusIn3D?: boolean; directionsTo?: DirectionsTarget; openOffline?: boolean; browseNearby?: boolean;
    focusCity?: CityFocusRequest; dayPlan?: DayPlanRequest;
    /** Paylaşım linkinden gelen nokta: haritada raptiye olarak açılır. */
    pinAt?: { latitude: number; longitude: number; name?: string; request: number } } | undefined;
  Geziler: { openTripId?: string; newTripPlace?: Place } | undefined;
  /** `openPost`: bildirime dokununca bu sunucu gönderisi yorumlarıyla açılır. */
  /** `openProfile`: profil linki (/u/<kullanıcı adı>) uygulamada açılınca kişinin profili. */
  Akış: { openPost?: { id: string; request: number }; openProfile?: { handle: string; request: number };
    /** Mesaj bildirimine dokununca bu arkadaşla sohbet açılır. */
    openChat?: { id: string; request: number } } | undefined;
  Profil: { openArchive?: boolean } | undefined;
};
