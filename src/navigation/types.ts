import type { Place } from '../data/places';

export type DirectionsTarget = { name: string; latitude: number; longitude: number };
/** Şehir odağı: haritada yalnız bu il (plaka). `stays`: otel listesiyle aç. `request`: aynı il yeniden istenebilsin. */
export type CityFocusRequest = { plate: number; tripId?: string; stays?: boolean; request: number };

export type RootTabParamList = {
  'Ana Menü': undefined;
  /** `directionsTo`: uygulamanın kendi haritasında, bulunduğun yerden bu noktaya rota hesaplanır. */
  Harita: { focusPlace?: Place; focusRequest?: number; focusIn3D?: boolean; directionsTo?: DirectionsTarget; openOffline?: boolean; browseNearby?: boolean;
    focusCity?: CityFocusRequest } | undefined;
  Geziler: { openTripId?: string } | undefined;
  Akış: undefined;
  Profil: { openArchive?: boolean } | undefined;
};
