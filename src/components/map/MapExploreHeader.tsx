import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import type { ReactElement } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../Pressable';
import type { IconName } from '../../icons';
import { TravelIconButton, TravelMaterial, travel } from '../TravelUI';

import { t, tx } from '../../i18n';
export type MapExploreLens<T extends string = string> = { value: T; label: string; icon: IconName };

export type MapExploreHeaderProps<T extends string> = {
  regionLabel: string;
  statusLabel?: string;
  areaActionLabel?: string;
  locationBusy?: boolean;
  statusActive?: boolean;
  compact?: boolean;
  layersOpen?: boolean;
  plannedStopCount?: number;
  selectedLens: T;
  lenses: readonly MapExploreLens<T>[];
  onLens: (value: T) => void;
  onRegion: () => void;
  onSearch: () => void;
  onLayers: () => void;
  onRoute: () => void;
  onDayPlan: () => void;
  /** Oteller katmanı (15 Aralık 2026): filtre şeridinin başında aç/kapa çipi. */
  hotelsOn?: boolean;
  onHotels?: () => void;
};

export function MapExploreHeader<T extends string>({
  regionLabel, statusLabel, areaActionLabel, locationBusy, statusActive, compact = false, layersOpen = false,
  plannedStopCount = 0, selectedLens, lenses, onLens, onRegion, onSearch, onLayers, onRoute, onDayPlan, hotelsOn = false, onHotels,
}: MapExploreHeaderProps<T>) {
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= Math.max(744, 680 * fontScale);
  return <View pointerEvents="box-none" style={[styles.header, wide && { maxWidth: 1060 }]}>
    <View pointerEvents="box-none" style={wide && styles.wideRow}>
    <View pointerEvents="box-none" style={[styles.toolbar, wide && { flex: 1, marginBottom: 0 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={[regionLabel, statusLabel].filter(Boolean).join('. ')}
        accessibilityHint={areaActionLabel} accessibilityLiveRegion={statusActive && !locationBusy ? 'polite' : 'none'}
        onPress={onRegion} style={({ pressed }) => [styles.region, pressed && styles.pressed]}>
        <View pointerEvents="none" style={styles.regionIcon}>
          {locationBusy ? <ActivityIndicator size="small" color={travel.pine} />
            : <Ionicons name="location-outline" size={17} color={travel.pine} />}
        </View>
        <View style={styles.regionCopy}>
          <Text style={styles.regionTitle} numberOfLines={1}>{tx(regionLabel)}</Text>
          {statusLabel ? <Text style={[styles.regionSub, statusActive && styles.regionSubActive]} numberOfLines={1}>{tx(statusLabel)}</Text> : null}
        </View>
      </Pressable>
      <TravelIconButton icon="calendar-outline" label={t('Bugün ne gezeyim? Gün planı')} floating color={travel.pine} onPress={onDayPlan} />
      <TravelIconButton icon={layersOpen ? 'close' : 'layers-outline'} label={layersOpen ? 'Harita katmanlarını kapat' : 'Harita katmanları'}
        floating color={travel.pine} selected={layersOpen} onPress={onLayers} />
    </View>
    <View pointerEvents="box-none" style={wide && { flex: 1.25 }}>
    <SearchRow plannedStopCount={plannedStopCount} onSearch={onSearch} onRoute={onRoute} />
    </View>
    </View>
    <LensRail<T> compact={compact} lenses={lenses} selectedLens={selectedLens} onLens={onLens} hotelsOn={hotelsOn} onHotels={onHotels} />
  </View>;
}

const SearchRow = memo(function SearchRow({ plannedStopCount, onSearch, onRoute }: {
  plannedStopCount: number; onSearch: () => void; onRoute: () => void;
}) {
  return <View pointerEvents="box-none" style={styles.actions}>
    <Pressable accessibilityRole="search" accessibilityLabel={t('Haritada yer, adres veya koordinat ara')} onPress={onSearch}
      style={({ pressed }) => [styles.search, pressed && styles.pressed]}>
      <TravelMaterial radius={26} floating />
      <Ionicons name="search" size={21} color={travel.pine} />
      <Text style={styles.searchLabel} numberOfLines={1}>{t('Haritada ara')}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={plannedStopCount > 0 ? 'Rota planla, ' + plannedStopCount + ' planlı durak' : 'Rota planla'} onPress={onRoute}
      style={({ pressed }) => [styles.route, pressed && styles.pressed]}>
      <LinearGradient pointerEvents="none" colors={['#7953D4', '#522AA2']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.routeGradient} />
      <Ionicons name="navigate-outline" size={19} color={travel.inverse} />
      <Text style={styles.routeLabel} numberOfLines={1}>{t('Rota planla')}</Text>
      {plannedStopCount > 0 ? <View pointerEvents="none" style={styles.routeBadge}>
        <Text style={styles.badgeText} maxFontSizeMultiplier={1.1}>{plannedStopCount > 99 ? '99+' : plannedStopCount}</Text>
      </View> : null}
    </Pressable>
  </View>;
});

type LensRailProps<T extends string> = {
  compact: boolean; lenses: readonly MapExploreLens<T>[]; selectedLens: T; onLens: (value: T) => void; hotelsOn: boolean; onHotels?: () => void;
};
const LensRail = memo(function LensRail<T extends string>({ compact, lenses, selectedLens, onLens, hotelsOn, onHotels }: LensRailProps<T>) {
  return <ScrollView horizontal accessibilityRole="tablist" accessibilityElementsHidden={compact} pointerEvents={compact ? 'none' : 'auto'}
    importantForAccessibility={compact ? 'no-hide-descendants' : 'auto'} showsHorizontalScrollIndicator={false}
    style={[styles.lensRail, compact && styles.hidden]} contentContainerStyle={styles.lenses}>
    {onHotels ? <Pressable accessibilityRole="switch" accessibilityState={{ checked: hotelsOn }} accessibilityLabel={t('Oteller')}
      onPress={onHotels} style={({ pressed }) => [styles.lens, hotelsOn ? styles.hotelsActive : styles.hotels, pressed && styles.pressed]}>
      <Ionicons name={hotelsOn ? 'bed' : 'bed-outline'} size={17} color={hotelsOn ? travel.inverse : '#6A55B0'} />
      <Text style={[styles.lensLabel, hotelsOn && { color: travel.inverse }]}>{t('Oteller')}</Text>
    </Pressable> : null}
    {lenses.map(({ value, label, icon }) => {
      const active = selectedLens === value;
      return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label}
        onPress={() => onLens(value)} style={({ pressed }) => [styles.lens, active && styles.lensActive, pressed && styles.pressed]}>
        <Ionicons name={icon} size={17} color={active ? travel.pine : travel.muted} />
        <Text style={[styles.lensLabel, active && styles.lensLabelActive]}>{tx(label)}</Text>
      </Pressable>;
    })}
  </ScrollView>;
}) as <T extends string>(props: LensRailProps<T>) => ReactElement;

const styles = StyleSheet.create({
  header: { width: '100%', maxWidth: 660, alignSelf: 'center' },
  wideRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  region: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3, paddingHorizontal: 6,
    borderRadius: 23, borderCurve: 'continuous', backgroundColor: '#F8F4FFFA', borderWidth: 1, borderColor: '#FFFFFFEA' },
  regionIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  regionCopy: { flex: 1, minWidth: 0, paddingRight: 4 },
  regionTitle: { color: travel.ink, fontSize: 15, lineHeight: 19, fontWeight: '800' },
  regionSub: { color: travel.muted, fontSize: 11, lineHeight: 15, fontWeight: '600' },
  regionSubActive: { color: travel.pine },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 },
  search: { flex: 1, minWidth: 0, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 26, borderCurve: 'continuous', paddingHorizontal: 15, backgroundColor: '#FFFFFFA6' },
  searchLabel: { flex: 1, color: travel.ink, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  route: { minHeight: 52, maxWidth: '51%', paddingHorizontal: 13, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.pine,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: '#FFFFFF6B', boxShadow: '0px 5px 15px #431F7D38' },
  routeGradient: { ...StyleSheet.absoluteFill, borderRadius: 26, borderCurve: 'continuous' },
  routeLabel: { flexShrink: 1, color: travel.inverse, fontSize: 14, fontWeight: '800' },
  routeBadge: { minWidth: 18, minHeight: 18, paddingHorizontal: 4, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFE8' },
  badgeText: { color: travel.pine, fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  lensRail: { flexGrow: 0, marginTop: 8 },
  hidden: { height: 0, marginTop: 0, opacity: 0, overflow: 'hidden' },
  lenses: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 3, paddingBottom: 2 },
  lens: { minHeight: 44, minWidth: 44, borderRadius: 22, borderCurve: 'continuous', paddingHorizontal: 13, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FDFBFFF7', borderWidth: 1, borderColor: '#FFFFFFE8' },
  hotels: { borderColor: '#D9C9F5' },
  hotelsActive: { backgroundColor: '#6A55B0', borderColor: '#6A55B0' },
  lensActive: { backgroundColor: '#ECE2FC', borderColor: '#D9C9F5' },
  lensLabel: { color: travel.ink, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  lensLabelActive: { color: travel.pine },
  pressed: { opacity: 0.74 },
});
