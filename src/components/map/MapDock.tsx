import { DockMaterial } from '../../navigation/DockMaterial';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { nativeTabs } from '../../navigation/chrome';
import { tabHeight, TravelTabItems } from '../../navigation/TravelTabBar';
import type { RootTabParamList } from '../../navigation/types';
import { haptics } from '../../services/haptics';

export const dockHeight = tabHeight;

/** Haritanın alt çubuğu. Haritaya dokununca küçülmez: çubuk ve yer kartları hep yerinde durur (29 Aralık 2026). */
export const MapDock = memo(function MapDock({ width, badge, onNavigate }: {
  width: number; badge: number; onNavigate: (route: keyof RootTabParamList) => void;
}) {
  // iOS 26+: Apple'ın kendi çubuğu durur (LiquidTabs); burada yalnız yeri ayrılır.
  if (nativeTabs) return <View pointerEvents="none" style={{ width, height: dockHeight }} />;
  return <View pointerEvents="box-none" style={{ width, height: dockHeight }}>
    <View style={[styles.bar, { width, height: dockHeight, borderRadius: dockHeight / 2 }]}>
      <DockMaterial radius={dockHeight / 2} />
      <View style={styles.full}>
        <TravelTabItems current="Harita" stopCount={badge} onNavigate={(route) => {
          if (route === 'Harita') return;
          haptics.selection();
          onNavigate(route);
        }} />
      </View>
    </View>
  </View>;
});

const styles = StyleSheet.create({
  bar: { borderCurve: 'continuous', justifyContent: 'center', boxShadow: '0px 10px 26px #1C10352B' },
  full: { paddingHorizontal: 4 },
});
