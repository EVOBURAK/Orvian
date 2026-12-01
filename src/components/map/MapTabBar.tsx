import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ComponentProps } from 'react';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootTabParamList } from '../../navigation/types';
import { haptics } from '../../services/haptics';
import { colors, springs } from '../../theme';
import { Glass } from '../Glass';
import { useReduceMotion } from '../motion';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Tab = { route: keyof RootTabParamList; label: string; icon: IconName; active: IconName };

const tabs: Tab[] = [
  { route: 'Ana Menü', label: 'Keşfet', icon: 'compass-outline', active: 'compass' },
  { route: 'Harita', label: 'Harita', icon: 'map-outline', active: 'map' },
  { route: 'Geziler', label: 'Geziler', icon: 'briefcase-outline', active: 'briefcase' },
  { route: 'Akış', label: 'Akış', icon: 'albums-outline', active: 'albums' },
  { route: 'Profil', label: 'Profil', icon: 'person-circle-outline', active: 'person-circle' },
];

/** Haritanın bu çubuktan sonra kullanabileceği alt boşluk (çubuk + güvenli alan). */
export const MAP_TAB_BAR_HEIGHT = 62;

/**
 * HARİTANIN ALT SEKME ÇUBUĞU (1 Aralık 2026). Diğer sekmelerde iOS 26'nın yerel çubuğu aşağı kaydırınca sola,
 * tek yuvarlak düğmeye toplanıyor; haritada kaydırılacak liste olmadığı için bu hiç olmuyordu. Harita odaktayken
 * yerel çubuk gizlenir, yerine bu çubuk çizilir:
 *  - Harita sürüklenince sola, seçili sekmenin (Harita) simgesini taşıyan yuvarlak düğmeye toplanır.
 *  - Düğmeye dokununca çubuk o düğmeden yaylanarak açılır; sekmelere dokunmak o sekmeye geçirir.
 * Animasyon yalnız ölçekle (yerel sürücü): iOS'ta opaklığı 1'in altında bir ebeveyn içinde ilk kez çizilen cam
 * görünmez kalıyor, bu yüzden solma yok. Kapanan parça animasyon bitince ağaçtan çıkar.
 */
export const MapTabBar = memo(function MapTabBar({ compact, badge, onExpand, onNavigate }: {
  compact: boolean; badge?: number; onExpand: () => void; onNavigate: (route: keyof RootTabParamList) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const open = useRef(new Animated.Value(compact ? 0 : 1)).current;
  const [bar, setBar] = useState(!compact);
  const [button, setButton] = useState(compact);

  useEffect(() => {
    if (compact) setButton(true); else setBar(true);
    const done = () => { if (compact) setBar(false); else setButton(false); };
    if (reduce) { open.setValue(compact ? 0 : 1); done(); return undefined; }
    const animation = Animated.spring(open, { toValue: compact ? 0 : 1, useNativeDriver: true, ...springs.slide });
    animation.start(({ finished }) => { if (finished) done(); });
    return () => animation.stop();
  }, [compact, open, reduce]);

  const barScale = open.interpolate({ inputRange: [0, 1], outputRange: [0.22, 1] });
  const buttonScale = open.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] });
  const label = badge ? (badge > 9 ? '9+' : String(badge)) : undefined;

  return <View pointerEvents="box-none" style={[styles.dock, { bottom: Math.max(bottom - 8, 10) }]}>
    {bar ? <Animated.View pointerEvents={compact ? 'none' : 'auto'} style={[styles.origin, { transform: [{ scale: barScale }] }]}>
      <Glass interactive style={styles.bar}>
        <View accessibilityRole="tablist" style={styles.row}>
          {tabs.map((tab) => {
            const selected = tab.route === 'Harita';
            return <Pressable key={tab.route} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={tab.label}
              onPress={() => { if (selected) return; haptics.selection(); onNavigate(tab.route); }} style={[styles.item, selected && styles.itemSelected]}>
              <View>
                <Ionicons name={selected ? tab.active : tab.icon} size={22} color={selected ? colors.green : colors.ink} />
                {selected && label ? <View style={styles.badge}><Text style={styles.badgeText}>{label}</Text></View> : null}
              </View>
              <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>{tab.label}</Text>
            </Pressable>;
          })}
        </View>
      </Glass>
    </Animated.View> : null}
    {button ? <Animated.View pointerEvents={compact ? 'auto' : 'none'} style={[styles.buttonWrap, styles.origin, { transform: [{ scale: buttonScale }] }]}>
      <Glass interactive style={styles.round}>
        <Pressable accessibilityRole="button" accessibilityLabel="Sekme çubuğunu aç" hitSlop={6} onPress={() => { haptics.selection(); onExpand(); }} style={styles.hit}>
          <Ionicons name="map" size={24} color={colors.green} />
          {label ? <View style={[styles.badge, styles.roundBadge]}><Text style={styles.badgeText}>{label}</Text></View> : null}
        </Pressable>
      </Glass>
    </Animated.View> : null}
  </View>;
});

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 16, right: 16, height: MAP_TAB_BAR_HEIGHT, zIndex: 5 },
  origin: { transformOrigin: 'left center' },
  bar: { height: MAP_TAB_BAR_HEIGHT, borderRadius: MAP_TAB_BAR_HEIGHT / 2, justifyContent: 'center', paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center' },
  item: { flex: 1, height: MAP_TAB_BAR_HEIGHT - 8, borderRadius: (MAP_TAB_BAR_HEIGHT - 8) / 2, alignItems: 'center', justifyContent: 'center', gap: 2 },
  itemSelected: { backgroundColor: colors.green + '1A' },
  label: { fontSize: 10, fontWeight: '600', color: colors.ink },
  labelSelected: { color: colors.green },
  buttonWrap: { position: 'absolute', left: 0, bottom: 0 },
  round: { width: MAP_TAB_BAR_HEIGHT, height: MAP_TAB_BAR_HEIGHT, borderRadius: MAP_TAB_BAR_HEIGHT / 2 },
  hit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
  roundBadge: { top: 9, right: 9 },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.onDark },
});
