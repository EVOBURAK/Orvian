import { useEffect, useRef, useState } from 'react';

/*
 * KARARLI HIZ GÖSTERGESİ (8 Aralık 2026, kullanıcı: "hız göstergesi kasıyor, donuyor, atlıyor").
 * GPS hızı ham gösteriliyordu: tek bir hatalı ölçüm (tünel, bina yansıması) 50 → 78 → 51 gibi sıçrıyor, iOS geçersiz hızı
 * -1 gönderince gösterge kayboluyor, kırmızı ışıkta konum olayı seyrekleşince son hız (ör. 23) donup kalıyordu.
 * Şimdi:
 *  - Ani sıçramalar fiziksel sınıra kırpılır (otomobil ~15 km/sa/sn'den hızlı hızlanıp yavaşlamaz), sonra yumuşatılır.
 *  - Geçersiz ölçüm son değeri silmez.
 *  - 3 km/sa altı 0; 3 sn konum gelmezken düşük hızdaysan (< 25 km/sa) 0'a iner (tünelde yüksek hız korunur).
 *  - Değer 0,8 km/sa'ten az değişince yazı yenilenmez (49/50 arası titreme yok).
 */
const MAX_ACCEL_KMH_PER_S = 15;

export function useSteadySpeed(speedMs: number | undefined, fixAt?: number) {
  const [shown, setShown] = useState<number | undefined>(undefined);
  const state = useRef<{ value?: number; at: number }>({ at: 0 });

  useEffect(() => {
    if (typeof speedMs !== 'number' || !Number.isFinite(speedMs) || speedMs < 0) return;
    const raw = speedMs * 3.6;
    const now = Date.now();
    const current = state.current;
    if (current.value === undefined) current.value = raw;
    else {
      const seconds = Math.min(3, Math.max(0.2, (now - current.at) / 1000));
      const maxStep = MAX_ACCEL_KMH_PER_S * seconds + 3;
      const target = current.value + Math.max(-maxStep, Math.min(maxStep, raw - current.value));
      current.value += (target - current.value) * 0.65;
    }
    current.at = now;
    const value = current.value;
    setShown((previous) => {
      if (value < 3) return 0;
      if (previous !== undefined && Math.abs(value - previous) < 0.8) return previous;
      return Math.round(value);
    });
  }, [speedMs, fixAt]);

  useEffect(() => {
    const timer = setInterval(() => {
      const current = state.current;
      if (current.value !== undefined && current.value > 0 && current.value < 25 && Date.now() - current.at > 3_000) {
        current.value = 0;
        setShown(0);
      }
    }, 1_000);
    return () => clearInterval(timer);
  }, []);

  return shown;
}
