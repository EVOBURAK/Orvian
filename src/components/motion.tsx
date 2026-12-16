import { Children, createContext, isValidElement, useContext, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { springs } from '../theme';

const ReduceMotion = createContext<boolean | null>(null);

export function MotionPreferences({ children }: PropsWithChildren) {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => { changed = true; setReduce(value); });
    AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active && !changed) setReduce(value); }).catch(() => { if (active && !changed) setReduce(true); });
    return () => { active = false; subscription.remove(); };
  }, []);
  return <ReduceMotion.Provider value={reduce}>{children}</ReduceMotion.Provider>;
}

export function useReduceMotion() {
  return useContext(ReduceMotion) ?? true;
}

export function useMotionReady() {
  return useContext(ReduceMotion) !== null;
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
      onPressOut={(event) => { setPressed(false); animate(1, springs.bounce); onPressOut?.(event); }}
    >
      {typeof children === 'function' ? children({ pressed }) : children}
    </AnimatedPressable>
  );
}

/** İlk görünüşte yumuşak bir yükselme. Sıralı girişler için `delay` ver. Az ve bilinçli kullan. */
export function Rise({ children, delay = 0, style }: PropsWithChildren<{ delay?: number; style?: StyleProp<ViewStyle> }>) {
  const reduce = useReduceMotion();
  const ready = useMotionReady();
  const progress = useRef(new Animated.Value(ready && reduce ? 1 : 0)).current;
  useEffect(() => {
    if (!ready) return;
    if (reduce) { progress.setValue(1); return; }
    const animation = Animated.spring(progress, { toValue: 1, delay, useNativeDriver: true, isInteraction: false, ...springs.enter });
    animation.start();
    return () => animation.stop();
  }, [progress, delay, reduce, ready]);
  const translateY = reduce ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [19, 0], extrapolate: 'clamp' });
  // iOS'ta Liquid Glass (ve bulanık cam), saydamlığı 1'in altında olan bir ebeveyn içinde ilk kez
  // çizilirse görünmez kalır. Bu yüzden iOS'ta solma yok: hafif yükselme ve ölçek.
  if (Platform.OS === 'ios') {
    const scale = reduce ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] });
    return <Animated.View style={[style, { transform: [{ translateY }, { scale }] }]}>{children}</Animated.View>;
  }
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** Hata anında yatay sallanma ("hayır" başı gibi). `trigger` her değiştiğinde (boş değilse) bir kez sallanır. */
export function Shake({ trigger, children, style }: PropsWithChildren<{ trigger: unknown; style?: StyleProp<ViewStyle> }>) {
  const reduce = useReduceMotion();
  const offset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!trigger || reduce) return;
    offset.setValue(0);
    // Sıfırdan hızla başlayan, az sönümlü yay: sağa sola 3–4 kez gidip durur.
    const animation = Animated.spring(offset, { toValue: 0, velocity: 520, stiffness: 900, damping: 11, mass: 1,
      useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [trigger, reduce, offset]);
  return <Animated.View style={[style, { transform: [{ translateX: offset }] }]}>{children}</Animated.View>;
}

/* ── Giriş animasyonları (11 Aralık 2026) ──
 * Bölümler ve liste satırları ilk görünüşte sırayla yaylanarak yükselir. iOS'ta saydamlık kullanılmaz: Liquid Glass,
 * saydamlığı 1'in altında bir ebeveynde ilk kez çizilirse görünmez kalıyor. "Hareketi azalt" açıksa hiçbiri oynamaz. */
const enterSpring = { stiffness: 170, damping: 19, mass: 1 };

function EnterView({ children, delay }: { children: ReactNode; delay: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.spring(progress, { toValue: 1, delay, useNativeDriver: true, isInteraction: false, ...enterSpring });
    animation.start();
    return () => animation.stop();
    // Yalnız ilk görünüşte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const transform = [
    { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
    { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.965, 1] }) },
  ];
  return <Animated.View style={Platform.OS === 'ios' ? { transform } : { transform, opacity: progress }}>{children}</Animated.View>;
}

/** Ekran ilk açılırken alt bölümler sırayla yükselir; ekran açıldıktan sonra beliren bölüm beklemeden kendi girişini yapar. */
export function Stagger({ children, step = 55 }: { children: ReactNode; step?: number }) {
  const reduce = useReduceMotion();
  const born = useRef(Date.now()).current;
  if (reduce) return <>{children}</>;
  let order = 0;
  return <>{Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    const index = order++;
    return <EnterView delay={Date.now() - born < 700 ? Math.min(index, 7) * step : 0}>{child}</EnterView>;
  })}</>;
}

/** Liste ilk açıldığında `since` anına yakın çizilen satırlar sırayla yükselir; sonradan kaydırılıp gelenler düz çizilir. */
export function EnterRow({ index, since, children }: { index: number; since: number; children: ReactNode }) {
  const reduce = useReduceMotion();
  const [animate] = useState(() => !reduce && Date.now() - since < 1_200);
  if (!animate) return <>{children}</>;
  return <EnterView delay={Math.min(index, 6) * 60}>{children}</EnterView>;
}
