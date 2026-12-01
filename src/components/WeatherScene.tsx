import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { WeatherKind } from '../services/weather';
import { useReduceMotion } from './motion';

/**
 * Kapak görselinin üstünde havaya göre canlanan, sade ve derinlikli sahne.
 *  - Renk tonu: hava + gece/gündüz (kobalt gece, balkabağı tonlu güneş).
 *  - Bulutlar: gölgeli (hacimli) yumuşak şekiller, üç derinlik katmanı (uzak/orta/yakın), iki yönde süzülür.
 *  - Yağmur: farklı uzunlukta damlalar + yerde küçük halkalar. Kar: iki derinlikte taneler.
 *  - Güneş: yumuşak ışıma ve ara sıra çapraz geçen ışık huzmesi. Açık gece: yıldızlar, ay halesi, kayan yıldız.
 *  - Fırtına: koyu bulutlar ve şimşek. Sis: kayan sis bantları.
 * Dokunulmaz, yerel sürücüyle çalışır; "Hareketi azalt" açıksa veya ekran görünmezken durur.
 * Not: hiçbir katman saydamlığı canlandırılan bir ebeveyn içinde cam barındırmaz (iOS cam kuralı).
 */
type Tone = [string, string, string];
const dayTints: Record<WeatherKind, Tone> = {
  sunny: ['#F6A86930', '#EE762312', '#161A1755'],
  cloudy: ['#5F667848', '#8A93A322', '#161A1770'],
  rainy: ['#24345488', '#33466650', '#0A1426A0'],
  stormy: ['#141B33B0', '#20294A80', '#070B18B8'],
  snowy: ['#E2ECFA40', '#C7D6EC28', '#14253F78'],
  foggy: ['#CCD0D460', '#BDC2C838', '#1C243078'],
};
const nightTint: Tone = ['#081436C0', '#14245A80', '#060D22B0'];

const seeded = (index: number, salt: number) => { const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453; return value - Math.floor(value); };

function useLoop(active: boolean, duration: number, delay = 0, easing = Easing.linear) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(t, { toValue: 1, duration, easing, useNativeDriver: true, isInteraction: false }),
      Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [t, active, duration, delay, easing]);
  return t;
}

/** Hacimli bulut: her pof, üstten açık alta koyu bir geçişle gölgelenir. */
function Cloud({ width, light, shade }: { width: number; light: string; shade: string }) {
  const h = width * 0.46;
  const puffs = [
    { w: 0.46, x: 0.14, y: 0.02 }, { w: 0.38, x: 0.46, y: 0.12 }, { w: 0.3, x: 0.0, y: 0.32 }, { w: 0.3, x: 0.7, y: 0.32 },
  ];
  return <View style={{ width, height: h }}>
    {puffs.map((puff, index) => <View key={index} style={{ position: 'absolute', left: width * puff.x, top: h * puff.y, width: width * puff.w, height: width * puff.w, borderRadius: width, overflow: 'hidden' }}>
      <LinearGradient colors={[light, shade]} start={{ x: 0.3, y: 0 }} end={{ x: 0.6, y: 1 }} style={StyleSheet.absoluteFill} />
    </View>)}
    <View style={{ position: 'absolute', left: width * 0.07, right: width * 0.07, bottom: 0, height: width * 0.2, borderRadius: width, overflow: 'hidden' }}>
      <LinearGradient colors={[light, shade]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
    </View>
  </View>;
}

function DriftingCloud({ screen, top, size, direction, duration, offset, light, shade, opacity, active }: {
  screen: number; top: number; size: number; direction: 1 | -1; duration: number; offset: number; light: string; shade: string; opacity: number; active: boolean;
}) {
  const t = useRef(new Animated.Value(offset)).current;
  useEffect(() => {
    if (!active) return undefined;
    t.setValue(offset);
    const first = Animated.timing(t, { toValue: 1, duration: duration * (1 - offset), easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: true, isInteraction: false }),
      Animated.timing(t, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false }),
    ]));
    const run = Animated.sequence([first, loop]);
    run.start();
    return () => run.stop();
  }, [t, active, duration, offset]);
  const from = direction === 1 ? -size * 1.1 : screen + size * 0.1;
  const to = direction === 1 ? screen + size * 0.1 : -size * 1.1;
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', top, left: 0, opacity, transform: [{ translateX }] }}>
    <Cloud width={size} light={light} shade={shade} />
  </Animated.View>;
}

