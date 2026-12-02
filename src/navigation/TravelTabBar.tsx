import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TravelMaterial, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { useTabBarHidden } from './chrome';
import type { RootTabParamList } from './types';

const tabs: Record<keyof RootTabParamList, { active: IconName; idle: IconName; label: string }> = {
  'Ana Menü': { active: 'compass', idle: 'compass-outline', label: 'Keşfet' },
  Harita: { active: 'map', idle: 'map-outline', label: 'Harita' },
  Geziler: { active: 'briefcase', idle: 'briefcase-outline', label: 'Geziler' },
  Akış: { active: 'images', idle: 'images-outline', label: 'Akış' },
  Profil: { active: 'person', idle: 'person-outline', label: 'Profil' },
};

export function TravelTabBar({ state, navigation }: BottomTabBarProps) {
  const { bottom, left, right } = useSafeAreaInsets();
  const hidden = useTabBarHidden();
  const { plannedPlaceIds } = useDiscovery();

  if (hidden) return null;

  return <View pointerEvents="box-none" style={[styles.bar, { bottom: Math.max(bottom, 8), left: left + 12, right: right + 12 }]}>
    <View style={styles.row}>
      <TravelMaterial radius={34} style={styles.backing} />
      {state.routes.map((route, index) => {
        const entry = tabs[route.name as keyof RootTabParamList];
        const selected = index === state.index;
        const stops = route.name === 'Harita' ? plannedPlaceIds.length : 0;
        return <Pressable accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLanguage="tr-TR"
          accessibilityLabel={entry.label + (stops ? ', ' + stops + ' planlı durak' : '')} key={route.key}
          style={({ pressed }) => [styles.item, selected && styles.active, pressed && styles.pressed]}
          onPress={() => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (selected || event.defaultPrevented) return;
            haptics.selection();
            navigation.navigate(route.name, route.params);
          }}
          onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}>
          <View>
            <Ionicons name={selected ? entry.active : entry.idle} size={22} color={selected ? travel.pine : travel.muted} />
            {stops ? <View style={styles.badge}><Text style={styles.badgeText}>{stops > 9 ? '9+' : stops}</Text></View> : null}
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, selected && styles.selected]}>{entry.label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', alignItems: 'center' },
  row: { width: '100%', maxWidth: 545, padding: 5, minHeight: 66, flexDirection: 'row', borderRadius: 34, borderCurve: 'continuous',
    boxShadow: '0px 9px 28px #122F2C38' },
  backing: { backgroundColor: '#ECF6F0A6' },
  item: { flex: 1, minWidth: 0, minHeight: 56, gap: 3, paddingHorizontal: 3, borderRadius: 29, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: '#C9E4D6' },
  label: { color: travel.muted, fontSize: 11, fontWeight: '500', textAlign: 'center' },
  selected: { color: travel.pine, fontWeight: '800' },
  badge: { position: 'absolute', top: -5, right: -10, minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center', backgroundColor: travel.ink, borderColor: travel.surface, borderWidth: 1 },
  badgeText: { color: travel.inverse, fontSize: 9, fontWeight: '800' },
  pressed: { backgroundColor: travel.subtle },
});
