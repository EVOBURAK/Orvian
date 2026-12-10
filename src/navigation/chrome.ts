import { useEffect, useState, useSyncExternalStore } from 'react';

/** Navigasyon sırasında sekme çubuğunu gizlemek için küçük, paylaşılan durum. */
let hidden = false;
const listeners = new Set<(value: boolean) => void>();

export function setTabBarHidden(value: boolean) {
  if (hidden === value) return;
  hidden = value;
  listeners.forEach((listener) => listener(value));
}

export function useTabBarHidden() {
  const [value, setValue] = useState(hidden);
  useEffect(() => {
    listeners.add(setValue);
    return () => { listeners.delete(setValue); };
  }, []);
  return value;
}

let navigationRunning = false;
const navigationListeners = new Set<() => void>();

export function isNavigationRunning() {
  return navigationRunning;
}

export function setNavigationRunning(value: boolean) {
  if (value === navigationRunning) return;
  navigationRunning = value;
  navigationListeners.forEach((notify) => notify());
}

function subscribeToNavigation(notify: () => void) {
  navigationListeners.add(notify);
  return () => { navigationListeners.delete(notify); };
}

export function useNavigationRunning() {
  return useSyncExternalStore(subscribeToNavigation, isNavigationRunning, isNavigationRunning);
}
