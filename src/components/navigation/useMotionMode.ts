import { useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';
import { appleSpring } from '../../theme';

/**
 * Üstündeki ya da altındaki kart boy değiştirince yerine yaylanarak kayan değer (piksel).
 * 29 Aralık 2026 (kullanıcı: "navigasyondaki butonlar buga giriyor"): burada LayoutAnimation vardı. O, ekrandaki HER
 * yerleşimi 320 ms boyunca oynatıyor, arada gelen konum çizimiyle çakışınca düğmeler yarı saydam takılıyor ya da eski
 * yerinde kalıyordu. Artık yalnız kayması gereken parça, kendi yayıyla kayar.
 */
export function useGlide(target: number, reduceMotion: boolean) {
  const [value] = useState(() => new Animated.Value(target));
  const first = useRef(true);
  useEffect(() => {
    if (first.current || reduceMotion) { first.current = false; value.setValue(target); return undefined; }
    const animation = Animated.spring(value, { toValue: target, useNativeDriver: true, isInteraction: false, ...appleSpring(0.36, 0.9) });
    animation.start();
    return () => animation.stop();
  }, [target, value, reduceMotion]);
  return value;
}

/**
 * Hareket hâlinde harita araçları çekilir, durunca geri gelir.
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
      if (now - since.current.at >= (want ? holdMove : holdStop)) {
        since.current = null;
        setMoving(want);
      }
    };
    evaluate(speedMs);
    // Konum güncellemesi gelmese de süre dolunca karar verilsin (ör. tünelde son hız 0 kaldıysa).
    const timer = setInterval(() => evaluate(speedMs), 1_000);
    return () => clearInterval(timer);
  }, [speedMs, walking]);

  return moving;
}
