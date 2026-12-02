import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { AppState, Image, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import { DiscoverNotifications } from '../components/DiscoverNotifications';
import { LocationProbe } from '../components/LocationProbe';
import { placeImage } from '../components/PlaceInsights';
import { useVisitCelebration } from '../components/PassportStamp';
import { DiscoverNearby } from '../components/place/DiscoverNearby';
import { PlaceDetailSheet } from '../components/place/PlaceDetailSheet';
import { TravelButton, TravelMaterial, TravelPanel, TravelScreen, travel } from '../components/TravelUI';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { routeExamples } from '../data/routes';
import type { RouteExample } from '../data/routes';
import { getPlaceCoordinates, getPlacesForRegion } from '../data/places';
import type { Place } from '../data/places';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { NEAR_ME, getLastLocation, isFresh, nearestProvince, reversePlaceName, setNearMeMode, useCurrentLocation, useNearMeMode } from '../services/currentLocation';
import type { GeoPoint } from '../services/geocoding';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { findNearbyPlaces } from '../services/nearbyPlaces';
import { areaKey, loadCachedPlaces, saveCachedPlaces } from '../services/placeCache';
import { formatDistance } from '../services/routing';
import { getCachedWeather, getWeatherReport } from '../services/weather';
import type { WeatherReport } from '../services/weather';

type Intent = 'forYou' | 'popular' | 'hidden' | 'museums' | 'views' | 'history' | 'nature' | 'saved';

/** Taramanın kısmi sonuçları ekrana en çok bu aralıkla yansır. */
const PARTIAL_MS = 1_000;
const PAGE = 6;
const NO_PLACES: Place[] = [];

type Ranked = { place: Place; distance: number };

const isMuseum = (place: Place) => place.typeLabel === 'Müze' || /müze/i.test(place.name);
const isOutdoor = (place: Place) => place.category === 'Manzara' || place.category === 'Doğa' || place.category === 'Yürüyüş';

function matchesIntent(place: Place, intent: Intent, saved: Set<string>) {
  switch (intent) {
    case 'hidden': return Boolean(place.lesserKnown);
    case 'museums': return isMuseum(place);
    case 'views': return place.category === 'Manzara';
    case 'history': return place.category === 'Tarih' || place.category === 'Mimari miras';
    case 'nature': return place.category === 'Doğa' || place.category === 'Yürüyüş';
    case 'saved': return saved.has(place.id);
    default: return true;
  }
}

function placeRecognition(place: Place) {
  const details = place.details;
  const articles = Math.max(0, details?.sitelinks ?? 0);
  const catalogPriority = Number.parseInt(details?.popularity ?? '', 10) || 0;
  return (details?.unesco ? 50 : 0) + Math.min(50, articles) + (details?.heritageRef ? 10 : 0) + catalogPriority;
}

export function DiscoverScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const focused = useIsFocused();
  const { width, fontScale } = useWindowDimensions();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const placesHeading = useRef<ComponentRef<typeof View>>(null);
  useScrollToTop(scrollRef);
  const {
    region, regionPoint, setRegion, userPlaces, catalogPlaces, registerPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, toggleVisited,
    plannedPlaceIds, togglePlanned, requestRoutePlan, addRecentSearch, coordsVersion, profileName, profilePhotoUri, savedRouteIds, toggleSavedRoute,
  } = useDiscovery();
  const celebrateVisit = useVisitCelebration();
  const savedSet = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const visitedSet = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);

  /* ── Konum: "Yakınında" modu ── */
  const broad = region === 'Türkiye' || region === 'Tüm dünya';
  const nearMe = useNearMeMode() && !broad;
  const { location, status: locationStatus } = useCurrentLocation(!focused);
  const [probing, setProbing] = useState(false);
  const wantsNearMe = useRef(false);
  const pointKey = regionPoint.latitude.toFixed(2) + ',' + regionPoint.longitude.toFixed(2);
  const [placeName, setPlaceName] = useState<{ key: string; short: string; full: string }>();

  const applyLocation = useCallback((point: GeoPoint) => {
    const rounded = { latitude: Number(point.latitude.toFixed(4)), longitude: Number(point.longitude.toFixed(4)) };
    setNearMeMode(true);
    setRegion(nearestProvince(rounded)?.name ?? 'Yakınında', rounded);
  }, [setRegion]);
  const locateMe = useCallback(() => {
    haptics.selection();
    wantsNearMe.current = true;
    const fix = getLastLocation();
    if (isFresh(fix)) { wantsNearMe.current = false; applyLocation(fix); } else setProbing(true);
  }, [applyLocation]);
  useEffect(() => {
    if (region === NEAR_ME) { setNearMeMode(true); setRegion(nearestProvince(regionPoint)?.name ?? 'Yakınında', regionPoint); }
    AsyncStorage.getItem('roamly.nearme.asked.v1').then((asked) => {
      if (asked) return;
      void AsyncStorage.setItem('roamly.nearme.asked.v1', '1');
      locateMe();
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (nearMe && focused && !isFresh(getLastLocation())) setProbing(true); }, [nearMe, focused]);
  useEffect(() => {
    if (!location || !focused) return;
    if (wantsNearMe.current) { wantsNearMe.current = false; applyLocation(location); return; }
    if (nearMe && distanceMeters(location, regionPoint) > 3_000) applyLocation(location);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, nearMe, focused]);
  useEffect(() => {
    if (!nearMe) return undefined;
    const controller = new AbortController();
    reversePlaceName(regionPoint, controller.signal).then((value) => { if (value && !controller.signal.aborted) setPlaceName({ key: pointKey, ...value }); }).catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearMe, pointKey]);
  const here = placeName?.key === pointKey ? placeName : undefined;
  const locationLabel = nearMe ? here?.full ?? region : region;
  const cityLabel = nearMe ? here?.short ?? region : region;

  /* ── Hava ── */
  const [weather, setWeather] = useState<{ key: string; report?: WeatherReport; loading: boolean; stale: boolean }>();
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [weatherRetry, setWeatherRetry] = useState(0);
  const forceWeather = useRef(false);
  useEffect(() => {
    if (broad || !focused) return undefined;
    const controller = new AbortController();
    const cached = getCachedWeather(regionPoint);
    const force = forceWeather.current;
    forceWeather.current = false;
    setWeather({ key: pointKey, report: cached, loading: true, stale: false });
    getWeatherReport(regionPoint, controller.signal, force)
      .then((report) => { if (!controller.signal.aborted) setWeather({ key: pointKey, report, loading: false, stale: false }); })
      .catch(() => { if (!controller.signal.aborted) setWeather({ key: pointKey, report: cached, loading: false, stale: Boolean(cached) }); });
    return () => controller.abort();
  }, [broad, focused, pointKey, regionPoint, weatherRetry]);
  const report = weather?.key === pointKey ? weather.report : undefined;
  const sky = report?.current;
  const indoorDay = sky?.kind === 'rainy' || sky?.kind === 'stormy' || sky?.kind === 'snowy';
  const brightDay = sky?.kind === 'sunny' && sky.isDay;

  /* ── Yerler: önbellek + akışlı tarama (kısmi sonuçlar saniyede en çok bir kez) ── */
  const [nearby, setNearby] = useState<{ key: string; places: Place[] }>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [pulled, setPulled] = useState(false);
  const scanKey = region + ':' + pointKey;
  useEffect(() => {
    if (broad) { setStatus('ready'); return undefined; }
    const controller = new AbortController();
    const span = 0.36;
    const cacheKey = areaKey(region, regionPoint, span);
    let shown = false;
    let latest: Place[] | undefined;
    let pending: Place[] | undefined;
    let lastShown = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (places: Place[]) => { lastShown = Date.now(); pending = undefined; setNearby({ key: scanKey, places }); setStatus('ready'); };
    setStatus('loading');
    loadCachedPlaces(cacheKey).then((cached) => {
      if (controller.signal.aborted || !cached || shown) return;
      shown = true;
      show(cached.places);
    }).catch(() => undefined);
    findNearbyPlaces({ ...regionPoint, latitudeDelta: span, longitudeDelta: span * 1.25 }, region, controller.signal, {
      onPartial: (places) => {
        if (controller.signal.aborted) return;
        shown = true;
        latest = places;
        pending = places;
        const wait = PARTIAL_MS - (Date.now() - lastShown);
        if (wait <= 0) show(places);
        else if (!timer) timer = setTimeout(() => { timer = undefined; if (pending && !controller.signal.aborted) show(pending); }, wait);
      },
    }).then((places) => {
      if (controller.signal.aborted) return;
      if (timer) clearTimeout(timer);
      timer = undefined;
      show(places);
      // Kısmi sonuçlar yerine yalnız son liste bağlama yazılır (her kayıt bütün tüketicileri uyandırır).
      registerPlaces(places);
      setPulled(false);
      if (places.length) void saveCachedPlaces(cacheKey, places);
    }).catch(() => {
      if (controller.signal.aborted) return;
      if (latest?.length) registerPlaces(latest);
      setStatus(shown ? 'ready' : 'error');
      setPulled(false);
    });
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [scanKey, broad, region, regionPoint, retry, registerPlaces]);

  // Yakın yerler geldiyse katalog değişimleri listeyi yeniden hesaplatmaz.
  const scanned = nearby?.key === scanKey ? nearby.places : undefined;
  const catalogFallback = scanned ? NO_PLACES : catalogPlaces;
  const all = useMemo<Ranked[]>(() => {
    const unique = new Map(getPlacesForRegion(region, userPlaces, regionPoint).map((place) => [place.id, place]));
    for (const place of scanned ?? catalogFallback.filter((item) => item.region === region)) unique.set(place.id, place);
    const limit = nearMe ? 40_000 : 65_000;
    const ranked: Ranked[] = [];
    for (const place of unique.values()) {
      const point = getPlaceCoordinates(place);
      const distance = point ? distanceMeters(regionPoint, point) : Number.POSITIVE_INFINITY;
      if (broad || distance <= limit) ranked.push({ place, distance });
    }
    return ranked.sort((a, b) => a.distance - b.distance);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, regionPoint, userPlaces, scanned, catalogFallback, nearMe, broad, coordsVersion]);
  const distances = useMemo(() => new Map(all.map(({ place, distance }) => [place.id, distance])), [all]);

  /* ── Bugünün keşfi: havaya, ışığa, yakınlığa ve fotoğrafa göre puan ── */
  // En iyi üç yer (Günün önerisi kaydırmalı kartları); ilk sıradaki "Günün keşfi".
  const picks = useMemo(() => {
    const scored = all.map(({ place, distance }, index) => {
      let score = 0;
      const image = placeImage(place);
      if (image) score += typeof image === 'number' ? 10 : 7;
      if (place.lesserKnown) score += 3;
      if (place.details?.unesco) score += 3;
      if (place.details?.heritageRef) score += 1;
      if (indoorDay) score += isMuseum(place) ? 6 : isOutdoor(place) ? -5 : 0;
      if (brightDay && isOutdoor(place)) score += 3;
      if (region === 'Manisa' && place.id === 'sardes' && !indoorDay && !visitedSet.has(place.id)) score += 7;
      if (visitedSet.has(place.id)) score -= 4;
      score += Math.max(0, 3 - distance / 10_000) - index * 0.02;
      return { place, score, image: Boolean(image) };
    });
    // Kartlar büyük fotoğraflı: fotoğrafı olanlar önce.
    return scored.sort((a, b) => Number(b.image) - Number(a.image) || b.score - a.score).slice(0, 3).map(({ place }) => place);
  }, [all, region, indoorDay, brightDay, visitedSet]);

  const [intent, setIntent] = useState<Intent>('forYou');
  const [pageSize, setPageSize] = useState(PAGE);
  // "Kaydettiklerim" dışında kayıt listesi değişince filtre yeniden çalışmaz.
  const intentSaved = intent === 'saved' ? savedSet : undefined;
  const nearbyRanked = useMemo(() => {
    const currentSaved = intentSaved ?? new Set<string>();
    const matches = all.filter(({ place }) => matchesIntent(place, intent, currentSaved));
    if (intent === 'popular') matches.sort((first, second) => placeRecognition(second.place) - placeRecognition(first.place) || first.distance - second.distance);
    return matches;
  }, [all, intent, intentSaved]);
  const searchable = useMemo(() => all.map(({ place }) => place), [all]);

  /* ── Sabit geri çağrılar (memo bileşenler bunlar sayesinde yeniden çizilmez) ── */
  const [selected, setSelected] = useState<Place | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const placeAfterSearch = useRef<Place | null>(null);
  const openPlace = useCallback((place: Place) => { haptics.light(); setSelected(place); }, []);
  const savePlace = useCallback((place: Place) => toggleSaved(place.id), [toggleSaved]);
  const chooseIntent = useCallback((next: Intent) => { setIntent(next); setPageSize(PAGE); }, []);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const openFilters = useCallback(() => { haptics.selection(); setFiltersOpen(true); }, []);
  const closeSearch = useCallback(() => { placeAfterSearch.current = null; setSearchOpen(false); }, []);
  const onSearchDismiss = useCallback(() => {
    const place = placeAfterSearch.current;
    placeAfterSearch.current = null;
    if (place) setSelected(place);
  }, []);
  const openWeather = useCallback(() => setWeatherOpen(true), []);
  const closeWeather = useCallback(() => setWeatherOpen(false), []);
  const retryWeather = useCallback(() => { forceWeather.current = true; setWeatherRetry((value) => value + 1); }, []);
  const closeDetail = useCallback(() => setSelected(null), []);
  const showMore = useCallback(() => setPageSize((value) => value + PAGE), []);
  const refresh = useCallback(() => {
    setPulled(true);
    forceWeather.current = true;
    setWeatherRetry((value) => value + 1);
    setRetry((value) => value + 1);
  }, []);

  function showOnMap(place: Place, focusIn3D = false) {
    setSelected(null);
    navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now(), focusIn3D });
  }
  // Yol tarifi uygulamanın kendi haritasında açılır (Google/Apple Haritalar'a gitmez).
  function directionsTo(place: Place) {
    const point = getPlaceCoordinates(place);
    if (!point) return;
    haptics.light();
    setSelected(null);
    navigation.navigate('Harita', { directionsTo: { name: place.name, latitude: point.latitude, longitude: point.longitude } });
  }
  const chooseRegion = useCallback((name: string, point: GeoPoint, subtitle?: string) => {
    setNearMeMode(false);
    wantsNearMe.current = false;
    setProbing(false);
    addRecentSearch({ name, subtitle, point });
    setRegion(name, point);
    setIntent('forYou');
    setPageSize(PAGE);
  }, [addRecentSearch, setRegion]);
  const onSearchPlace = useCallback((place: Place) => {
    if (Platform.OS === 'ios') placeAfterSearch.current = place;
    else setSelected(place);
    setSearchOpen(false);
  }, []);
  const onSearchLocation = useCallback((result: { name: string; point: GeoPoint; subtitle?: string }) => {
    setSearchOpen(false);
    chooseRegion(result.name, result.point, result.subtitle);
  }, [chooseRegion]);
  const searchLeading = useMemo(() => <SearchResultRow title="Konumumu kullan" detail="Bulunduğun yerin çevresi" icon="navigate-outline"
    onPress={() => { setSearchOpen(false); locateMe(); }} />, [locateMe]);

  const loading = status === 'loading' && !broad;
  const intro = (
    <DiscoverIntro city={cityLabel} nearMe={nearMe} showWeather={!broad} report={report} profileName={profileName} profilePhotoUri={profilePhotoUri}
      onSearch={openSearch} onWeather={openWeather} onFilters={openFilters}
      onProfile={() => navigation.navigate('Profil')} onOpenTrip={(openTripId) => navigation.navigate('Geziler', { openTripId })}
      onFeed={() => navigation.navigate('Akış')} />
  );
  const turkeyRoutes = useMemo(() => routeExamples.filter((route) => routeArt[route.id])
    .sort((left, right) => Number(right.region === region) - Number(left.region === region)), [region]);
  const savedRoutes = useMemo(() => new Set(savedRouteIds), [savedRouteIds]);
  const openRoute = useCallback((id: string) => { haptics.selection(); requestRoutePlan(id); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const openPlanner = useCallback(() => { requestRoutePlan(); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const browsePlaces = useCallback((next: Intent) => {
    haptics.selection();
    chooseIntent(next);
    const scroll = scrollRef.current;
    const content = scroll?.getInnerViewRef();
    if (scroll && content) placesHeading.current?.measureLayout(content, (_, y) => scroll.scrollTo({ y: Math.max(0, y - 8) }), () => undefined);
  }, [chooseIntent]);
  const categoryWidth = Math.max(fontScale > 1.15 ? 76 : 52, Math.floor((Math.min(width, 740) - 36 - 5 * CATEGORY_GAP) / 6));

  return <>
    {focused ? <StatusBar style="dark" /> : null}
    {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <TravelScreen ref={scrollRef} hero={intro} topColor="#F2EDFA"
      refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={travel.ink}
        colors={[travel.ink]} onRefresh={refresh} />}>
      {/* Kısayollar: dört kutu */}
      <View style={styles.shortcuts}>
        <Shortcut label="Harita" icon="map-outline" primary onPress={() => navigation.navigate('Harita')} />
        <Shortcut label="Rota Planla" icon="git-branch-outline" onPress={openPlanner} />
        <Shortcut label="Gezilerim" icon="briefcase-outline" onPress={() => navigation.navigate('Geziler')} />
        <Shortcut label="Kaydedilenler" icon="bookmark-outline" onPress={() => browsePlaces('saved')} />
      </View>

      {probing && locationStatus === 'unavailable' ? <TravelPanel style={styles.locationNotice}>
        <Text style={styles.caption}>Konumuna ulaşılamadı. Aramadan bir şehir seçebilirsin.</Text>
        <TravelButton secondary title="Konum ayarları" onPress={() => { setProbing(false); void Linking.openSettings(); }} />
      </TravelPanel> : null}

      {/* Günün önerisi: en iyi üç yer, kaydırmalı */}
      {picks.length ? <View style={styles.section}>
        <SectionHeading title="Günün Önerisi" action="Tüm yerler" onAction={() => browsePlaces('forYou')} />
        <FeaturedCarousel key={scanKey} places={picks} distances={broad ? undefined : distances} onOpen={openPlace} />
      </View> : loading ? <View style={styles.featureSkeleton} accessible accessibilityLabel="Öneriler hazırlanıyor" /> : null}

      {/* Keşif kategorileri */}
      <View style={styles.section}>
        <SectionHeading title="Keşif Kategorileri" action="Filtrele" onAction={openFilters} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories} style={styles.bleed}
          accessibilityRole="tablist">
          {categories.map((item) => <CategoryTile key={item.id} label={item.shortLabel ?? item.label} accessibleLabel={item.label} icon={item.icon} active={item.id === intent}
            width={categoryWidth} onPress={() => browsePlaces(item.id)} />)}
        </ScrollView>
      </View>

      {/* Senin için rotalar */}
      {turkeyRoutes.length ? <View style={styles.section}>
        <SectionHeading title="Senin İçin Rotalar" action="Rota planla" onAction={openPlanner} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.routes} style={styles.bleed}
          snapToInterval={ROUTE_WIDTH + ROUTE_GAP} decelerationRate="fast">
          {turkeyRoutes.map((route) => <RouteCard key={route.id} route={route} saved={savedRoutes.has(route.id)}
            onOpen={openRoute} onSave={toggleSavedRoute} />)}
        </ScrollView>
      </View> : null}

      <View ref={placesHeading} collapsable={false} style={styles.section}>
        <DiscoverNearby ranked={nearbyRanked} title={intent === 'saved' ? 'Kaydedilenler' : broad ? 'Keşfedilecek yerler' : 'Yakınında şimdi'}
          activeFilter={intent} onFilter={chooseIntent} loading={loading} error={status === 'error'} showDistance={!broad} limit={pageSize}
          savedIds={savedSet} visitedIds={visitedSet} onOpen={openPlace} onSave={savePlace}
          onMap={() => navigation.navigate('Harita', { browseNearby: true })} onMore={showMore} />
      </View>

      <Text style={styles.credit}>© OpenStreetMap katkıcıları · Wikidata · Wikipedia · Open-Meteo · Fotoğraflar: Wikimedia Commons katkıcıları</Text>
    </TravelScreen>

    <Sheet title="Keşif filtreleri" visible={filtersOpen} onClose={() => setFiltersOpen(false)} appearance="minimal" swipeToClose>
      {filtersOpen ? <View style={styles.filtersSheet}>
        <View accessibilityRole="tablist" style={styles.filterGrid}>
          {categories.map((item) => <CategoryTile key={item.id} label={item.label} icon={item.icon} active={item.id === intent}
            onPress={() => { setFiltersOpen(false); browsePlaces(item.id); }} />)}
        </View>
        <TravelButton secondary icon="navigate-outline" title="Konumuma göre öner" onPress={() => { setFiltersOpen(false); locateMe(); }} />
      </View> : null}
    </Sheet>

    {selected ? <PlaceDetailSheet place={selected} visible onClose={closeDetail} distance={broad ? undefined : distances.get(selected.id)}
      saved={savedSet.has(selected.id)} visited={visitedSet.has(selected.id)} planned={plannedPlaceIds.includes(selected.id)}
      nearby={all.filter(({ place, distance }) => place.id !== selected.id && distance < 30_000).slice(0, 6).map(({ place }) => place)}
      onSave={() => toggleSaved(selected.id)} onVisited={() => {
        if (visitedSet.has(selected.id)) haptics.light(); else celebrateVisit(selected);
        toggleVisited(selected.id);
      }} onPlan={() => togglePlanned(selected.id)} onMap={() => showOnMap(selected)}
      onShow3D={() => showOnMap(selected, true)} onDirections={() => directionsTo(selected)} onOpenNearby={setSelected} /> : null}

    <QuietSearchSheet title="Yer ara" appearance="minimal" visible={searchOpen} region={region} places={searchable} placeholder="Şehir, ülke veya yer"
      savedIds={savedPlaceIds} onSave={savePlace} onClose={closeSearch} onDismiss={onSearchDismiss}
      onPlace={onSearchPlace} onLocation={onSearchLocation} leadingAction={searchLeading} />

    <QuietWeatherSheet appearance="minimal" location={locationLabel} report={report} loading={Boolean(weather?.loading)} stale={Boolean(weather?.stale)}
      visible={weatherOpen} onClose={closeWeather} onRetry={retryWeather} />
  </>;
}

/* ───────────── Parçalar ───────────── */

const QuietSearchSheet = memo(SearchSheet);
const QuietWeatherSheet = memo(WeatherForecastSheet);

const categories: ReadonlyArray<{ id: Intent; label: string; shortLabel?: string; icon: IconName }> = [
  { id: 'forYou', label: 'Tümü', icon: 'grid-outline' },
  { id: 'history', label: 'Tarih', icon: 'business-outline' },
  { id: 'nature', label: 'Doğa', icon: 'leaf-outline' },
  { id: 'museums', label: 'Müzeler', shortLabel: 'Müze', icon: 'color-palette-outline' },
  { id: 'views', label: 'Manzara', icon: 'camera-outline' },
  { id: 'hidden', label: 'Saklı Köşeler', shortLabel: 'Saklı', icon: 'sparkles-outline' },
];

const routeArt: Record<string, ImageSourcePropType> = {
  'izmir-bodrum': require('../../assets/places/lake-bafa.jpg'),
  'manisa-loop': require('../../assets/places/commons-spil.jpg'),
  'karadeniz-road': require('../../assets/places/commons-sumela.jpg'),
  'cappadocia-walk': require('../../assets/places/commons-pasabag.jpg'),
};
const routeNames: Partial<Record<string, string>> = {
  'manisa-loop': 'Spil Dağı ve Sardes',
  'izmir-bodrum': 'Bafa Gölü Rotası',
  'karadeniz-road': 'Sümela ve Rize',
  'cappadocia-walk': 'Kapadokya Yürüyüşü',
};

const nightArtwork = require('../../assets/experience/veroya-discover-night.webp');
const discoverHeroSchedule = [
  { until: 5, artwork: nightArtwork },
  { until: 10, artwork: require('../../assets/experience/veroya-discover-morning.webp') },
  { until: 16, artwork: require('../../assets/experience/veroya-discover-day.webp') },
  { until: 20, artwork: require('../../assets/experience/veroya-discover-coast.webp') },
  { until: 24, artwork: nightArtwork },
] as const;
const CATEGORY_GAP = 7;
const ROUTE_WIDTH = 145;
const ROUTE_GAP = 9;

function heroPeriod(date: Date) {
  return discoverHeroSchedule.find(({ until }) => date.getHours() < until) ?? discoverHeroSchedule[0];
}

function DiscoverHeroArtwork({ width, faded }: { width: number; faded: boolean }) {
  const focused = useIsFocused();
  const [artwork, setArtwork] = useState<ImageSourcePropType>(() => heroPeriod(new Date()).artwork);

  useEffect(() => {
    if (!focused) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refreshArtwork() {
      clearTimeout(timer);
      const now = new Date();
      const period = heroPeriod(now);
      setArtwork(period.artwork);
      const boundary = new Date(now);
      boundary.setHours(period.until, 0, 0, 0);
      timer = setTimeout(refreshArtwork, Math.max(1, boundary.getTime() - now.getTime()));
    }
    refreshArtwork();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshArtwork();
      else clearTimeout(timer);
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [focused]);

  return <View pointerEvents="none" style={[styles.heroArt, { width, height: width * 712 / 960 }, faded && styles.heroArtFaded]}>
    <Image source={artwork} resizeMode="contain" accessible={false} style={styles.cover} />
  </View>;
}

function DiscoverIntro({ city, nearMe, showWeather, report, profileName, profilePhotoUri, onSearch, onWeather, onFilters, onProfile, onOpenTrip, onFeed }: {
  city: string; nearMe: boolean; showWeather: boolean; report?: WeatherReport; profileName: string; profilePhotoUri?: string;
  onSearch: () => void; onWeather: () => void; onFilters: () => void; onProfile: () => void; onOpenTrip: (id: string) => void;
  /** Akış alt çubukta yok ("+ Planla" yerinde): gezgin paylaşımları buradan açılır. */
  onFeed: () => void;
}) {
  const current = report?.current;
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 350 || fontScale > 1.25;
  const artWidth = Math.min(width * 0.66, 450);
  const weatherButton = showWeather ? <Pressable accessibilityRole="button" accessibilityLabel={current
    ? 'Hava durumu, ' + current.temperature + ' derece, ' + current.label : 'Hava durumu'}
    onPress={onWeather} style={({ pressed }) => [styles.pill, styles.weatherPill, pressed && styles.pressed]}>
    <TravelMaterial floating radius={23} />
    <Ionicons name={weatherIcon(report)} size={17} color={travel.pine} />
    <Text style={styles.weatherValue}>{current ? current.temperature + '°' : 'Hava'}</Text>
    {narrow && current ? <Text style={styles.weatherLabel} numberOfLines={1}>{current.label}</Text> : null}
  </Pressable> : null;
  return <View style={styles.intro}>
    <View style={styles.topBar}>
      <View style={styles.topContext}>
        <Pressable accessibilityRole="button" accessibilityLabel={'Bölgeyi değiştir, ' + city} onPress={onSearch}
          style={({ pressed }) => [styles.pill, styles.locationPill, pressed && styles.pressed]}>
          <TravelMaterial floating radius={23} />
          <Ionicons name={nearMe ? 'navigate-outline' : 'location-outline'} size={21} color={travel.pine} />
          <Text style={styles.pillText} numberOfLines={1}>{city}</Text>
          <Ionicons name="chevron-down" size={15} color={travel.ink} />
        </Pressable>
        {!narrow ? weatherButton : null}
      </View>
      <View style={styles.topActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Akış: gezgin paylaşımları" onPress={() => { haptics.selection(); onFeed(); }}
          style={({ pressed }) => [styles.feedButton, pressed && styles.pressed]}>
          <Ionicons name="albums-outline" size={21} color={travel.ink} />
        </Pressable>
        <DiscoverNotifications onOpenTrip={onOpenTrip} />
        <Pressable accessibilityRole="button" accessibilityLabel="Profil" onPress={onProfile} style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}>
          {profilePhotoUri ? <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} accessible={false} />
            : <Text style={styles.avatarText}>{profileInitials(profileName) || '?'}</Text>}
        </Pressable>
      </View>
    </View>
    {narrow && weatherButton ? <View style={styles.weatherBelow}>{weatherButton}</View> : null}

    <View style={styles.hero}>
      <DiscoverHeroArtwork width={artWidth} faded={fontScale > 1.22} />
      <View style={[styles.heroCopy, fontScale > 1.22 && styles.heroCopyWide]}>
        <Text accessibilityRole="header" style={styles.heroTitle}>Keşfet,{'\n'}planla,{'\n'}<Text style={styles.heroAccent}>yola çık.</Text></Text>
        <Text style={styles.heroLead}>Yeni rotalar ve saklı{fontScale > 1.22 ? ' ' : '\n'}duraklar seni bekliyor.</Text>
      </View>
    </View>

    <View style={styles.searchBar}>
      <Pressable accessibilityRole="search" accessibilityLabel="Şehir, ülke veya yer ara" onPress={onSearch}
        style={({ pressed }) => [styles.searchAction, pressed && styles.pressed]}>
        <Ionicons name="search" size={22} color={travel.ink} />
        <Text style={styles.searchText} numberOfLines={1}>Şehir, ülke veya yer ara</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Keşif filtreleri" onPress={onFilters}
        style={({ pressed }) => [styles.searchFilters, pressed && styles.pressed]}>
        <Ionicons name="options-outline" size={22} color={travel.ink} />
      </Pressable>
    </View>
  </View>;
}

function Shortcut({ label, icon, onPress, primary }: { label: string; icon: IconName; onPress: () => void; primary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptics.light(); onPress(); }}
    style={({ pressed }) => [styles.shortcut, primary && styles.shortcutPrimary, pressed && styles.pressed]}>
    <Ionicons name={icon} size={24} color={travel.ink} />
    <Text style={styles.shortcutText} numberOfLines={2}>{label}</Text>
  </Pressable>;
}

function SectionHeading({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return <View style={styles.sectionHeading}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    {action && onAction ? <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + action} hitSlop={10} onPress={onAction} style={styles.seeAll}>
      <Text style={styles.seeAllText}>{action}</Text>
      <Ionicons name="chevron-forward" size={16} color={travel.muted} />
    </Pressable> : null}
  </View>;
}

function CategoryTile({ label, accessibleLabel, icon, active, width, onPress }: {
  label: string; accessibleLabel?: string; icon: IconName; active: boolean; width?: number; onPress: () => void;
}) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={accessibleLabel ?? label} onPress={onPress}
    style={({ pressed }) => [styles.category, width === undefined ? styles.sheetCategory : { width }, active && styles.categoryActive, pressed && styles.pressed]}>
    <Ionicons name={icon} size={21} color={active ? travel.inverse : travel.ink} />
    <Text style={[styles.categoryText, active && styles.categoryTextActive]} numberOfLines={2}>{label}</Text>
  </Pressable>;
}

