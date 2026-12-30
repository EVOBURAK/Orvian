import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { liquidGlass } from '../components/Glass';
import { holdWork } from '../services/quietTime';

/**
 * iOS 26+: sekme çubuğu Apple'ın kendi çubuğu (LiquidTabs.tsx, UITabBarController). Eski iOS ve Android'de çubuğu
 * uygulama çizer (TravelTabBar, haritada MapDock).
 * iPad'de sistem çubuğu ekranın ÜSTÜNE koyuyor, başlıkların ve haritadaki aramanın üstüne biniyordu (31 Aralık 2026):
 * orada da çizilen çubuk durur, iPhone'daki gibi altta.
 */
export const nativeTabs = liquidGlass && !(Platform.OS === 'ios' && Platform.isPad);

/** Ekranlar arası küçük anahtar: yalnız değişince dinleyenleri uyarır. */
function createFlag() {
  let value = false;
  const listeners = new Set<() => void>();
  const get = () => value;
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  };
  return {
    get,
    set(next: boolean) {
      if (next === value) return;
      value = next;
      listeners.forEach((notify) => notify());
    },
    use: () => useSyncExternalStore(subscribe, get, get),
  };
}

// Once MapScreen is mounted its own dock replaces the shared bar. The route
// index controls visibility synchronously, including fast back-to-back taps.
const mapDock = createFlag();
export const setMapDockMounted = mapDock.set;
export const useTabBarHidden = mapDock.use;

const navigationRunning = createFlag();
export const isNavigationRunning = navigationRunning.get;
export const setNavigationRunning = navigationRunning.set;
export const useNavigationRunning = navigationRunning.use;

// iOS 26+ yerel çubuk: harita küçülünce, navigasyonda ve sürükleyici görünümde saklanır.
const mapBarHidden = createFlag();
export const setMapBarHidden = mapBarHidden.set;
export const useMapBarHidden = mapBarHidden.use;

// ── Sekme çubuğunu küçültme (iOS 26 "onScrollDown") ──
// Liste aşağı kaydırılınca alt çubuk seçili sekmenin küçük cam kapsülüne iner; yukarı kaydırınca, en üste gelince
// ya da kapsüle dokununca geri açılır. Ekranlar kaydırma olayını `reportTabScroll` ile bildirir. Yerel çubukta
// bunu sistem kendisi yapar.
const minimized = createFlag();
export const setTabBarMinimized = minimized.set;
export const useTabBarMinimized = minimized.use;
let lastTabScrollY = 0;

/** y: içerik kayması, maxY: en alt kayma (alt sıçramada çubuk oynamasın). */
export function reportTabScroll(y: number, maxY: number) {
  holdWork(900);
  if (nativeTabs) return;
  const dy = y - lastTabScrollY;
  lastTabScrollY = y;
  if (y <= 40) { setTabBarMinimized(false); return; }
  if (y >= maxY - 2 || y < 0) return;
  if (dy > 8) setTabBarMinimized(true);
  else if (dy < -12) setTabBarMinimized(false);
}
