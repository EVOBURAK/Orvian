import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { useStored } from '../features/storage';
import { useNavigationRunning } from '../navigation/chrome';
import { accountNeeded } from '../services/accountGate';
import { useAppForeground } from '../services/appForeground';
import { onOpenAssistant } from '../services/assistantDoor';
import { haptics } from '../services/haptics';
import { whenQuiet } from '../services/quietTime';
import { createShakeDetector, SHAKE_SAMPLE_MS } from '../services/shake';
import { hasOpenModal } from './Modal';

/** Ayarlar › Orvian'a sor › Telefonu sallayınca aç. */
export const useShakeToAsk = () => useStored('shake.ask', true);

/**
 * Telefon sallanınca "Orvian'a sor" açılır. İvmeölçer yalnız uygulama ekrandayken ve navigasyon kapalıyken dinlenir;
 * yazı yazılırken ya da başka bir pencere açıkken sallama bir şey yapmaz.
 */
export function ShakeToAsk() {
  const [enabled, , loaded] = useShakeToAsk();
  const foreground = useAppForeground();
  const navigating = useNavigationRunning();
  const [open, setOpen] = useState(false);
  const listening = loaded && enabled && foreground && !navigating && !open;
  // Ana ekran widget'ındaki "Orvian'a sor". Navigasyonda açılmaz: harita ekranı kapanmasın.
  useEffect(() => onOpenAssistant(() => { if (!navigating && !accountNeeded('assistant')) setOpen(true); }), [navigating]);

  useEffect(() => {
    if (!listening) return;
    let active = true;
    let stop: (() => void) | undefined;
    const cancel = whenQuiet(1_200, () => {
      const { Accelerometer } = require('expo-sensors') as typeof import('expo-sensors');
      void Accelerometer.isAvailableAsync().then((available) => {
        if (!available || !active) return;
        const shaken = createShakeDetector();
        Accelerometer.setUpdateInterval(SHAKE_SAMPLE_MS);
        const subscription = Accelerometer.addListener(({ x, y, z }) => {
          if (!shaken(x, y, z, Date.now()) || hasOpenModal() || Keyboard.isVisible()) return;
          if (accountNeeded('assistant')) return;
          haptics.medium();
          setOpen(true);
        });
        stop = () => subscription.remove();
      }).catch(() => undefined);
    });
    return () => { active = false; cancel(); stop?.(); };
  }, [listening]);

  if (!open) return null;
  const { TravelAssistantSheet } = require('./TravelAssistantSheet') as typeof import('./TravelAssistantSheet');
  return <TravelAssistantSheet close={() => setOpen(false)} />;
}
