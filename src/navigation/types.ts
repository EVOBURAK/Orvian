import type { BrowseLens, PlaceTheme, PlanOrigin } from '../services/placeScope';
import type { ComponentType } from 'react';
import type { Place } from '../data/places';
import type { SearchLocation } from '../services/searchIndex';

export type DirectionsTarget = { name: string; latitude: number; longitude: number };
/** Şehir odağı: haritada yalnız bu il (plaka). `stays`: otel listesiyle aç. `request`: aynı il yeniden istenebilsin. */
/** Keşfet'teki "Rota Önerileri": haritada gün planı bu ilgiyle açılır. */
export type DayPlanRequest = { interest: PlaceTheme; origin?: PlanOrigin; mode?: 'Araç' | 'Yaya'; request: number };
/** `center`: harita ilin ortasına değil bu noktaya iner (ilçe, köy, koy). */
export type CityFocusRequest = { plate: number; tripId?: string; stays?: boolean; center?: { latitude: number; longitude: number }; request: number };

export type RootTabParamList = {
  'Ana Menü': undefined;
  /** `directionsTo`: uygulamanın kendi haritasında, bulunduğun yerden bu noktaya rota hesaplanır. */
  Harita: { focusPlace?: Place; focusRequest?: number; focusIn3D?: boolean; directionsTo?: DirectionsTarget; openOffline?: boolean; browseNearby?: boolean; browseLens?: BrowseLens;
    focusCity?: CityFocusRequest; dayPlan?: DayPlanRequest;
    /** Ana ekran widget'ı: harita araması ya da rota planı açık gelir. */
    openTool?: 'search' | 'route';
    /** Keşfet'teki aramada seçilen şehir, ilçe ya da adres: harita oraya gider. */
    showLocation?: SearchLocation;
    /** Paylaşım linkinden gelen nokta: haritada raptiye olarak açılır. */
    pinAt?: { latitude: number; longitude: number; name?: string; request: number } } | undefined;
  Geziler: { openTripId?: string; newTripPlace?: Place } | undefined;
  /** `openPost`: bildirime dokununca bu sunucu gönderisi yorumlarıyla açılır. */
  /** `openProfile`: profil linki (/u/<kullanıcı adı>) uygulamada açılınca kişinin profili. */
  Akış: { openPost?: { id: string; request: number }; openProfile?: ({ handle: string } | { id: string }) & { request: number };
    /** Mesaj bildirimine dokununca bu arkadaşla sohbet açılır. */
    openChat?: { id: string; request: number };
    /** Grup bildirimine dokununca grubun sayfası. */
    openGroup?: { id: string; request: number };
    /** Profil › Paylaşımlar: yeni paylaşım ya da hikâye penceresi açık gelir. */
    compose?: { mode: 'post' | 'story'; request: number } } | undefined;
  /** `openBusiness`: işletme başvurusu bildirimi, Ayarlar'ı İşletme hesabı sayfasıyla açar. */
  Profil: { openArchive?: boolean; openBusiness?: number } | undefined;
};

/** Sekme ekranları: çizilmiş çubuk ve iOS 26 yerel çubuk aynı ekranları kullanır (navigation/route özelliklerini gezgin verir). */
export type TabScenes = Record<keyof RootTabParamList, ComponentType<any>>;