/** Günün önerisi: tam genişlik, sayfa sayfa kayan büyük fotoğraf kartları; altında noktalar. */
const FeaturedCarousel = memo(function FeaturedCarousel({ places, distances, onOpen }: {
  places: Place[]; distances?: Map<string, number>; onOpen: (place: Place) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width, 740) - 36;
  const cardHeight = Math.max(131, Math.min(221, cardWidth / 2.54));
  const [page, setPage] = useState(0);
  return <View>
    <ScrollView horizontal snapToInterval={cardWidth + 12} decelerationRate="fast" showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.featureRow} style={styles.bleed}
      onMomentumScrollEnd={(event) => setPage(Math.max(0, Math.min(places.length - 1, Math.round(event.nativeEvent.contentOffset.x / (cardWidth + 12)))))}>
      {places.map((place, index) => <FeaturedPlace key={place.id} place={place} width={cardWidth} badge={index === 0 ? 'Öne çıkan keşif' : place.details?.unesco ? 'UNESCO' : 'Öne çıkan'}
        distance={distances?.get(place.id)} height={cardHeight} showIndicators={places.length > 1} onOpen={onOpen} />)}
    </ScrollView>
    {places.length > 1 ? <View pointerEvents="none" style={styles.dots} accessible accessibilityLabel={(page + 1) + ' / ' + places.length + ' öneri'}>
      {places.map((place, index) => <View key={place.id} style={[styles.dot, index === page && styles.dotActive]} />)}
    </View> : null}
  </View>;
});

