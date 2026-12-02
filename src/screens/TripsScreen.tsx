import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Glass } from '../components/Glass';
import { EmptyGlass, GlassButton, GlassChips, GlassIconButton, InsetGroup, LargeTitle, ListRow, PlaceListRow, SectionTitle, glass } from '../components/glass/GlassKit';
import { SpringPressable } from '../components/motion';
import { TravelToolsSheet } from '../features/ToolsHub';
import { Screen } from '../components/ScreenKit';
import { PremiumPanel } from '../components/PremiumPanel';
import { Sheet } from '../components/Sheet';
import { formatTripDates, photoForTrip } from '../components/trips/TripCover';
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
import { colors } from '../theme';

/*
 * GEZİLER — sıfırdan, Apple Liquid Glass diliyle (2 Aralık 2026). Görünüm GlassKit üzerine baştan yazıldı; gezi
 * oluşturma/düzenleme/silme (geri al), gün gün durak ekleme ve yol araçları aynen çalışır.
 *  - Büyük başlık + plan/durak sayısı + belirgin cam "+" düğmesi; cam Planlar/Geçmiş çipleri.
 *  - Sıradaki gezi: geniş kapak, geri sayım cam kapsülü, altta cam şeritte ad · yer · tarih · gün/durak/bavul.
 *  - Diğer geziler ikili ızgara fotoğraf kartları; boşken çizim + "Gezi oluştur".
 *  - "Yolculuk" gruplu listesi: yol araçları, haritada rota planla.
 *  - Durak ekleme: cam arama alanı + gruplu liste (dokununca güne eklenir).
 */

