import { createContext, useContext } from 'react';

export const navDay = {
  surface: '#FCF9FF', glassTint: '#FCF9FFF0', raised: '#EEE7F8', hairline: '#D9CEE8', pressed: '#E4DAF4',
  label: '#211638', secondary: '#514663', tertiary: '#6C5F7F',
  blue: '#5431AC', onBlue: '#FFFFFF', blueWash: '#EEE5FA', branch: '#8B72BE',
  red: '#AD2841', redWash: '#F8E3E8', green: '#216443', greenWash: '#DBEEE6', orange: '#8A4314', orangeWash: '#F8E8D6',
};

export type NavPalette = typeof navDay;

export const navNight: NavPalette = {
  surface: '#211A2D', glassTint: '#211A2DEF', raised: '#322841', hairline: '#5A4C70', pressed: '#4B3B68',
  label: '#FBF8FF', secondary: '#D1C6E2', tertiary: '#ADA1C3',
  blue: '#D8C4FC', onBlue: '#28194B', blueWash: '#3C2D58', branch: '#997DBC',
  red: '#FFB3BD', redWash: '#462636', green: '#A4E7CF', greenWash: '#234334', orange: '#F8C78D', orangeWash: '#432E29',
};

export const nav = navNight;
export const NavigationAppearance = createContext(navNight);

export function useNavigationPalette() {
  return useContext(NavigationAppearance);
}

/** Yüzeylerin ortak gölgesi: koyu haritada kenarı seçtirir. */
export const navShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.23,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 5,
} as const;
