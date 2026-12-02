import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TravelMaterial, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import { haptics } from '../services/haptics';
import { useTabBarHidden } from './chrome';
import { travelTabs } from './travelTabs';
import type { RootTabParamList } from './types';

type TabRoute = keyof RootTabParamList;

export function TravelTabBar({ state, navigation }: BottomTabBarProps) {
  const { bottom, left, right } = useSafeAreaInsets();
  const hidden = useTabBarHidden();
  const { plannedPlaceIds, requestRoutePlan } = useDiscovery();

  if (hidden) return null;
  const current = state.routes[state.index]?.name;

  function go(name: TabRoute) {
    const route = state.routes.find((item) => item.name === name);
    if (!route) return;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (current === name || event.defaultPrevented) return;
    haptics.selection();
    navigation.navigate(name, route.params as never);
  }

  return <View pointerEvents="box-none" style={[styles.bar, { bottom: Math.max(bottom - 6, 10), left: left + 14, right: right + 14 }]}>
    {/* Liquid Glass (3 Aralık 2026): sekme çubuğu içeriğin üstünde yüzen işlev katmanı; bütün sekmelerde aynı cam
        (haritadaki MapDock da). "Saydamlığı azalt" açıkken ve Android'de opak/yarı opak yüzey (TravelMaterial). */}
    <View style={styles.row}>
      <TravelMaterial floating radius={36} />
      <TravelTabItems current={current} stopCount={plannedPlaceIds.length} onNavigate={go}
        onPlan={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
    </View>
  </View>;
}

export function TravelTabItems({ current, stopCount = 0, onNavigate, onPlan }: {
  current?: string; stopCount?: number; onNavigate: (name: TabRoute) => void;
  /** Ortadaki mor "+ Planla" düğmesi. */
  onPlan?: () => void;
}) {
  return <View accessibilityRole="tablist" style={styles.items}>
    {travelTabs.map((tab) => {
      const entry = tab.route;
      if (entry === 'plan') {
        if (!onPlan) return null;
        return <Pressable key="plan" accessibilityRole="button" accessibilityLabel="Planla: rota planı aç"
          onPress={() => { haptics.medium(); onPlan(); }} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
          <View style={styles.plan}><Ionicons name="add" size={28} color={travel.inverse} /></View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.label}>{tab.label}</Text>
        </Pressable>;
      }
      const selected = current === entry;
      const stops = entry === 'Harita' ? stopCount : 0;
      return <Pressable key={entry} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLanguage="tr-TR"
        accessibilityLabel={tab.label + (stops ? ', ' + stops + ' planlı durak' : '')}
        onPress={() => onNavigate(entry)} style={({ pressed }) => [styles.item, selected && styles.active, pressed && styles.pressed]}>
        <View>
          <Ionicons name={selected ? tab.active : tab.idle} size={25} color={selected ? travel.pine : travel.ink} />
          {stops ? <View style={styles.badge}><Text style={styles.badgeText}>{stops > 9 ? '9+' : stops}</Text></View> : null}
        </View>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, selected && styles.selected]}>{tab.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', alignItems: 'center' },
  row: { width: '100%', maxWidth: 560, padding: 6, minHeight: 72, justifyContent: 'center', borderRadius: 36, borderCurve: 'continuous',
    boxShadow: '0px 10px 26px #1C10352B' },
  items: { flexDirection: 'row', alignItems: 'center' },
  item: { flex: 1, minWidth: 0, minHeight: 60, gap: 3, paddingHorizontal: 2, borderRadius: 30, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  // Seçili sekme: camın üstünde hafif mor dolgu (opak nane yerine; cam altındaki içeriği tamamen kapatmasın).
  active: { backgroundColor: '#6B44C924' },
  plan: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine,
    shadowColor: '#522AA2', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 6 },
  label: { color: travel.ink, fontSize: 12, fontWeight: '500', textAlign: 'center' },
  selected: { color: travel.pine, fontWeight: '700' },
  badge: { position: 'absolute', top: -5, right: -10, minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, borderColor: travel.surface, borderWidth: 1 },
  badgeText: { color: travel.inverse, fontSize: 9, fontWeight: '800' },
  pressed: { opacity: 0.7 },
});
