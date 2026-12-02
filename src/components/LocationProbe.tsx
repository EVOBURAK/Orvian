import { useEffect, useRef } from 'react';
import { Accuracy, requestForegroundPermissionsAsync } from 'expo-location';
import { currentPosition } from '../services/deviceLocation';
import { getLocationStatus, isUsableFix, reportLocation, setLocationStatus } from '../services/currentLocation';

export function LocationProbe({ onFix, timeoutMs = 15_000 }: { onFix?: () => void; timeoutMs?: number }) {
  const callback = useRef(onFix);
  callback.current = onFix;

  useEffect(() => {
    let active = true;
    setLocationStatus('locating');
    const timer = setTimeout(() => {
      if (active) setLocationStatus('unavailable');
    }, timeoutMs);
    void (async () => {
      try {
        const permission = await requestForegroundPermissionsAsync();
        if (!active) return;
        if (!permission.granted) { setLocationStatus('unavailable'); return; }
        const { coords } = await currentPosition({ accuracy: Accuracy.Balanced });
        if (!active) return;
        if (!isUsableFix(coords)) { setLocationStatus('unavailable'); return; }
        reportLocation({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy ?? undefined });
        callback.current?.();
      } catch {
        if (active) setLocationStatus('unavailable');
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      active = false;
      clearTimeout(timer);
      if (getLocationStatus() === 'locating') setLocationStatus('idle');
    };
  }, [timeoutMs]);

  return null;
}

