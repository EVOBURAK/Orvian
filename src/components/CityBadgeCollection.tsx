import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { badgeCities } from '../data/cityBadges';
import type { BadgeCity, CityProgress } from '../data/cityBadges';
import type { Place } from '../data/places';
import { colors, radius, spacing, type } from '../theme';
import { CityBadge } from './CityBadge';
import { ActionButton, Choice, StatusCard, ui } from './ScreenKit';
import { Sheet } from './Sheet';

const badgesPerPage = 18;
type Filter = 'Kazanılan' | 'Tümü';

export function CityBadgeCollection({ progress, visible, onClose, onPlace }: {
  progress: Map<string, CityProgress>; visible: boolean; onClose: () => void; onPlace: (place: Place) => void;
}) {
  const [focused, setFocused] = useState<string>();
  const [filter, setFilter] = useState<Filter>('Tümü');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(badgesPerPage);

  const cities = useMemo(() => [...new Map([...badgeCities, ...[...progress.values()].map(({ city }) => city)].map((city) => [city.id, city])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'tr')), [progress]);
  const normalizedQuery = query.trim().toLocaleLowerCase('tr-TR');
  const matchingCities = cities.filter((city) => (filter === 'Tümü' || progress.has(city.id))
    && [city.name, city.area, city.mark].some((label) => label.toLocaleLowerCase('tr-TR').includes(normalizedQuery)));
  const selection = cities.find((city) => city.id === focused);
  const visits = selection ? progress.get(selection.id)?.places ?? [] : [];

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setLimit(badgesPerPage);
    setFilter(progress.size ? 'Kazanılan' : 'Tümü');
    setFocused(undefined);
  }, [visible, progress.size]);

  function openPlace(place: Place) {
    onClose();
    onPlace(place);
  }

  return (
    <Sheet title={selection ? selection.name + ' rozeti' : 'Şehir rozetleri'} visible={visible} onClose={onClose} swipeToClose
      onBack={selection ? () => setFocused(undefined) : undefined}>
      {selection ? <View style={styles.detail}>
        <View style={styles.badgeDetail}>
          <CityBadge city={selection} earned={visits.length > 0} size={132} />
          <Text style={styles.cityArea}>{[selection.plate ? selection.mark : undefined, selection.area].filter(Boolean).join(' · ')}</Text>
          <Text style={ui.muted}>{visits.length ? visits.length + ' keşif ziyareti' : 'Buradaki ilk ziyaretini işaretlediğinde açılır.'}</Text>
        </View>
        {visits.map((place) => <Pressable accessibilityRole="button" key={place.id} onPress={() => openPlace(place)} style={styles.visit}>
          <Ionicons name={place.icon} size={22} color={colors.green} />
          <View style={ui.flex}><Text style={ui.itemTitle}>{place.name}</Text><Text style={ui.muted}>{place.district}</Text></View>
          <Ionicons name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>)}
      </View> : <View style={styles.detail}>
        <View style={styles.filters}>
          {(['Kazanılan', 'Tümü'] as const).map((item) => <Choice label={item} key={item} selected={filter === item}
            onPress={() => { setFilter(item); setLimit(badgesPerPage); }} />)}
        </View>
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(badgesPerPage); }} style={styles.searchInput}
            placeholder="Şehir veya plaka ara" placeholderTextColor={colors.muted} accessibilityLabel="Şehir veya plaka ara" />
        </View>
        {matchingCities.length ? <>
          <View style={styles.grid}>
            {matchingCities.slice(0, limit).map((city) => <BadgeTile key={city.id} city={city} earned={progress.has(city.id)}
              onPress={() => setFocused(city.id)} />)}
          </View>
          {matchingCities.length > limit ? <ActionButton secondary title="Daha fazla şehir" icon="chevron-down" onPress={() => setLimit(limit + badgesPerPage)} /> : null}
        </> : <StatusCard icon="ribbon-outline" title={normalizedQuery ? 'Eşleşen rozet yok' : 'Henüz rozet kazanmadın'}
          detail={normalizedQuery ? 'Başka bir şehir veya plaka ara.' : 'Ziyaret ettiğin bir yeri “Buraya gittim” olarak işaretle.'} />}
        <Text accessibilityRole="link" style={styles.attribution} onPress={() => { Linking.openURL('https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM1/').catch(() => undefined); }}>
          İl sınırları · geoBoundaries / OpenStreetMap
        </Text>
      </View>}
    </Sheet>
  );
}

function BadgeTile({ city, earned, onPress }: { city: BadgeCity; earned: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={city.name + (earned ? ', kazanıldı' : ', kilitli')} onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && ui.pressed]}>
      <CityBadge city={city} earned={earned} size={62} />
      <Text style={styles.tileName} numberOfLines={2}>{city.name}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { width: '31%', minHeight: 107, alignItems: 'center', padding: 6, gap: 4, backgroundColor: colors.surface, borderRadius: radius.md },
  tileName: { ...type.caption, color: colors.ink, fontWeight: '700', textAlign: 'center' },
  detail: { gap: spacing.sm },
  badgeDetail: { alignItems: 'center', paddingVertical: spacing.md, gap: spacing.xs },
  cityArea: { ...type.headline, color: colors.ink },
  visit: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.surface, padding: spacing.sm, gap: spacing.sm, minHeight: 55 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, minHeight: 47, borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  searchInput: { flex: 1, color: colors.ink, fontSize: 16, minHeight: 45 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  attribution: { ...type.caption, color: colors.muted, textDecorationLine: 'underline' },
});
