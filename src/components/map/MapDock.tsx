import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useRef } from 'react';
import { Animated, LayoutAnimation, StyleSheet, Text, View } from 'react-native';
import { useReduceMotion } from '../motion';
import { springs } from '../../theme';
import { Pressable } from '../Pressable';
import { TravelTabItems } from '../../navigation/TravelTabBar';
import type { RootTabParamList } from '../../navigation/types';
import { haptics } from '../../services/haptics';
import { TravelMaterial, travel } from '../TravelUI';

import { t } from '../../i18n';
const fullHeight = 72;
const compactHeight = 54;

export function dockHeight(compact: boolean) {
  return compact ? compactHeight : fullHeight;
}

export function animateDock() {
  LayoutAnimation.configureNext({
    duration: 320,
    create: { type: LayoutAnimation.Types.spring, property: LayoutAnimation.Properties.scaleXY, springDamping: 0.86 },
    update: { type: LayoutAnimation.Types.spring, springDamping: 0.82 },
    delete: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.scaleXY, duration: 180 },
  });
}

export const MapDock = memo(function MapDock({ width, compact, badge, onExpand, onNavigate, listCount, onList }: {
  width: number; compact: boolean; badge: number;
  onExpand: () => void; onNavigate: (route: keyof RootTabParamList) => void;
  /** Küçük dock'ta sağdan gelen liste düğmesi (16 Aralık 2026): bu alandaki yerlerin listesini açar. */
  listCount?: number; onList?: () => void;
}) {
  const height = dockHeight(compact);
  return <View pointerEvents="box-none" style={{ width, height }}>
    {/* Diğer sekmelerdeki çubukla aynı Liquid Glass (3 Aralık: önce yalnız burası camdı, tutarsız görünüyordu). */}
    <View style={[styles.bar, { width: compact ? compactHeight : width, height, borderRadius: height / 2 }]}>
      <TravelMaterial floating radius={height / 2} />
      {compact ? <Pressable accessibilityRole="button" accessibilityLabel={t('Sekme çubuğunu aç')}
        accessibilityHint={t('Harita filtrelerini ve yakındaki yerleri gösterir')}
        onPress={() => { haptics.selection(); onExpand(); }} style={({ pressed }) => [styles.expand, pressed && styles.pressed]}>
        <Ionicons name="map-outline" size={23} color={travel.pine} />
        {badge ? <View style={styles.badge}><Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text></View> : null}
      </Pressable> : <View style={styles.full}>
        <TravelTabItems current="Harita" stopCount={badge} onNavigate={(route) => {
          if (route === 'Harita') return;
          haptics.selection();
          onNavigate(route);
        }} />
      </View>}
    </View>
    {onList ? <ListBubble size={dockHeight(true)} shown={compact} count={listCount ?? 0} onPress={onList} /> : null}
  </View>;
});

/** Sağ kenardan yaylanarak kayıp gelen cam liste düğmesi; sayı değişince rozet hafifçe zıplar. */
function ListBubble({ size, shown, count, onPress }: { size: number; shown: boolean; count: number; onPress: () => void }) {
  // Her zaman kurulu, yalnız kayarak girer/çıkar: dock'un LayoutAnimation'ı (scaleXY) ile kendi kaymamız üst üste
  // binip titremesin diye (16 Aralık 2026 düzeltmesi).
  const reduceMotion = useReduceMotion();
  const slide = useRef(new Animated.Value(shown ? 0 : 1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduceMotion) { slide.setValue(shown ? 0 : 1); return; }
    Animated.spring(slide, { toValue: shown ? 0 : 1, ...springs.slide, useNativeDriver: true }).start();
  }, [reduceMotion, shown, slide]);
  // Rozet yalnız görünen metin değişince ve en çok 1,2 sn'de bir zıplar (tarama sürerken sayı sürekli değişiyor).
  const shownText = count > 99 ? '99+' : String(count);
  const lastPop = useRef(0);
  useEffect(() => {
    if (reduceMotion || !count || !shown) return;
    const now = Date.now();
    if (now - lastPop.current < 1200) return;
    lastPop.current = now;
    pop.setValue(0.8);
    Animated.spring(pop, { toValue: 1, ...springs.wobble, useNativeDriver: true }).start();
  }, [shownText, shown, pop, reduceMotion, count]);
  const label = count ? count + ' ' + t('yer') : '';
  return <Animated.View pointerEvents={shown ? 'box-none' : 'none'} accessibilityElementsHidden={!shown}
    importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    style={[styles.listBubble, { width: size, height: size, borderRadius: size / 2, opacity: slide.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
    transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, size + 40] }) },
      { rotate: slide.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '14deg'] }) }] }]}>
    <TravelMaterial floating radius={size / 2} />
    <Pressable accessibilityRole="button" accessibilityLabel={t('Bu alandaki yerlerin listesi') + (label ? ', ' + label : '')}
      accessibilityHint={t('Yerleri sıralanmış liste olarak açar')} motion="wobble"
      onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.expand, pressed && styles.pressed]}>
      <Ionicons name="list" size={24} color={travel.pine} />
      {count ? <Animated.View style={[styles.badge, styles.listBadge, { transform: [{ scale: pop }] }]}>
        <Text style={styles.badgeText}>{shownText}</Text>
      </Animated.View> : null}
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  bar: { borderCurve: 'continuous', justifyContent: 'center', boxShadow: '0px 10px 26px #1C10352B' },
  full: { paddingHorizontal: 6 },
  expand: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 4, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8,
    backgroundColor: travel.pine, borderColor: travel.surface, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 9, fontWeight: '800', color: travel.inverse },
  pressed: { opacity: 0.75 },
  listBubble: { position: 'absolute', right: 0, bottom: 0, borderCurve: 'continuous', boxShadow: '0px 10px 26px #1C10352B' },
  listBadge: { right: 0, minWidth: 20, height: 18, borderRadius: 9, backgroundColor: travel.accent },
});
