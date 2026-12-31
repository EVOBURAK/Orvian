import { TravelAssistant } from '../components/TravelAssistant';
import { InboxAction } from '../components/social/InboxAction';
import { usePremium } from '../context/PremiumContext';
import { JourneyLink } from '../features/journey/JourneyLink';
import { Scout } from '../components/AnimatedArtwork';
import { useExternalLink } from '../components/ExternalLinkDialog';
import { windowLayout } from '../components/windowLayout';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { dual } from '../appearance/darkColors';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { FlatList, Image, Keyboard, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Alert } from '../services/appAlert';
import { Pressable } from '../components/Pressable';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { EnterRow, useReduceMotion } from '../components/motion';
import { houseAds as defaults, useCampaigns } from '../data/houseAds';
import type { HouseAd } from '../data/houseAds';
import { countSponsor } from '../services/sponsorStats';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TravelButton, TravelIconButton, TravelMaterial, TravelPanel, TravelScrollChrome, travel, type ScrollTracker } from '../components/TravelUI';
import { Sheet } from '../components/Sheet';
import { Scene } from '../components/Scene';
import { TripTabs } from '../components/trips/TripControls';
import { TripCover } from '../components/trips/TripCover';
import { TripRouteRecommendations } from '../components/trips/TripRouteRecommendations';
import { GuestPage } from '../components/account/GuestPage';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import type { NewTrip, Trip } from '../context/DiscoveryContext';
import type { CreatorChrome } from '../components/trips/TripCreator';
import { useUndo } from '../context/UndoContext';
import { isInTurkey } from '../data/turkeyBorder';
import { openInMapsApp } from '../services/externalMap';
import { useSharedTrips } from '../context/SharedTripsContext';
import { getPlaceCoordinates, getPlacesForRegion, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { findProvince } from '../data/provinces';
import type { IconName } from '../icons';
import { useSceneFocused } from '../navigation/sceneFocus';
import type { RootTabParamList } from '../navigation/types';
import { rootGlow } from '../components/screenGlow';
import { useTabScrollToTop } from '../navigation/useTabScrollToTop';
import { accountNeeded } from '../services/accountGate';
import { countPlus, newTripNeedsPlus, openPlus } from '../services/plusGate';
import { addDays, parseISODate, todayISO, toISODate } from '../services/dates';
import { haptics } from '../services/haptics';
import { searchAddresses } from '../services/geocoding';
import { distanceMeters } from '../services/mapGeometry';
import { indexPlaces, searchPlaces } from '../services/searchIndex';
import { sameStop, stopFromLocation } from '../services/stopSearch';
import { useAppForeground } from '../services/appForeground';

import { currentLanguage, t, tArea, tx, tType } from '../i18n';
import { railX } from '../i18n/direction';

import { JellyIcon } from '../components/JellyIcon';
import type { JellyName } from '../data/jelly';
const tripFilters = ['Planlar', 'Geçmiş'] as const;
type TripFilter = typeof tripFilters[number];
const tripFilterIcons: Record<TripFilter, IconName> = { Planlar: 'calendar-outline', Geçmiş: 'time-outline' };
type Panel = { page: 'new'; place?: Place } | { page: 'trip' | 'edit' | 'stops'; id: string };
const emptyPlaceIndex = new Map<string, Place>();
const ink = '#111127';
const muted = '#605974';
const accent = '#5F43D7';
const tripKey = (trip: Trip) => trip.id;

const tripsGlow = [dual('#D9F4E8', '#2F80662E'), dual('#E4F4D7', '#3E6B4A1A'), dual('#F5F4FC00', '#1B142900')] as const;
function tripFilter(start: Date | undefined, dayCount: number, today: string): TripFilter {
  return start && toISODate(addDays(start, Math.max(1, dayCount))) <= today ? 'Geçmiş' : 'Planlar';
}

function groupTrips(trips: readonly Trip[], today: string) {
  const upcoming: Array<{ trip: Trip; start: number }> = [];
  const past: Array<{ trip: Trip; start: number }> = [];
  for (const trip of trips) {
    const start = parseISODate(trip.startDate);
    const list = tripFilter(start, trip.days.length, today) === 'Geçmiş' ? past : upcoming;
    list.push({ trip, start: start?.getTime() ?? Number.POSITIVE_INFINITY });
  }
  return {
    upcoming: upcoming.sort((a, b) => a.start - b.start).map(({ trip }) => trip),
    past: past.sort((a, b) => b.start - a.start).map(({ trip }) => trip),
  };
}

const glow = rootGlow('trips');

/** Üye olmadan gezi açılmaz; önceden gezisi olan misafir onları görmeye devam eder. */
export function TripsScreen(props: BottomTabScreenProps<RootTabParamList, 'Geziler'>) {
  const { status } = useAuth();
  const { trips } = useDiscovery();
  if (status === 'guest' && !trips.length) return <GuestPage page="trips" />;
  return <Trips {...props} />;
}

function Trips({ navigation, route }: BottomTabScreenProps<RootTabParamList, 'Geziler'>) {
  const { trips, createTrip, deleteTrip, restoreTrip, updateTrip,
    userPlaces, catalogPlaces, savedPlaceIds, plannedPlaceIds, requestRoutePlan, registerPlaces } = useDiscovery();
  const { showUndo } = useUndo();
  const sharedTrips = useSharedTrips();
  // Bildirimden gelen ortak gezi telefonda henüz yoksa önce eşitlenir, sonra açılır.
  const [awaitingTrip, setAwaitingTrip] = useState<string>();
  const focused = useSceneFocused();
  const active = useAppForeground() && focused;
  const scroll = useRef<FlatList<Trip>>(null);
  const chromeTrack = useRef<ScrollTracker>(undefined);
  const afterSheetDismiss = useRef<(() => void) | undefined>(undefined);
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { split, canvas, rail } = windowLayout(width - left - right, fontScale);
  useTabScrollToTop(scroll);
  const [panel, setPanel] = useState<Panel>();
  const [filter, setFilter] = useState<TripFilter>('Planlar');
  const [showAll, setShowAll] = useState(false);
  const [currentDay, setCurrentDay] = useState(0);
  const [today, setToday] = useState(todayISO);
  const newTripPlace = panel?.page === 'new' ? panel.place : undefined;
  const open = panel && 'id' in panel ? trips.find((trip) => trip.id === panel.id) : undefined;
  const dayIndex = Math.min(currentDay, Math.max(0, (open?.days.length ?? 1) - 1));
  const needsPlaces = panel?.page === 'new' || Boolean(open && (panel?.page === 'trip' || panel?.page === 'stops'));
  const byId = useMemo(() => needsPlaces ? new Map([...seedPlaces, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])) : emptyPlaceIndex,
    [catalogPlaces, userPlaces, needsPlaces]);
  const { upcoming, past } = useMemo(() => groupTrips(trips, today), [trips, today]);
  const planning = filter === 'Planlar';
  const listed = useMemo(() => planning && !showAll ? upcoming.slice(0, 1) : planning ? upcoming : past, [planning, showAll, upcoming, past]);

  const showTrip = useCallback((id: string) => {
    setCurrentDay(0);
    setPanel({ page: 'trip', id });
  }, []);
  // Liste ilk dolduğunda (ve filtre değişince) kartlar sırayla yükselir.
  const listBorn = useRef(0);
  if (listed.length && !listBorn.current) listBorn.current = Date.now();
  // Listeden silme (15 Aralık 2026): onay sorulur, sonra "Geri al" çıkar.
  const removeRef = useRef<(trip: Trip) => void>(() => undefined);
  const confirmRemove = useCallback((trip: Trip) => {
    Alert.alert(t('Gezi silinsin mi?'), t('“{title}” ve günlük planı silinir. Hemen ardından geri alabilirsin.', { title: trip.title }), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Sil'), style: 'destructive', onPress: () => removeRef.current(trip) },
    ]);
  }, []);
  const renderTrip = useCallback(({ item, index }: { item: Trip; index: number }) => <EnterRow index={index} since={listBorn.current}>
    <TripCover trip={item} onPress={() => showTrip(item.id)} onDelete={() => confirmRemove(item)} />
  </EnterRow>, [showTrip, confirmRemove]);
  const contentStyle = useMemo(() => [styles.content, { paddingBottom: Math.max(bottom, 8) + 98 }], [bottom]);
  const chooseFilter = useCallback((next: TripFilter) => {
    listBorn.current = Date.now();
    setFilter(next);
    scroll.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const revealInList = useCallback((startDate: string, dayCount: number) => {
    const next = tripFilter(parseISODate(startDate), dayCount, todayISO());
    setFilter(next);
    if (next === 'Planlar') setShowAll(true);
  }, []);

  function closeThen(action?: () => void) {
    afterSheetDismiss.current = Platform.OS === 'ios' ? action : undefined;
    Keyboard.dismiss();
    setPanel(undefined);
    if (Platform.OS !== 'ios') action?.();
  }

  function openStop(place: Place) {
    const point = getPlaceCoordinates(place);
    if (point && !isInTurkey(point)) openInMapsApp(place.name, point);
    else closeThen(() => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() }));
  }

  function afterDismiss() {
    const action = afterSheetDismiss.current;
    afterSheetDismiss.current = undefined;
    action?.();
  }

  useEffect(() => {
    const id = route.params?.openTripId;
    const place = route.params?.newTripPlace;
    if (!focused || (!place && !id)) return;
    if (place) { if (!accountNeeded('trips') && !newTripNeedsPlus(trips)) setPanel({ page: 'new', place }); }
    else if (id) {
      const trip = trips.find((item) => item.id === id || item.shared?.id === id);
      if (trip) {
        revealInList(trip.startDate, trip.days.length);
        showTrip(trip.id);
      } else if (sharedTrips.available && /^st[a-f0-9]{20}$/.test(id)) {
        setAwaitingTrip(id);
        void sharedTrips.syncNow().finally(() => setAwaitingTrip((value) => value === id ? id + '#bitti' : value));
      } else Alert.alert(t('Gezi bulunamadı'));
    }
    navigation.setParams({ openTripId: undefined, newTripPlace: undefined });
  }, [focused, route.params?.openTripId, route.params?.newTripPlace, navigation, trips, revealInList, showTrip, sharedTrips]);
  useEffect(() => {
    if (!awaitingTrip) return;
    const id = awaitingTrip.replace('#bitti', '');
    const trip = trips.find((item) => item.shared?.id === id);
    if (trip) {
      setAwaitingTrip(undefined);
      revealInList(trip.startDate, trip.days.length);
      showTrip(trip.id);
    } else if (awaitingTrip.endsWith('#bitti')) {
      setAwaitingTrip(undefined);
      Alert.alert(t('Gezi bulunamadı'), t('Geziden çıkarılmış ya da gezi silinmiş olabilir.'));
    }
  }, [awaitingTrip, trips, revealInList, showTrip]);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    function refreshDate() {
      setToday(todayISO());
      const midnight = addDays(new Date(), 1);
      midnight.setHours(0, 0, 0, 250);
      timer = setTimeout(refreshDate, Math.max(0, midnight.getTime() - Date.now()));
    }
    refreshDate();
    return () => clearTimeout(timer);
  }, [active]);

  function create(input: NewTrip, days: Place[][]) {
    const stops = days.flat();
    if (stops.length) registerPlaces(stops);
    const id = createTrip(input);
    countPlus('newTrip');
    if (stops.length) updateTrip(id, (trip) => ({ ...trip, days: trip.days.map((day, index) => ({ ...day, placeIds: days[index]?.map((place) => place.id) ?? [] })) }));
    haptics.success();
    revealInList(input.startDate, input.dayCount);
    showTrip(id);
  }

  function edit(trip: Trip, input: NewTrip) {
    if (trip.days.slice(input.dayCount).some((day) => day.placeIds.length || day.note.trim())) {
      return t('Kaldırılacak günlerde durak veya not var. Önce onları taşı ya da kaldır.');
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
    revealInList(input.startDate, input.dayCount);
    setCurrentDay((value) => Math.min(value, input.dayCount - 1));
    setPanel({ page: 'trip', id: trip.id });
    haptics.success();
  }

  function remove(trip: Trip) {
    const stopIds = new Set(trip.days.flatMap(({ placeIds }) => placeIds));
    const stops = [...stopIds].flatMap((id) => { const place = byId.get(id); return place ? [place] : []; });
    closeThen();
    deleteTrip(trip.id);
    haptics.warning();
    const left = Boolean(trip.shared && trip.shared.role !== 'owner');
    showUndo(left ? t('“{title}” gezisinden ayrıldın', { title: trip.title }) : t('“{title}” silindi', { title: trip.title }), () => {
      registerPlaces(stops);
      restoreTrip(trip);
    });
  }

  removeRef.current = remove;

  function addToTrip(trip: Trip, place: Place) {
    registerPlaces([place]);
    updateTrip(trip.id, (current) => {
      if (current.days.some((day) => day.placeIds.includes(place.id))) return current;
      return { ...current, days: current.days.map((day, index) => index === dayIndex ? { ...day, placeIds: [...day.placeIds, place.id] } : day) };
    });
    haptics.selection();
  }

  const [creator, setCreator] = useState<CreatorChrome>({});
  const title = panel?.page === 'new' ? t(creator.title ?? 'Yeni gezi') : panel?.page === 'edit' ? t('Geziyi düzenle')
    : panel?.page === 'stops' ? t('{n}. güne durak ekle', { n: dayIndex + 1 }) : t('Gezi ayrıntısı');
  const TripCreator = panel?.page === 'new' ? (require('../components/trips/TripCreator') as typeof import('../components/trips/TripCreator')).TripCreator : undefined;
  const TripEditor = open && panel?.page === 'edit'
    ? (require('../components/trips/TripEditor') as typeof import('../components/trips/TripEditor')).TripEditor : undefined;
  const TripWorkspace = open && panel?.page === 'trip'
    ? (require('../components/trips/TripWorkspace') as typeof import('../components/trips/TripWorkspace')).TripWorkspace : undefined;

  // Araç sayfası ilk kullanımda yüklenir, sonra kapalı durur (kapanış hareketi ve iOS'ta kapanınca haritaya geçiş için).
  const [extra, setExtra] = useState<{ id: 'all' | 'meet' | 'reach'; open: boolean }>();
  const ToolsSheet = extra ? (require('../features/ToolsHub') as typeof import('../features/ToolsHub')).TravelToolsSheet : undefined;
  const [prep, setPrep] = useState(false);
  const { limited, busy: storeBusy } = usePremium();
  const TripPrep = prep && !limited ? (require('../components/trips/TripPrep') as typeof import('../components/trips/TripPrep')).TripPrep : undefined;
  const closeExtra = useCallback(() => setExtra((current) => current && { ...current, open: false }), []);
  const newTrip = useCallback(() => { if (!accountNeeded('trips') && !newTripNeedsPlus(trips)) setPanel({ page: 'new' }); }, [trips]);
  const openPrep = useCallback(() => {
    if (accountNeeded('trips') || storeBusy) return;
    if (limited) { openPlus('prep'); return; }
    if (!trips.length) { newTrip(); return; }
    setPrep(true);
  }, [limited, storeBusy, trips.length, newTrip]);
  const openRoute = useCallback((id?: string) => {
    requestRoutePlan(id);
    navigation.navigate('Harita');
  }, [navigation, requestRoutePlan]);
  const planRoute = useCallback(() => navigation.navigate('Harita', {
    dayPlan: {interest: 'Karışık', request: Date.now()},
  }), [navigation]);
  const tools = useMemo(() => [
    { icon: 'Bookmark', title: 'Kaydedilenler', tint: '#F1E7FF', onPress: () => navigation.navigate('Profil', { openArchive: true }) },
    { icon: 'Map', title: 'Çevrimdışı Harita', tint: '#E0EEFA', onPress: () => navigation.navigate('Harita', { openOffline: true }) },
    planning ? { icon: 'Layers', title: 'Tüm Araçlar', tint: '#FCEBD7', onPress: () => setExtra({ id: 'all', open: true }) }
      : { icon: 'Navigation', title: 'Rota Planla', tint: '#FCEBD7', onPress: planRoute },
    { icon: 'Users', title: 'Ortada Buluşalım', tint: '#E1F4EA', onPress: () => { if (!accountNeeded('tools')) setExtra({ id: 'meet', open: true }); } },
    { icon: 'Clock', title: 'Kaç Saatlik Yol?', tint: '#FBE6EE', onPress: () => { if (!accountNeeded('tools')) setExtra({ id: 'reach', open: true }); } },
    { icon: 'Briefcase', title: 'Gezi hazırlığı', tint: '#FFF0D1', onPress: openPrep },
  ] satisfies { icon: JellyName; title: string; tint: string; onPress: () => void }[], [navigation, planRoute, planning, openPrep]);

  const listHeader = useMemo(() => <View style={styles.listHeader}>
    {!split && <TravelAssistant />}
    {!split && planning ? <TripPlannerStrip onStart={planRoute} /> : null}
    {!split ? <QuickTools tools={tools} /> : null}
    <JourneyLink start="trips" />
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, styles.sectionTitleFlexible]}>{t(planning ? 'Yaklaşan Geziler' : 'Geçmiş Geziler')}</Text>
      {planning && upcoming.length > 1 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: showAll }}
        accessibilityLabel={t(showAll ? 'Yaklaşan gezileri daralt' : 'Tüm yaklaşan gezileri gör')}
        onPress={() => setShowAll((value) => !value)} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
        <Text style={styles.seeAllText}>{t(showAll ? 'Daha az' : 'Tümünü gör')}</Text>
        <Ionicons name={showAll ? 'chevron-up' : 'chevron-forward'} size={16} color={accent} />
      </Pressable> : null}
    </View>
  </View>, [planning, planRoute, showAll, tools, upcoming.length, split]);
  const empty = useMemo(() => <View style={styles.empty}>
    <Scene small of={planning ? 'karavan' : 'foto'} />
    <View style={styles.flex}>
      <Text style={styles.emptyLabel}>{t(planning ? 'Henüz yaklaşan gezi yok' : 'Henüz geçmiş gezi yok')}</Text>
      {planning ? <Text style={styles.meta}>{t('Yeni Gezi ile ilk planını oluşturabilirsin.')}</Text> : null}
    </View>
  </View>, [planning]);
  const footer = useMemo(() => planning ? <View style={styles.recommendations}>
    <TripRouteRecommendations onOpen={openRoute} />
  </View> : undefined, [openRoute, planning]);

  return (
    <>
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, glow]}>
        {glow ? null : <>
          <LinearGradient pointerEvents="none" colors={['#F0EAFF', '#F5F4FC', '#F5F4FC']} locations={[0, 0.52, 1]}
            style={StyleSheet.absoluteFill} />
          <View pointerEvents="none" style={styles.corner}>
            <LinearGradient colors={tripsGlow} style={StyleSheet.absoluteFill}
              start={{ x: 0.04, y: 0.02 }} end={{ x: 1, y: 0.93 }} />
          </View>
        </>}
        {focused ? <StatusBar style="dark" /> : null}
        {split ? <View style={[styles.top, { maxWidth: canvas }]}>
          <TripsHeader onNew={newTrip} />
          <TripTabs values={tripFilters} value={filter} onChange={chooseFilter} icons={tripFilterIcons} />
        </View> : null}
        <View style={{ flex: 1, width: canvas, alignSelf: 'center', flexDirection: 'row' }}>
        {split ? <ScrollView style={{ width: rail, flexGrow: 0 }} showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.listHeader, { paddingLeft: 18, paddingTop: 18, paddingBottom: bottom + 105 }]}>
          <TravelAssistant />
          {planning ? <TripPlannerStrip onStart={planRoute} /> : null}
          <QuickTools tools={tools} />
        </ScrollView> : null}
        <FlatList style={{ flex: 1 }} ref={scroll} data={listed} keyExtractor={tripKey} renderItem={renderTrip}
          // Telefonda büyük başlık listeyle kayar (iOS 26); geçilince üstte cam şerit belirir.
          ListHeaderComponent={split ? listHeader : <>
            <View style={styles.topInList}>
              <TripsHeader onNew={newTrip} />
              <TripTabs values={tripFilters} value={filter} onChange={chooseFilter} icons={tripFilterIcons} />
            </View>
            {listHeader}
          </>}
          onScroll={(event) => chromeTrack.current?.(event)} scrollEventThrottle={32} ListEmptyComponent={empty} ListFooterComponent={footer} ItemSeparatorComponent={TripSeparator}
          contentContainerStyle={contentStyle} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          initialNumToRender={3} maxToRenderPerBatch={4} windowSize={5} />
        </View>
        <TravelScrollChrome trackRef={chromeTrack} title={split ? undefined : t('Geziler')} threshold={52} topColor="#F0EAFF" maxWidth={canvas - 36}
          action={<TravelIconButton icon="add" label={t('Yeni Gezi')} onPress={newTrip} />} />
      </SafeAreaView>

      <Sheet appearance="minimal" title={title} visible={panel?.page === 'new' || Boolean(open)} onClose={() => closeThen()} onDismiss={afterDismiss} avoidKeyboard
        page={panel?.page === 'new' ? creator.page ?? 'where' : undefined} footer={panel?.page === 'new' ? creator.footer : undefined}
        onBack={panel?.page === 'new' ? creator.onBack : open && (panel?.page === 'edit' || panel?.page === 'stops') ? () => {
          Keyboard.dismiss();
          setPanel({ page: 'trip', id: open.id });
        } : undefined}>
        {TripCreator ? <TripCreator region={newTripPlace?.region} regionPoint={newTripPlace ? getPlaceCoordinates(newTripPlace) : undefined}
          firstStop={newTripPlace} places={byId} onChrome={setCreator} onSave={create} /> : null}
        {open && TripWorkspace ? <TripWorkspace trip={open} all={byId} dayIndex={dayIndex} onDay={setCurrentDay}
          onEdit={() => setPanel({ page: 'edit', id: open.id })} onAddPlace={() => setPanel({ page: 'stops', id: open.id })}
          onDelete={() => remove(open)}
          onRoute={() => closeThen(() => navigation.navigate('Harita'))}
          onPlace={openStop}
          onExploreCity={(plate, stays) => closeThen(() => navigation.navigate('Harita', { focusCity: { plate, tripId: open.id, stays, request: Date.now() } }))} /> : null}
        {open && panel?.page === 'edit' && TripEditor ? <TripEditor initial={open} onSave={(value) => edit(open, value)} /> : null}
        {open && panel?.page === 'stops' ? <StopPicker trip={open} all={byId} saved={savedPlaceIds} planned={plannedPlaceIds}
          onSelect={(place) => addToTrip(open, place)} onDone={() => setPanel({ page: 'trip', id: open.id })} /> : null}
      </Sheet>
      {ToolsSheet && extra ? <ToolsSheet key={extra.id} start={extra.id === 'all' ? undefined : extra.id} visible={extra.open} onClose={closeExtra}
        onOpenPlace={(place) => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() })}
        onDirections={(target) => navigation.navigate('Harita', { directionsTo: target })} /> : null}
      {TripPrep ? <TripPrep onClose={() => setPrep(false)} /> : null}
    </>
  );
}

