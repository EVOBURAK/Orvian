import { createContext, useContext } from 'react';
import { pinAll } from '../../appearance/darkColors';

/*
 * Navigasyon panellerinin iki teması (28 Aralık 2026): koyu (standart) ve açık. İkisi de nötrdür, arayüzün moru buraya
 * girmez; ekranda tek canlı renk rota çizgisidir. Telefon iki kez sallanınca ya da Ayarlar'dan değişir (navPreferences
 * useNavTheme). Uygulamanın karanlık temasından bağımsızdır, renkleri çevrilmez (pinAll). `panel`: canlı camı olmayan cihazların dolgusu. `blue`/`onBlue`: ana eylem ve üstündeki yazı.
 */
export const navNight = pinAll({
  surface: '#111112', panel: '#080809EB', glassTint: 'rgba(5,5,6,0.32)', raised: '#2B2B2D', hairline: '#FFFFFF29', pressed: '#FFFFFF24',
  label: '#FCFCFC', secondary: '#E1E1E2', tertiary: '#C4C4C6',
  blue: '#FFFFFF', onBlue: '#111112', blueWash: '#FFFFFF20', branch: '#A2A2A5',
  red: '#FFADA8', redWash: '#532321', green: '#FFFFFF', greenWash: '#FFFFFF1C', orange: '#FFD08B', orangeWash: '#45331F',
});
export type NavPalette = typeof navNight;
export const navDay: NavPalette = pinAll({
  surface: '#FFFFFF', panel: '#FCFCFBF2', glassTint: 'rgba(255,255,255,0.5)', raised: '#ECEDEF', hairline: '#15171C24', pressed: '#15171C14',
  label: '#15171C', secondary: '#474A52', tertiary: '#666A73',
  blue: '#15171C', onBlue: '#FFFFFF', blueWash: '#15171C12', branch: '#8A8E97',
  red: '#B3202C', redWash: '#FBE3E3', green: '#15171C', greenWash: '#15171C14', orange: '#8A4B00', orangeWash: '#FBECD2',
});

export const nav = navNight;
export const NavigationAppearance = createContext(navNight);

export function useNavigationPalette() {
  return useContext(NavigationAppearance);
}

export function navCard(_palette: NavPalette) {
  return { backgroundColor: 'transparent' as const };
}

/** Yüzeylerin ortak gölgesi: haritadan ayırır. */
export const navShadow = {
  shadowColor: '#000000',
  shadowOpacity: 0.16,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 5,
} as const;
