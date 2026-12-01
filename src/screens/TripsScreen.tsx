import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useScrollToTop } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CartoonIcon } from '../components/CartoonIcon';
import { DiscoveryRow } from '../components/DiscoveryRow';
import { TravelToolsSheet } from '../features/ToolsHub';
import { ActionButton, IconButton, PageTitle, Screen, SectionHeading, Segmented, StatusCard, ui } from '../components/ScreenKit';
import { PremiumPanel } from '../components/PremiumPanel';
import { Sheet } from '../components/Sheet';
import { formatTripDates, photoForTrip } from '../components/trips/TripCover';
import { TripTicket } from '../components/trips/TripTicket';
import { TripEditor } from '../components/trips/TripEditor';
import { TripWorkspace } from '../components/trips/TripWorkspace';
import { useDiscovery } from '../context/DiscoveryContext';
import type { NewTrip, Trip } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { getPlaceCoordinates, getPlacesForRegion, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import type { PlacePhoto } from '../data/placePhotos';
import type { RootTabParamList } from '../navigation/types';
import { daysFromToday, parseISODate } from '../services/dates';
import { haptics } from '../services/haptics';
import { indexPlaces, searchPlaces } from '../services/searchIndex';
import { brand, colors, illustration, radius, spacing, type } from '../theme';

const tripFilters = [
  { value: 'Planlar', label: 'Planlar' },
  { value: 'Geçmiş', label: 'Geçmiş' },
] as const;
type TripFilter = typeof tripFilters[number]['value'];
type Panel = { page: 'new' } | { page: 'trip' | 'edit' | 'stops' | 'premium'; id: string };

function tripTimestamp(trip: Trip) {
  return parseISODate(trip.startDate)?.getTime() ?? Number.POSITIVE_INFINITY;
}

function isPast(trip: Trip) {
  const date = parseISODate(trip.startDate);
  return Boolean(date && daysFromToday(date) + Math.max(1, trip.days.length) <= 0);
}

export function TripsScreen({ navigation, route }: BottomTabScreenProps<RootTabParamList, 'Geziler'>) {
  const { trips, createTrip, deleteTrip, restoreTrip, updateTrip, region, regionPoint, regionSelection,
    userPlaces, catalogPlaces, savedPlaceIds, plannedPlaceIds } = useDiscovery();
  const { showUndo } = useUndo();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);
  const [panel, setPanel] = useState<Panel>();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [filter, setFilter] = useState<TripFilter>('Planlar');
  const [currentDay, setCurrentDay] = useState(0);
  const open = panel && 'id' in panel ? trips.find((trip) => trip.id === panel.id) : undefined;
  const dayIndex = Math.min(currentDay, Math.max(0, (open?.days.length ?? 1) - 1));
  const byId = useMemo(() => new Map([...seedPlaces, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])),
    [catalogPlaces, userPlaces]);
  const upcoming = trips.filter((trip) => !isPast(trip)).sort((a, b) => tripTimestamp(a) - tripTimestamp(b));
  const past = trips.filter(isPast).sort((a, b) => tripTimestamp(b) - tripTimestamp(a));
  const next = filter === 'Planlar' ? upcoming[0] : undefined;
  const listed = filter === 'Planlar' ? upcoming.slice(1) : past;

  function showTrip(id: string) {
    setCurrentDay(0);
    setPanel({ page: 'trip', id });
  }

  function close() { setPanel(undefined); }

  useEffect(() => {
    const id = route.params?.openTripId;
    if (!id) return;
    showTrip(id);
    navigation.setParams({ openTripId: undefined });
  }, [route.params?.openTripId, navigation]);

  function create(input: NewTrip) {
    haptics.success();
    setFilter('Planlar');
    showTrip(createTrip(input));
  }

  function edit(trip: Trip, input: NewTrip) {
    if (trip.days.slice(input.dayCount).some((day) => day.placeIds.length || day.note.trim())) {
      return 'Kaldırılacak günlerde durak veya not var. Önce onları taşı ya da kaldır.';
    }
    updateTrip(trip.id, (current) => ({
      ...current,
      title: input.title.trim() || input.destination,
      destination: input.destination,
      destinationPoint: input.destinationPoint,
      startDate: input.startDate,
      color: input.color,
      days: Array.from({ length: input.dayCount }, (_, index) => current.days[index] ?? { placeIds: [], note: '' }),
    }));
    setCurrentDay((value) => Math.min(value, input.dayCount - 1));
    setPanel({ page: 'trip', id: trip.id });
    haptics.success();
  }

  function remove(trip: Trip) {
    close();
    deleteTrip(trip.id);
    haptics.warning();
    showUndo('“' + trip.title + '” silindi', () => restoreTrip(trip));
  }

  function addToTrip(trip: Trip, place: Place) {
    updateTrip(trip.id, (current) => {
      if (current.days.some((day) => day.placeIds.includes(place.id))) return current;
      return { ...current, days: current.days.map((day, index) => index === dayIndex ? { ...day, placeIds: [...day.placeIds, place.id] } : day) };
    });
    haptics.selection();
  }

  const title = panel?.page === 'new' ? 'Yeni gezi' : panel?.page === 'edit' ? 'Geziyi düzenle'
    : panel?.page === 'stops' ? (dayIndex + 1) + '. güne durak ekle' : panel?.page === 'premium' ? 'Üyelik' : 'Gezi ayrıntısı';
  const broad = region === 'Türkiye' || region === 'Tüm dünya' || regionSelection?.kind === 'country';

  return (
    <>
      <Screen ambient="aurora" ref={scroll} title="Geziler"
        titleAction={<IconButton icon="add" label="Yeni gezi" onPress={() => setPanel({ page: 'new' })} />}>
        <View style={styles.screen}>
          <PageTitle title="Geziler" action={<Pressable accessibilityRole="button" accessibilityLabel="Yeni gezi" onPress={() => setPanel({ page: 'new' })}
            style={({ pressed }) => [styles.create, pressed && ui.pressed]}>
            <Ionicons name="add" size={20} color={colors.onDark} />
            <Text style={styles.createLabel}>Yeni gezi</Text>
          </Pressable>} />
          <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setToolsOpen(true); }}
            style={({ pressed }) => [styles.toolsEntry, pressed && ui.pressed]}>
            <View style={styles.toolsIcon}><CartoonIcon name="luggage" size={30} /></View>
            <View style={ui.flex}><Text style={styles.toolsTitle}>Yol araçları</Text>
              <Text style={ui.muted}>Bütçe, bavul, döviz ve daha fazlası</Text></View>
            <View style={styles.arrow}><Ionicons name="arrow-forward" size={18} color={colors.ink} /></View>
          </Pressable>
          <Segmented value={filter} onChange={setFilter} options={tripFilters} />
          {next ? <View style={styles.section}>
            <SectionHeading title="Sıradaki gezi" />
            <TripTicket trip={next} photo={photoForTrip(next)} onPress={() => showTrip(next.id)} />
          </View> : null}

          {listed.length ? <View style={styles.section}>
            {next ? <SectionHeading title="Diğer planlar" /> : null}
            <View style={styles.group}>{listed.map((trip, index) => <TripRow key={trip.id} trip={trip}
              divided={index < listed.length - 1} onPress={() => showTrip(trip.id)} />)}</View>
          </View> : null}
          {!next && !listed.length ? (filter === 'Planlar' ? (
            <View style={styles.emptyPlan}>
              <Image source={require('../../assets/experience/veyora-road-trip.webp')} style={styles.emptyArt} resizeMode="cover" accessible={false} />
              <View style={styles.emptyCopy}>
                <Text accessibilityRole="header" style={ui.itemTitle}>Henüz bir gezi planın yok</Text>
                <Text style={ui.muted}>Bir şehir seç, tarihini belirle ve görmek istediğin yerleri günlerine ekle.</Text>
                <ActionButton secondary icon="add" title="Gezi oluştur" onPress={() => setPanel({ page: 'new' })} />
              </View>
            </View>
          ) : <StatusCard icon="archive-outline" title="Henüz geçmiş gezi yok" detail="Tarihi geçen gezilerini burada bulabilirsin." />) : null}
        </View>
      </Screen>

      <TravelToolsSheet visible={toolsOpen} onClose={() => setToolsOpen(false)}
        onOpenPlace={(place) => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() })}
        onDirections={(target) => { setToolsOpen(false); navigation.navigate('Harita', { directionsTo: target }); }} />
      <Sheet title={title} visible={panel?.page === 'new' || Boolean(open)} onClose={close} swipeToClose
        onBack={open && (panel?.page === 'edit' || panel?.page === 'stops' || panel?.page === 'premium') ? () => setPanel({ page: 'trip', id: open.id }) : undefined}>
        {panel?.page === 'new' ? <TripEditor region={broad ? undefined : region} regionPoint={broad ? undefined : regionPoint} onSave={create} /> : null}
        {open && panel?.page === 'trip' ? <TripWorkspace trip={open} all={byId} dayIndex={dayIndex} onDay={setCurrentDay}
          onEdit={() => setPanel({ page: 'edit', id: open.id })} onAddPlace={() => setPanel({ page: 'stops', id: open.id })}
          onDelete={() => remove(open)} onPremium={() => setPanel({ page: 'premium', id: open.id })}
          onRoute={() => { close(); navigation.navigate('Harita'); }}
          onPlace={(place) => { close(); navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() }); }} /> : null}
        {open && panel?.page === 'premium' ? <PremiumPanel /> : null}
        {open && panel?.page === 'edit' ? <TripEditor initial={open} onSave={(value) => edit(open, value)} /> : null}
        {open && panel?.page === 'stops' ? <StopPicker trip={open} all={byId} saved={savedPlaceIds} planned={plannedPlaceIds}
          onSelect={(place) => addToTrip(open, place)} onDone={() => setPanel({ page: 'trip', id: open.id })} /> : null}
      </Sheet>
    </>
  );
}

