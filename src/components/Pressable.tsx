import { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { Animated, Dimensions, Pressable as NativePressable, StyleSheet } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { springs } from '../theme';
import { useReduceMotion } from './motion';

/* ── Uygulama geneli dokunuş tepkisi (16 Aralık 2026) ──
 * react-native'in Pressable'ı ile aynı API. Bütün ekranlar bunu kullanır; böylece her düğme aynı dili konuşur:
 *  · basınca yayla içe çöker (genişliğe göre ayarlı: küçük düğme belirgin, ekran genişliğinde satır hafif),
 *  · bırakınca hafifçe taşarak yerine oturur (sıçrama),
 *  · küçük düğmeler (simge, çip) dokunulunca bir kez sallanır.
 * Dokunulamayan kapsayıcılar, devre dışı düğmeler ve tam ekran arka plan perdeleri oynamaz. "Hareketi azalt" açıksa hiçbiri. */

export type PressMotion = 'auto' | 'wobble' | 'scale' | 'none';

export type MotionPressableProps = ComponentProps<typeof NativePressable> & {
  /** auto: boyuta göre (küçükse sallanır) · wobble: her zaman sallan · scale: yalnız çök/sek · none: hareketsiz. */
  motion?: PressMotion;
  /** Basılınca ulaşılacak ölçek; verilmezse genişlikten hesaplanır. */
  scaleTo?: number;
};

const AnimatedPressable = Animated.createAnimatedComponent(NativePressable);
/** Bu genişlik/yükseklikten küçük düğmeler dokunulunca sallanır. */
const WOBBLE_MAX = 64;
/** Basınca kenarların içeri çekileceği piksel (ölçek = 1 - 2·SQUEEZE / genişlik). */
const SQUEEZE = 3.5;

function scaleFor(width: number) {
  if (!width) return 0.96;
  return Math.min(0.985, Math.max(0.9, 1 - (2 * SQUEEZE) / width));
}

export function Pressable({ motion = 'auto', scaleTo, style, children, onPressIn, onPressOut, onPress, onLayout, ...props }: MotionPressableProps) {
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const tilt = useRef(new Animated.Value(0)).current;
  const size = useRef({ width: 0, height: 0 });
  const [pressed, setPressed] = useState(false);
  const interactive = Boolean(onPress || props.onLongPress) && !props.disabled;
  const live = interactive && !reduce && motion !== 'none';
  // Yalnız basılı hâli kullanan stil/içerik varsa yeniden çiz (her dokunuşta gereksiz çizim olmasın).
  const tracksPressed = typeof style === 'function' || typeof children === 'function';
  useEffect(() => { if (!live) { scale.setValue(1); tilt.setValue(0); } }, [live, scale, tilt]);

  // Tam ekran perde (sayfa arkası, menü dışı): oynarsa kenarları görünür.
  const backdrop = () => {
    const screen = Dimensions.get('window');
    return size.current.width >= screen.width * 0.98 && size.current.height >= screen.height * 0.5;
  };
  const handleIn = (event: GestureResponderEvent) => {
    if (tracksPressed) setPressed(true);
    if (live && !backdrop()) {
      Animated.spring(scale, { toValue: scaleTo ?? scaleFor(size.current.width), useNativeDriver: true, isInteraction: false, ...springs.press }).start();
    }
    onPressIn?.(event);
  };
  const handleOut = (event: GestureResponderEvent) => {
    if (tracksPressed) setPressed(false);
    if (live && !backdrop()) {
      // Bırakınca hafif taşma: düğme "yaylanarak" yerine oturur.
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, isInteraction: false, ...springs.bounce }).start();
    }
    onPressOut?.(event);
  };
  const handlePress = (event: GestureResponderEvent) => {
    const { width, height } = size.current;
    const small = width > 0 && width <= WOBBLE_MAX && height <= WOBBLE_MAX;
    if (live && (motion === 'wobble' || (motion === 'auto' && small))) {
      // Sıfırdan hızla başlayan sönümlü yay: bir sağa bir sola, giderek azalan sallanma.
      tilt.stopAnimation();
      tilt.setValue(0);
      Animated.spring(tilt, { toValue: 0, velocity: 14, useNativeDriver: true, isInteraction: false, ...springs.wobble }).start();
    }
    onPress?.(event);
  };
  const handleLayout = (event: LayoutChangeEvent) => {
    size.current = { width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height };
    onLayout?.(event);
  };

  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  let animatedStyle: StyleProp<ViewStyle> = resolved;
  if (live) {
    // Düğmenin kendi transform'u (konumlandırma) korunur, dokunuş hareketi onun ardına eklenir.
    const flat = StyleSheet.flatten(resolved) as ViewStyle | undefined;
    const own = Array.isArray(flat?.transform) ? flat.transform : [];
    const rotate = tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-7deg', '7deg'] });
    animatedStyle = [flat, { transform: [...own, { scale }, { rotate }] as unknown as ViewStyle['transform'] }];
  }
  return (
    <AnimatedPressable
      {...props}
      style={animatedStyle}
      onPressIn={handleIn}
      onPressOut={handleOut}
      onPress={onPress ? handlePress : undefined}
      onLayout={handleLayout}
    >
      {typeof children === 'function' ? children({ pressed }) : children}
    </AnimatedPressable>
  );
}
