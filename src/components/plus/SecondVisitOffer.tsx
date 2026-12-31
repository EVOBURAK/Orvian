import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { UpdateVisibleContext } from '../../context/AppUpdateContext';
import { usePremium } from '../../context/PremiumContext';
import { useSocial } from '../../context/SocialContext';
import { isNavigationRunning, useNavigationRunning } from '../../navigation/chrome';
import { useAppForeground } from '../../services/appForeground';
import { hasOpenModal } from '../../services/openModals';
import { openPlus } from '../../services/plusGate';
import { createOfferTracker } from '../../services/plusOffer';
import { hasOpenGate } from '../account/GateCard';

const tracker = createOfferTracker(AsyncStorage);

export function SecondVisitOffer() {
  const social = useSocial();
  const id = social.status === 'ready' ? social.me?.id : undefined;
  const { limited, busy, active } = usePremium();
  const updating = useContext(UpdateVisibleContext);
  const navigating = useNavigationRunning();
  const foreground = useAppForeground();
  const [showing, show] = useState<string>();
  const eligible = limited && !active && !busy && !navigating && !updating;
  const plans = useRef(false);
  const close = useCallback(() => {
    show(undefined);
    if (plans.current) openPlus();
    plans.current = false;
  }, []);

  useEffect(() => {
    if (!id || !foreground) return;
    if (showing === id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void tracker.due(id).then((due) => {
      if (cancelled || !due || !eligible) return;
      let retries = 0;
      const present = () => {
        if (cancelled || AppState.currentState !== 'active' || isNavigationRunning() || hasOpenGate()) return;
        if (hasOpenModal() || Keyboard.isVisible()) {
          if (++retries < 15) timer = setTimeout(present, 1500);
          return;
        }
        show(id);
      };
      timer = setTimeout(present, 2800);
    });
    return () => { cancelled = true; clearTimeout(timer); };
  }, [id, foreground, eligible, showing]);

  useEffect(() => {
    if (!showing) return;
    if (!eligible || showing !== id) { plans.current = false; show(undefined); return; }
    void tracker.shown(showing);
  }, [showing, eligible, id]);

  if (!eligible || !showing || showing !== id) return null;
  const { OfferCard } = require('./OfferCard') as typeof import('./OfferCard');
  return <OfferCard onClosed={close} onExplore={() => { plans.current = true; }} />;
}
