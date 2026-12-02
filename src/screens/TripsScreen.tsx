import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useScrollToTop } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TravelToolsSheet } from '../features/ToolsHub';
import { TravelButton, TravelIconButton, TravelMaterial, TravelPanel, TravelScreen, travel } from '../components/TravelUI';
import { PremiumPanel } from '../components/PremiumPanel';
import { Sheet } from '../components/Sheet';
import { TripActionRow, TripTabs } from '../components/trips/TripControls';
import { TripCover, formatTripDates, tripStopCount } from '../components/trips/TripCover';
import { TripEditor } from '../components/trips/TripEditor';
import { TripWorkspace } from '../components/trips/TripWorkspace';
import { useDiscovery } from '../context/DiscoveryContext';
import type { NewTrip, Trip } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { getPlacesForRegion, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import type { RootTabParamList } from '../navigation/types';
import { daysFromToday, parseISODate } from '../services/dates';
import { haptics } from '../services/haptics';
import { indexPlaces, searchPlaces } from '../services/searchIndex';

const tripFilters = ['Planlar', 'Geçmiş'] as const;
type TripFilter = typeof tripFilters[number];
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
    userPlaces, catalogPlaces, savedPlaceIds, plannedPlaceIds, requestRoutePlan } = useDiscovery();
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

  const newTrip = () => setPanel({ page: 'new' });

  return (
    <>
      <TravelScreen ref={scroll} title="Geziler" titleAfter={76}
        titleAction={<TravelIconButton icon="add" label="Yeni gezi" onPress={newTrip} />}>
        <View style={styles.content}>
          <View style={styles.pageHeader}>
            <Text accessibilityRole="header" style={styles.title}>Geziler</Text>
            <TravelButton icon="add" title="Yeni gezi" onPress={newTrip} />
          </View>
          <TripTabs values={tripFilters} value={filter} onChange={setFilter} />

          {next ? <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Sıradaki gezi</Text>
            <TripCover trip={next} onPress={() => showTrip(next.id)} />
          </View> : null}

          {listed.length ? <View style={styles.section}>
            {next ? <Text accessibilityRole="header" style={styles.sectionTitle}>Diğer planlar</Text> : null}
            <TravelPanel style={styles.list}>
              {listed.map((trip, index) => <TripListItem key={trip.id} trip={trip} divided={index < listed.length - 1}
                onPress={() => showTrip(trip.id)} />)}
            </TravelPanel>
          </View> : null}

          {!next && !listed.length ? <TravelPanel style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Ionicons name={filter === 'Planlar' ? 'calendar-outline' : 'archive-outline'} size={26} color={travel.ink} />
            </View>
            <View style={styles.emptyCopy}>
              <Text accessibilityRole="header" style={styles.emptyTitle}>
                {filter === 'Planlar' ? 'Henüz gezi planın yok' : 'Henüz geçmiş gezi yok'}
              </Text>
              {filter === 'Planlar' ? <Text style={styles.meta}>Tarihini seç, görmek istediğin yerleri günlerine ekle.</Text> : null}
            </View>
          </TravelPanel> : null}

          <TravelPanel style={styles.actions}>
            <TripActionRow icon="briefcase-outline" title="Yol araçları" divided onPress={() => { haptics.selection(); setToolsOpen(true); }} />
            <TripActionRow icon="map-outline" title="Haritada rota planla" onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
          </TravelPanel>
        </View>
      </TravelScreen>

      <TravelToolsSheet visible={toolsOpen} onClose={() => setToolsOpen(false)}
        onOpenPlace={(place) => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() })}
        onDirections={(target) => { setToolsOpen(false); navigation.navigate('Harita', { directionsTo: target }); }} />
      <Sheet appearance="minimal" title={title} visible={panel?.page === 'new' || Boolean(open)} onClose={close} swipeToClose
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

function TripListItem({ trip, divided, onPress }: { trip: Trip; divided?: boolean; onPress: () => void }) {
  const destination = trip.title === trip.destination ? undefined : trip.destination;
  const meta = [destination, formatTripDates(trip), tripStopCount(trip) + ' durak'].filter(Boolean);
  return <Pressable accessibilityRole="button" accessibilityLabel={[trip.title, ...meta].join(', ')}
    onPress={() => { haptics.light(); onPress(); }} style={({ pressed }) => [styles.listItem, divided && styles.divided, pressed && styles.pressed]}>
    <View style={styles.rowIcon}><Ionicons name="calendar-outline" size={19} color={travel.ink} /></View>
    <View style={styles.flex}>
      <Text style={styles.listTitle}>{trip.title}</Text>
      <Text style={styles.meta}>{meta.join(' · ')}</Text>
    </View>
    <Ionicons name="chevron-forward" size={17} color={travel.faint} />
  </Pressable>;
}