function Drop({ x, length, duration, delay, height, active }: { x: number; length: number; duration: number; delay: number; height: number; active: boolean }) {
  const t = useLoop(active, duration, delay, Easing.in(Easing.quad));
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-length, height] });
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.18] });
  return <Animated.View style={[styles.drop, { left: x, height: length, opacity: 0.35 + (length - 10) / 40, transform: [{ translateX }, { translateY }, { rotate: '10deg' }] }]} />;
}

function Ripple({ x, bottom, delay, active }: { x: number; bottom: number; delay: number; active: boolean }) {
  const t = useLoop(active, 900, delay, Easing.out(Easing.quad));
  const scale = t.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1.4] });
  const opacity = t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.6, 0] });
  return <Animated.View style={[styles.ripple, { left: x, bottom, opacity, transform: [{ scaleX: scale }, { scaleY: scale }] }]} />;
}

function Flake({ x, size, duration, delay, height, active }: { x: number; size: number; duration: number; delay: number; height: number; active: boolean }) {
  const t = useLoop(active, duration, delay);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [-10, height + 10] });
  const translateX = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, size * 1.6, 0, -size * 1.6, 0] });
  return <Animated.View style={[styles.flake, { left: x, width: size, height: size, borderRadius: size, opacity: 0.55 + size / 14, transform: [{ translateX }, { translateY }] }]} />;
}

function Star({ x, y, size, delay, active }: { x: number; y: number; size: number; delay: number; active: boolean }) {
  const t = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(t, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(t, { toValue: 0.3, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [t, delay, active]);
  return <Animated.View style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: size, backgroundColor: '#FFFFFF', opacity: t }} />;
}

function ShootingStar({ screen, active }: { screen: number; active: boolean }) {
  const t = useLoop(active, 900, 7000, Easing.out(Easing.quad));
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [screen * 0.85, screen * 0.35] });
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [20, 120] });
  const opacity = t.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 1, 0.6, 0] });
  return <Animated.View style={[styles.shooting, { opacity, transform: [{ translateX }, { translateY }, { rotate: '-28deg' }] }]}>
    <LinearGradient colors={['#FFFFFF00', '#FFFFFFEE']} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
  </Animated.View>;
}

/** Radyal ışıma taklidi: iç içe saydam halkalar. */
function Glow({ x, y, size, color, pulse, active }: { x: number; y: number; size: number; color: string; pulse?: boolean; active: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || !pulse) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 3000, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(t, { toValue: 0, duration: 3000, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [t, active, pulse]);
  const scale = t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  return <Animated.View style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, transform: [{ scale }] }}>
    {[1, 0.78, 0.58, 0.4, 0.26].map((ring) => <View key={ring} style={{ position: 'absolute', left: (size - size * ring) / 2, top: (size - size * ring) / 2, width: size * ring, height: size * ring, borderRadius: size, backgroundColor: color, opacity: 0.12 }} />)}
  </Animated.View>;
}

/** Ara sıra kapak boyunca çapraz geçen yumuşak ışık huzmesi. */
function LightBeam({ screen, height, active }: { screen: number; height: number; active: boolean }) {
  const t = useLoop(active, 4200, 5000, Easing.inOut(Easing.cubic));
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [-screen * 0.8, screen * 1.1] });
  return <Animated.View style={{ position: 'absolute', top: -height * 0.2, left: 0, width: screen * 0.45, height: height * 1.4, transform: [{ translateX }, { rotate: '18deg' }] }}>
    <LinearGradient colors={['#FFF3E000', '#FFF3E040', '#FFF3E000']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
  </Animated.View>;
}

function Flash({ active }: { active: boolean }) {
  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const strike = () => {
      Animated.sequence([
        Animated.timing(flash, { toValue: 0.65, duration: 60, useNativeDriver: true, isInteraction: false }),
        Animated.timing(flash, { toValue: 0.08, duration: 90, useNativeDriver: true, isInteraction: false }),
        Animated.timing(flash, { toValue: 0.45, duration: 50, useNativeDriver: true, isInteraction: false }),
        Animated.timing(flash, { toValue: 0, duration: 500, useNativeDriver: true, isInteraction: false }),
      ]).start();
      timer = setTimeout(strike, 5000 + Math.random() * 6000);
    };
    timer = setTimeout(strike, 2000);
    return () => clearTimeout(timer);
  }, [flash, active]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#E8EEFF', opacity: flash }]} />;
}

