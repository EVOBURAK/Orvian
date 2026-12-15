import { createContext, useContext } from 'react';

// The map can follow daylight independently. HUD materials remain dark in both modes.
export const navNight = {
  surface: '#111112', glassTint: 'rgba(5,5,6,0.71)', raised: '#2B2B2D', hairline: '#FFFFFF29', pressed: '#FFFFFF24',
  label: '#FCFCFC', secondary: '#E1E1E2', tertiary: '#C4C4C6',
  blue: '#FFFFFF', onBlue: '#111112', blueWash: '#FFFFFF20', branch: '#A2A2A5',
  red: '#FFADA8', redWash: '#532321', green: '#FFFFFF', greenWash: '#FFFFFF1C', orange: '#FFD08B', orangeWash: '#45331F',
};
export type NavPalette = typeof navNight;
export const navDay=navNight;

export const nav = navNight;
export const NavigationAppearance = createContext(navNight);

export function useNavigationPalette() {
  return useContext(NavigationAppearance);
}

export function navCard(_palette: NavPalette) {
  return { backgroundColor: 'transparent' as const };
}

/** Yüzeylerin ortak gölgesi: koyu haritada kenarı seçtirir. */
export const navShadow = {
  shadowColor: '#000000',
  shadowOpacity: 0.16,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 5,
} as const;
