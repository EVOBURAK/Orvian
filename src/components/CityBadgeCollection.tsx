import { lowerTr } from '../data/turkishCase';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from './Pressable';
import { badgeCities } from '../data/cityBadges';
import type { BadgeCity, CityProgress } from '../data/cityBadges';
import type { Place } from '../data/places';
import { radius, spacing, type } from '../theme';
import { CityBadge } from './CityBadge';
import { EmptyState } from './ProfileUI';
import { TravelButton, travel } from './TravelUI';
import { Sheet } from './Sheet';

import { t, tArea, tx, tn, tParts } from '../i18n';
const badgesPerPage = 18;
type Filter = 'Kazanılan' | 'Tümü';

export function CityBadgeCollection({ progress, visible, onClose, onPlace }: {
  progress: Map<string, CityProgress>; visible: boolean; onClose: () => void; onPlace: (place: Place) => void;
}) {
  const [focused, setFocused] = useState<string>();
  const [filter, setFilter] = useState<Filter>('Tümü');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(badgesPerPage);
  const placeAfterDismiss = useRef<Place | undefined>(undefined);

  const collator = useMemo(() => new Intl.Collator('tr'), []);
  const cities = useMemo(() => [...new Map([...badgeCities, ...[...progress.values()].map(({ city }) => city)].map((city) => [city.id, city])).values()]
    .sort((a, b) => collator.compare(a.name, b.name)), [collator, progress]);
  const normalizedQuery = lowerTr(query.trim());
  const matchingCities = cities.filter((city) => (filter === 'Tümü' || progress.has(city.id))
    && (!normalizedQuery || [city.name, city.area, tParts(city.area), city.mark].some((label) => lowerTr(label).includes(normalizedQuery))));
  const selection = cities.find((city) => city.id === focused);
  const visits = selection ? progress.get(selection.id)?.places ?? [] : [];

  useEffect(() => {
    if (!visible) return;
    placeAfterDismiss.current = undefined;
    setQuery('');
    setLimit(badgesPerPage);
    setFilter(progress.size ? 'Kazanılan' : 'Tümü');
    setFocused(undefined);
  }, [visible, progress.size]);

  function openPlace(place: Place) {
    if (Platform.OS === 'ios') placeAfterDismiss.current = place;
    onClose();
    if (Platform.OS !== 'ios') onPlace(place);
  }

  return (
    <Sheet appearance="paper" title={selection ? t('{city} rozeti', { city: selection.name }) : t('Şehir rozetleri')} visible={visible} onClose={onClose} swipeToClose
      onDismiss={() => { const place = placeAfterDismiss.current; placeAfterDismiss.current = undefined; if (place) onPlace(place); }}
      onBack={selection ? () => setFocused(undefined) : undefined}>
      {selection ? <View style={styles.detail}>
        <View style={styles.badgeDetail}>
          <CityBadge city={selection} earned={visits.length > 0} size={132} />
          <Text style={styles.cityArea}>{[selection.plate ? selection.mark : undefined, tParts(selection.area)].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.detailText}>{visits.length ? tn('{n} keşif ziyareti', visits.length) : t('Buradaki ilk ziyaretini işaretlediğinde açılır.')}</Text>
        </View>
        {visits.map((place) => <Pressable accessibilityRole="button" key={place.id} onPress={() => openPlace(place)} style={styles.visit}>
          <Ionicons name={place.icon} size={22} color={travel.ink} />
          <View style={styles.flex}><Text style={styles.visitName}>{tx(place.name)}</Text><Text style={styles.visitDetail}>{tArea(place.district)}</Text></View>
          <Ionicons name="chevron-forward" size={16} color={travel.muted} />
        </Pressable>)}
      </View> : <View style={styles.detail}>
        <View accessibilityRole="tablist" style={styles.filters}>
          {(['Kazanılan', 'Tümü'] as const).map((item) => <Pressable accessibilityRole="tab" accessibilityState={{ selected: filter === item }} key={item}
            onPress={() => { setFilter(item); setLimit(badgesPerPage); }} style={[styles.filter, filter === item && styles.filterSelected]}>
            <Text style={[styles.filterLabel, filter === item && styles.filterLabelSelected]}>{tx(item)}</Text>
          </Pressable>)}
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={travel.muted} />
          <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(badgesPerPage); }} style={styles.searchInput}
            placeholder={t('Şehir veya plaka ara')} placeholderTextColor={travel.muted} accessibilityLabel={t('Şehir veya plaka ara')} />
        </View>
        {matchingCities.length ? <>
          <View style={styles.grid}>
            {matchingCities.slice(0, limit).map((city) => <BadgeTile key={city.id} city={city} earned={progress.has(city.id)}
              onPress={() => setFocused(city.id)} />)}
          </View>
          {matchingCities.length > limit ? <TravelButton secondary title={t('Daha fazla şehir')} icon="chevron-down" onPress={() => setLimit(limit + badgesPerPage)} /> : null}
        </> : <EmptyState icon="ribbon-outline" title={normalizedQuery ? t('Eşleşen rozet yok') : t('Henüz rozet kazanmadın')}
          body={normalizedQuery ? t('Başka bir şehir veya plaka ara.') : t('Ziyaret ettiğin bir yeri “Buraya gittim” olarak işaretle.')} />}
        <Text accessibilityRole="link" style={styles.attribution} onPress={() => { Linking.openURL('https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM1/').catch(() => undefined); }}>
          {t('İl sınırları')} · geoBoundaries / OpenStreetMap
        </Text>
      </View>}
    </Sheet>
  );
}

function BadgeTile({ city, earned, onPress }: { city: BadgeCity; earned: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={city.name + ', ' + (earned ? t('Kazanıldı') : t('Kilitli'))} onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <CityBadge city={city} earned={earned} size={62} />
      <Text style={styles.tileName} numberOfLines={2}>{tx(city.name)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.68 },
  tile: { width: '31%', minHeight: 107, alignItems: 'center', padding: 6, gap: 4, backgroundColor: '#F8F1FC', borderRadius: 14, borderColor: '#E7DDF0', borderWidth: 1 },
  flex: { flex: 1, minWidth: 0 },
  detailText: { color: travel.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  visitDetail: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  visitName: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  filter: { minHeight: 44, paddingHorizontal: 13, justifyContent: 'center', borderWidth: 1, borderColor: travel.line, borderRadius: 12 },
  filterSelected: { backgroundColor: '#EFE4FA', borderColor: '#D9C5F0' },
  filterLabel: { color: travel.ink, fontWeight: '700', fontSize: 13 },
  filterLabelSelected: { color: travel.ink, fontWeight: '800' },
  tileName: { ...type.caption, color: travel.ink, fontWeight: '700', textAlign: 'center' },
  detail: { gap: spacing.sm },
  badgeDetail: { alignItems: 'center', paddingVertical: spacing.md, gap: spacing.xs },
  cityArea: { ...type.headline, color: travel.ink },
  visit: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: travel.surface, padding: spacing.sm, gap: spacing.sm, minHeight: 55 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, minHeight: 47, borderRadius: 20, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E7DDF0', backgroundColor: '#FFFCFF' },
  searchInput: { flex: 1, color: travel.ink, fontSize: 16, minHeight: 45 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  attribution: { ...type.caption, color: travel.muted, textDecorationLine: 'underline' },
});