/**
 * Sis bandı. Eskiden tek bir yatay geçişli dikdörtgendi: üst ve alt kenarları keskin olduğu için fotoğrafın üstünde
 * beyaz şeritler gibi görünüyordu. Şimdi bant dikeyde yumuşak (üstte ve altta tamamen saydam) ince dilimlerden oluşur;
 * dilimlerin yoğunluğu yatayda dalga gibi değişir (komşu dilimler arasında fark küçük, ek yeri görünmez).
 * Bant yavaşça kayar ve "nefes alır": gerçek sis tutamları gibi.
 */
function FogBand({ top, height, screen, direction, active, density, seed }: {
  top: number; height: number; screen: number; direction: 1 | -1; active: boolean; density: number; seed: number;
}) {
  const t = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return undefined;
    const drift = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 16000 + seed * 3000, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(t, { toValue: 0, duration: 16000 + seed * 3000, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 7000 + seed * 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(breath, { toValue: 0, duration: 7000 + seed * 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    drift.start();
    pulse.start();
    return () => { drift.stop(); pulse.stop(); };
  }, [t, breath, active, seed]);
  const slices = 18;
  const width = screen * 1.7;
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, direction * screen * 0.25] });
  const opacity = breath.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  return <Animated.View style={{ position: 'absolute', top: top - height / 2, left: -screen * 0.35, width, height, flexDirection: 'row', opacity, transform: [{ translateX }] }}>
    {Array.from({ length: slices }, (_, index) => {
      // Yumuşak dalga: 0,35–1 arası yoğunluk; iki dalganın toplamı tekrar eden desen vermesin diye.
      const wave = 0.35 + 0.65 * (0.5 + 0.25 * Math.sin(index * 0.7 + seed * 2) + 0.25 * Math.sin(index * 0.31 + seed));
      const alpha = Math.round(Math.max(0, Math.min(1, density * wave)) * 255).toString(16).padStart(2, '0');
      return <LinearGradient key={index} colors={['#F4F6F800', '#F4F6F8' + alpha, '#F4F6F800']} locations={[0, 0.5, 1]} style={{ flex: 1 }} />;
    })}
  </Animated.View>;
}

