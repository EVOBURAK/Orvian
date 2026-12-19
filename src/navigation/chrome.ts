import { useSyncExternalStore } from 'react';

// Once MapScreen is mounted its own dock replaces the shared bar. The route
// index controls visibility synchronously, including fast back-to-back taps.
let mapDockMounted = false;
const dockListeners = new Set<() => void>();
export function setMapDockMounted(value: boolean) {
  if (mapDockMounted === value) return;
  mapDockMounted = value;
  dockListeners.forEach((notify) => notify());
}
function subscribeToDock(notify: () => void) {
  dockListeners.add(notify);
  return () => { dockListeners.delete(notify); };
}
function hasMapDock() { return mapDockMounted; }

export function useTabBarHidden() {
  return useSyncExternalStore(subscribeToDock, hasMapDock, hasMapDock);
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
