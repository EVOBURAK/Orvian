import { useEffect, useRef } from 'react';
import { Accuracy } from 'expo-location';
import { currentPosition, locationAllowed } from '../services/deviceLocation';
import { getLocationStatus, isUsableFix, reportLocation, setLocationStatus } from '../services/currentLocation';

/** `ask` kapalıysa izin penceresi açılmaz: konum yalnız izin zaten verilmişse alınır. */
export function LocationProbe({ onFix, timeoutMs = 15_000, ask = true }: { onFix?: () => void; timeoutMs?: number; ask?: boolean }) {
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
        const allowed = await locationAllowed(ask);
        if (!active) return;
        if (!allowed) { setLocationStatus('unavailable'); return; }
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
  }, [ask, timeoutMs]);

  return null;
}

