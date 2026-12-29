import { useEffect, useRef } from 'react';
import { hasOpenModal } from '../components/Modal';
import { createDoubleShakeDetector, DOUBLE_SHAKE_SAMPLE_MS } from './shake';

/** `active` iken telefon iki kez sallanınca `onShake` çağrılır; açık bir pencere varken sallama bir şey yapmaz. */
export function useDoubleShake(active: boolean, onShake: () => void) {
  const latest = useRef(onShake);
  latest.current = onShake;
  useEffect(() => {
    if (!active) return undefined;
    let listening = true;
    let stop: (() => void) | undefined;
    const { Accelerometer } = require('expo-sensors') as typeof import('expo-sensors');
    void Accelerometer.isAvailableAsync().then((available) => {
      if (!available || !listening) return;
      const shaken = createDoubleShakeDetector();
      Accelerometer.setUpdateInterval(DOUBLE_SHAKE_SAMPLE_MS);
      const subscription = Accelerometer.addListener(({ x, y, z }) => {
        if (shaken(x, y, z, Date.now()) && !hasOpenModal()) latest.current();
      });
      stop = () => subscription.remove();
    }).catch(() => undefined);
    return () => { listening = false; stop?.(); };
  }, [active]);
}
