import { memo, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { useReduceMotion } from './motion';
import { currentLocale } from '../i18n';

/*
 * Küçük canlı süsler (1 Aralık 2026, Figma "3D UI Perspective" dili):
 *  - ProgressDial: ilerleme halkası (Figma'daki "Play" rozeti gibi). SVG'siz: çemberin çevresine dizilmiş çentikler;
 *    açılışta çentikler sırayla dolar. Ortasına ikon/sayı konur.
 *  - CountUp: sayı 0'dan hedefe yumuşakça sayar (ilk görünüşte bir kez).
 *  - Glow: arkasında yumuşak renkli parlama (Figma: #3D3BE8, 64 bulanıklık) — iç içe saydam halkalar.
 */

const TICKS = 44;

export const ProgressDial = memo(function ProgressDial({ value, size = 64, thickness = 4, color, track = '#FFFFFF66', children, style }: {
  /** 0–1 */
  value: number; size?: number; thickness?: number; color: string; track?: string; children?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const target = Math.round(Math.max(0, Math.min(1, value)) * TICKS);
  const [shown, setShown] = useState(reduce ? target : 0);
  const shownRef = useRef(shown);
  useEffect(() => {
    if (reduce) { shownRef.current = target; setShown(target); return undefined; }
    let frame = 0;
    const from = shownRef.current;
    const start = Date.now();
    const duration = 700 + Math.abs(target - from) * 12;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (target - from) * eased);
      if (next !== shownRef.current) { shownRef.current = next; setShown(next); }
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, reduce]);
  const radius = size / 2 - thickness;
  const tickLength = thickness * 1.9;
  return <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]} accessible={false}>
    {Array.from({ length: TICKS }, (_, index) => {
      const angle = (index / TICKS) * 360;
      return <View key={index} style={[styles.tick, {
        width: thickness, height: tickLength, borderRadius: thickness / 2, left: size / 2 - thickness / 2, top: size / 2 - tickLength / 2,
        backgroundColor: index < shown ? color : track,
        transform: [{ rotate: angle + 'deg' }, { translateY: -radius + tickLength / 2 }],
      }]} />;
    })}
    {children}
  </View>;
});

export function CountUp({ value, style, format = (n: number) => n.toLocaleString(currentLocale()), duration = 900 }: {
  value: number; style?: StyleProp<TextStyle>; format?: (n: number) => string; duration?: number;
}) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const shownRef = useRef(shown);
  useEffect(() => {
    if (reduce || value === shownRef.current) { shownRef.current = value; setShown(value); return undefined; }
    let frame = 0;
    const from = shownRef.current;
    const start = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const next = Math.round(from + (value - from) * eased);
      if (next !== shownRef.current) { shownRef.current = next; setShown(next); }
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, reduce, duration]);
  return <Text style={style}>{format(shown)}</Text>;
}

/** Yumuşak renkli parlama: öğenin arkasına mutlak konumla konur. `breathe` ile yavaşça nefes alır. */
export function Glow({ color, size, breathe = false, style }: { color: string; size: number; breathe?: boolean; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!breathe || reduce) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(pulse, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breathe, reduce, pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] });
  const rings = [1, 0.82, 0.66, 0.5, 0.36];
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, transform: [{ scale }] }, style]}>
    {rings.map((ring) => <View key={ring} style={{ position: 'absolute', left: (size - size * ring) / 2, top: (size - size * ring) / 2, width: size * ring, height: size * ring,
      borderRadius: size, backgroundColor: color, opacity: 0.09 }} />)}
  </Animated.View>;
}

const styles = StyleSheet.create({
  tick: { position: 'absolute' },
});
