import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { TravelToolsSheet } from '../features/ToolsHub';
import { TravelButton, TravelIconButton, TravelMaterial, TravelPanel, TravelScreen, travel } from '../components/TravelUI';
import { PremiumPanel } from '../components/PremiumPanel';
import { Sheet } from '../components/Sheet';
import { TripTabs } from '../components/trips/TripControls';
import { TripCover } from '../components/trips/TripCover';
import { TripEditor } from '../components/trips/TripEditor';
import { TripRouteRecommendations } from '../components/trips/TripRouteRecommendations';
import { TripWorkspace } from '../components/trips/TripWorkspace';
import { useDiscovery } from '../context/DiscoveryContext';
import type { NewTrip, Trip } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { getPlacesForRegion, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { daysFromToday, parseISODate } from '../services/dates';
import { haptics } from '../services/haptics';
import { indexPlaces, searchPlaces } from '../services/searchIndex';

const tripFilters = ['Planlar', 'Geçmiş'] as const;
type TripFilter = typeof tripFilters[number];
const tripFilterIcons: Record<TripFilter, IconName> = { Planlar: 'calendar-outline', Geçmiş: 'time-outline' };
const headerArtwork = require('../../assets/experience/veroya-trips-mountains.webp');
const plannerArtwork = require('../../assets/experience/veroya-trips-planner.webp');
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
  const [showAll, setShowAll] = useState(false);
  const [currentDay, setCurrentDay] = useState(0);
  const open = panel && 'id' in panel ? trips.find((trip) => trip.id === panel.id) : undefined;
  const dayIndex = Math.min(currentDay, Math.max(0, (open?.days.length ?? 1) - 1));
  const byId = useMemo(() => new Map([...seedPlaces, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])),
    [catalogPlaces, userPlaces]);
  const upcoming = trips.filter((trip) => !isPast(trip)).sort((a, b) => tripTimestamp(a) - tripTimestamp(b));
  const past = trips.filter(isPast).sort((a, b) => tripTimestamp(b) - tripTimestamp(a));
  const planning = filter === 'Planlar';
  const listed = planning && !showAll ? upcoming.slice(0, 1) : planning ? upcoming : past;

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
  const openRoute = (id?: string) => {
    requestRoutePlan(id);
    navigation.navigate('Harita');
  };

  return (
    <>
      <TravelScreen ref={scroll} title="Geziler" titleAfter={128} hero={<TripsHeader onNew={newTrip} />}
        titleAction={<TravelIconButton icon="add" label="Yeni Gezi" onPress={newTrip} />} topColor="#F0EAFB">
        <View style={styles.content}>
          <TripTabs values={tripFilters} value={filter} onChange={setFilter} icons={tripFilterIcons} />
          {planning ? <TripPlannerCard onStart={newTrip} /> : null}

          <QuickTools tools={[
            { icon: 'car-outline', title: 'Yol Araçları', onPress: () => setToolsOpen(true) },
            { icon: 'map-outline', title: 'Rota Planla', onPress: () => openRoute() },
            { icon: 'bookmark-outline', title: 'Kaydedilenler', onPress: () => navigation.navigate('Profil', { openArchive: true }) },
            { icon: 'download-outline', title: 'Çevrimdışı Harita', onPress: () => navigation.navigate('Harita', { openOffline: true }) },
          ]} />

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, styles.sectionTitleFlexible]}>{planning ? 'Yaklaşan Geziler' : 'Geçmiş Geziler'}</Text>
              {planning && upcoming.length > 1 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showAll }}
                accessibilityLabel={showAll ? 'Yaklaşan gezileri daralt' : 'Tüm yaklaşan gezileri gör'}
                onPress={() => setShowAll((value) => !value)} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
                <Text style={styles.seeAllText}>{showAll ? 'Daha Az' : 'Tümünü Gör'}</Text>
                <Ionicons name={showAll ? 'chevron-up' : 'chevron-forward'} size={17} color={travel.ink} />
              </Pressable> : null}
            </View>
            {listed.length ? listed.map((trip) => <TripCover key={trip.id} trip={trip} onPress={() => showTrip(trip.id)} />) :
              <View style={styles.empty}>
                <Ionicons name={planning ? 'calendar-outline' : 'time-outline'} size={20} color={travel.pine} />
                <Text style={styles.meta}>{planning ? 'Henüz yaklaşan gezi yok.' : 'Henüz geçmiş gezi yok.'}</Text>
              </View>}
          </View>

          {planning ? <TripRouteRecommendations onOpen={openRoute} /> : null}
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
          onPlace={(place) => { close(); navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() }); }}
          onExploreCity={(plate, stays) => { close(); navigation.navigate('Harita', { focusCity: { plate, tripId: open.id, stays, request: Date.now() } }); }} /> : null}
        {open && panel?.page === 'premium' ? <PremiumPanel /> : null}
        {open && panel?.page === 'edit' ? <TripEditor initial={open} onSave={(value) => edit(open, value)} /> : null}
        {open && panel?.page === 'stops' ? <StopPicker trip={open} all={byId} saved={savedPlaceIds} planned={plannedPlaceIds}
          onSelect={(place) => addToTrip(open, place)} onDone={() => setPanel({ page: 'trip', id: open.id })} /> : null}
      </Sheet>
    </>
  );
}