export const WeatherScene = memo(function WeatherScene({ kind, isDay = true, active }: { kind?: WeatherKind; isDay?: boolean; active: boolean }) {
  const reduce = useReduceMotion();
  const { width } = useWindowDimensions();
  const [height, setHeight] = useState(460);
  const live = active && !reduce;
  const night = !isDay;

  const clouds = useMemo(() => {
    if (!kind) return [];
    // Siste belirgin bulut çizilmez (sis bulut değil, pus): çizgi film bulutları sisli sahneyi bozuyordu.
    const count = kind === 'sunny' ? (night ? 1 : 2) : kind === 'foggy' ? 0 : kind === 'cloudy' || kind === 'rainy' || kind === 'stormy' ? 6 : 4;
    const dark = kind === 'rainy' || kind === 'stormy';
    const light = dark ? '#CBD3E0' : night ? '#C8D2EC' : '#FFFFFF';
    const shade = dark ? '#7D889C' : night ? '#7C8BB4' : '#C9D2E2';
    return Array.from({ length: count }, (_, index) => {
      const depth = index % 3; // 0 uzak, 1 orta, 2 yakın
      return {
        key: index,
        top: 8 + seeded(index, 1) * height * (depth === 0 ? 0.2 : 0.42),
        size: [90, 140, 200][depth] + seeded(index, 2) * 50,
        direction: (index % 2 === 0 ? 1 : -1) as 1 | -1,
        duration: [80_000, 58_000, 40_000][depth] + seeded(index, 3) * 12_000,
        offset: seeded(index, 4),
        light, shade,
        opacity: ([0.38, 0.55, 0.72][depth]) * (kind === 'stormy' ? 0.9 : kind === 'sunny' ? 0.75 : 1),
      };
    }).sort((a, b) => a.size - b.size);
  }, [kind, night, height]);

  const rain = useMemo(() => kind === 'rainy' || kind === 'stormy'
    ? Array.from({ length: kind === 'stormy' ? 44 : 34 }, (_, index) => ({ key: index, x: seeded(index, 6) * (width + 60), length: 10 + seeded(index, 7) * 14, duration: 650 + seeded(index, 8) * 450, delay: seeded(index, 9) * 1100 }))
    : [], [kind, width]);
  const ripples = useMemo(() => kind === 'rainy' || kind === 'stormy'
    ? Array.from({ length: 7 }, (_, index) => ({ key: index, x: seeded(index, 10) * width, bottom: 8 + seeded(index, 11) * 40, delay: seeded(index, 12) * 1800 })) : [], [kind, width]);
  const snow = useMemo(() => kind === 'snowy'
    ? Array.from({ length: 36 }, (_, index) => ({ key: index, x: seeded(index, 13) * width, size: index % 3 === 0 ? 7 : index % 3 === 1 ? 4.5 : 3, duration: (index % 3 === 0 ? 5200 : 8000) + seeded(index, 14) * 3000, delay: seeded(index, 15) * 6000 }))
    : [], [kind, width]);
  const stars = useMemo(() => night && kind !== 'rainy' && kind !== 'stormy' && kind !== 'foggy'
    ? Array.from({ length: kind === 'cloudy' ? 14 : 30 }, (_, index) => ({ key: index, x: seeded(index, 16) * width, y: seeded(index, 17) * height * 0.5, size: 1.4 + seeded(index, 18) * 2, delay: seeded(index, 19) * 3000 }))
    : [], [night, kind, width, height]);

  if (!kind) return null;
  const tint = night ? nightTint : dayTints[kind];
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
    <LinearGradient colors={tint} locations={[0, 0.48, 1]} style={StyleSheet.absoluteFill} />
    {/* Gök ışıkları */}
    {!night && kind === 'sunny' ? <>
      <Glow x={width - 70} y={70} size={260} color="#FFD9A8" pulse active={live} />
      <Glow x={width - 70} y={70} size={90} color="#FFF4DE" active={live} />
      <LightBeam screen={width} height={height} active={live} />
    </> : null}
    {night && (kind === 'sunny' || kind === 'cloudy') ? <>
      {stars.map(({ key, ...star }) => <Star key={key} {...star} active={live} />)}
      <Glow x={width - 72} y={78} size={170} color="#DCE6FF" active={live} />
      <View style={[styles.moon, { left: width - 94, top: 56 }]} />
      {kind === 'sunny' ? <ShootingStar screen={width} active={live} /> : null}
    </> : null}
    {/* Bulutlar: uzaktan yakına */}
    {clouds.map(({ key, ...cloud }) => <DriftingCloud key={key} screen={width} {...cloud} active={live} />)}
    {kind === 'foggy' ? <>
      {/* Yere yakın sis daha yoğun: alttan yukarı hafif pus + kayan yumuşak tutamlar. */}
      <LinearGradient colors={['#F4F6F800', '#F4F6F82E', '#F4F6F866']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <FogBand top={height * 0.3} height={height * 0.4} screen={width} direction={1} active={live} density={0.32} seed={1} />
      <FogBand top={height * 0.55} height={height * 0.45} screen={width} direction={-1} active={live} density={0.42} seed={2} />
      <FogBand top={height * 0.82} height={height * 0.5} screen={width} direction={1} active={live} density={0.5} seed={3} />
    </> : null}
    {live ? rain.map(({ key, ...drop }) => <Drop key={key} {...drop} height={height} active={live} />) : null}
    {live ? ripples.map(({ key, ...ripple }) => <Ripple key={key} {...ripple} active={live} />) : null}
    {live ? snow.map(({ key, ...flake }) => <Flake key={key} {...flake} height={height} active={live} />) : null}
    {kind === 'stormy' && live ? <Flash active={live} /> : null}
  </View>;
});

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  drop: { position: 'absolute', top: 0, width: 1.5, borderRadius: 1, backgroundColor: '#DCE6F5' },
  ripple: { position: 'absolute', width: 26, height: 6, borderRadius: 13, borderWidth: 1, borderColor: '#DCE6F5AA' },
  flake: { position: 'absolute', top: 0, backgroundColor: '#FFFFFF' },
  shooting: { position: 'absolute', top: 0, left: 0, width: 110, height: 2, borderRadius: 1, overflow: 'hidden' },
  moon: { position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: '#F5F1E6' },
});
