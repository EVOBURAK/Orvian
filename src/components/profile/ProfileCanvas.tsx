import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Animated, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { reportTabScroll } from '../../navigation/chrome';
import { useSceneFocused } from '../../navigation/sceneFocus';
import { springs } from '../../theme';
import { canFadeGlass, GlassScope } from '../Glass';
import { useReduceMotion } from '../motion';
import { TravelMaterial, travel } from '../TravelUI';

/** Sayfa gövdesi kapağın üstüne bu kadar biner. */
const OVERLAP = 34;
/** Kapak ekranın dörtte biri kadar: küçük telefonda sekmeler ilk ekranda kalsın. */
export function useCoverHeight() {
  const { height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  return Math.round(Math.min(250, Math.max(150, height * 0.25)) + top * 0.7);
}

/**
 * Profil sayfasının iskeleti: kenardan kenara kapak, üstüne binen yuvarlak köşeli gövde ve kaydırınca inen küçük başlık.
 * iOS 26'nın sekme çubuğu listeyi bulsun diye kaydırma görünümü ilk çocuktur (screenGlow.ts).
 */
export function ProfileCanvas({ ref, cover, coverHeight, toolbar, title, action, glow, page, children }: {
  ref?: Ref<ComponentRef<typeof ScrollView>>; cover: ReactNode; coverHeight: number; toolbar: ReactNode;
  /** Kaydırınca beliren şeridin içeriği (küçük portre ve ad). */
  title: ReactNode; action?: ReactNode; glow?: ViewStyle;
  /** Sekme değil, üstte açılan sayfa (kişi profili): alt çubuk payı yok, kaydırma çubuğu küçültmez. */ page?: boolean; children: ReactNode;
}) {
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sides = { paddingLeft: left, paddingRight: right };
  const [scrollY] = useState(() => new Animated.Value(0));
  const [over, setOver] = useState(false);
  const [compact, setCompact] = useState(false);
  const live = useRef({ over: false, compact: false });
  const edge = coverHeight - OVERLAP - top;
  const track = useRef<(event: NativeSyntheticEvent<NativeScrollEvent>) => void>(undefined);
  track.current = ({ nativeEvent: { contentOffset: { y }, contentSize, layoutMeasurement } }) => {
    const nextOver = y > edge;
    if (nextOver !== live.current.over) { live.current.over = nextOver; setOver(nextOver); }
    // Eşikte titremesin: belirmek için adı geç, kaybolmak için 24 pt geri gel.
    const limit = coverHeight + 74 - top;
    const nextCompact = live.current.compact ? y > limit - 24 : y > limit;
    if (nextCompact !== live.current.compact) { live.current.compact = nextCompact; setCompact(nextCompact); }
    if (!page) reportTabScroll(y, contentSize.height - layoutMeasurement.height);
  };
  const [onScroll] = useState(() => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
    useNativeDriver: true, listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => track.current?.(event),
  }));

  return <View style={[styles.screen, glow]}>
    <Animated.ScrollView ref={ref} style={styles.scroll} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Math.max(bottom, 8) + (page ? 28 : 96) }}>
      <View style={{ height: coverHeight }}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [
          { translateY: scrollY.interpolate({ inputRange: [-coverHeight, 0, coverHeight], outputRange: [-coverHeight / 2, 0, coverHeight * 0.36] }) },
          { scale: scrollY.interpolate({ inputRange: [-coverHeight, 0], outputRange: [2, 1], extrapolateRight: 'clamp' }) },
        ] }]}>{cover}</Animated.View>
        <View style={[styles.toolbar, { top: top + 6 }, sides]} pointerEvents="box-none">{toolbar}</View>
      </View>
      <View style={[styles.sheet, { minHeight: height - coverHeight + OVERLAP }, sides]}><View style={styles.column}>{children}</View></View>
    </Animated.ScrollView>

    {/* Gövde durum çubuğunun altına girince üst kenar zeminle kapanır, içerik altında yumuşakça solar. */}
    <Animated.View pointerEvents="none" style={[styles.status, { opacity: scrollY.interpolate({ inputRange: [edge - 16, edge], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
      <View style={[styles.statusFill, { height: top }]} />
      <LinearGradient colors={[travel.background, travel.background + '00']} style={styles.statusFade} />
    </Animated.View>
    <CompactBar visible={compact} top={top} title={title} action={action} />
    <CoverStatusBar dark={over} />
  </View>;
}

/** Ayrı bileşen: sekme odağı değişince profilin tamamı yeniden çizilmesin. */
function CoverStatusBar({ dark }: { dark: boolean }) {
  return useSceneFocused() ? <StatusBar style={dark ? 'dark' : 'light'} /> : null;
}

/** Yüzen cam şerit: solmaz, ekranın üstünden kayar (iOS'ta saydamlaşan cam görünmez kalıyor). */
function CompactBar({ visible, top, title, action }: { visible: boolean; top: number; title: ReactNode; action?: ReactNode }) {
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(false);
  const [enter] = useState(() => new Animated.Value(0));
  useEffect(() => { if (visible) setMounted(true); }, [visible]);
  useEffect(() => {
    if (!mounted) return;
    if (reduceMotion) { enter.setValue(visible ? 1 : 0); return; }
    const animation = Animated.spring(enter, { toValue: visible ? 1 : 0, useNativeDriver: true, ...springs.slide });
    animation.start();
    return () => animation.stop();
  }, [visible, mounted, reduceMotion, enter]);
  if (!mounted) return null;
  return <Animated.View pointerEvents={visible ? 'box-none' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    style={[styles.bar, { top: top + 2, opacity: canFadeGlass ? enter : 1,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-(top + 80), 0] }) }] }]}>
    <View style={styles.barContent}>
      <TravelMaterial radius={27} floating />
      <View style={styles.barTitle}>{title}</View>
      <GlassScope>{action}</GlassScope>
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: travel.background },
  scroll: { flex: 1 },
  toolbar: { position: 'absolute', start: 16, end: 16, flexDirection: 'row', justifyContent: 'flex-end', gap: 9 },
  sheet: { marginTop: -OVERLAP, borderTopLeftRadius: 34, borderTopRightRadius: 34, borderCurve: 'continuous', backgroundColor: travel.background },
  column: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18 },
  status: { position: 'absolute', top: 0, start: 0, end: 0 },
  statusFill: { backgroundColor: travel.background },
  statusFade: { height: 22 },
  bar: { position: 'absolute', start: 16, end: 16 },
  barContent: { width: '100%', maxWidth: 704, minHeight: 54, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingStart: 9, paddingEnd: 5, borderRadius: 27, borderCurve: 'continuous', boxShadow: '0px 6px 20px #23183622' },
  barTitle: { flex: 1, minWidth: 0 },
});
