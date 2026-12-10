import type { IconName } from '../icons';
import type { RootTabParamList } from './types';

type TravelTab = { route: keyof RootTabParamList; active: IconName; idle: IconName; label: string };

export const travelTabs: readonly TravelTab[] = [
  { route: 'Ana Menü', active: 'home', idle: 'home-outline', label: 'Keşfet' },
  { route: 'Harita', active: 'map', idle: 'map-outline', label: 'Harita' },
  { route: 'Akış', active: 'albums', idle: 'albums-outline', label: 'Akış' },
  { route: 'Geziler', active: 'briefcase', idle: 'briefcase-outline', label: 'Geziler' },
  { route: 'Profil', active: 'person', idle: 'person-outline', label: 'Profil' },
];
