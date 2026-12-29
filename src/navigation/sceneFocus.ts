import { createContext, useContext } from 'react';

/**
 * Bu sekme açık mı? `useIsFocused`'dan farkı: değer, sekme geçişinin hemen ardından düşük öncelikli çizimde değişir.
 * Ekranlar odak değişince baştan çiziliyor; sekmeye dokununca önce ekran görünür, bu çizim arkasından gelir.
 */
export const SceneFocus = createContext(true);
export const useSceneFocused = () => useContext(SceneFocus);