function TripsHeader({ onNew }: { onNew: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const wrap = width < 365 || fontScale > 1.2;
  return <View style={[styles.pageHeader, wrap && { flexWrap: 'wrap' }]}>
    <View style={[styles.headerCopy, wrap && {flexBasis: '100%'}]}>
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={styles.title}>{t('Geziler')}</Text>
      <Text style={styles.headerLead}>{t('Seyahat planların ve geçmiş gezilerin')}</Text>
    </View>
    <InboxAction />
    <View style={styles.headerButton}>
      <TripPrimaryAction title={t('Yeni Gezi')} icon="add" onPress={onNew} />
    </View>
  </View>;
}

/**
 * "Rotanı hazırla" şeridi (11 Aralık 2026): planlama kartı ile aynı boy ve stilde reklam kartı (data/houseAds.ts)
 * kendiliğinden sırayla kayar; parmakla da kaydırılır. Hareketi azalt açıkken kendiliğinden kaymaz.
 */
function TripPlannerStrip({ onStart }: { onStart: () => void }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [dragging, setDragging] = useState(false);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const reduceMotion = useReduceMotion();
  const focused = useSceneFocused();
  const {region}=useDiscovery();
  const { active: adFree } = usePremium();
  const campaigns = useCampaigns(!adFree && focused, region, 'trips');
  const houseAds = useMemo(() => adFree ? [] : campaigns ?? defaults, [adFree, campaigns]);
  const count = 1 + houseAds.length;
  useEffect(() => {
    if (!focused || reduceMotion || dragging || !width || count < 2) return undefined;
    const timer = setTimeout(() => {
      const next = (page + 1) % count;
      pager.current?.scrollTo({ x: railX(next * width, count * width, width), animated: next !== 0 });
      setPage(next);
    }, 6_400);
    return () => clearTimeout(timer);
  }, [count, dragging, focused, page, reduceMotion, width]);
  function settle(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setDragging(false);
    if (width) setPage(Math.max(0, Math.min(count - 1, Math.round(railX(event.nativeEvent.contentOffset.x, count * width, width) / width))));
  }
  return <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.strip}>
    {width ? <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false}
      onScrollBeginDrag={() => setDragging(true)} onScrollEndDrag={settle} onMomentumScrollEnd={settle}
      contentContainerStyle={styles.stripRow}>
      <View style={{ width }}><TripPlannerCard onStart={onStart} active={focused && !dragging && page === 0} /></View>
      {houseAds.map((ad) => <View key={ad.id} style={{ width }}><TripAdCard ad={ad} /></View>)}
    </ScrollView> : <TripPlannerCard onStart={onStart} />}
    {count > 1 ? <View style={styles.stripDots} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, index) => <View key={index} style={[styles.stripDot, index === page && styles.stripDotActive]} />)}
    </View> : null}
  </View>;
}

