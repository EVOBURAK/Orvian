import { useEffect, useState } from 'react';

/**
 * Kapalı sayfaları ağaçtan çıkarır: `visible` olunca hemen true, kapanınca kapanma animasyonu bitene kadar (`keepMs`)
 * true kalır, sonra false. Harita ekranı gibi sık çizilen ekranlarda kapalı sayfalar her çizimde boşuna yeniden
 * çiziliyordu (9 Aralık ölçümü: kapalı 5 sayfa çizim başına ~6–8 ms).
 */
export function useKeepMounted(visible: boolean, keepMs = 500) {
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) { setMounted(true); return undefined; }
    const timer = setTimeout(() => setMounted(false), keepMs);
    return () => clearTimeout(timer);
  }, [visible, keepMs]);
  return visible || mounted;
}
