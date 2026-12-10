import { useEffect, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { useReduceMotion } from '../motion';

export function useEditorialPulse(active: boolean, interval = 4_800) {
  const reduceMotion = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    progress.setValue(0);
    if (!active || reduceMotion) return;
    const moving = Math.min(1, 1_150 / interval);
    const motion = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: interval,
      easing: (time) => Math.max(0, (time - (1 - moving)) / moving),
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
