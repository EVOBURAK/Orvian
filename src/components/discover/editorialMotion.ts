import { useEffect, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { useReduceMotion } from '../motion';

/**
 * Keşfet'in ortak ritmi (ms): maskot, dört kutu, noktalar ve simgeler aynı aralıkta birlikte oynar, kalan sürede ekran
 * tamamen durur. Her biri kendi aralığında dönünce ekran hiç durmuyordu: kimse dokunmazken saniyede 40 kare çiziliyor,
 * kaydırma da onlarla yarışıyordu (25 Aralık 2026, ölçüldü).
 */
export const STAGE_MS = 14_000;

export function useEditorialPulse(active: boolean, interval = STAGE_MS) {
  const reduceMotion = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    progress.setValue(0);
    if (!active || reduceMotion) return;
    const moving = Math.min(1, 1_150 / interval);
    const motion = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: interval,
      easing: (time) => Math.min(1, time / moving),
      isInteraction: false,
      useNativeDriver: Platform.OS !== 'web',
    }));
    motion.start();
    return () => motion.stop();
  }, [active, interval, progress, reduceMotion]);
  return progress;
}

export function editorialScale(progress: Animated.Value, index: number, maximum: number) {
  const start = 0.01 + index * 0.14;
  return progress.interpolate({
    inputRange: [0, start, start + 0.18, start + 0.42, 1],
    outputRange: [1, 1, maximum, 1, 1],
    extrapolate: 'clamp',
  });
}
