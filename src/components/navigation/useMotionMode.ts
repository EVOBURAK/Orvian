import { useEffect, useRef, useState } from 'react';
import { LayoutAnimation } from 'react-native';

/** Mod değişiminde alt panelin boyu ve yerleşim yumuşakça kayar (araç çubuğu açılır/kapanır). */
export function animateMotionLayout() {
  LayoutAnimation.configureNext(LayoutAnimation.create(320, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
}

/**
 * SÜRÜŞ / DURUŞ MODU (1 Aralık 2026). Yandex Navigator gibi: araç hareket edince arayüz sadeleşir (yan düğmeler,
 * araç çubuğu çekilir, hız öne çıkar), durunca geri gelir.
 *
 * Gecikmeli geçiş (histerezis): kırmızı ışıkta ya da tek bir sıçrayan GPS ölçümünde arayüz titremesin diye hız
 * eşiği belli bir süre aşılmadan mod değişmez.
 *   Araç/bisiklet: hareket > 2,8 m/sn (≈10 km/sa) 2 sn · duruş < 1 m/sn 4 sn
 *   Yaya:          hareket > 0,9 m/sn 3 sn · duruş < 0,3 m/sn 5 sn
 */
export function useMotionMode(speedMs: number | undefined, walking: boolean) {
  const [moving, setMoving] = useState(false);
  const since = useRef<{ want: boolean; at: number } | null>(null);
  const movingRef = useRef(false);
  movingRef.current = moving;

  useEffect(() => {
    const start = walking ? 0.9 : 2.8;
    const stop = walking ? 0.3 : 1.0;
    const holdMove = walking ? 3_000 : 2_000;
    const holdStop = walking ? 5_000 : 4_000;
    const evaluate = (speed: number | undefined) => {
      const now = Date.now();
      const want = speed === undefined ? movingRef.current : movingRef.current ? speed >= stop : speed > start;
      if (want === movingRef.current) { since.current = null; return; }
      if (!since.current || since.current.want !== want) { since.current = { want, at: now }; return; }
      if (now - since.current.at >= (want ? holdMove : holdStop)) { since.current = null; animateMotionLayout(); setMoving(want); }
    };
    evaluate(speedMs);
    // Konum güncellemesi gelmese de süre dolunca karar verilsin (ör. tünelde son hız 0 kaldıysa).
    const timer = setInterval(() => evaluate(speedMs), 1_000);
    return () => clearInterval(timer);
  }, [speedMs, walking]);

  return moving;
}
