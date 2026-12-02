import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ComponentProps } from 'react';
import { memo } from 'react';
import { LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { RootTabParamList } from '../../navigation/types';
import { haptics } from '../../services/haptics';
import { colors, spacing } from '../../theme';
import { Glass } from '../Glass';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Tab = { route: keyof RootTabParamList | 'plan'; label: string; icon: IconName; active: IconName };

// Uygulamanın alt çubuğuyla aynı sıra (navigation/TravelTabBar): Keşfet · Harita · + Planla · Geziler · Profil.
const tabs: Tab[] = [
  { route: 'Ana Menü', label: 'Keşfet', icon: 'home-outline', active: 'home' },
  { route: 'Harita', label: 'Harita', icon: 'map-outline', active: 'map' },
  { route: 'plan', label: 'Planla', icon: 'add', active: 'add' },
  { route: 'Geziler', label: 'Geziler', icon: 'briefcase-outline', active: 'briefcase' },
  { route: 'Profil', label: 'Profil', icon: 'person-outline', active: 'person' },
];

/** Dok ölçüleri (MapScreen kart/panel konumunu bunlardan hesaplar). */
export const DOCK = { bar: 62, search: 50, chips: 36, gap: 8 } as const;

/** Dokun kapladığı yükseklik: açıkken (Keşif) çipler + arama + çubuk, toplanınca tek satır. */
export function dockHeight(compact: boolean, explore: boolean) {
  if (compact) return DOCK.bar;
  return explore ? DOCK.chips + DOCK.gap + DOCK.search + DOCK.gap + DOCK.bar : DOCK.bar;
}

/**
 * Dok değişimlerinin animasyonu: konum ve boyut yaylanır; beliren/kaybolan parçalar ÖLÇEKLE gelir (iOS'ta opaklığı
 * 1'in altında bir ebeveyn içinde ilk kez çizilen cam görünmez kaldığı için solma kullanılmaz).
 */
export function animateDock() {
  LayoutAnimation.configureNext({
    duration: 380,
    create: { type: LayoutAnimation.Types.spring, property: LayoutAnimation.Properties.scaleXY, springDamping: 0.86 },
    update: { type: LayoutAnimation.Types.spring, springDamping: 0.82 },
    delete: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.scaleXY, duration: 180 },
  });
}

export type DockFilter<T extends string> = { value: T; label: string; icon: IconName };

/**
 * HARİTA DOKU (1 Aralık 2026) — haritanın alt kısmı tek parça, iOS 26 Apple Haritalar düzeni:
 *
 *   AÇIK (harita durgun):            TOPLANMIŞ (harita sürükleniyor):
 *   [ çip · çip · çip · … ]          [◉][ 🔍 Ara…            ][➤]
 *   [ 🔍 Ara…        ][✨][➤]
 *   [ Keşfet Harita Geziler … ]
 *
 * Harita sürüklenince sekme çubuğu sola, Harita simgeli yuvarlak düğmeye büzülür; arama çubuğu aşağı inip boşalan
 * yere yerleşir, filtre çipleri ve gün planı düğmesi çekilir: haritaya en çok alan kalır. Yuvarlak düğmeye dokununca
 * hepsi yaylanarak eski yerine döner. Bütün parçalar mutlak konumlu: aynı arama çubuğu iki düzen arasında kayar
 * (LayoutAnimation), yeniden kurulmaz. Rota bölümünde dok yalnız sekme çubuğudur.
 */