function TripsHeader({ onNew }: { onNew: () => void }) {
  const { fontScale } = useWindowDimensions();
  return <View style={styles.pageHeader}>
    <Image source={headerArtwork} resizeMode="contain" accessible={false}
      style={[styles.headerArt, fontScale > 1.25 && styles.fadedArt]} />
    <View style={[styles.headerCopy, fontScale > 1.25 && styles.fullCopy]}>
      <Text accessibilityRole="header" style={styles.title}>Geziler</Text>
      <Text style={styles.headerLead}>Seyahat planlarını oluştur, düzenle ve geçmiş rotalarını keşfet.</Text>
    </View>
    <View style={styles.headerButton}>
      <TripPrimaryAction title="Yeni Gezi" icon="add" onPress={onNew} />
    </View>
  </View>;
}

function TripPlannerCard({ onStart }: { onStart: () => void }) {
  const { fontScale } = useWindowDimensions();
  return <View style={styles.planner}>
    <LinearGradient pointerEvents="none" colors={['#FFFFFF', '#F4EFFD', '#E2D9F7']} locations={[0, 0.52, 1]}
      start={{ x: 0, y: 0.05 }} end={{ x: 1, y: 0.94 }} style={StyleSheet.absoluteFill} />
    <Image source={plannerArtwork} resizeMode="contain" accessible={false}
      style={[styles.plannerArt, fontScale > 1.25 && styles.fadedArt]} />
    <View style={[styles.plannerCopy, fontScale > 1.25 && styles.fullCopy]}>
      <Text accessibilityRole="header" style={styles.plannerTitle}>Yeni bir{'\n'}seyahat planla</Text>
      <Text style={[styles.plannerLead, fontScale <= 1.25 && styles.plannerLeadWithArt]}>
        Rota oluştur, ziyaret noktaları ekle ve seyahatini detaylandır.
      </Text>
      <TripPrimaryAction title="Plan oluşturmaya başla" icon="arrow-forward-outline" trailing onPress={onStart} />
    </View>
  </View>;
}

