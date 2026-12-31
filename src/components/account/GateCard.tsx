import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { AccessibilityInfo, Animated, BackHandler, Easing, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PinnedStatusBar } from '../../appearance/pinned';
import { springs } from '../../theme';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';

/*
 * KAPI KARTI: hesap ve Orvian Plus kartlarının alttan açılan ortak gövdesi.
 * Ayrı bir pencere (Modal) değil, bulunduğu pencerenin üstünde bir katman: iOS iç içe pencerede ikincisini gösteremeyebiliyor.
 */
/** Android'de geri tuşu önce açık kartı kapatır (pencere içindeyken tuş pencereye gider, components/Modal sorar). */
let closeCard: (() => void) | undefined;
export const hasOpenGate = () => Boolean(closeCard);
export function closeGateCard() {
  if (!closeCard) return false;
  closeCard();
  return true;
}

export function GateCard({ title, onClosed, children, footer, full = false, statusBar = 'light', surface, onScroll }: {
  /** Açılınca ekran okuyucuya okunur. */
  title: string; onClosed: () => void; /** Verilmezse kaydırma alanı kurulmaz, `footer` bütün ekranı kaplar. */ children?: ReactNode; footer?: (close: () => void) => ReactNode;
  /** Orvian Plus sayfası: ekranın tamamını kaplar, kenardan kenara içerik kendi boşluğunu verir. Durum çubuğunun rengini sayfa söyler. */
  full?: boolean; surface?: string; statusBar?: 'light' | 'dark'; onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}) {
  const { height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const shown = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const leaving = useRef(false);

  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduce) { onClosed(); return; }
    Animated.timing(shown, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(onClosed);
  }, [onClosed, reduce, shown]);

  useEffect(() => {
    if (!reduce) Animated.spring(shown, { toValue: 1, ...springs.enter, useNativeDriver: true }).start();
    AccessibilityInfo.announceForAccessibility(title);
    closeCard = close;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => { back.remove(); if (closeCard === close) closeCard = undefined; };
  }, [close, reduce, shown, title]);

  return <View accessibilityViewIsModal style={styles.layer}>
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: shown }]}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
    </Animated.View>
    <Animated.View style={[styles.card, full ? styles.full : { maxHeight: height * 0.9 }, surface ? { backgroundColor: surface } : null, { paddingBottom: children ? Math.max(bottom, 14) + 8 : 0,
      transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [full ? height : height * 0.6, 0] }) }] }]}>
      {full ? <PinnedStatusBar style={statusBar} /> : <View style={styles.grabber} />}
      {children ? <ScrollView bounces={full} onScroll={onScroll} scrollEventThrottle={32} showsVerticalScrollIndicator={false} contentContainerStyle={full ? styles.page : styles.content}>{children}</ScrollView> : null}
      {footer?.(close)}
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 50, justifyContent: 'flex-end' },
  scrim: { backgroundColor: '#1A112A73' },
  card: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 10, backgroundColor: '#FCFAFF',
    borderTopLeftRadius: 34, borderTopRightRadius: 34, borderCurve: 'continuous' },
  full: { flex: 1, maxWidth: undefined, paddingHorizontal: 0, paddingTop: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0, backgroundColor: '#F8F5FE' },
  page: { paddingBottom: 22 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#CFC3E2', marginBottom: 6 },
  content: { alignItems: 'center', paddingBottom: 18 },
});
