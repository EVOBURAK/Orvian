import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../components/Glass';
import { CartoonIcon, type CartoonIconName } from '../components/CartoonIcon';
import { useReduceMotion } from '../components/motion';
import { useDiscovery } from '../context/DiscoveryContext';
import { haptics } from '../services/haptics';
import { colors, illustration, radius, springs } from '../theme';
import type { RootTabParamList } from './types';
import { useTabBarHidden } from './chrome';

import { t } from '../i18n';
const tabs: Record<keyof RootTabParamList, { icon: CartoonIconName; label: string }> = {
  'Ana Menü': { icon: 'compass', label: 'Keşfet' },
  Harita: { icon: 'map', label: 'Harita' },
  Geziler: { icon: 'luggage', label: 'Geziler' },
  Akış: { icon: 'feed', label: 'Akış' },
  Profil: { icon: 'profile', label: 'Profil' },
};

const PADDING = 6;

/**
 * iOS 26 tarzı sekme çubuğu: seçim kapsülü parmakla sürüklenebilir.
 * Sürüklerken kapsül büyür ve "kalkar", geçtiği sekmede hafif titreşim verir; bırakınca en yakın sekmeye oturur.
 * Dokunmak her zamanki gibi çalışır.
 */
export function GlassTabBar({ state, navigation }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const { plannedPlaceIds } = useDiscovery();
  const reduceMotion = useReduceMotion();
  const tabBarHidden = useTabBarHidden();
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const x = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const count = state.routes.length;
  const itemWidth = width ? (width - PADDING * 2) / count : 0;

  const live = useRef({ index: state.index, routes: state.routes, itemWidth, startX: 0, hover: state.index });
  live.current.index = state.index;
  live.current.routes = state.routes;
  live.current.itemWidth = itemWidth;

  function moveTo(index: number) {
    const size = live.current.itemWidth;
    if (!size) return;
    if (reduceMotion) { x.setValue(index * size); return; }
    Animated.spring(x, { toValue: index * size, useNativeDriver: true, isInteraction: false, ...springs.slide }).start();
  }

  useEffect(() => { moveTo(state.index); }, [state.index, itemWidth, reduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reduceMotion) { setHover(null); lift.setValue(0); }
  }, [lift, reduceMotion]);

  function go(index: number) {
    const route = live.current.routes[index];
    if (!route) return false;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (index === live.current.index || event.defaultPrevented) return false;
    navigation.navigate(route.name, route.params);
    return true;
  }

  const responder = useMemo(() => PanResponder.create({
    // Kısa dokunuşlar sekme düğmelerine kalır; yatay sürükleme başlayınca kapsül devralır.
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onMoveShouldSetPanResponderCapture: (_, gesture) => Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const { index, itemWidth: size } = live.current;
      x.stopAnimation();
      live.current.startX = index * size;
      live.current.hover = index;
      setHover(index);
      haptics.light();
      Animated.spring(lift, { toValue: 1, useNativeDriver: true, ...springs.press }).start();
    },
    onPanResponderMove: (_, gesture) => {
      const size = live.current.itemWidth;
      if (!size) return;
      const max = (count - 1) * size;
      // Kenarlarda lastik etkisi: sınırı aşınca direnç artar.
      let next = live.current.startX + gesture.dx;
      if (next < 0) next = next / 3;
      if (next > max) next = max + (next - max) / 3;
      x.setValue(next);
      const index = Math.max(0, Math.min(count - 1, Math.round(next / size)));
      if (index !== live.current.hover) {
        live.current.hover = index;
        setHover(index);
        haptics.selection();
      }
    },
    onPanResponderRelease: (_, gesture) => {
      const size = live.current.itemWidth;
      // Hızı da hesaba kat: hızlı fırlatma bir sonraki sekmeye taşır.
      const projected = live.current.startX + gesture.dx + gesture.vx * 120;
      const index = size ? Math.max(0, Math.min(count - 1, Math.round(projected / size))) : live.current.index;
      setHover(null);
      Animated.spring(lift, { toValue: 0, useNativeDriver: true, ...springs.release }).start();
      const changed = index !== live.current.index && go(index);
      if (changed) haptics.selection();
      moveTo(changed ? index : live.current.index);
    },
    onPanResponderTerminate: () => {
      setHover(null);
      Animated.spring(lift, { toValue: 0, useNativeDriver: true, ...springs.release }).start();
      moveTo(live.current.index);
    },
  }), [count, navigation, reduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  const scale = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  const indicatorOpacity = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] });
  const focus = hover ?? state.index;

  // Uygulama içi navigasyonda harita tam ekran kalsın.
  if (tabBarHidden) return null;

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { bottom: Math.max(bottom, 8) + 4 }]}>
      <View style={styles.shadow}>
        <Glass interactive style={styles.shell}>
          <View style={styles.row} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} {...(reduceMotion ? {} : responder.panHandlers)}>
            {itemWidth && count > 1 ? <Animated.View pointerEvents="none"
              style={[styles.indicator, { width: itemWidth, opacity: indicatorOpacity, transform: [{ translateX: x }, { scaleX: scale }, { scaleY: scale }] }]} /> : null}
            {state.routes.map((route, index) => {
              const tab = tabs[route.name as keyof RootTabParamList];
              const selected = focus === index;
              const stops = route.name === 'Harita' ? plannedPlaceIds.length : 0;
              return (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityLanguage="tr-TR"
                  accessibilityState={{ selected: state.index === index }}
                  accessibilityLabel={t(tab.label) + (stops ? ', ' + t('{n} planlı durak', { n: stops }) : '')}
                  accessibilityHint={reduceMotion ? undefined : 'Sekmeler arasında geçmek için kapsülü sağa sola da sürükleyebilirsin.'}
                  key={route.key}
                  style={styles.item}
                  onPress={() => { if (state.index !== index) haptics.selection(); go(index); }}
                  onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                >
                  <View>
                    <CartoonIcon name={tab.icon} size={28} />
                    {stops ? <View style={styles.badge}><Text style={styles.badgeText}>{stops > 9 ? '9+' : stops}</Text></View> : null}
                  </View>
                  <Text style={[styles.label, selected && styles.activeLabel]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t(tab.label)}</Text>
                </Pressable>
              );
            })}
          </View>
        </Glass>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  shadow: { width: '100%', maxWidth: 500, borderRadius: radius.pill, shadowColor: '#1D1F1E', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 10 },
  shell: { borderRadius: radius.pill },
  row: { minHeight: 64, padding: PADDING, flexDirection: 'row' },
  indicator: { position: 'absolute', top: PADDING, bottom: PADDING, left: PADDING, borderRadius: radius.pill, backgroundColor: illustration.lavender },
  item: { flex: 1, minWidth: 0, minHeight: 52, gap: 2, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  activeLabel: { color: illustration.ink, fontWeight: '800' },
  badge: { position: 'absolute', top: -5, right: -11, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.coral, borderColor: colors.surface, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.onDark, fontSize: 10, fontWeight: '800' },
});