const FeaturedPlace = memo(function FeaturedPlace({ place, distance, width, height, badge, showIndicators, onOpen }: {
  place: Place; distance?: number; width: number; height: number; badge: string; showIndicators: boolean; onOpen: (place: Place) => void;
}) {
  const { source } = usePlacePhoto(place);
  return <Pressable accessibilityRole="button" accessibilityLabel={badge + ', ' + place.name + ', ' + placeMeta(place, distance)} onPress={() => onOpen(place)}
    style={({ pressed }) => [styles.feature, { width, minHeight: height }, pressed && styles.pressed]}>
    <PlaceArtwork source={source} icon={place.icon} style={styles.featureArt} />
    <LinearGradient pointerEvents="none" colors={['#120E1800', '#120E1826', '#120E18EA']} locations={[0, 0.42, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.badge}>
      <Ionicons name="sparkles-outline" size={13} color={travel.pine} />
      <Text style={styles.badgeText}>{badge}</Text>
    </View>
    <View style={[styles.featureCaption, showIndicators && styles.featureCaptionRaised]}>
      <View style={styles.rowCopy}>
        <Text style={styles.featureTitle} numberOfLines={2}>{place.name}</Text>
        <View style={styles.featureMetaRow}>
          <Ionicons name="location-outline" size={15} color={travel.inverse} />
          <Text style={styles.featureMeta} numberOfLines={1}>{placeMeta(place, distance)}</Text>
        </View>
      </View>
      <View style={styles.featureArrow}><Ionicons name="arrow-forward" size={19} color={travel.ink} /></View>
    </View>
  </Pressable>;
});

/** Hazır rota kartı: kapak fotoğrafı, ad, uzaklık; sağ üstte kaydet. Dokununca haritada rota planı açılır. */
function RouteCard({ route, saved, onOpen, onSave }: { route: RouteExample; saved: boolean; onOpen: (id: string) => void; onSave: (id: string) => void }) {
  const title = routeNames[route.id] ?? route.title;
  return <View style={styles.route}>
    <Pressable accessibilityRole="button" accessibilityLabel={route.title + ', ' + route.tollFree.distance + '. Rotayı haritada aç'} onPress={() => onOpen(route.id)}
      style={({ pressed }) => [styles.routeLink, pressed && styles.pressed]}>
      <Image source={routeArt[route.id]} resizeMode="cover" style={styles.cover} accessible={false} />
      <LinearGradient pointerEvents="none" colors={['#1C103500', '#1C1035D9']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.routeCaption}>
        <Text style={styles.routeTitle} numberOfLines={2}>{title}</Text>
        <Text style={styles.routeMeta} numberOfLines={1}>{route.tollFree.distance.replace('≈ ', '')}</Text>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }} accessibilityLabel={saved ? 'Rotayı kayıtlardan çıkar' : 'Rotayı kaydet'}
      onPress={() => { haptics.light(); onSave(route.id); }} style={styles.routeSave}>
      <View style={styles.routeSaveBubble}><Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={17} color={travel.inverse} /></View>
    </Pressable>
  </View>;
}

