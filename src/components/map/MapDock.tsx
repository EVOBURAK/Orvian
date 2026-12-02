import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native';
import { TravelTabItems } from '../../navigation/TravelTabBar';
import type { RootTabParamList } from '../../navigation/types';
import { haptics } from '../../services/haptics';
import { travel } from '../TravelUI';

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

export const MapDock = memo(function MapDock({ width, compact, badge, onExpand, onNavigate, onPlan }: {
  width: number; compact: boolean; badge: number;
  onExpand: () => void; onNavigate: (route: keyof RootTabParamList) => void;
  /** Ortadaki "+ Planla": haritada rota bölümünü açar. */
  onPlan: () => void;
}) {
  const height = dockHeight(compact);
  return <View pointerEvents="box-none" style={{ width, height }}>
    {/* Opak (diğer sekmelerdeki çubukla aynı): cam malzeme haritanın üstünde saydam görünüyordu. */}
    <View style={[styles.bar, { width: compact ? compactHeight : width, height, borderRadius: height / 2 }]}>
      {compact ? <Pressable accessibilityRole="button" accessibilityLabel="Sekme çubuğunu aç"
        accessibilityHint="Harita filtrelerini ve yakındaki yerleri gösterir"
        onPress={() => { haptics.selection(); onExpand(); }} style={({ pressed }) => [styles.expand, pressed && styles.pressed]}>
        <Ionicons name="map-outline" size={23} color={travel.pine} />
        {badge ? <View style={styles.badge}><Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text></View> : null}
      </Pressable> : <View style={styles.full}>
        <TravelTabItems current="Harita" stopCount={badge} onNavigate={(route) => {
          if (route === 'Harita') return;
          haptics.selection();
          onNavigate(route);
        }} onPlan={onPlan} />
      </View>}
    </View>
  </View>;
});

const styles = StyleSheet.create({
  bar: { borderCurve: 'continuous', justifyContent: 'center', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth,
    borderColor: travel.line, boxShadow: '0px 10px 22px #1C103524' },
  full: { paddingHorizontal: 6 },
  expand: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 4, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8,
    backgroundColor: travel.pine, borderColor: travel.surface, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 9, fontWeight: '800', color: travel.inverse },
  pressed: { opacity: 0.75 },
});
