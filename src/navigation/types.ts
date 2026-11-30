import type { Place } from '../data/places';

export type DirectionsTarget = { name: string; latitude: number; longitude: number };

export type RootTabParamList = {
  'Ana Menü': undefined;
  /** `directionsTo`: uygulamanın kendi haritasında, bulunduğun yerden bu noktaya rota hesaplanır. */
  Harita: { focusPlace?: Place; focusRequest?: number; directionsTo?: DirectionsTarget } | undefined;
  Geziler: { openTripId?: string } | undefined;
  Akış: undefined;
  Profil: undefined;
};
