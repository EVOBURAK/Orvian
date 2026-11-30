import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { springs } from '../theme';

const ReduceMotion = createContext(true);

export function MotionPreferences({ children }: PropsWithChildren) {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => { changed = true; setReduce(value); });
    AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active && !changed) setReduce(value); }).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);
  return <ReduceMotion.Provider value={reduce}>{children}</ReduceMotion.Provider>;
}

export function useReduceMotion() {
  return useContext(ReduceMotion);
}

type SpringPressableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  /** Basılınca ulaşılacak ölçek. */
  scaleTo?: number;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Basınca yayla küçülüp bırakınca hafif geri seken düğme. Düzen stilleri (flex, genişlik) doğrudan uygulanır. */
export function SpringPressable({ style, scaleTo = 0.96, onPressIn, onPressOut, children, ...props }: SpringPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const reduce = useReduceMotion();
  useEffect(() => { if (reduce) scale.setValue(1); }, [reduce, scale]);
  // Animated.spring her zaman ekrandaki anlık değerden başlar: basma/bırakma yarıda kesilebilir, sıçrama olmaz.
  const animate = (to: number, config: { stiffness: number; damping: number; mass: number }) => {
    if (reduce) return;
    Animated.spring(scale, { toValue: to, useNativeDriver: true, isInteraction: false, ...config }).start();
  };
  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      hitSlop={8}
      {...props}
      style={[resolved, { transform: [{ scale }] }]}
      onPressIn={(event) => { setPressed(true); animate(scaleTo, springs.press); onPressIn?.(event); }}
      onPressOut={(event) => { setPressed(false); animate(1, springs.release); onPressOut?.(event); }}
    >
      {typeof children === 'function' ? children({ pressed }) : children}
    </AnimatedPressable>
  );
}

/** İlk görünüşte yumuşak bir yükselme. Sıralı girişler için `delay` ver. Az ve bilinçli kullan. */
export function Rise({ children, delay = 0, style }: PropsWithChildren<{ delay?: number; style?: StyleProp<ViewStyle> }>) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { progress.setValue(1); return; }
    const animation = Animated.spring(progress, { toValue: 1, delay, useNativeDriver: true, isInteraction: false, ...springs.enter });
    animation.start();
    return () => animation.stop();
  }, [progress, delay, reduce]);
  const translateY = reduce ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0], extrapolate: 'clamp' });
  // iOS'ta Liquid Glass (ve bulanık cam), saydamlığı 1'in altında olan bir ebeveyn içinde ilk kez
  // çizilirse görünmez kalır. Bu yüzden iOS'ta solma yok: hafif yükselme ve ölçek.
  if (Platform.OS === 'ios') {
    const scale = reduce ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] });
    return <Animated.View style={[style, { transform: [{ translateY }, { scale }] }]}>{children}</Animated.View>;
  }
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}
