import { NavigationContext } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { WeatherKind } from '../services/weather';
import { useReduceMotion } from './motion';

/**
 * Cam yüzeylerin arkasındaki yumuşak, yavaşça kayan renk alanları.
 * Liquid Glass ancak arkasında içerik olunca kırılır; düz kâğıt zemin camı görünmez yapar.
 * Bulanıklık gerektirmez: her renk lekesi, iç içe saydam halkalarla radyal geçiş gibi çizilir.
 */
export type AmbientTone = 'default' | 'aurora' | 'sunny' | 'cloudy' | 'rainy' | 'stormy' | 'snowy' | 'foggy' | 'night';

type Palette = { base: [string, string, string]; blobs: [string, string, string] };

export const ambientPalettes: Record<AmbientTone, Palette> = {
  // AURORA (1 Aralık 2026, Figma "3D UI Perspective" dili): lavanta → mor → kobalt zemin, pembe/mor/kobalt ışık lekeleri.
  default: { base: ['#F8F3FF', '#F2EBFC', '#EDE4FB'], blobs: ['#9469F0', '#F5C5AD', '#A077E5'] },
  aurora: { base: ['#F8F3FF', '#F2EBFC', '#EDE4FB'], blobs: ['#9469F0', '#F5C5AD', '#A077E5'] },
  sunny: { base: ['#FFF6E8', '#FBEFE2', '#F3F6F0'], blobs: ['#FFC86B', '#FF9B7A', '#9ED8C9'] },
  cloudy: { base: ['#F1F3F4', '#ECEFF1', '#F4F2EE'], blobs: ['#AFC3CF', '#C9D5DA', '#D8CDBF'] },
  rainy: { base: ['#EDF1F4', '#E6ECEF', '#EEF1EF'], blobs: ['#7FA3BC', '#93B7B0', '#A9B4C6'] },
  stormy: { base: ['#E9EBF0', '#E2E5EC', '#ECEBEE'], blobs: ['#7D86A8', '#8F9DB5', '#A796B8'] },
  snowy: { base: ['#F5F8FB', '#EEF4F9', '#F7F7F8'], blobs: ['#B8D6EE', '#D9E6F2', '#C7D3E6'] },
  foggy: { base: ['#F2F2F0', '#EEEEEB', '#F4F3F0'], blobs: ['#C9CDC8', '#D6D3CB', '#BFC8C6'] },
  night: { base: ['#EEF0F6', '#E9ECF5', '#F1EFF4'], blobs: ['#8E9BD6', '#B49AD4', '#7FB5C8'] },
};

export function ambientForWeather(kind?: WeatherKind, isDay = true): AmbientTone {
  if (!kind) return 'default';
  if (!isDay && (kind === 'sunny' || kind === 'cloudy')) return 'night';
  return kind;
}

/** Ekran odaktayken canlı, değilse durur (pil). Navigasyon dışında (ör. tanıtım) her zaman canlı. */
function useActive() {
  // Navigasyon dışında (tanıtım ekranı) bağlam boştur; hata atmaz.
  const navigation = useContext(NavigationContext);
  const [active, setActive] = useState(true);
  useEffect(() => {
    if (!navigation) return undefined;
    setActive(navigation.isFocused());
    const focus = navigation.addListener('focus', () => setActive(true));
    const blur = navigation.addListener('blur', () => setActive(false));
    return () => { focus(); blur(); };
  }, [navigation]);
  return active;
}

function Blob({ color, size, x, y, drift, duration, active, strength = 0.06 }: { color: string; size: number; x: number; y: number; drift: number; duration: number; active: boolean; strength?: number }) {
  const t = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce || !active) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(t, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [t, duration, reduce, active]);
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, drift] });
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -drift * 0.6] });
  const scale = t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  // Radyal geçiş taklidi: dıştan içe büyüyen opaklıkla iç içe halkalar (iOS'ta üstteki bulanıklık halkaları eritir).
  const rings = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2];
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, transform: [{ translateX }, { translateY }, { scale }] }}>
    {rings.map((ring) => <View key={ring} style={{ position: 'absolute', left: (size - size * ring) / 2, top: (size - size * ring) / 2, width: size * ring, height: size * ring, borderRadius: size, backgroundColor: color, opacity: strength }} />)}
  </Animated.View>;
}

/**
 * Dalga çizgileri (Figma'daki "Waves"): ekranın köşesinden taşan, kayarak büyüyen eş merkezli ince beyaz halkalar.
 * Bütün grup çok yavaş döner ve nefes alır (yerel sürücü; JS'e yük bindirmez).
 */
function Waves({ width, height, active }: { width: number; height: number; active: boolean }) {
  const reduce = useReduceMotion();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce || !active) return undefined;
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 60_000, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    loop.start();
    return () => loop.stop();
  }, [t, reduce, active]);
  const base = Math.max(width, height) * 1.25;
  const rings = Array.from({ length: 14 }, (_, index) => index);
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const scale = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.06, 1] });
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: width * 0.55 - base / 2, top: -base * 0.42, width: base, height: base,
    transform: [{ rotate }, { scale }] }}>
    {rings.map((index) => {
      const size = base * (1 - index * 0.045);
      const shift = index * base * 0.012;
      return <View key={index} style={{ position: 'absolute', left: (base - size) / 2 + shift, top: (base - size) / 2 - shift * 0.4, width: size, height: size * 0.94,
        borderRadius: size, borderWidth: 1, borderColor: '#FFFFFF', opacity: 0.12 + (index % 3) * 0.05 }} />;
    })}
  </Animated.View>;
}

export function AmbientBackdrop({ tone = 'default' }: { tone?: AmbientTone }) {
  const { width, height } = useWindowDimensions();
  const active = useActive();
  const palette = ambientPalettes[tone];
  const aurora = tone === 'default' || tone === 'aurora';
  // Not: bu katman saydamlıkla (opacity) canlandırılmaz; iOS'ta bulanıklık ve cam, saydam bir ebeveynde çizilmez.
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <LinearGradient colors={palette.base} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    <Blob color={palette.blobs[0]} size={width * 1.1} x={width * 0.05} y={height * 0.18} drift={40} duration={9000} active={active} strength={aurora ? 0.085 : 0.06} />
    <Blob color={palette.blobs[1]} size={width * 0.95} x={width * 1.0} y={height * 0.48} drift={-46} duration={11000} active={active} strength={aurora ? 0.09 : 0.06} />
    <Blob color={palette.blobs[2]} size={width * 1.05} x={width * 0.25} y={height * 0.86} drift={36} duration={13000} active={active} strength={aurora ? 0.08 : 0.06} />
    {Platform.OS === 'ios' ? <BlurView pointerEvents="none" intensity={aurora ? 45 : 60} tint="light" style={StyleSheet.absoluteFill} /> : null}
    {aurora ? <Waves width={width} height={height} active={active} /> : null}
  </View>;
}