function placeMeta(place: Place, distance?: number) {
  return [place.district || place.region, distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : ''].filter(Boolean).join(' · ');
}

function PlaceArtwork({ source, icon, style }: {
  source?: ImageSourcePropType; icon: IconName; style: StyleProp<ViewStyle>;
}) {
  const uri = source ? Image.resolveAssetSource(source)?.uri : undefined;
  const [failed, setFailed] = useState<string>();
  return <View style={[styles.artwork, style]}>
    {source && uri !== failed ? <Image source={source} resizeMode="cover" style={styles.cover}
      accessible={false} onError={() => setFailed(uri)} />
      : <Ionicons name={icon} size={23} color={travel.faint} />}
  </View>;
}

const cardShadowSoft = { shadowColor: '#302344', shadowOpacity: 0.07, shadowRadius: 9, shadowOffset: { width: 0, height: 3 }, elevation: 2 } as const;

const styles = StyleSheet.create({
  intro: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 5 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 3 },
  topContext: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  feedButton: { width: 44, height: 44, borderRadius: 15, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  avatar: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    backgroundColor: travel.pine, borderWidth: 1, borderColor: '#FFFFFF', ...cardShadowSoft },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: travel.inverse, fontSize: 16, fontWeight: '800' },
  // Üst çubuk hapları Liquid Glass (3 Aralık 2026): yüzen kontrol katmanı, bildirim zili ile aynı malzeme.
  pill: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 23,
    borderCurve: 'continuous', boxShadow: '0px 3px 10px #3023441A' },
  locationPill: { flexShrink: 1, minWidth: 68, paddingHorizontal: 10 },
  pillText: { flexShrink: 1, color: travel.ink, fontSize: 14, fontWeight: '800' },
  weatherPill: { alignSelf: 'flex-start', paddingHorizontal: 8, minWidth: 47, gap: 3, marginTop: 0 },
  weatherValue: { color: travel.ink, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  weatherBelow: { marginTop: 5 },
  weatherLabel: { flexShrink: 1, color: travel.muted, fontSize: 12, fontWeight: '600', marginLeft: 3 },
  hero: { minHeight: 164, position: 'relative', justifyContent: 'center', paddingVertical: 6, marginTop: 4 },
  heroArt: { position: 'absolute', right: -34, top: -9 },
  heroArtFaded: { opacity: 0.28 },
  heroCopy: { width: '50%', maxWidth: 265, gap: 9 },
  heroCopyWide: { width: '92%', maxWidth: 490 },
  heroTitle: { fontSize: 34, lineHeight: 34, fontWeight: '900', color: travel.ink, letterSpacing: -1.35 },
  heroAccent: { color: travel.pine },
  heroLead: { maxWidth: 175, color: travel.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '500' },
  searchBar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', marginTop: -4, borderRadius: 27, borderCurve: 'continuous',
    backgroundColor: '#FFFFFFF7', borderWidth: 1, borderColor: '#FFFFFF', zIndex: 2,
    shadowColor: '#302344', shadowOpacity: 0.13, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
  searchAction: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  searchText: { flexShrink: 1, color: travel.muted, fontSize: 14, fontWeight: '700' },
  searchFilters: { width: 50, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: travel.line },
  shortcuts: { flexDirection: 'row', gap: 7, marginTop: -4 },
  shortcut: { flex: 1, minWidth: 0, minHeight: 56, gap: 4, paddingHorizontal: 2, paddingVertical: 5,
    alignItems: 'center', justifyContent: 'center', borderRadius: 17, borderCurve: 'continuous',
    backgroundColor: '#F5F0FEDD', borderWidth: 1, borderColor: '#FFFFFFF0', ...cardShadowSoft },
  shortcutPrimary: { backgroundColor: '#E9DFF8', borderColor: '#FFFFFF' },
  shortcutText: { color: travel.ink, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  locationNotice: { marginTop: 12, borderRadius: 20, padding: 12, gap: 9 },
  section: { marginTop: 13, gap: 5 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'space-between', minHeight: 32 },
  sectionTitle: { flex: 1, color: travel.ink, fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.55 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 30, paddingLeft: 6 },
  seeAllText: { color: travel.muted, fontSize: 12.5, fontWeight: '700' },
  bleed: { marginHorizontal: -18 },
  featureRow: { gap: 12, paddingHorizontal: 18 },
  feature: { borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night, justifyContent: 'space-between' },
  featureArt: { ...StyleSheet.absoluteFill, backgroundColor: '#3B1F73' },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, margin: 10, paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: 12, backgroundColor: '#F4E9FFFF' },
  badgeText: { color: travel.ink, fontSize: 11, fontWeight: '800' },
  featureCaption: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 13, paddingBottom: 10 },
  featureCaptionRaised: { paddingBottom: 18 },
  featureTitle: { fontSize: 22, lineHeight: 25, color: travel.inverse, fontWeight: '900', letterSpacing: -0.6 },
  featureMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  featureMeta: { flexShrink: 1, color: '#FFFFFFEC', fontSize: 12, fontWeight: '600' },
  featureArrow: { width: 39, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFF1' },
  featureSkeleton: { height: 138, backgroundColor: travel.subtle, borderRadius: 22, marginTop: 13 },
  dots: { position: 'absolute', bottom: 8, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FFFFFFA3' },
  dotActive: { width: 21, height: 4, backgroundColor: '#FFFFFF' },
  categories: { gap: CATEGORY_GAP, paddingHorizontal: 18, paddingVertical: 2 },
  category: { minHeight: 53, gap: 3, alignItems: 'center', justifyContent: 'center', padding: 3, borderRadius: 15, borderCurve: 'continuous',
    backgroundColor: '#F6F0FFE8', borderWidth: 1, borderColor: '#FFFFFF', ...cardShadowSoft },
  categoryActive: { backgroundColor: travel.pine, borderColor: travel.pine },
  categoryText: { color: travel.ink, fontSize: 10.5, fontWeight: '800', textAlign: 'center' },
  categoryTextActive: { color: travel.inverse },
  filtersSheet: { gap: 13, paddingVertical: 3 },
  filterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sheetCategory: { flexGrow: 1, flexBasis: '29%', minHeight: 61 },
  routes: { gap: ROUTE_GAP, paddingHorizontal: 18, paddingVertical: 2 },
  route: { width: ROUTE_WIDTH, height: 104, borderRadius: 15, borderCurve: 'continuous', ...cardShadowSoft },
  routeLink: { flex: 1, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night, justifyContent: 'flex-end' },
  routeCaption: { paddingHorizontal: 9, paddingBottom: 8, gap: 1 },
  routeTitle: { color: travel.inverse, fontSize: 13.5, lineHeight: 16, fontWeight: '900', letterSpacing: -0.2 },
  routeMeta: { color: '#FFFFFFE1', fontSize: 10.5, fontWeight: '600' },
  routeSave: { position: 'absolute', top: 1, right: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  routeSaveBubble: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#201A1AA0' },
  artwork: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  cover: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  rowCopy: { flex: 1, minWidth: 0, gap: 3 },
  caption: { fontSize: 13, lineHeight: 18, color: travel.muted },
  credit: { marginTop: 23, fontSize: 11, lineHeight: 16, color: travel.faint, textAlign: 'center' },
  pressed: { opacity: 0.65 },
});
