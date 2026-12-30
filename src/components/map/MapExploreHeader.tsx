import { type JellyName } from '../../data/jellyNames';
import { JellyGlyph, JellyIcon } from '../JellyIcon';
import { InboxAction } from '../social/InboxAction';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Fragment, memo, useEffect, useRef } from 'react';
import type { ComponentRef, ReactElement } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../Pressable';
import { isRTL } from '../../i18n/direction';
import type { IconName } from '../../icons';
import { ButtonMaterial, GlassScope } from '../Glass';
import { liquid } from '../liquid';
import { TravelMaterial, travel } from '../TravelUI';

import { t, tx, tn } from '../../i18n';
export type MapExploreLens<T extends string = string> = { value: T; label: string; icon: IconName; /** Renkli ikon; yoksa simgenin karşılığı (data/jellyFor). */ jelly?: JellyName };

/*
 * HARİTANIN ÜST ALANI (28 Aralık 2026, kullanıcı: "haritanın arayüzü çok tuhaf duruyor, arayüzle alakası yok gibi").
 * Eskiden üst üste üç sıra, dört ayrı biçim vardı (bölge hapı, üç yuvarlak düğme, arama + mor düğme, ayrı ayrı çipler).
 * Şimdi uygulamanın geri kalanıyla aynı dil: bir cam arama çubuğu (bölge ve yer sayısı içinde, Rota onun sağ ucunda),
 * altında tek cam süzgeç şeridi (öbür ekranlardaki sekmeler gibi, seçili olan lavanta). Gün planı, katmanlar ve konum
 * haritanın sağında tek cam sütunda (MapSideStack). Haritaya ~50 pt yer açıldı.
 */
export type MapExploreHeaderProps<T extends string> = {
  /** Arama yazısının altındaki satır: bölge ve yer sayısı ya da taramanın o anki adımı. */
  status: string;
  statusActive?: boolean;
  busy?: boolean;
  /** Yerler yüklenemedi: altında "Yeniden dene" düğmesi çıkar. */
  failed?: boolean;
  plannedStopCount?: number;
  selectedLens: T;
  lenses: readonly MapExploreLens<T>[];
  onLens: (value: T) => void;
  onRetry: () => void;
  onSearch: () => void;
  onRoute: () => void;
  /** Oteller katmanı (15 Aralık 2026): süzgeç şeridinin başında aç/kapa. */
  hotelsOn?: boolean;
  onHotels?: () => void;
};

export function MapExploreHeader<T extends string>({
  status, statusActive = false, busy = false, failed = false, plannedStopCount = 0,
  selectedLens, lenses, onLens, onRetry, onSearch, onRoute, hotelsOn = false, onHotels,
}: MapExploreHeaderProps<T>) {
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= Math.max(744, 680 * fontScale);
  return <View pointerEvents="box-none" style={[styles.header, wide && styles.wide]}>
    <View pointerEvents="box-none" style={[styles.row, wide && styles.wideSearch]}>
      <View style={styles.bar}>
        <TravelMaterial radius={27} floating />
        <GlassScope>
          <Pressable accessibilityRole="search" accessibilityLabel={t('Haritada yer, adres veya koordinat ara')} accessibilityHint={status}
            onPress={onSearch} style={styles.search}>
            <View style={styles.searchIcon}>{busy ? <ActivityIndicator size="small" color={travel.pine} /> : <Ionicons name="search" size={21} color={travel.pine} />}</View>
            <View style={styles.copy}>
              <Text style={styles.title} numberOfLines={1}>{t('Haritada ara')}</Text>
              <Text accessibilityLiveRegion={statusActive ? 'polite' : 'none'} style={[styles.status, statusActive && styles.statusActive]} numberOfLines={1}>{status}</Text>
            </View>
          </Pressable>
          <RouteButton plannedStopCount={plannedStopCount} onRoute={onRoute} />
        </GlassScope>
      </View>
      <InboxAction size={54} />
    </View>
    <LensRail<T> wide={wide} lenses={lenses} selectedLens={selectedLens} onLens={onLens} hotelsOn={hotelsOn} onHotels={onHotels} />
    {failed ? <Pressable accessibilityRole="button" accessibilityLabel={t('Yeniden dene')} accessibilityHint={t('Yerleri yeniden yükler')} onPress={onRetry} style={styles.retry}>
      <TravelMaterial radius={20} floating />
      <Ionicons name="refresh" size={16} color={travel.pine} />
      <Text style={styles.retryText}>{t('Yeniden dene')}</Text>
    </Pressable> : null}
  </View>;
}

