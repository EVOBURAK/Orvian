import type { IconName } from '../icons';
import type { RootTabParamList } from './types';

/** `plan`: sekme değil, ortadaki mor "+ Planla" düğmesi (haritada rota planı açar). */
type TravelTab = { route: keyof RootTabParamList | 'plan'; active: IconName; idle: IconName; label: string };

export const travelTabs: readonly TravelTab[] = [
  { route: 'Ana Menü', active: 'home', idle: 'home-outline', label: 'Keşfet' },
  { route: 'Harita', active: 'map', idle: 'map-outline', label: 'Harita' },
  // Kullanıcının tasarımı (2 Aralık): ortada "+ Planla"; Akış çubukta yok, Keşfet'in sağ üstünden açılır.
  { route: 'plan', active: 'add', idle: 'add', label: 'Planla' },
  { route: 'Geziler', active: 'briefcase', idle: 'briefcase-outline', label: 'Geziler' },
  { route: 'Profil', active: 'person', idle: 'person-outline', label: 'Profil' },
];
