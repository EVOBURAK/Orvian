import { Ionicons } from '@react-native-vector-icons/ionicons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { IconName } from '../../icons';
import { TravelIconButton, TravelMaterial, travel } from '../TravelUI';

export type MapExploreLens<T extends string = string> = { value: T; label: string; icon: IconName };

export type MapExploreHeaderProps<T extends string> = {
  regionLabel: string;
  statusLabel?: string;
  areaActionLabel?: string;
  locationBusy?: boolean;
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
};

export function MapExploreHeader<T extends string>({
  regionLabel, statusLabel, areaActionLabel, locationBusy, compact = false, layersOpen, plannedStopCount = 0,
  selectedLens, lenses, onLens, onRegion, onSearch, onLayers, onRoute, onDayPlan,
}: MapExploreHeaderProps<T>) {
  const { width, fontScale } = useWindowDimensions();
  const iconRoute = compact || width < 355 || fontScale > 1.35;
  const layersButton = <TravelIconButton icon={layersOpen ? 'close' : 'layers-outline'}
    label={layersOpen ? 'Harita katmanlarını kapat' : 'Harita katmanları'} selected={Boolean(layersOpen)}
    floating onPress={onLayers} style={styles.roundControl} />;
  const badge = plannedStopCount > 0 ? plannedStopCount : undefined;

  return <View pointerEvents="box-none" style={[styles.header, compact && styles.compactHeader]}>
    {!compact ? <View pointerEvents="box-none" style={styles.topRow}>
      <View pointerEvents="none" style={styles.titlePill}>
        <TravelMaterial radius={22} floating />
        <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>Harita</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={[regionLabel, statusLabel].filter(Boolean).join(', ')}
        accessibilityHint={areaActionLabel ?? 'Haritayı seçili bölgeye döndürür'} accessibilityState={{ busy: Boolean(locationBusy) }}
        onPress={onRegion} style={({ pressed }) => [styles.area, pressed && styles.pressed]}>
        <TravelMaterial radius={23} floating />
        <View style={styles.areaPin}>
          {locationBusy ? <ActivityIndicator size="small" color={travel.pine} />
            : <Ionicons name="location-outline" size={18} color={travel.pine} />}
        </View>
        <View style={styles.areaCopy}>
          <Text style={styles.areaName} numberOfLines={1}>{regionLabel}</Text>
          {statusLabel ? <Text style={styles.areaStatus} numberOfLines={1}>{statusLabel}</Text> : null}
        </View>
        <Ionicons name="locate-outline" size={15} color={travel.muted} />
      </Pressable>
    </View> : null}

    <View pointerEvents="box-none" style={styles.actions}>
      <Pressable accessibilityRole="search" accessibilityLabel="Haritada yer, adres veya koordinat ara" onPress={onSearch}
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}>
        <TravelMaterial radius={25} floating />
        <Ionicons name="search" size={21} color={travel.ink} />
        <Text style={styles.searchLabel} numberOfLines={1}>Haritada ara</Text>
      </Pressable>

      <Pressable accessibilityRole="button" accessibilityLabel={badge ? 'Rota planla, ' + badge + ' planlı durak' : 'Rota planla'} onPress={onRoute}
        style={({ pressed }) => [styles.route, iconRoute && styles.iconRoute, pressed && styles.pressed]}>
        <Ionicons name="git-branch-outline" size={20} color={travel.inverse} />
        {!iconRoute ? <Text style={styles.routeLabel} numberOfLines={1}>Rota</Text> : null}
        {badge ? <View pointerEvents="none" style={[styles.routeBadge, iconRoute && styles.iconBadge]}>
          <Text style={styles.badgeText} maxFontSizeMultiplier={1.1}>{badge > 99 ? '99+' : badge}</Text>
        </View> : null}
      </Pressable>

      <TravelIconButton icon="calendar-outline" label="Gün planı" floating onPress={onDayPlan} style={styles.roundControl} />
      {layersButton}
    </View>

    <ScrollView horizontal accessibilityRole="tablist" accessibilityElementsHidden={compact} pointerEvents={compact ? 'none' : 'auto'}
      importantForAccessibility={compact ? 'no-hide-descendants' : 'auto'} showsHorizontalScrollIndicator={false}
      style={[styles.lensRail, compact && styles.hidden]} contentContainerStyle={styles.lenses}>
      {lenses.map(({ value, label, icon }) => {
        const active = selectedLens === value;
        return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label}
          onPress={() => onLens(value)} style={({ pressed }) => [styles.lens, active && styles.lensActive, pressed && styles.pressed]}>
          {!active ? <TravelMaterial radius={22} floating /> : null}
          <Ionicons name={icon} size={17} color={active ? travel.inverse : travel.pine} />
          <Text style={[styles.lensLabel, active && styles.lensLabelActive]}>{label}</Text>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  header: { width: '100%', maxWidth: 660, alignSelf: 'center', gap: 7 },
  compactHeader: { gap: 0 },
  topRow: { flexDirection: 'row', alignItems: 'center', minHeight: 45, gap: 7 },
  titlePill: { flexShrink: 0, minHeight: 44, borderRadius: 22, paddingHorizontal: 9, paddingVertical: 4, justifyContent: 'center' },
  title: { color: travel.ink, fontSize: 24, lineHeight: 30, fontWeight: '900', letterSpacing: -0.7 },
  area: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7,
    paddingVertical: 3, borderRadius: 23 },
  areaPin: { width: 29, height: 29, borderRadius: 15, backgroundColor: '#EDE2F9', alignItems: 'center', justifyContent: 'center' },
  areaCopy: { flex: 1, minWidth: 0, gap: 1 },
  areaName: { color: travel.ink, fontSize: 13, lineHeight: 16, fontWeight: '900' },
  areaStatus: { color: travel.muted, fontSize: 10.5, lineHeight: 13, fontWeight: '600' },
  roundControl: { borderRadius: 22 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 45 },
  search: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7,
    borderRadius: 25, paddingHorizontal: 11 },
  searchLabel: { flex: 1, minWidth: 0, color: travel.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '700' },
  route: { minHeight: 44, minWidth: 44, borderRadius: 22, borderCurve: 'continuous', backgroundColor: travel.pine,
    paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderColor: '#FFFFFF3C' },
  iconRoute: { width: 44, paddingHorizontal: 0 },
  routeLabel: { color: travel.inverse, fontSize: 12, lineHeight: 16, fontWeight: '800' },
  routeBadge: { minWidth: 16, minHeight: 16, paddingHorizontal: 3, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFD9' },
  iconBadge: { position: 'absolute', top: 0, right: 0 },
  badgeText: { color: travel.pine, fontSize: 9, fontWeight: '900', fontVariant: ['tabular-nums'] },
  lensRail: { flexGrow: 0 },
  hidden: { height: 0, opacity: 0, overflow: 'hidden' },
  lenses: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingRight: 3 },
  lens: { minHeight: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: 8, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 4 },
  lensActive: { backgroundColor: travel.pine, borderWidth: 1, borderColor: '#FFFFFF4B' },
  lensLabel: { color: travel.ink, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  lensLabelActive: { color: travel.inverse },
  pressed: { opacity: 0.74 },
});