const tripFilters = [
  { id: 'Planlar', label: 'Planlar', icon: 'calendar-outline' },
  { id: 'Geçmiş', label: 'Geçmiş', icon: 'archive-outline' },
] as const;
type TripFilter = typeof tripFilters[number]['id'];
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

  const { width } = useWindowDimensions();
  const contentWidth = width - glass.gutter * 2;
  const half = Math.floor((contentWidth - 12) / 2);
  const totalStops = trips.reduce((sum, trip) => sum + trip.days.reduce((count, day) => count + day.placeIds.length, 0), 0);

  return (
    <>
      <Screen ref={scroll} title="Geziler" titleAfter={70} ambient={false}
        titleAction={<GlassIconButton icon="add" label="Yeni gezi" prominent onPress={() => setPanel({ page: 'new' })} />}>
        <LargeTitle eyebrow={upcoming.length ? upcoming.length + ' plan · ' + totalStops + ' durak' : 'Planla, gün gün gez'} title="Geziler"
          trailing={<GlassIconButton icon="add" label="Yeni gezi" prominent onPress={() => setPanel({ page: 'new' })} />} />

        <View style={styles.chips}><GlassChips items={tripFilters} value={filter} onChange={setFilter} /></View>

        {next ? <>
          <SectionTitle title="Sıradaki gezi" />
          <NextTripCard trip={next} width={contentWidth} onPress={() => showTrip(next.id)} />
        </> : null}

        {listed.length ? <>
          <SectionTitle title={filter === 'Geçmiş' ? 'Gittiğin geziler' : next ? 'Diğer planlar' : 'Planların'} subtitle={listed.length + ' gezi'} />
          <View style={styles.grid}>
            {listed.map((trip) => <TripCard key={trip.id} trip={trip} width={half} onPress={() => showTrip(trip.id)} />)}
          </View>
        </> : null}

        {!next && !listed.length ? (filter === 'Planlar'
          ? <View style={styles.emptyPlan}>
            <Image source={require('../../assets/experience/veyora-road-trip.webp')} style={styles.emptyArt} resizeMode="cover" accessible={false} />
            <EmptyGlass icon="airplane-outline" title="Henüz bir gezi planın yok" body="Bir şehir seç, tarihini belirle ve görmek istediğin yerleri günlerine ekle."
              action={<GlassButton title="Gezi oluştur" icon="add" onPress={() => setPanel({ page: 'new' })} style={styles.emptyButton} />} />
          </View>
          : <EmptyGlass icon="archive-outline" title="Henüz geçmiş gezi yok" body="Tarihi geçen gezilerini burada bulabilirsin." />) : null}

        <InsetGroup title="Yolculuk" footer="Bütçe, bavul listesi, döviz, sözlük, acil numaralar ve daha fazlası internetsiz çalışır.">
          <ListRow icon="briefcase" color="#C98A00" title="Yol araçları" subtitle="Bütçe, bavul, döviz ve 20 araç" onPress={() => { haptics.selection(); setToolsOpen(true); }} />
          <ListRow icon="map" color="#3E7CB1" title="Haritada rota planla" subtitle="Kaydettiğin yerlerden tek seferde rota" onPress={() => navigation.navigate('Harita')} last />
        </InsetGroup>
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

/* ───────────── Parçalar ───────────── */

function countdown(trip: Trip) {
  const date = parseISODate(trip.startDate);
  if (!date) return 'Tarih yok';
  const days = daysFromToday(date);
  if (days > 1) return days + ' gün kaldı';
  if (days === 1) return 'Yarın';
  if (days === 0) return 'Bugün başlıyor';
  return 'Yolda · ' + Math.min(trip.days.length, 1 - days) + '. gün';
}

function stopCount(trip: Trip) {
  return trip.days.reduce((sum, day) => sum + day.placeIds.length, 0);
}

/** Gezi kapağı: fotoğraf ya da gezi renginde zemin. */
function TripPhoto({ trip, style }: { trip: Trip; style?: object }) {
  const photo = photoForTrip(trip);
  const [failed, setFailed] = useState(false);
  return <View style={[styles.photo, style]}>
    <LinearGradient colors={[trip.color || colors.green, '#161A17']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    {photo && !failed ? <Image source={photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} accessible={false} /> : null}
    <LinearGradient pointerEvents="none" colors={['#00000000', '#00000000', '#00000059']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
  </View>;
}

/** Sıradaki gezi: geniş kapak, üstte geri sayım kapsülü, altta cam şerit (ad, yer · tarih, gün/durak). */
function NextTripCard({ trip, width, onPress }: { trip: Trip; width: number; onPress: () => void }) {
  const dates = formatTripDates(trip);
  return <SpringPressable accessibilityRole="button" accessibilityLabel={[trip.title, trip.destination, dates, countdown(trip)].join(', ')} scaleTo={0.97}
    onPress={() => { haptics.light(); onPress(); }} style={[styles.next, { width, height: Math.round(width * 1.05) }]}>
    <TripPhoto trip={trip} style={StyleSheet.absoluteFill} />
    <View style={styles.nextTop}>
      <Glass clear dark pointerEvents="none" style={styles.countdown}>
        <View style={styles.countdownHit}><Ionicons name="time-outline" size={14} color={colors.onDark} /><Text style={styles.countdownText}>{countdown(trip)}</Text></View>
      </Glass>
    </View>
    <Glass clear dark pointerEvents="none" style={styles.nextCaption}>
      <Text style={styles.nextMeta} numberOfLines={1}>{(trip.destination + ' · ' + dates).toLocaleUpperCase('tr-TR')}</Text>
      <Text style={styles.nextTitle} numberOfLines={2}>{trip.title}</Text>
      <View style={styles.nextStats}>
        <Stat icon="calendar-outline" text={trip.days.length + ' gün'} />
        <Stat icon="location-outline" text={stopCount(trip) + ' durak'} />
        {trip.packing.length ? <Stat icon="bag-check-outline" text={trip.packing.filter((item) => item.done).length + '/' + trip.packing.length + ' bavul'} /> : null}
      </View>
    </Glass>
  </SpringPressable>;
}

function Stat({ icon, text }: { icon: 'calendar-outline' | 'location-outline' | 'bag-check-outline'; text: string }) {
  return <View style={styles.stat}><Ionicons name={icon} size={14} color="#FFFFFFD9" /><Text style={styles.statText}>{text}</Text></View>;
}

/** İkili ızgara gezi kartı. */
function TripCard({ trip, width, onPress }: { trip: Trip; width: number; onPress: () => void }) {
  const dates = formatTripDates(trip);
  return <SpringPressable accessibilityRole="button" accessibilityLabel={[trip.title, trip.destination, dates].join(', ')} scaleTo={0.96}
    onPress={() => { haptics.light(); onPress(); }} style={[styles.card, { width, height: Math.round(width * 1.25) }]}>
    <TripPhoto trip={trip} style={StyleSheet.absoluteFill} />
    <Glass clear dark pointerEvents="none" style={styles.cardCaption}>
      <Text style={styles.cardMeta} numberOfLines={1}>{dates}</Text>
      <Text style={styles.cardTitle} numberOfLines={2}>{trip.title}</Text>
      <Text style={styles.cardSub} numberOfLines={1}>{trip.destination} · {stopCount(trip)} durak</Text>
    </Glass>
  </SpringPressable>;
}

/** Güne durak ekleme: cam arama alanı + gruplu liste (dokununca eklenir). */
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
    <Glass style={styles.searchGlass}>
      <View style={styles.searchRow}>
        <Ionicons name="search" size={19} color={colors.muted} />
        <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(16); }} accessibilityLabel="Durak ara"
          placeholder="Müze, seyir noktası veya yer" placeholderTextColor={colors.muted} style={styles.searchInput} />
        {query ? <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" hitSlop={8} onPress={() => setQuery('')}>
          <Ionicons name="close-circle" size={18} color={colors.muted} />
        </Pressable> : null}
      </View>
    </Glass>
    {added.length ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>✓ {added.join(', ')} eklendi</Text> : null}
    {shown.length ? <View style={styles.group}>
      {shown.map((place, index) => <PlaceListRow key={place.id} place={place} saved={savedIds.has(place.id)} last={index === shown.length - 1} onOpen={add} />)}
    </View> : <EmptyGlass icon="search-outline" title={query.trim() ? 'Eşleşen durak yok' : 'Yakında listelenecek durak yok'}
      body={query.trim() ? 'Yer veya şehir adıyla tekrar ara.' : 'Aramadan yer bulabilir ya da Keşfet’te bir yer kaydedebilirsin.'} />}
    {matching.length > limit ? <GlassButton secondary icon="chevron-down" title="Daha fazla yer" onPress={() => setLimit((value) => value + 16)} /> : null}
    <GlassButton icon="checkmark" title="Bitti" onPress={onDone} />
  </View>;
}