function TripAdCard({ ad }: { ad: HouseAd }) {
  const requestLink=useExternalLink();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale > 1.2;
  return <View style={[styles.planner, styles.stripCard]}>
    <LinearGradient pointerEvents="none" colors={['#FFFFFF', '#FFF1E2', '#F3E6FA']} locations={[0, 0.51, 1]}
      start={{ x: 0.06, y: 0.05 }} end={{ x: 1, y: 0.92 }} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[styles.adArtwork, largeText && styles.fadedArt]}>
      <Image source={ad.source} resizeMode="cover" accessible={false} style={styles.plannerArt} fadeDuration={0} />
      <LinearGradient colors={['#FFF1E2', '#FFF1E200']} start={{ x: 0, y: 0.5 }} end={{ x: 0.45, y: 0.5 }} style={StyleSheet.absoluteFill} />
    </View>
    <View style={[styles.plannerCopy, styles.adCopy, largeText && styles.fullCopy]}>
      <View style={styles.adBadge}><Ionicons name="megaphone-outline" size={11} color={muted} /><Text style={styles.adBadgeText}>{t('Reklam')}</Text></View>
      <Text accessibilityRole="header" style={styles.plannerTitle} numberOfLines={3}>{tx(ad.title)}</Text>
      <Text style={styles.plannerLead} numberOfLines={3}>{tx(ad.subtitle)}</Text>
      <TripPrimaryAction title={ad.action} icon="arrow-forward-outline" trailing onPress={() => { countSponsor(ad.id, 'web'); requestLink(ad.url); }} />
    </View>
  </View>;
}

