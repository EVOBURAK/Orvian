import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

function subscribe(notify: () => void) {
  const subscription = AppState.addEventListener('change', notify);
  return () => subscription.remove();
}

function getSnapshot() {
  return AppState.currentState == null || AppState.currentState === 'active';
}

export function useAppForeground() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
