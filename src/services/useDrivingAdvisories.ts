import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { GeoPoint } from './geocoding';
import { breakAdvisory, isNightDriving, nightAdvisory, type DrivingAdvisory } from './drivingAdvisories';

export function useDrivingAdvisories(driving: boolean, arrived: boolean, point?: GeoPoint) {
  const startedAt = useRef(Date.now());
  const position = useRef(point);
  position.current = point;
  const issued = useRef(new Set<string>());
  const [advisory, setAdvisory] = useState<DrivingAdvisory | null>(null);
  useEffect(() => {
    if (!driving || arrived) { setAdvisory(null); return; }
    function check() {
      if (AppState.currentState !== 'active') return;
      const now = new Date();
      const due = breakAdvisory(now.getTime() - startedAt.current);
      const next = due && !issued.current.has(due.id) ? due
        : isNightDriving(now, position.current) && !issued.current.has(nightAdvisory.id) ? nightAdvisory : null;
      if (!next) return;
      issued.current.add(next.id);
      setAdvisory(next);
    }
    check();
    const ticker = setInterval(check, 15_000);
    const listener = AppState.addEventListener('change', check);
    return () => { clearInterval(ticker); listener.remove(); };
  }, [driving, arrived]);
  useEffect(() => {
    if (!advisory) return;
    const timer = setTimeout(() => setAdvisory(null), 35_000);
    return () => clearTimeout(timer);
  }, [advisory]);
  return { advisory, dismiss: () => setAdvisory(null) };
}

