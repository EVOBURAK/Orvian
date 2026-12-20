import { useEffect, useRef } from 'react';
import { Accuracy, getForegroundPermissionsAsync, requestForegroundPermissionsAsync } from 'expo-location';
import { currentPosition } from '../services/deviceLocation';
import { getLocationStatus, isUsableFix, reportLocation, setLocationStatus } from '../services/currentLocation';

/*
 * Android, izin verilmiş olsa bile istekte görünmez bir izin penceresi açar: uygulama bir an arka plana düşer, bu bileşen
 * sökülüp yeniden kurulur ve yeniden isterdi (sonsuz döngü; Keşfet'in bütün hesapları yarıda kesiliyordu).
 * Bu yüzden önce durum okunur; reddedilen izin de hemen ardından bir daha sorulmaz.
 */
let answeredAt = 0;
async function locationAllowed() {
  const current = await getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain || Date.now() - answeredAt < 10_000) return false;
  try { return (await requestForegroundPermissionsAsync()).granted; } finally { answeredAt = Date.now(); }
}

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
        const allowed = await locationAllowed();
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
  }, [timeoutMs]);

  return null;
}