const RouteButton = memo(function RouteButton({ plannedStopCount, onRoute }: { plannedStopCount: number; onRoute: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={plannedStopCount > 0 ? tn('Rota planla, {n} planlı durak', plannedStopCount) : t('Rota planla')}
    onPress={onRoute} style={styles.route}>
    <ButtonMaterial radius={22} />
    <Ionicons name="navigate" size={16} color={travel.inverse} />
    <Text style={styles.routeLabel} numberOfLines={1}>{t('Rota')}</Text>
    {plannedStopCount > 0 ? <View pointerEvents="none" style={styles.badge}>
      <Text style={styles.badgeText} maxFontSizeMultiplier={1.1}>{plannedStopCount > 99 ? '99+' : plannedStopCount}</Text>
    </View> : null}
  </Pressable>;
});

type LensRailProps<T extends string> = {
  wide: boolean; lenses: readonly MapExploreLens<T>[]; selectedLens: T; onLens: (value: T) => void; hotelsOn: boolean; onHotels?: () => void;
};
const LensRail = memo(function LensRail<T extends string>({ wide, lenses, selectedLens, onLens, hotelsOn, onHotels }: LensRailProps<T>) {
  // Seçilen süzgeç yarım kalmasın: şerit onu solundaki komşusuyla birlikte görünür yere kaydırır.
  const rail = useRef<ComponentRef<typeof ScrollView>>(null);
  const starts = useRef(new Map<string, number>());
  useEffect(() => {
    if (isRTL) return;
    const start = starts.current.get(selectedLens);
    if (start !== undefined) rail.current?.scrollTo({ x: Math.max(0, start - 72), animated: true });
  }, [selectedLens]);
  return <View style={[styles.rail, wide && styles.wideRail]}>
    <TravelMaterial radius={24} floating />
    <ScrollView ref={rail} horizontal accessibilityRole="tablist" showsHorizontalScrollIndicator={false} style={styles.railScroll} contentContainerStyle={styles.lenses}>
      {onHotels ? <>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: hotelsOn }} accessibilityLabel={t('Oteller')}
          onPress={onHotels} style={[styles.lens, hotelsOn && liquid.primary, hotelsOn && styles.flat]}>
          {hotelsOn ? <Ionicons name="bed" size={17} color={travel.inverse} /> : <JellyGlyph name="bed-outline" size={17} color={travel.accent} />}
          <Text style={[styles.lensLabel, hotelsOn && styles.onDark]}>{t('Oteller')}</Text>
        </Pressable>
        <View style={styles.divider} />
      </> : null}
      {lenses.map(({ value, label, icon, jelly }) => {
        const active = selectedLens === value;
        return <Pressable key={value} onLayout={({ nativeEvent }) => starts.current.set(value, nativeEvent.layout.x)} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={tx(label)}
          onPress={() => onLens(value)} style={[styles.lens, active && liquid.selected, active && styles.flat]}>
          {jelly ? <JellyIcon name={jelly} size={21} play={active} /> : <JellyGlyph name={icon} size={17} color={active ? travel.pine : travel.muted} play={active} />}
          <Text style={[styles.lensLabel, active && styles.lensLabelActive]}>{tx(label)}</Text>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}) as <T extends string>(props: LensRailProps<T>) => ReactElement;

export type MapSideAction = { id: string; icon: IconName; label: string; onPress: () => void };
/** Bir düğmenin yüksekliği; sütunun toplamı buna göre hesaplanır (haritada ona yer kalmıyorsa düğme sayısı azalır). */
export const SIDE_ACTION = 48;
export const sideStackHeight = (count: number) => count * SIDE_ACTION + Math.max(0, count - 1);

/** Haritanın sağında yüzen tek cam sütun (Apple Haritalar'daki gibi): düğmeler ince çizgiyle ayrılır. */
export const MapSideStack = memo(function MapSideStack({ actions, top, right }: { actions: readonly MapSideAction[]; top: number; right: number }) {
  return <View style={[styles.stack, { top, right }]}>
    <TravelMaterial radius={SIDE_ACTION / 2} floating />
    {actions.map(({ id, icon, label, onPress }, index) => <Fragment key={id}>
      {index ? <View style={styles.stackLine} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.stackButton}>
        <JellyGlyph name={icon} size={21} color={travel.pine} />
      </Pressable>
    </Fragment>)}
  </View>;
});

const styles = StyleSheet.create({
  header: { width: '100%', maxWidth: 660, alignSelf: 'center', gap: 8 },
  wide: { maxWidth: 1060, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12 },
  wideSearch: { flex: 1 },
  wideRail: { flex: 1.25 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bar: { flex: 1, minWidth: 0, minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingRight: 5, borderRadius: 27, borderCurve: 'continuous',
    boxShadow: '0px 6px 20px #2514432B' },
  search: { flex: 1, minWidth: 0, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 15, paddingRight: 8, paddingVertical: 6 },
  searchIcon: { width: 22, alignItems: 'center' },
  copy: { flex: 1, minWidth: 0 },
  title: { color: travel.ink, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  status: { color: travel.muted, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  statusActive: { color: travel.pine },
  route: { minHeight: 44, maxWidth: '46%', paddingHorizontal: 15, borderRadius: 22, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  routeLabel: { flexShrink: 1, color: travel.inverse, fontSize: 15, fontWeight: '800' },
  badge: { minWidth: 18, minHeight: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFE8' },
  badgeText: { color: travel.pine, fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rail: { height: 48, borderRadius: 24, borderCurve: 'continuous', boxShadow: '0px 5px 16px #25144324' },
  railScroll: { flexGrow: 0, borderRadius: 24, overflow: 'hidden' },
  lenses: { flexDirection: 'row', alignItems: 'center', gap: 2, padding: 4 },
  lens: { height: 40, minWidth: 44, borderRadius: 20, borderCurve: 'continuous', paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  /** Şeridin içindeki seçim gölgesizdir: cam zaten yüzüyor. */
  flat: { boxShadow: undefined },
  divider: { width: 1, height: 20, marginHorizontal: 3, backgroundColor: '#CDBDEB' },
  lensLabel: { color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  lensLabelActive: { color: travel.pine, fontWeight: '800' },
  onDark: { color: travel.inverse },
  retry: { alignSelf: 'center', minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 7,
    boxShadow: '0px 5px 16px #25144324' },
  retryText: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  stack: { position: 'absolute', zIndex: 4, width: SIDE_ACTION, borderRadius: SIDE_ACTION / 2, borderCurve: 'continuous', boxShadow: '0px 6px 20px #2514432E' },
  stackButton: { width: SIDE_ACTION, height: SIDE_ACTION, alignItems: 'center', justifyContent: 'center' },
  stackLine: { height: 1, marginHorizontal: 11, backgroundColor: '#D9CCF2' },
});
