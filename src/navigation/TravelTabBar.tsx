import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { useTabBarHidden } from './chrome';
import type { RootTabParamList } from './types';

/*
 * ALT ÇUBUK (2 Aralık 2026, kullanıcının verdiği tasarıma göre):
 *   [ Keşfet ]  Harita   (+) Planla   Geziler   Profil
 * Beyaz yüzen kapsül; seçili sekme lavanta kapsül + mor simge/yazı; ortada mor yuvarlak "+ Planla" (haritada rota
 * planını açar). Akış sekmesi çubuktan kalktı (ekran duruyor; Keşfet'in sağ üstünden açılır).
 * iOS'ta da bu çubuk kullanılır: iOS'un kendi sekme çubuğuna ortadaki mor düğme konamıyor.
 */
type TabRoute = 'Ana Menü' | 'Harita' | 'Geziler' | 'Profil';
const tabs: Record<TabRoute, { active: IconName; idle: IconName; label: string }> = {
  'Ana Menü': { active: 'home', idle: 'home-outline', label: 'Keşfet' },
  Harita: { active: 'map', idle: 'map-outline', label: 'Harita' },
  Geziler: { active: 'briefcase', idle: 'briefcase-outline', label: 'Geziler' },
  Profil: { active: 'person', idle: 'person-outline', label: 'Profil' },
};
const order: Array<TabRoute | 'plan'> = ['Ana Menü', 'Harita', 'plan', 'Geziler', 'Profil'];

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
    <View accessibilityRole="tablist" style={styles.row}>
      {order.map((entry) => {
        if (entry === 'plan') {
          return <Pressable key="plan" accessibilityRole="button" accessibilityLabel="Planla: haritada rota planı aç"
            onPress={() => { haptics.medium(); requestRoutePlan(); navigation.navigate('Harita'); }}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <View style={styles.plan}><Ionicons name="add" size={28} color={travel.inverse} /></View>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.label}>Planla</Text>
          </Pressable>;
        }
        const tab = tabs[entry];
        const selected = current === entry;
        const stops = entry === 'Harita' ? plannedPlaceIds.length : 0;
        return <Pressable key={entry} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLanguage="tr-TR"
          accessibilityLabel={tab.label + (stops ? ', ' + stops + ' planlı durak' : '')}
          onPress={() => go(entry)} style={({ pressed }) => [styles.item, selected && styles.active, pressed && styles.pressed]}>
          <View>
            <Ionicons name={selected ? tab.active : tab.idle} size={25} color={selected ? travel.pine : travel.ink} />
            {stops ? <View style={styles.badge}><Text style={styles.badgeText}>{stops > 9 ? '9+' : stops}</Text></View> : null}
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, selected && styles.selected]}>{tab.label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', alignItems: 'center' },
  row: { width: '100%', maxWidth: 560, padding: 6, minHeight: 72, flexDirection: 'row', alignItems: 'center', borderRadius: 36, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line,
    shadowColor: '#1C1035', shadowOpacity: 0.14, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 12 },
  item: { flex: 1, minWidth: 0, minHeight: 60, gap: 3, paddingHorizontal: 2, borderRadius: 30, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: travel.mint },
  plan: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine,
    shadowColor: '#522AA2', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 6 },
  label: { color: travel.ink, fontSize: 12, fontWeight: '500', textAlign: 'center' },
  selected: { color: travel.pine, fontWeight: '700' },
  badge: { position: 'absolute', top: -5, right: -10, minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, borderColor: travel.surface, borderWidth: 1 },
  badgeText: { color: travel.inverse, fontSize: 9, fontWeight: '800' },
  pressed: { opacity: 0.7 },
});