function TripPlannerCard({ onStart, active=false }: { onStart: () => void; active?:boolean }) {
  const { fontScale, width } = useWindowDimensions();
  const largeText = fontScale > 1.2;
  return <View style={[styles.planner, styles.stripCard]}>
    <LinearGradient pointerEvents="none" colors={['#FFFFFF', '#F0E7FF', '#E4E5F9']} locations={[0, 0.51, 1]}
      start={{ x: 0.06, y: 0.05 }} end={{ x: 1, y: 0.92 }} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={[styles.plannerArtwork, largeText && styles.fadedArt]}>
      <LinearGradient colors={['#FFF0CB', '#FBE0F2', '#EDE1FD00']} locations={[0, 0.48, 1]}
        start={{ x: 0.3, y: 0.05 }} end={{ x: 0.95, y: 0.92 }} style={styles.plannerArtGlow} />
      <Scout scene="luggage" size={Math.min(162, width*.435)} active={active}/>
    </View>
    <View style={[styles.plannerCopy, largeText && styles.fullCopy]}>
      <Text accessibilityRole="header" style={styles.plannerTitle}>{t('Rotanı hazırla').replace(' ', largeText ? ' ' : '\n')}</Text>
      <Text style={styles.plannerLead}>{t('Başlangıcı, varışı ve duraklarını seç.')}</Text>
      <TripPrimaryAction title={t('Rota Planla')} icon="arrow-forward-outline" trailing onPress={onStart} />
    </View>
  </View>;
}