function TripPrimaryAction({ icon, title, onPress, trailing }: { icon: IconName; title: string; onPress: () => void; trailing?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.primaryAction, pressed && styles.pressed]}>
    <LinearGradient pointerEvents="none" colors={['#6037B5', '#4C279E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    {trailing ? null : <Ionicons name={icon} size={19} color={travel.inverse} />}
    <Text style={styles.primaryText}>{title}</Text>
    {trailing ? <Ionicons name={icon} size={17} color={travel.inverse} /> : null}
  </Pressable>;
}

function QuickTools({ tools }: { tools: { icon: IconName; title: string; onPress: () => void }[] }) {
  const { width, fontScale } = useWindowDimensions();
  const wideLabels = width < 340 || fontScale > 1.3;
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>Hızlı Araçlar</Text>
    <View style={styles.quickTools}>{tools.map(({ icon, title, onPress }) => (
      <Pressable key={title} accessibilityRole="button" accessibilityLabel={title} onPress={() => { haptics.selection(); onPress(); }}
        style={({ pressed }) => [styles.tool, wideLabels && styles.wideTool, pressed && styles.pressed]}>
        <Ionicons name={icon} size={23} color={travel.pine} />
        <Text style={styles.toolLabel}>{title}</Text>
      </Pressable>
    ))}</View>
  </View>;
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
  content: { gap: 15 },
  pageHeader: { width: '100%', maxWidth: 740, alignSelf: 'center', minHeight: 126, paddingHorizontal: 18, paddingTop: 12, justifyContent: 'flex-end' },
  headerArt: { position: 'absolute', top: -8, right: 0, width: '73%', aspectRatio: 2, maxHeight: 186 },
  headerCopy: { width: '59%', gap: 2, zIndex: 1 },
  title: { fontSize: 36, lineHeight: 40, letterSpacing: -1.66, color: travel.ink, fontWeight: '900' },
  headerLead: { color: travel.muted, fontSize: 13.5, lineHeight: 18.5, fontWeight: '500' },
  headerButton: { alignSelf: 'flex-end', marginTop: 0, borderRadius: 29, padding: 5, backgroundColor: '#FDFBFFCC', boxShadow: '0px 5px 20px #39236319' },
  fullCopy: { width: '100%' },
  fadedArt: { opacity: 0.28 },
  planner: { minHeight: 155, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 25, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFFF5', overflow: 'hidden', justifyContent: 'center', backgroundColor: '#EFE9FA' },
  plannerArt: { position: 'absolute', top: 0, right: 1, height: '100%', width: '47%' },
  plannerCopy: { width: '66%', gap: 7 },
  plannerTitle: { color: travel.ink, fontSize: 24, lineHeight: 26, fontWeight: '900', letterSpacing: -0.72 },
  plannerLead: { color: travel.muted, fontSize: 12.5, lineHeight: 17.5 },
  plannerLeadWithArt: { maxWidth: '88%' },
  primaryAction: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 7, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center',
    flexDirection: 'row', gap: 8, borderRadius: 23, borderCurve: 'continuous', backgroundColor: travel.pine, borderColor: '#6944AD', borderWidth: 1, overflow: 'hidden' },
  primaryText: { color: travel.inverse, fontSize: 13, lineHeight: 17, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  section: { gap: 7 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  sectionTitle: { fontSize: 19, lineHeight: 24, fontWeight: '900', letterSpacing: -0.55, color: travel.ink },
  sectionTitleFlexible: { flex: 1 },
  seeAll: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 2 },
  seeAllText: { color: travel.muted, fontSize: 12, fontWeight: '600' },
  quickTools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tool: { flexGrow: 1, flexBasis: 0, minHeight: 66, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingVertical: 6, paddingHorizontal: 4, borderRadius: 17, borderCurve: 'continuous', backgroundColor: '#F7F1FE',
    borderWidth: 1, borderColor: '#FFFFFFF5', boxShadow: '0px 3px 10px #3923630C' },
  wideTool: { flexBasis: '46%' },
  toolLabel: { color: travel.ink, fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, borderRadius: 15,
    paddingVertical: 7, paddingHorizontal: 10, backgroundColor: '#FFFFFFAD', borderWidth: 1, borderColor: '#FFFFFFE6' },
  emptyTitle: { color: travel.ink, fontSize: 19, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  meta: { flexShrink: 1, color: travel.muted, fontSize: 13, lineHeight: 19 },
  list: { borderRadius: 25, paddingHorizontal: 13, paddingVertical: 3 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 62, paddingVertical: 9 },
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