function StopPicker({ trip, all, saved, planned, onSelect, onDone }: {
  trip: Trip; all: Map<string, Place>; saved: string[]; planned: string[]; onSelect: (place: Place) => void; onDone: () => void;
}) {
  const [query, setQuery] = useState('');
  const [added, setAdded] = useState<string[]>([]);
  const [limit, setLimit] = useState(16);
  const dynamic = useMemo(() => indexPlaces([...all.values()].filter((place) => place.category !== 'Konaklama' && !place.id.startsWith('g-'))), [all]);
  const used = useMemo(() => new Set(trip.days.flatMap((day) => day.placeIds)), [trip.days]);
  const savedIds = useMemo(() => new Set(saved), [saved]);
  const matching = useMemo(() => {
    const nearby = trip.destination.trim() ? getPlacesForRegion(trip.destination, [], trip.destinationPoint) : [];
    const pinned = [...saved, ...planned].flatMap((id) => { const place = all.get(id); return place ? [place] : []; });
    const areaMatches = [...all.values()].filter((place) => place.region === trip.destination && place.category !== 'Konaklama');
    const found = query.trim() ? searchPlaces(query, dynamic, trip.destination, limit + used.size + 1)
      : [...new Map([...pinned, ...nearby, ...areaMatches].map((place) => [place.id, place])).values()];
    return found.filter((place) => place.category !== 'Konaklama' && !used.has(place.id));
  }, [all, dynamic, limit, planned, query, saved, trip.destination, trip.destinationPoint, used]);

  function add(place: Place) {
    onSelect(place);
    setAdded((list) => [place.name, ...list].slice(0, 3));
  }

  const shown = matching.slice(0, limit);
  return <View style={styles.picker}>
    <View style={styles.searchRow}>
      <TravelMaterial />
      <Ionicons name="search-outline" size={20} color={travel.ink} />
      <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(16); }} accessibilityLabel="Durak ara"
        placeholder="Müze, seyir noktası veya yer" placeholderTextColor={travel.muted} style={styles.searchInput} />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle"
        style={styles.clear} onPress={() => { setQuery(''); setLimit(16); }}>
        <Ionicons name="close" size={18} color={travel.ink} />
      </Pressable> : null}
    </View>
    {added.length ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{added.join(', ')} eklendi</Text> : null}
    {shown.length ? <TravelPanel style={styles.list}>
      {shown.map((place, index) => <Pressable key={place.id} accessibilityRole="button"
        accessibilityLabel={place.name + ' durağını ekle'} onPress={() => add(place)}
        style={({ pressed }) => [styles.listItem, index < shown.length - 1 && styles.divided, pressed && styles.pressed]}>
        <View style={styles.flex}>
          <Text style={styles.listTitle}>{place.name}</Text>
          <Text style={styles.meta}>{[place.typeLabel ?? place.category, place.district, savedIds.has(place.id) ? 'Kayıtlı' : undefined].filter(Boolean).join(' · ')}</Text>
        </View>
        <Ionicons name="add" size={22} color={travel.ink} />
      </Pressable>)}
    </TravelPanel> : <Text style={styles.emptyTitle}>{query.trim() ? 'Eşleşen durak yok' : 'Yakında listelenecek durak yok'}</Text>}
    {matching.length > limit ? <TravelButton secondary icon="chevron-down" title="Daha fazla yer" onPress={() => setLimit((value) => value + 16)} /> : null}
    <TravelButton title="Bitti" onPress={onDone} />
  </View>;
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  pageHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 5 },
  title: { fontSize: 37, lineHeight: 44, letterSpacing: -1.52, color: travel.ink, fontWeight: '800' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.45, color: travel.ink },
  empty: { gap: 15, minHeight: 144, borderRadius: 30, padding: 17, justifyContent: 'center', alignItems: 'flex-start' },
  emptyIcon: { width: 50, height: 50, borderRadius: 17, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { gap: 5 },
  emptyTitle: { color: travel.ink, fontSize: 19, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  meta: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  actions: { borderRadius: 26, paddingHorizontal: 13, paddingVertical: 3 },
  list: { borderRadius: 25, paddingHorizontal: 13, paddingVertical: 3 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 62, paddingVertical: 9 },
  rowIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: travel.subtle },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  listTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  pressed: { opacity: 0.68 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  picker: { gap: 12 },
  searchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52,
    paddingLeft: 15, paddingRight: 4, gap: 9, borderRadius: 24 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, color: travel.ink, fontSize: 16 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  feedback: { color: travel.ink, fontSize: 14, lineHeight: 20, fontWeight: '600' },
});
