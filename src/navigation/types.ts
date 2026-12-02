import type { Place } from '../data/places';

export type DirectionsTarget = { name: string; latitude: number; longitude: number };

export type RootTabParamList = {
  'Ana Menü': undefined;
  /** `directionsTo`: uygulamanın kendi haritasında, bulunduğun yerden bu noktaya rota hesaplanır. */
  Harita: { focusPlace?: Place; focusRequest?: number; focusIn3D?: boolean; directionsTo?: DirectionsTarget; openOffline?: boolean; browseNearby?: boolean } | undefined;
  Geziler: { openTripId?: string } | undefined;
  Akış: undefined;
  Profil: { openArchive?: boolean } | undefined;
};