function TripRow({ trip, divided, onPress }: { trip: Trip; divided: boolean; onPress: () => void }) {
  const dates = formatTripDates(trip);
  const photo = photoForTrip(trip);
  const [failed, setFailed] = useState<PlacePhoto>();

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[trip.title, trip.destination, dates].filter(Boolean).join(', ')}
      onPress={onPress} style={({ pressed }) => [styles.tripRow, divided && styles.divider, pressed && ui.pressed]}>
      {photo && failed !== photo ? <Image source={photo.source} style={styles.thumb} accessible={false} onError={() => setFailed(photo)} />
        : <View style={[styles.thumb, styles.thumbFallback]}><Ionicons name="briefcase-outline" size={21} color={colors.onYellow} /></View>}
      <View style={ui.flex}>
        <Text style={ui.itemTitle} numberOfLines={2}>{trip.title}</Text>
        <Text style={ui.muted}>{trip.destination} · {dates}</Text>
      </View>
      <View style={styles.arrow}><Ionicons name="arrow-forward" size={18} color={colors.ink} /></View>
    </Pressable>
  );
}

function StopPicker({ trip, all, saved, planned, onSelect, onDone }: {
  trip: Trip; all: Map<string, Place>; saved: string[]; planned: string[]; onSelect: (place: Place) => void; onDone: () => void;
}) {
  const [query, setQuery] = useState('');
  const [added, setAdded] = useState('');
  const [limit, setLimit] = useState(16);
  const dynamic = useMemo(() => indexPlaces([...all.values()].filter((place) => place.category !== 'Konaklama' && !place.id.startsWith('g-'))), [all]);
  const used = useMemo(() => new Set(trip.days.flatMap((day) => day.placeIds)), [trip.days]);
  const selectedIds = useMemo(() => new Set(saved), [saved]);
  const matching = useMemo(() => {
    const nearby = trip.destination.trim() ? getPlacesForRegion(trip.destination, [], trip.destinationPoint) : [];
    const pinned = [...saved, ...planned].flatMap((id) => { const place = all.get(id); return place ? [place] : []; });
    const areaMatches = [...all.values()].filter((place) => place.region === trip.destination && place.category !== 'Konaklama');
    const places = query.trim() ? searchPlaces(query, dynamic, trip.destination, limit + used.size + 1)
      : [...new Map([...nearby, ...areaMatches, ...pinned].map((place) => [place.id, place])).values()];
    return places.filter((place) => place.category !== 'Konaklama' && !used.has(place.id));
  }, [all, dynamic, limit, planned, query, saved, trip.destination, trip.destinationPoint, used]);

  function add(place: Place) {
    onSelect(place);
    setAdded(place.name + ' eklendi');
  }

  return (
    <View style={styles.section}>
      <View style={styles.search}>
        <Ionicons name="search-outline" size={19} color={colors.greenDark} />
        <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(16); }} accessibilityLabel="Durak ara"
          placeholder="Müze, seyir noktası veya yer" placeholderTextColor={colors.muted} style={styles.searchInput} />
      </View>
      {added ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{added}</Text> : null}
      {matching.length ? <View style={styles.group}>
        {matching.slice(0, limit).map((place, index) => <View key={place.id}
          style={[styles.pickRow, index < Math.min(matching.length, limit) - 1 && styles.divider]}>
          <View style={ui.flex}><DiscoveryRow place={place} saved={selectedIds.has(place.id)} last onOpen={() => add(place)} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını ekle'} onPress={() => add(place)} style={styles.iconHit}>
            <Ionicons name="add-circle-outline" size={21} color={colors.greenDark} />
          </Pressable>
        </View>)}
      </View> : <StatusCard icon="search-outline" title={query.trim() ? 'Eşleşen durak yok' : 'Yakında listelenecek durak yok'}
        detail={query.trim() ? 'Yer veya şehir adıyla tekrar ara.' : 'Yukarıdaki aramadan yer bulabilir ya da Keşfet’te bir yer kaydedebilirsin.'} />}
      {matching.length > limit ? <ActionButton secondary icon="chevron-down" title="Daha fazla yer" onPress={() => setLimit((value) => value + 16)} /> : null}
      <ActionButton secondary icon="checkmark" title="Bitti" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  emptyPlan: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: illustration.lavender, overflow: 'hidden' },
  emptyArt: { width: '100%', aspectRatio: 1.9, backgroundColor: illustration.sky },
  emptyCopy: { padding: spacing.md, gap: spacing.xs },
  // waypath satırı: beyaz kart, sarı dairede ikon, sağda ok dairesi.
  toolsEntry: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, minHeight: 72,
    borderRadius: 26, backgroundColor: colors.surface },
  toolsIcon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 22, backgroundColor: colors.yellow },
  toolsTitle: { ...type.headline, color: colors.ink },
  arrow: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  screen: { gap: spacing.md },
  create: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, minHeight: 44,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.green },
  createLabel: { ...type.caption, color: colors.onDark, fontWeight: '700' },
  section: { gap: spacing.sm },
  group: { borderRadius: 26, backgroundColor: colors.surface, paddingHorizontal: spacing.xxs },
  tripRow: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  thumb: { width: 52, height: 52, borderRadius: 26 },
  thumbFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.yellow },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 50, paddingHorizontal: spacing.sm,
    borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  searchInput: { ...type.body, flex: 1, color: colors.ink, minHeight: 48 },
  feedback: { ...type.caption, color: colors.greenDark, fontWeight: '700' },
  pickRow: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.xxs },
  iconHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