function TripPrimaryAction({ icon, title, onPress, trailing }: { icon: IconName; title: string; onPress: () => void; trailing?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.primaryAction, pressed && styles.pressed]}>
    <LinearGradient pointerEvents="none" colors={['#8061ED', '#5F40D8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    {trailing ? null : <Ionicons name={icon} size={19} color={travel.inverse} />}
    <Text style={styles.primaryText}>{tx(title)}</Text>
    {trailing ? <Ionicons name={icon} size={17} color={travel.inverse} /> : null}
  </Pressable>;
}

function QuickTools({ tools }: { tools: { icon: JellyName; title: string; tint: string; onPress: () => void }[] }) {
  const { width, fontScale } = useWindowDimensions();
  const wideLabels = width < 340 || fontScale > 1.3;
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Hızlı araçlar')}</Text>
    <View style={styles.quickTools}>{tools.map(({ icon, title, tint, onPress }) => (
      <Pressable key={title} accessibilityRole="button" accessibilityLabel={tx(title)} onPress={() => { haptics.selection(); onPress(); }}
        style={({ pressed }) => [styles.tool, wideLabels && styles.wideTool, pressed && styles.pressed]}>
        <LinearGradient pointerEvents="none" colors={['#FFFFFF', tint]} start={{ x: 0.04, y: 0.05 }} end={{ x: 0.96, y: 0.97 }}
          style={StyleSheet.absoluteFill} />
        <View style={styles.toolIcon}><JellyIcon name={icon} size={32} /></View>
        <Text style={styles.toolLabel}>{tx(title)}</Text>
      </Pressable>
    ))}</View>
  </View>;
}

function TripSeparator() { return <View style={styles.separator} />; }

function canPickTripStop(place: Place) {
  return place.category !== 'Konaklama' && place.category !== 'Lezzet' && !place.id.startsWith('g-');
}

function StopPicker({ trip, all, saved, planned, onSelect, onDone }: {
  trip: Trip; all: Map<string, Place>; saved: string[]; planned: string[]; onSelect: (place: Place) => void; onDone: () => void;
}) {
  const [query, setQuery] = useState('');
  const [added, setAdded] = useState<string[]>([]);
  const [limit, setLimit] = useState(16);
  const picked = useRef(new Set<string>());
  const searchText = query.trim();
  const center = trip.destinationPoint ?? findProvince(trip.destination)?.point;
  const offline = useMemo(() => {
    if (!center) return [];
    const { offlinePlacesIn } = require('../data/turkeyPlaces') as typeof import('../data/turkeyPlaces');
    return offlinePlacesIn({ ...center, latitudeDelta: 0.9, longitudeDelta: 1.15 }, trip.destination);
  }, [center, trip.destination]);
  const dynamic = useMemo(() => {
    const places = new Map(offline.map((place) => [place.id, place]));
    for (const [id, place] of all) places.set(id, place);
    return indexPlaces([...places.values()].filter(canPickTripStop));
  }, [all, offline]);
  const used = useMemo(() => new Set(trip.days.flatMap((day) => day.placeIds)), [trip.days]);
  const savedIds = useMemo(() => new Set(saved), [saved]);
  const suggestions = useMemo(() => {
    const pinned = [...saved, ...planned].flatMap((id) => { const place = all.get(id); return place ? [place] : []; });
    // Kayıtlı yer gezinin çevresindeyse başta, uzaktaysa (Atina gezisinde İzmir'deki kayıt) sonda durur.
    const close = (place: Place) => {
      const point = center && getPlaceCoordinates(place);
      return !point || distanceMeters(center, point) < 200_000;
    };
    const nearby = trip.destination.trim() ? getPlacesForRegion(trip.destination, [], center) : [];
    const inDestination = [...all.values()].filter((place) => place.region === trip.destination);
    const available = new Map<string, Place>();
    for (const place of [...pinned.filter(close), ...nearby, ...inDestination, ...offline, ...pinned]) {
      if (canPickTripStop(place) && !available.has(place.id)) available.set(place.id, place);
    }
    return [...available.values()];
  }, [all, center, offline, planned, saved, trip.destination]);
  const matching = useMemo(() => {
    if (searchText.length === 1) return [];
    const found = searchText ? searchPlaces(searchText, dynamic, trip.destination, limit + used.size + 1, center) : suggestions;
    return found.filter((place) => canPickTripStop(place) && !used.has(place.id));
  }, [center, dynamic, limit, searchText, suggestions, trip.destination, used]);

  // Uygulamanın bilmediği yerler (lokanta, otel, sokak; yurt dışı gezisinde her yer) adres aramasından gelir.
  const abroad = Boolean(center && !isInTurkey(center));
  const [live, setLive] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    setLive([]);
    setSearching(searchText.length >= 3);
    if (searchText.length < 3) return;
    const controller = new AbortController();
    const language = currentLanguage();
    const timer = setTimeout(() => {
      searchAddresses(searchText, center, controller.signal, abroad ? language === 'de' || language === 'fr' ? language : 'en' : undefined)
        .then((results) => { if (!controller.signal.aborted) setLive(results.map(stopFromLocation)); })
        .catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abroad, center?.latitude, center?.longitude, searchText]);
  const others = useMemo(() => {
    const fresh = live.filter((place) => !used.has(place.id) && !matching.some((known) => sameStop(known, place)));
    // Önce gezilen yerin çevresi; aynı adlı uzak yerler (Atina gezisinde Almanya'daki "Akropolis") sona kalır.
    const range = (place: Place) => {
      const point = center && getPlaceCoordinates(place);
      const meters = point ? distanceMeters(center, point) : 0;
      return meters < 30_000 ? 0 : meters < 200_000 ? 1 : 2;
    };
    return fresh.map((place) => ({ place, far: range(place) })).sort((a, b) => a.far - b.far).slice(0, 8).map((item) => item.place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.latitude, center?.longitude, live, matching, used]);

  function add(place: Place) {
    if (picked.current.has(place.id)) return;
    picked.current.add(place.id);
    onSelect(place);
    setAdded((list) => [place.name, ...list].slice(0, 3));
  }

  const row = (place: Place, last: boolean) => <Pressable key={place.id} accessibilityRole="button"
    accessibilityLabel={t('{name} durağını ekle', { name: place.name })} onPress={() => add(place)}
    style={({ pressed }) => [styles.listItem, !last && styles.divided, pressed && styles.pressed]}>
    <View style={styles.flex}>
      <Text style={styles.listTitle}>{tx(place.name)}</Text>
      <Text style={styles.meta}>{[tType(place.typeLabel ?? place.category), tArea(place.district), savedIds.has(place.id) ? t('Kayıtlı') : undefined].filter(Boolean).join(' · ')}</Text>
    </View>
    <Ionicons name="add" size={22} color={travel.ink} />
  </Pressable>;

  const shown = matching.slice(0, limit);
  return <View style={styles.picker}>
    <View style={styles.pickerTop}>
      <View style={styles.searchRow}>
        <TravelMaterial />
        <Ionicons name="search-outline" size={20} color={travel.ink} />
        <TextInput value={query} onChangeText={(text) => { setQuery(text); setLimit(16); }} accessibilityLabel={t('Durak ara')}
          placeholder={t('Durak ara')} placeholderTextColor={travel.muted} style={styles.searchInput} />
        {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')}
          style={styles.clear} onPress={() => { setQuery(''); setLimit(16); }}>
          <Ionicons name="close" size={18} color={travel.ink} />
        </Pressable> : null}
      </View>
      <TravelButton title={t('Bitti')} onPress={() => { Keyboard.dismiss(); onDone(); }} />
    </View>
    {added.length ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{t('{name} eklendi', { name: added.join(', ') })}</Text> : null}
    {shown.length ? <TravelPanel style={styles.list}>{shown.map((place, index) => row(place, index === shown.length - 1))}</TravelPanel>
      : others.length ? null : <Text accessibilityLiveRegion="polite" style={styles.emptyTitle}>{searchText.length === 1 ? t('Aramak için en az iki karakter yaz')
        : searching ? t('Aranıyor…') : searchText ? t('Eşleşen durak yok') : t('Yakında listelenecek durak yok')}</Text>}
    {matching.length > limit ? <TravelButton secondary icon="chevron-down" title={t('Daha fazla yer')} onPress={() => setLimit((value) => value + 16)} /> : null}
    {others.length ? <>
      <Text accessibilityRole="header" style={styles.emptyTitle}>{t('Adresler ve işletmeler')}</Text>
      <TravelPanel style={styles.list}>{others.map((place, index) => row(place, index === others.length - 1))}</TravelPanel>
      <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }} style={styles.meta}>{t('Adresler: Photon · © OpenStreetMap katkıcıları')}</Text>
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F4FC' },
  corner: { position: 'absolute', top: -60, right: -45, width: 237, height: 167, borderRadius: 85, overflow: 'hidden' },
  top: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 3, gap: 9 },
  // Liste içindeki başlık: listenin kendi kenar boşluğu yeterli.
  topInList: { gap: 9, marginTop: -9, marginBottom: 14 },
  content: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 12 },
  pageHeader: { minHeight: 65, flexDirection: 'row', alignItems: 'center', gap: 9 },
  headerCopy: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 38, lineHeight: 42, letterSpacing: -1.6, color: ink, fontWeight: '900', includeFontPadding: false },
  headerLead: { color: muted, fontSize: 13.5, lineHeight: 18, fontWeight: '500', includeFontPadding: false },
  headerButton: { alignSelf: 'center', maxWidth: '49%', borderRadius: 26, padding: 3, backgroundColor: '#FFFFFFB6', boxShadow: '0px 4px 14px #3A28641C' },
  fullCopy: { width: '100%' },
  fadedArt: { opacity: 0.23 },
  listHeader: { gap: 14 },
  planner: { minHeight: 162, paddingVertical: 15, paddingHorizontal: 16, borderRadius: 27, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFF', overflow: 'hidden', justifyContent: 'center', backgroundColor: '#F0E8FF' },
  plannerArtwork: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '50%', alignItems: 'center', justifyContent: 'center' },
  adArtwork: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '42%' },
  adCopy: { width: '56%' },
  adBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 999, backgroundColor: '#FFFFFFC8' },
  adBadgeText: { color: muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  strip: { gap: 8 },
  stripRow: { alignItems: 'stretch' },
  stripCard: { flexGrow: 1 },
  stripDots: { flexDirection: 'row', justifyContent: 'center', gap: 5 },
  stripDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#CFC3E8' },
  stripDotActive: { width: 18, backgroundColor: '#6646E1' },
  plannerArtGlow: { position: 'absolute', width: '88%', aspectRatio: 0.95, borderRadius: 85, borderCurve: 'continuous' },
  plannerArt: { width: '100%', height: '100%' },
  plannerCopy: { width: '61%', gap: 6 },
  plannerTitle: { color: ink, fontSize: 25, lineHeight: 26, fontWeight: '900', letterSpacing: -0.78 },
  plannerLead: { color: muted, fontSize: 13, lineHeight: 17 },
  primaryAction: { minHeight: 44, paddingHorizontal: 13, paddingVertical: 7, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center',
    flexDirection: 'row', gap: 5, borderRadius: 24, borderCurve: 'continuous', backgroundColor: '#6646E1', overflow: 'hidden' },
  primaryText: { color: travel.inverse, fontSize: 13, lineHeight: 17, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  section: { gap: 8 },
  separator: { height: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  sectionTitle: { fontSize: 19, lineHeight: 24, fontWeight: '900', letterSpacing: -0.55, color: ink },
  sectionTitleFlexible: { flex: 1 },
  seeAll: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 2 },
  seeAllText: { color: accent, fontSize: 12.5, fontWeight: '700' },
  quickTools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tool: { flexGrow: 1, flexBasis: '30%', minHeight: 75, minWidth: '30%', alignItems: 'center', justifyContent: 'center', gap: 5, overflow: 'hidden',
    paddingVertical: 7, paddingHorizontal: 4, borderRadius: 20, borderCurve: 'continuous', backgroundColor: '#FAF5FE',
    borderWidth: 1, borderColor: '#FFFFFF' },
  toolIcon: { width: 35, height: 35, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  wideTool: { flexBasis: '46%' },
  toolLabel: { color: ink, fontSize: 11.5, lineHeight: 14, fontWeight: '800', textAlign: 'center' },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 66, borderRadius: 27,
    paddingVertical: 8, paddingStart: 8, paddingEnd: 14, backgroundColor: '#FFFFFFC9', borderWidth: 1, borderColor: '#FFFFFF' },
  emptyLabel: { color: ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  emptyTitle: { color: travel.ink, fontSize: 19, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  meta: { flexShrink: 1, color: travel.muted, fontSize: 13, lineHeight: 19 },
  recommendations: { marginTop: 16 },
  list: { borderRadius: 25, paddingHorizontal: 13, paddingVertical: 3 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 62, paddingVertical: 9 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  listTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  pressed: { opacity: 0.68 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  picker: { gap: 12 },
  pickerTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', minHeight: 52,
    paddingLeft: 15, paddingRight: 4, gap: 9, borderRadius: 24 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, color: travel.ink, fontSize: 16 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  feedback: { color: travel.ink, fontSize: 14, lineHeight: 20, fontWeight: '600' },
});
