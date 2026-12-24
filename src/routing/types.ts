import type { GeoPoint } from './geo';
import type { NavigationCue } from './maneuvers';
import type { RoadSummary } from './roads';

export type { GeoPoint };
export type RouteMode = 'Araç' | 'Bisiklet' | 'Yaya' | 'Trekking';

/** Kavşağa yaklaşırken bir şerit: gösterdiği yönler ve rotanın bu şeridi kullanıp kullanmadığı. */
export type Lane = { indications: string[]; valid: boolean };

export type RouteStep = {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  location?: GeoPoint;
  road?: string;
  cue?: NavigationCue;
  waypoint?: boolean;
  /** Manevra kavşağına yaklaşırken şeritler (OSRM). Boşsa bilgi yok. */
  lanes?: Lane[];
  /** Tabeladaki yön: "İzmir, Manisa" (OSRM `destinations`, Valhalla `exit_toward`). */
  toward?: string;
  /** Çıkış numarası (otoyol çıkışı ya da dönel kavşakta kaçıncı çıkış). */
  exit?: string;
  /** Şerit oku yoksa: manevra için hangi tarafta kalınmalı (çıkış, yol ayrımı, rampa). */
  keepSide?: 'left' | 'right';
};

export type CalculatedRoute = {
  id: string;
  label: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: GeoPoint[];
  steps: RouteStep[];
  source?: 'Valhalla';
  /** Valhalla'dan geliyorsa: rotada ücretli kesim var mı (OSRM bu bilgiyi vermez). */
  hasToll?: boolean;
  /** Araçta: gerçekçi süre, karşılaştırma puanı, toprak ve mahalle yolu (roads.ts). */
  roads?: RoadSummary;
  /** Rota yerin kendisinde değil burada, asfaltın bittiği yerde biter (ötesi uzun toprak yol): navigasyonun hedefi. */
  endsAt?: GeoPoint;
};