function MapDockImpl<T extends string>({ width, compact, explore, badge, filter, filters, onFilter, onSearch, onRoute, onDayPlan, onExpand, onNavigate }: {
  width: number; compact: boolean; explore: boolean; badge?: number;
  filter: T; filters: ReadonlyArray<DockFilter<T>>; onFilter: (value: T) => void;
  onSearch: () => void; onRoute: () => void; onDayPlan: () => void; onExpand: () => void; onNavigate: (route: keyof RootTabParamList) => void;
}) {
  const label = badge ? (badge > 9 ? '9+' : String(badge)) : undefined;
  const round = DOCK.bar;
  const side = DOCK.search;
  const searchFrame = compact
    ? { left: round + DOCK.gap, bottom: (round - side) / 2, width: width - round - DOCK.gap * 2 - side }
    : { left: 0, bottom: DOCK.bar + DOCK.gap, width: width - (side + DOCK.gap) * 2 };
  const routeFrame = compact ? { left: width - side, bottom: (round - side) / 2 } : { left: width - side, bottom: DOCK.bar + DOCK.gap };

  return <View pointerEvents="box-none" style={[styles.dock, { width, height: dockHeight(compact, explore) }]}>
    {/* Sekme çubuğu — Apple Liquid Glass: cam kapsül, seçili sekme renkli cam hap içinde (simge + etiket);
        toplanınca aynı cam kabuk yuvarlak düğmeye büzülür. */}
    <Glass interactive style={[styles.bar, { width: compact ? round : width }]}>
      {compact ? <Pressable accessibilityRole="button" accessibilityLabel="Sekme çubuğunu aç" hitSlop={6} onPress={() => { haptics.selection(); onExpand(); }} style={styles.hit}>
        <Ionicons name="map" size={24} color={colors.green} />
        {label ? <View style={[styles.badge, styles.roundBadge]}><Text style={styles.badgeText}>{label}</Text></View> : null}
      </Pressable> : <View accessibilityRole="tablist" style={styles.tabs}>
        {tabs.map((tab) => {
          const route = tab.route;
          if (route === 'plan') {
            // Ortadaki mor "+ Planla": haritada rota planını açar.
            return <Pressable key="plan" accessibilityRole="button" accessibilityLabel="Planla: rota planı aç"
              onPress={() => { haptics.medium(); onRoute(); }} style={styles.tab}>
              <View style={styles.plan}><Ionicons name="add" size={24} color="#FFFFFF" /></View>
              <Text style={styles.tabLabel} numberOfLines={1}>{tab.label}</Text>
            </Pressable>;
          }
          const selected = route === 'Harita';
          return <Pressable key={route} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={tab.label}
            onPress={() => { if (selected) return; haptics.selection(); onNavigate(route); }} style={[styles.tab, selected && styles.tabSelected]}>
            <View>
              <Ionicons name={selected ? tab.active : tab.icon} size={22} color={selected ? colors.green : colors.ink} />
              {selected && label ? <View style={styles.badge}><Text style={styles.badgeText}>{label}</Text></View> : null}
            </View>
            <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]} numberOfLines={1}>{tab.label}</Text>
          </Pressable>;
        })}
      </View>}
    </Glass>

    {explore ? <>
      {/* Arama: iki düzen arasında kayan tek parça. */}
      <Glass interactive style={[styles.search, searchFrame]}>
        <Pressable accessibilityRole="search" accessibilityLabel="Haritada yer, adres ya da şehir ara" onPress={() => { haptics.selection(); onSearch(); }} style={styles.searchHit}>
          <Ionicons name="search" size={19} color={colors.muted} />
          <Text style={styles.searchText} numberOfLines={1}>{compact ? 'Ara' : 'Haritada ara'}</Text>
        </Pressable>
      </Glass>
      {/* Rota düğmesi: her iki düzende sağda. */}
      <Glass interactive prominent tint={colors.green} style={[styles.side, routeFrame]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Rota planla" onPress={() => { haptics.selection(); onRoute(); }} style={styles.hit}>
          <Ionicons name="navigate" size={19} color={colors.onDark} />
        </Pressable>
      </Glass>
      {/* Yalnız açık düzende: gün planı ve filtre çipleri. */}
      {compact ? null : <Glass interactive style={[styles.side, { left: width - side * 2 - DOCK.gap, bottom: DOCK.bar + DOCK.gap }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Bugün ne gezeyim? Gün planı oluştur" onPress={() => { haptics.selection(); onDayPlan(); }} style={styles.hit}>
          <Ionicons name="sparkles" size={19} color={colors.coral} />
        </Pressable>
      </Glass>}
      {compact ? null : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.chips, { bottom: DOCK.bar + DOCK.gap * 2 + DOCK.search, width }]}
        contentContainerStyle={styles.chipRow}>
        {filters.map((item) => {
          const active = item.value === filter;
          // Cam kapsül; seçili olan marka renginde "belirgin cam".
          return <Glass key={item.value} interactive prominent={active} tint={active ? colors.green : undefined} style={styles.chip}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={item.label + ' filtresi'}
              onPress={() => { if (!active) { haptics.selection(); onFilter(item.value); } }} style={styles.chipHit}>
              <Ionicons name={item.icon} size={14} color={active ? colors.onDark : colors.green} />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
            </Pressable>
          </Glass>;
        })}
      </ScrollView>}
    </> : null}
  </View>;
}

export const MapDock = memo(MapDockImpl) as typeof MapDockImpl;


const styles = StyleSheet.create({
  dock: {},
  bar: { position: 'absolute', left: 0, bottom: 0, height: DOCK.bar, borderRadius: DOCK.bar / 2, justifyContent: 'center' },
  tabs: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  tab: { flex: 1, height: DOCK.bar - 8, borderRadius: (DOCK.bar - 8) / 2, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabSelected: { backgroundColor: colors.green + '24' },
  plan: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green },
  tabLabel: { fontSize: 10, fontWeight: '600', color: colors.ink },
  tabLabelSelected: { color: colors.green, fontWeight: '700' },
  hit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  search: { position: 'absolute', height: DOCK.search, borderRadius: DOCK.search / 2 },
  searchHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md },
  searchText: { flex: 1, fontSize: 16, fontWeight: '500', color: colors.muted },
  side: { position: 'absolute', width: DOCK.search, height: DOCK.search, borderRadius: DOCK.search / 2 },
  chips: { position: 'absolute', left: 0, height: DOCK.chips, overflow: 'visible' },
  chipRow: { gap: 6, paddingRight: spacing.lg, alignItems: 'center' },
  chip: { height: 34, borderRadius: 17 },
  chipHit: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingHorizontal: 13 },
  chipText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: colors.onDark },
  badge: { position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
  roundBadge: { top: 8, right: 8 },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.onDark },
});
