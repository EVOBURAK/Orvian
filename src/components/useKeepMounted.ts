import { useLayoutEffect, useReducer, useRef } from 'react';

/**
 * Kapalı sayfaları ağaçtan çıkarır: `visible` olunca hemen true, kapanınca kapanma animasyonu bitene kadar (`keepMs`)
 * true kalır, sonra false. Harita ekranı gibi sık çizilen ekranlarda kapalı sayfalar her çizimde boşuna yeniden
 * çiziliyordu (9 Aralık ölçümü: kapalı 5 sayfa çizim başına ~6–8 ms).
 */
export function useKeepMounted(visible: boolean, keepMs = 500) {
  // Remember a committed open without forcing a second render of the entire
  // screen. A closed sheet which never opened needs neither a timer nor state.
  const retained = useRef(false);
  const [, expire] = useReducer((version: number) => version + 1, 0);
  useLayoutEffect(() => {
    if (visible) { retained.current = true; return; }
    if (!retained.current) return;
    const timer = setTimeout(() => {
      retained.current = false;
      expire();
    }, keepMs);
    return () => clearTimeout(timer);
  }, [visible, keepMs]);
  return visible || retained.current;
}