const styles = StyleSheet.create({
  chips: { marginTop: 12 },
  photo: { overflow: 'hidden' },
  next: { borderRadius: glass.card, overflow: 'hidden', justifyContent: 'space-between' },
  nextTop: { flexDirection: 'row', padding: 12 },
  countdown: { height: 32, borderRadius: 16 },
  countdownHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12 },
  countdownText: { fontSize: 13, fontWeight: '700', color: colors.onDark },
  nextCaption: { margin: 10, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  nextMeta: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: '#FFFFFFD9' },
  nextTitle: { fontSize: 28, lineHeight: 32, fontWeight: '800', letterSpacing: -0.8, color: colors.onDark },
  nextStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statText: { fontSize: 13, fontWeight: '600', color: '#FFFFFFE6' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { borderRadius: glass.tile, overflow: 'hidden', justifyContent: 'flex-end' },
  cardCaption: { margin: 7, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 9, gap: 1 },
  cardMeta: { fontSize: 11, fontWeight: '700', color: '#FFFFFFD9' },
  cardTitle: { fontSize: 16, lineHeight: 20, fontWeight: '800', color: colors.onDark, letterSpacing: -0.3 },
  cardSub: { fontSize: 12, fontWeight: '600', color: '#FFFFFFD9' },
  emptyPlan: { borderRadius: glass.card, backgroundColor: colors.surface, overflow: 'hidden', marginTop: 16 },
  emptyArt: { width: '100%', aspectRatio: 1.9 },
  emptyButton: { alignSelf: 'stretch', marginTop: 8 },
  picker: { gap: 12 },
  searchGlass: { height: 50, borderRadius: 25 },
  searchRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontSize: 17, color: colors.ink, minHeight: 46 },
  feedback: { fontSize: 14, fontWeight: '700', color: colors.green },
  group: { borderRadius: glass.group, backgroundColor: colors.surface, overflow: 'hidden' },
});
