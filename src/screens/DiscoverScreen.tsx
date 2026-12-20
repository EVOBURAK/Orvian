import { usePremium } from '../context/PremiumContext';
import { DiscoveryAd } from '../components/DiscoveryAd';
import { useExternalLink } from '../components/ExternalLinkDialog';
import { windowLayout } from '../components/windowLayout';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, startTransition } from 'react';
import type { ComponentProps, ComponentRef } from 'react';
import { Image, Linking, Platform, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../components/Pressable';
import type { ImageSourcePropType, NativeScrollEvent, NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DiscoverEditorialIntro } from '../components/discover/DiscoverEditorialIntro';
import { EnterRow, Stagger } from '../components/motion';
import { DiscoverEditorialRoutes, DiscoverFeaturedCarousel } from '../components/discover/DiscoverEditorialRoutes';
import type { DiscoverEditorialItem } from '../components/discover/DiscoverEditorialRoutes';
import { PersonalRoutesList, PersonalRoutesShelf } from '../components/discover/PersonalRoutes';
import { startsFromHere, usePersonalRoutes, useSavePersonalRoute } from '../components/discover/usePersonalRoutes';
import type { PersonalRoute } from '../services/personalRoutes';
import { houseAds as defaultAds, isAdId, useCampaigns } from '../data/houseAds';
import { ShortcutArt } from '../components/AnimatedArtwork';
import { LocationProbe } from '../components/LocationProbe';
import { placeImage } from '../components/PlaceInsights';
import { useVisitCelebration } from '../components/PassportStamp';
import { DiscoverNearby } from '../components/place/DiscoverNearby';
import { TravelButton, TravelPanel, travel } from '../components/TravelUI';
import type { SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { useKeepMounted } from '../components/useKeepMounted';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import { useDiscovery } from '../context/DiscoveryContext';
import { routeExamples } from '../data/routes';
import type { RouteExample } from '../data/routes';
import { getPlaceCoordinates, getPlacesForRegion, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { provinces } from '../data/provinces';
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
import { useAppForeground } from '../services/appForeground';
import type { WeatherReport } from '../services/weather';

import { t, tx } from '../i18n';
type Intent = 'forYou' | 'popular' | 'hidden' | 'museums' | 'views' | 'history' | 'nature' | 'saved';

/** Taramanın kısmi sonuçları ekrana en çok bu aralıkla yansır. */
const PARTIAL_MS = 1_000;
const SCAN_START_MS = 240;
const SCAN_FRESH_MS = 60_000;
const SCAN_RETRY_MS = 15_000;
const PAGE = 6;
const NO_PLACES: Place[] = [];

type Ranked = { place: Place; distance: number };
const noRankedPlaces: Ranked[] = [];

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
  const focused = useIsFocused();
  // Show the retained list immediately. Starting/stopping its photo loaders,
  // weather, location and mascot work must not block a tap in the opposite tab.
  const active = useDeferredValue(useSettledTrue(useAppForeground() && focused, 180));
  return <>
    {focused ? <StatusBar style="dark" /> : null}
    <DiscoverContent active={active} />
  </>;
}

const DiscoverContent = memo(function DiscoverContent({ active }: { active: boolean }) {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { split, canvas, leading: frameWidth, trailing } = windowLayout(width - insets.left - insets.right, fontScale);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const nearbyHeading = useRef<ComponentRef<typeof View>>(null);
  useScrollToTop(scrollRef);
  const {
    region, regionPoint, setRegion, userPlaces, catalogPlaces, registerPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, toggleVisited,
    plannedPlaceIds, togglePlanned, requestRoutePlan, addRecentSearch, coordsVersion, profileName, profilePhotoUri, savedRouteIds, toggleSavedRoute,
    requestTripDayRoute, rememberPersonalRoute, unhidePersonalRoute, setRoutePreferences,
  } = useDiscovery();
  const celebrateVisit = useVisitCelebration();
  const savedSet = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const visitedSet = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);

  /* ── Konum: "Yakınında" modu ── */
  const broad = region === 'Türkiye' || region === 'Tüm dünya';
  const requestLink=useExternalLink();
  const { active: adFree } = usePremium();
  const campaigns = useCampaigns(!adFree && active, region);
  const houseAds = useMemo(() => adFree ? [] : campaigns ?? defaultAds, [adFree, campaigns]);
  const nearMe = useNearMeMode() && !broad;
  const { location, status: locationStatus } = useCurrentLocation(!active);
  const [probing, setProbing] = useState(false);
  const wantsNearMe = useRef(false);
  const checkedAutoLocation = useRef(false);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!active || checkedAutoLocation.current) return;
    let current = true;
    AsyncStorage.getItem('roamly.nearme.asked.v1').then((asked) => {
      if (!current) return;
      checkedAutoLocation.current = true;
      if (asked) return;
      void AsyncStorage.setItem('roamly.nearme.asked.v1', '1');
      locateMe();
    }).catch(() => undefined);
    return () => { current = false; };
  }, [active, locateMe]);
  useEffect(() => { if (nearMe && active && !isFresh(getLastLocation())) setProbing(true); }, [nearMe, active]);
  useEffect(() => {
    if (!location || !active) return;
    if (wantsNearMe.current) { wantsNearMe.current = false; applyLocation(location); return; }
    if (nearMe && distanceMeters(location, regionPoint) > 3_000) applyLocation(location);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, nearMe, active]);
  useEffect(() => {
    if (!nearMe || !active || placeName?.key === pointKey) return undefined;
    const controller = new AbortController();
    reversePlaceName(regionPoint, controller.signal).then((value) => { if (value && !controller.signal.aborted) setPlaceName({ key: pointKey, ...value }); }).catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearMe, active, placeName?.key, pointKey]);
  const here = placeName?.key === pointKey ? placeName : undefined;
  const locationLabel = nearMe ? here?.full ?? region : region;
  const cityLabel = nearMe ? here?.short ?? region : region;

  /* ── Hava ── */
  const [weather, setWeather] = useState<{ key: string; report?: WeatherReport; loading: boolean; stale: boolean }>();
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [weatherRetry, setWeatherRetry] = useState(0);
  const forceWeather = useRef(false);
  useEffect(() => {
    if (broad || !active) return undefined;
    const controller = new AbortController();
    const cached = getCachedWeather(regionPoint);
    const force = forceWeather.current;
    forceWeather.current = false;
    setWeather({ key: pointKey, report: cached, loading: true, stale: false });
    getWeatherReport(regionPoint, controller.signal, force)
      .then((report) => { if (!controller.signal.aborted) setWeather({ key: pointKey, report, loading: false, stale: false }); })
      .catch(() => { if (!controller.signal.aborted) setWeather({ key: pointKey, report: cached, loading: false, stale: Boolean(cached) }); });
    return () => controller.abort();
  }, [broad, active, pointKey, regionPoint, weatherRetry]);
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
  const displayedScan = useRef<string | undefined>(undefined);
  const completedScan = useRef<{ key: string; retry: number; freshUntil: number } | undefined>(undefined);
  useEffect(() => {
    if (!active) return undefined;
    if (broad) { setStatus('ready'); setPulled(false); return undefined; }
    const previous = completedScan.current;
    if (displayedScan.current === scanKey && previous?.key === scanKey && previous.retry === retry && previous.freshUntil > Date.now()) {
      setStatus('ready');
      return undefined;
    }
    const controller = new AbortController();
    const span = 0.36;
    const cacheKey = areaKey(region, regionPoint, span);
    let shown = displayedScan.current === scanKey;
    let complete = true;
    let latest: Place[] | undefined;
    let pending: Place[] | undefined;
    let lastShown = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (places: Place[]) => {
      shown = true;
      lastShown = Date.now();
      pending = undefined;
      displayedScan.current = scanKey;
      setNearby({ key: scanKey, places });
      setStatus('ready');
    };
    if (!shown || retry !== (previous?.retry ?? 0)) setStatus('loading');
    // Sekme geçişi devam ederken taramayı ve önbellek ayrıştırmasını başlatma.
    const start = setTimeout(() => {
      if (!shown) void loadCachedPlaces(cacheKey).then((cached) => {
        if (!controller.signal.aborted && cached && !shown) show(cached.places);
      });
      void findNearbyPlaces({ ...regionPoint, latitudeDelta: span, longitudeDelta: span * 1.25 }, region, controller.signal, {
        onPartial: (places) => {
          if (controller.signal.aborted) return;
          latest = places;
          pending = places;
          const wait = PARTIAL_MS - (Date.now() - lastShown);
          if (wait <= 0) show(places);
          else if (!timer) timer = setTimeout(() => { timer = undefined; if (pending && !controller.signal.aborted) show(pending); }, wait);
        },
        onSource: (source, ok) => { if (!ok && (source === 'osm' || source === 'wiki')) complete = false; },
      }).then((places) => {
        if (controller.signal.aborted) return;
        if (timer) clearTimeout(timer);
        completedScan.current = { key: scanKey, retry, freshUntil: Date.now() + (complete ? SCAN_FRESH_MS : SCAN_RETRY_MS) };
        show(places);
        // Kısmi sonuçlar yerine yalnız son liste bağlama yazılır (her kayıt bütün tüketicileri uyandırır).
        registerPlaces(places);
        setPulled(false);
        if (places.length) void saveCachedPlaces(cacheKey, places);
      }).catch(() => {
        if (controller.signal.aborted) return;
        if (timer) clearTimeout(timer);
        completedScan.current = { key: scanKey, retry, freshUntil: Date.now() + SCAN_RETRY_MS };
        if (latest?.length) { show(latest); registerPlaces(latest); }
        else setStatus(shown ? 'ready' : 'error');
        setPulled(false);
      });
    }, SCAN_START_MS);
    return () => { controller.abort(); clearTimeout(start); if (timer) clearTimeout(timer); };
  }, [scanKey, broad, active, region, regionPoint, retry, registerPlaces]);

  // Yakın yerler geldiyse katalog değişimleri listeyi yeniden hesaplatmaz.
  const scanned = nearby?.key === scanKey ? nearby.places : undefined;
  const catalogFallback = scanned ? NO_PLACES : catalogPlaces;
  // Kısmi tarama sonuçları geldikçe başlangıç kataloğundaki konumları yeniden tarama.
  const starterPlaces = useMemo(() => getPlacesForRegion(region, userPlaces, regionPoint), [region, userPlaces, regionPoint, coordsVersion]);
  const all = useMemo<Ranked[]>(() => {
    const unique = new Map(starterPlaces.map((place) => [place.id, place]));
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
  }, [region, regionPoint, starterPlaces, scanned, catalogFallback, nearMe, broad, coordsVersion]);
  const distances = useMemo(() => new Map(all.map(({ place, distance }) => [place.id, distance])), [all]);
  // EKRANDA GÖSTERİLEN MESAFE her zaman SENİN konumundan. Eskiden seçilen ilin merkezinden ölçülüyordu: Manisa seçip
  // merkezdeki bir yere bakınca, İzmir'de olsan bile "1 km" yazıyordu. Konum yoksa mesafe hiç gösterilmez (ilçe yazar).
  // Konum ~100 m adımlarla izlenir; her GPS olayı kartları yeniden çizdirmesin.
  const originKey = location ? location.latitude.toFixed(3) + ',' + location.longitude.toFixed(3) : nearMe ? 'region' : '';
  const shownDistances = useMemo(() => {
    if (broad || !originKey) return undefined;
    if (originKey === 'region') return distances;
    const [latitude, longitude] = originKey.split(',').map(Number);
    const origin = { latitude, longitude };
    return new Map(all.map(({ place }) => {
      const point = getPlaceCoordinates(place);
      return [place.id, point ? distanceMeters(origin, point) : Number.POSITIVE_INFINITY] as const;
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [broad, originKey, all, distances]);

  /* ── Bugünün keşfi: havaya, ışığa, yakınlığa ve fotoğrafa göre puan ── */
  // En iyi üç yer (Günün önerisi kaydırmalı kartları); ilk sıradaki "Günün keşfi".
  const picks = useMemo(() => {
    const best: Array<{ place: Place; score: number; image: boolean }> = [];
    all.forEach(({ place, distance }, index) => {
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
      const hasImage = Boolean(image);
      const order = best.findIndex((pick) => (hasImage && !pick.image) || (hasImage === pick.image && score > pick.score));
      if (order >= 0) best.splice(order, 0, { place, score, image: hasImage });
      else if (best.length < 3) best.push({ place, score, image: hasImage });
      if (best.length > 3) best.pop();
    });
    // Kartlar büyük fotoğraflı: fotoğrafı olanlar önce.
    return best.map(({ place }) => place);
  }, [all, region, indoorDay, brightDay, visitedSet]);

  const [intent, setIntent] = useState<Intent>('forYou');
  const [pageSize, setPageSize] = useState(PAGE);
  const [placesOpen, setPlacesOpen] = useState(false);
  // "Kaydettiklerim" dışında kayıt listesi değişince filtre yeniden çalışmaz.
  const intentSaved = intent === 'saved' ? savedSet : undefined;
  const nearbyRanked = useMemo(() => {
    if (!placesOpen) return noRankedPlaces;
    if (intent === 'forYou') return all;
    const currentSaved = intentSaved ?? new Set<string>();
    const matches = all.filter(({ place }) => matchesIntent(place, intent, currentSaved));
    if (intent === 'popular') matches.sort((first, second) => placeRecognition(second.place) - placeRecognition(first.place) || first.distance - second.distance);
    return matches;
  }, [all, intent, intentSaved, placesOpen]);
  // Liste sırası seçilen bölgeye göre kalır; kartta yazan mesafe senin konumundan.
  const nearbyShown = useMemo(() => !shownDistances || shownDistances === distances ? nearbyRanked
    : nearbyRanked.map(({ place }) => ({ place, distance: shownDistances.get(place.id) ?? Number.POSITIVE_INFINITY })),
  [nearbyRanked, shownDistances, distances]);

  /* ── Sabit geri çağrılar (memo bileşenler bunlar sayesinde yeniden çizilmez) ── */
  const [selected, setSelected] = useState<Place | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMounted, setSearchMounted] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [routesOpen, setRoutesOpen] = useState(false);
  const [topVisible, setTopVisible] = useState(true);
  const afterPlaces = useRef<(() => void) | undefined>(undefined);
  const afterFilters = useRef<(() => void) | undefined>(undefined);
  const afterLocation = useRef<(() => void) | undefined>(undefined);
  const afterRoutes = useRef<(() => void) | undefined>(undefined);
  const afterDetail = useRef<(() => void) | undefined>(undefined);
  const placeAfterSearch = useRef<Place | null>(null);
  const selectPlace = useCallback((place: Place) => { registerPlaces([place]); setSelected(place); }, [registerPlaces]);
  const openPlace = useCallback((place: Place) => { haptics.light(); selectPlace(place); }, [selectPlace]);
  const savePlace = useCallback((place: Place) => { registerPlaces([place]); toggleSaved(place.id); }, [registerPlaces, toggleSaved]);
  const browseMap = useCallback(() => navigation.navigate('Harita', { browseNearby: true }), [navigation]);
  const chooseIntent = useCallback((next: Intent) => { setIntent(next); setPageSize(PAGE); }, []);
  const openSearch = useCallback(() => { setSearchMounted(true); setSearchOpen(true); }, []);
  const openLocation = useCallback(() => { haptics.selection(); setLocationOpen(true); }, []);
  const openFilters = useCallback(() => { haptics.selection(); setFiltersOpen(true); }, []);
  const openProfile = useCallback(() => navigation.navigate('Profil'), [navigation]);
  const openTrip = useCallback((openTripId: string) => navigation.navigate('Geziler', { openTripId }), [navigation]);
  const showRoutes = useCallback(() => setRoutesOpen(true), []);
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
  const finishDetail = useCallback(() => {
    const action = afterDetail.current;
    afterDetail.current = undefined;
    action?.();
  }, []);
  const showMore = useCallback(() => setPageSize((value) => value + PAGE), []);
  const refresh = useCallback(() => {
    setPulled(true);
    forceWeather.current = true;
    setWeatherRetry((value) => value + 1);
    setRetry((value) => value + 1);
  }, []);

  function showOnMap(place: Place, focusIn3D = false) {
    closeDetailThen(() => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now(), focusIn3D }));
  }
  // Yol tarifi uygulamanın kendi haritasında açılır (Google/Apple Haritalar'a gitmez).
  function directionsTo(place: Place) {
    const point = getPlaceCoordinates(place);
    if (!point) return;
    haptics.light();
    closeDetailThen(() => navigation.navigate('Harita', { directionsTo: { name: place.name, latitude: point.latitude, longitude: point.longitude } }));
  }
  function closeDetailThen(action: () => void) {
    if (Platform.OS === 'ios') afterDetail.current = action;
    closeDetail();
    if (Platform.OS !== 'ios') action();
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
    registerPlaces([place]);
    if (Platform.OS === 'ios') placeAfterSearch.current = place;
    else setSelected(place);
    setSearchOpen(false);
  }, [registerPlaces]);
  const onSearchLocation = useCallback((result: { name: string; point: GeoPoint; subtitle?: string }) => {
    setSearchOpen(false);
    chooseRegion(result.name, result.point, result.subtitle);
  }, [chooseRegion]);
  const searchable = useMemo(() => searchOpen ? all.map(({ place }) => place) : NO_PLACES, [all, searchOpen]);
  const searchLeading = useMemo(() => {
    if (!searchMounted) return undefined;
    const { SearchResultRow } = require('../components/SearchSheet') as typeof import('../components/SearchSheet');
    return <SearchResultRow title={t('Konumumu kullan')} detail={t('Bulunduğun yerin çevresi')} icon="navigate-outline"
      onPress={() => { setSearchOpen(false); locateMe(); }} />;
  }, [locateMe, searchMounted]);
  const detailMounted = useKeepMounted(Boolean(selected), 850);
  const PlaceDetailSheet = detailMounted
    ? (require('../components/place/PlaceDetailSheet') as typeof import('../components/place/PlaceDetailSheet')).PlaceDetailSheet : undefined;

  const loading = status === 'loading' && !broad;
  const turkeyRoutes = useMemo(() => routeExamples.filter((route) => routeArt[route.id])
    .sort((left, right) => Number(right.region === region) - Number(left.region === region)), [region]);
  const savedRoutes = useMemo(() => new Set(savedRouteIds), [savedRouteIds]);
  const openRoute = useCallback((id: string) => { haptics.selection(); requestRoutePlan(id); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const openPlanner = useCallback(() => { requestRoutePlan(); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const animateEditorial = active && topVisible && !selected && !filtersOpen && !locationOpen && !routesOpen && !searchOpen && !placesOpen;
  const trackTop = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const visible = event.nativeEvent.contentOffset.y < 230;
    // Bütün ekranı yeniden çizer; geçiş olarak işaretli: React çizimi bölebilir, kaydırma karesi beklemez.
    startTransition(() => setTopVisible((previous) => previous === visible ? previous : visible));
  }, []);
  const recommendations = useMemo<DiscoverEditorialItem[]>(() => recommendedRoutes.map(({ id, title, source }) => ({
    id, title, source, saved: savedRoutes.has(id),
    metadata: routeExamples.find((route) => route.id === id)?.tollFree.distance ?? '',
  })), [savedRoutes]);
  /* ── Sana özel rotalar: gezdiklerinden öğrenen öneriler (services/personalRoutes.ts) ── */
  // Bütün Türkiye seçiliyken bulunduğun yerden; konum da yoksa hazır rotalar gösterilir.
  const broadPoint = broad ? location ?? getLastLocation() ?? undefined : undefined;
  const routeCenter = broad ? broadPoint : regionPoint;
  const personal = usePersonalRoutes(routeCenter, active);
  const { saved: savedPersonal, toggle: savePersonal } = useSavePersonalRoute(routeCenter, cityLabel);
  const openPersonal = useCallback((route: PersonalRoute) => {
    haptics.selection();
    registerPlaces(route.stops.map(({ place }) => place));
    rememberPersonalRoute('opened', { themes: [route.theme], placeIds: route.stops.map(({ place }) => place.id) });
    setRoutePreferences({ mode: route.walking ? 'Yaya' : 'Araç' });
    requestTripDayRoute(route.stops, startsFromHere(route, getLastLocation() ?? undefined));
    navigation.navigate('Harita');
  }, [navigation, registerPlaces, rememberPersonalRoute, requestTripDayRoute, setRoutePreferences]);
  const hidePersonal = useCallback((route: PersonalRoute) => rememberPersonalRoute('hidden',
    { themes: [route.theme], placeIds: route.stops.map(({ place }) => place.id) }), [rememberPersonalRoute]);
  const undoHidePersonal = useCallback((route: PersonalRoute) => unhidePersonalRoute(route.stops.map(({ place }) => place.id)), [unhidePersonalRoute]);
  const readyRoutesOnly = !routeCenter || personal?.routes.length === 0;
  const featuredPlaces = useMemo(() => {
    const sultan = all.find(({ place }) => place.id === sultanPlace.id)?.place ?? sultanPlace;
    const choices = region === 'Manisa' ? [...manisaFeatures.slice(0, 1), sultan, ...manisaFeatures.slice(1)] : [...picks, ...fallbackFeatures];
    const byId = new Map(choices.filter((place) => place.id !== 'goreme' && place.id !== 'pasabag').map((place) => [place.id, place]));
    return [...byId.values()].slice(0, 3);
  }, [all, picks, region]);
  const featureItems = useMemo<DiscoverEditorialItem[]>(() => {
    const from = (nearMe ? location : undefined) ?? regionPoint;
    // Baş kart (16 Aralık 2026): eskiden hep Kapadokya'ydı. Artık kullanıcıya en yakın iki seçki rotasından biri, gün gün değişir.
    const nearest = leadRoutes.map((route) => ({ route, distance: distanceMeters(from, route.point) }))
      .sort((left, right) => left.distance - right.distance).slice(0, 2);
    const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);
    const lead = nearest[day % nearest.length];
    const metadata = lead ? [lead.route.province, formatDistance(lead.distance)].join(' · ') : '';
    const places = featuredPlaces.map<DiscoverEditorialItem>((place) => {
      const point = getPlaceCoordinates(place);
      return { id: place.id, kind: 'place', title: place.id === sultanPlace.id ? 'Sultan Camii' : place.name,
        metadata: placeMeta(place, point && distanceMeters(from, point)), source: localArtwork[place.id] ?? placeImage(place) };
    });
    // Reklam kartı ikinci sırada (data/houseAds.ts): şerit akarken araya girer, aynı boy ve stil, "Reklam" etiketli.
    const ads = houseAds.map<DiscoverEditorialItem>((ad) => ({ id: ad.id, kind: 'ad', title: ad.title, metadata: ad.subtitle, source: ad.source }));
    return [
      ...(lead ? [{ id: lead.route.id, title: lead.route.title, metadata, source: lead.route.source }] : []),
      ...ads,
      ...places,
    ];
  }, [nearMe, location, regionPoint, featuredPlaces, houseAds]);
  const openFeature = useCallback((id: string) => {
    if (leadRoutes.some((route) => route.id === id)) { openRoute(id); return; }
    if (isAdId(id)) { const ad=houseAds.find(item=>item.id===id); if(ad)requestLink(ad.url); return; }
    const place = featuredPlaces.find((item) => item.id === id);
    if (place) openPlace(place);
  }, [featuredPlaces, openPlace, openRoute, houseAds, requestLink]);
  const dismissLocation = useCallback(() => {
    const action = afterLocation.current;
    afterLocation.current = undefined;
    action?.();
  }, []);
  const chooseLocationAction = useCallback((action: () => void) => {
    if (Platform.OS === 'ios') afterLocation.current = action;
    setLocationOpen(false);
    if (Platform.OS !== 'ios') action();
  }, []);
  const dismissRoutes = useCallback(() => {
    const action = afterRoutes.current;
    afterRoutes.current = undefined;
    action?.();
  }, []);
  const chooseRouteAction = useCallback((action: () => void) => {
    if (Platform.OS === 'ios') afterRoutes.current = action;
    setRoutesOpen(false);
    if (Platform.OS !== 'ios') action();
  }, []);
  const chooseRoute = useCallback((id: string) => chooseRouteAction(() => openRoute(id)), [chooseRouteAction, openRoute]);
  const scrollTo = useCallback((target: { current: ComponentRef<typeof View> | null }) => {
    const scroll = scrollRef.current;
    const content = scroll?.getInnerViewRef();
    if (scroll && content) target.current?.measureLayout(content, (_, y) => scroll.scrollTo({ y: Math.max(0, y - 8) }), () => undefined);
  }, []);
  const browsePlaces = useCallback((next: Intent) => {
    haptics.selection();
    chooseIntent(next);
    setPlacesOpen(true);
  }, [chooseIntent]);
  const finishFilters = useCallback(() => {
    const action = afterFilters.current;
    afterFilters.current = undefined;
    action?.();
  }, []);
  const chooseFilterAction = useCallback((action: () => void) => {
    if (Platform.OS === 'ios') afterFilters.current = action;
    setFiltersOpen(false);
    if (Platform.OS !== 'ios') action();
  }, []);
  const finishPlaces = useCallback(() => {
    const action = afterPlaces.current;
    afterPlaces.current = undefined;
    action?.();
  }, []);
  const choosePlaceAction = useCallback((action: () => void) => {
    if (Platform.OS === 'ios') afterPlaces.current = action;
    setPlacesOpen(false);
    if (Platform.OS !== 'ios') action();
  }, []);
  // "Yakında": konumunu kullanıp yakınındaki yerlere iner.
  const showNearby = useCallback(() => {
    if (!nearMe) locateMe();
    chooseIntent('forYou');
    scrollTo(nearbyHeading);
  }, [chooseIntent, locateMe, nearMe, scrollTo]);
  const openIdea = useCallback((idea: RouteIdea) => {
    haptics.selection();
    navigation.navigate('Harita', { dayPlan: { interest: idea.interest, mode: idea.mode, request: Date.now() } });
  }, [navigation]);
  // Yakındaki kartlar ilk geldiklerinde sırayla yükselir.
  const nearbyBorn = useRef(0);
  const closest = useMemo(() => (broad ? all.slice().sort((a, b) => placeRecognition(b.place) - placeRecognition(a.place)) : all).slice(0, split ? 8 : 3), [all, broad, split]);
  if (closest.length && !nearbyBorn.current) nearbyBorn.current = Date.now();
  const weatherLabel = report?.current ? report.current.temperature + '°, ' + report.current.label : undefined;

  return <>
    {probing && active ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop]} importantForAccessibility="no-hide-descendants">
        <LinearGradient colors={['#F4F3FC', '#F7F6FD', '#F1F1FC']} locations={[0, 0.62, 1]} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['#C0F0C2', '#D8EEDC', '#F7EBC100']} start={{ x: 0, y: 0 }} end={{ x: 0.96, y: 1 }}
          style={[styles.greenCloud, { width: frameWidth * 0.47 }]} />
        <LinearGradient colors={['#A8DCF2D0', '#BAB4F1CB']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.blueCloud} />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 8) + 96 }}
        onScroll={trackTop} scrollEventThrottle={80}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={travel.ink}
          colors={[travel.ink]} onRefresh={refresh} />}>
        <View style={{ width: canvas, alignSelf: 'center', flexDirection: split ? 'row' : 'column', gap: split ? 16 : 0 }}>
        <View style={{ width: frameWidth }}>
        <DiscoverEditorialIntro frameWidth={frameWidth} animate={animateEditorial} city={cityLabel} nearMe={nearMe} weatherLabel={weatherLabel}
          profileName={profileName} profilePhotoUri={profilePhotoUri} onLocation={openLocation}
          onSearch={openSearch} onFilters={openFilters} onProfile={openProfile} onOpenTrip={openTrip} />
        <View style={styles.column}><Stagger>
          <View style={styles.actions}>
            <ActionTile tile={editorialShortcuts.nature} active={animateEditorial} index={0} largeText={fontScale > 1.25} onPress={() => browsePlaces('nature')} />
            <ActionTile tile={editorialShortcuts.history} active={animateEditorial} index={1} largeText={fontScale > 1.25} onPress={() => browsePlaces('history')} />
            <ActionTile tile={editorialShortcuts.city} active={animateEditorial} index={2} largeText={fontScale > 1.25} onPress={openLocation} />
            <ActionTile tile={editorialShortcuts.plan} active={animateEditorial} index={3} largeText={fontScale > 1.25} onPress={openPlanner} />
          </View>

          <View style={styles.editorialFeature}>
            <DiscoverFeaturedCarousel items={featureItems} width={Math.max(1, frameWidth - 20)} onOpen={openFeature} advance={animateEditorial} />
          </View>
          <View style={styles.editorialRoutes}>
            {readyRoutesOnly ? <DiscoverEditorialRoutes items={recommendations} width={Math.max(1, frameWidth - 36)} onOpen={openRoute}
              onSave={toggleSavedRoute} onSeeAll={showRoutes} />
              : <PersonalRoutesShelf state={personal} active={active} saved={savedPersonal} onOpen={openPersonal} onSave={savePersonal} onSeeAll={showRoutes} />}
          </View>

        </Stagger></View>
        <DiscoveryAd active={active && !selected && !filtersOpen && !locationOpen && !routesOpen && !searchOpen && !placesOpen} />
        </View>
        <View style={[styles.column, { width: trailing }, split && { alignSelf: 'flex-start', paddingLeft: 0 }]}>
        <Stagger>
          <View ref={nearbyHeading} collapsable={false} style={[styles.placeShelf, split && { marginTop: 8 }]}>
            <View style={styles.placeShelfHeader}>
              <LinearGradient colors={['#E4F4EA', '#EEF2FF', '#F7F1FF']} style={StyleSheet.absoluteFill}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
              <View style={styles.shelfTitle}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>{broad ? 'Keşfedilecek yerler' : 'Yakınında'}</Text>
                <Text numberOfLines={1} style={styles.shelfCity}>{tx(cityLabel)}</Text>
              </View>
              {fontScale <= 1.4 ? <Image source={nearbyMascot} resizeMode="contain" accessible={false} style={styles.shelfMascot} /> : null}
            </View>
            <View style={styles.placeShelfRows}>
              {closest.map(({ place }, index) => <EnterRow key={place.id} index={index} since={nearbyBorn.current}>
                <NearbyCard place={place} distance={shownDistances?.get(place.id)}
                  saved={savedSet.has(place.id)} loadPhoto={active && (split || !topVisible)} onOpen={openPlace} onSave={savePlace} />
              </EnterRow>)}
              {!closest.length ? <Text accessibilityLiveRegion="polite" style={styles.shelfEmpty}>{loading ? 'Yakındaki yerler aranıyor…'
                : status === 'error' ? 'Yerler yüklenemedi. Yenilemek için ekranı aşağı çek.' : 'Bu çevrede henüz yer bulunamadı.'}</Text> : null}
              <Pressable accessibilityRole="button" onPress={() => browsePlaces('forYou')} style={({ pressed }) => [styles.shelfAll, pressed && styles.pressed]}>
                <Text style={styles.shelfMapText}>{t('Tüm yerleri gör')}</Text><Ionicons name="arrow-forward" size={18} color="#4934A5" />
              </Pressable>
            </View>
          </View>

          <Text style={styles.credit}>{t('Yer ve hava verileri · © OpenStreetMap katkıcıları · Wikidata · Wikipedia · Open-Meteo')}</Text>
        </Stagger></View>
        </View>
      </ScrollView>
    </SafeAreaView>

    <Sheet title={t('Şehir seç')} visible={locationOpen} onClose={() => setLocationOpen(false)} onDismiss={dismissLocation} appearance="minimal" swipeToClose>
      {locationOpen ? <View style={styles.citySheet}>
        <Pressable accessibilityRole="search" accessibilityLabel={t('Şehir veya bölge ara')} onPress={() => chooseLocationAction(openSearch)} style={styles.citySearch}>
          <Ionicons name="search-outline" size={23} color="#17162B" />
          <Text style={styles.citySearchText}>{t('Şehir veya bölge ara')}</Text>
        </Pressable>
        <View style={styles.currentCity}>
          <View style={styles.currentCityIcon}><Ionicons name="location" size={23} color="#654BDB" /></View>
          <View style={styles.rowCopy}>
            <Text style={styles.cityKicker}>{t('Gösterilen bölge')}</Text>
            <Text numberOfLines={2} style={styles.currentCityName}>{tx(locationLabel)}</Text>
          </View>
          {!broad ? <Pressable accessibilityRole="button" accessibilityLabel={weatherLabel ?? 'Hava durumu'}
            onPress={() => chooseLocationAction(openWeather)} style={styles.cityWeather}>
            <Ionicons name={weatherIcon(report)} size={19} color="#5944B6" />
            <Text style={styles.shelfMapText}>{sky ? sky.temperature + '°' : 'Hava'}</Text>
          </Pressable> : null}
        </View>
        <TravelButton title={t('Konumumu kullan')} icon="navigate-outline" onPress={() => chooseLocationAction(showNearby)} />
        <Text accessibilityRole="header" style={styles.citySectionTitle}>{t('Popüler şehirler')}</Text>
        <View style={styles.cityGrid}>
          {popularCities.map((city) => <Pressable key={city.plate} accessibilityRole="button"
            accessibilityState={{ selected: !nearMe && region === city.name }}
            onPress={() => chooseLocationAction(() => chooseRegion(city.name, city.point))}
            style={({ pressed }) => [styles.cityPill, !nearMe && region === city.name && styles.cityPillOn, pressed && styles.pressed]}>
            <Text style={styles.cityPillText}>{tx(city.name)}</Text>
            {!nearMe && region === city.name ? <Ionicons name="checkmark" size={16} color="#5540B8" /> : null}
          </Pressable>)}
        </View>
        {probing && locationStatus === 'unavailable' ? <TravelPanel style={styles.locationNotice}>
          <Text style={styles.caption}>{t('Konumuna ulaşılamadı. Aramadan bir şehir seçebilirsin.')}</Text>
          <TravelButton secondary title={t('Konum ayarları')} onPress={() => chooseLocationAction(() => {
            setProbing(false);
            void Linking.openSettings();
          })} />
        </TravelPanel> : null}
      </View> : null}
    </Sheet>

    <Sheet title={t('Sana Özel Rotalar')} visible={routesOpen} onClose={() => setRoutesOpen(false)} onDismiss={dismissRoutes} appearance="minimal" swipeToClose>
      {routesOpen ? <View style={styles.filtersSheet}>
        {personal ? <PersonalRoutesList state={personal} saved={savedPersonal} onSave={savePersonal} onHide={hidePersonal} onUndoHide={undoHidePersonal}
          onOpen={(route) => chooseRouteAction(() => openPersonal(route))} /> : null}
        <Text accessibilityRole="header" style={styles.citySectionTitle}>{t('Hazır rotalar')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ideas}>
          {routeIdeas.map((idea) => <Pressable key={idea.label} accessibilityRole="button" accessibilityLabel={idea.label + ', haritada gün planı oluştur'}
            onPress={() => chooseRouteAction(() => openIdea(idea))} style={({ pressed }) => [styles.idea, pressed && styles.pressed]}>
            <View style={[styles.ideaIcon, { backgroundColor: idea.tint + '1F' }]}><Ionicons name={idea.icon} size={17} color={idea.tint} /></View>
            <Text style={styles.ideaText}>{tx(idea.label)}</Text>
          </Pressable>)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.routes}
          snapToInterval={ROUTE_WIDTH + ROUTE_GAP} decelerationRate="fast">
          {turkeyRoutes.map((route) => <RouteCard key={route.id} route={route} saved={savedRoutes.has(route.id)}
            onOpen={chooseRoute} onSave={toggleSavedRoute} />)}
        </ScrollView>
      </View> : null}
    </Sheet>

    <Sheet title={t('Keşif filtreleri')} visible={filtersOpen} onClose={() => setFiltersOpen(false)} onDismiss={finishFilters} appearance="minimal" swipeToClose>
      {filtersOpen ? <View style={styles.filtersSheet}>
        <View accessibilityRole="tablist" style={styles.filterGrid}>
          {categories.map((item) => <CategoryTile key={item.id} label={item.label} icon={item.icon} active={item.id === intent}
            onPress={() => chooseFilterAction(() => browsePlaces(item.id))} />)}
        </View>
        <TravelButton secondary icon="navigate-outline" title={t('Konumuma göre öner')} onPress={() => chooseFilterAction(showNearby)} />
      </View> : null}
    </Sheet>

    <Sheet title={intent === 'saved' ? 'Kaydedilenler' : 'Yerleri keşfet'} visible={placesOpen}
      onClose={() => setPlacesOpen(false)} onDismiss={finishPlaces} appearance="minimal" swipeToClose>
      {placesOpen ? <DiscoverNearby ranked={nearbyShown} title={cityLabel}
        activeFilter={intent} onFilter={chooseIntent} loading={loading} error={status === 'error'} showDistance={Boolean(shownDistances)}
        loadPhotos={active} limit={pageSize} savedIds={savedSet} visitedIds={visitedSet}
        onOpen={(place) => choosePlaceAction(() => openPlace(place))} onSave={savePlace} onMap={() => choosePlaceAction(browseMap)}
        onMore={showMore} onRetry={refresh} /> : null}
    </Sheet>

    {PlaceDetailSheet ? <PlaceDetailSheet place={selected} visible={Boolean(selected)} onClose={closeDetail} onDismiss={finishDetail}
      distance={selected ? shownDistances?.get(selected.id) : undefined}
      saved={!!selected && savedSet.has(selected.id)} visited={!!selected && visitedSet.has(selected.id)} planned={!!selected && plannedPlaceIds.includes(selected.id)}
      nearby={selected ? all.filter(({ place, distance }) => place.id !== selected.id && distance < 30_000).slice(0, 6).map(({ place }) => place) : undefined}
      onSave={() => { if (selected) toggleSaved(selected.id); }} onVisited={() => {
        if (!selected) return;
        if (visitedSet.has(selected.id)) haptics.light(); else celebrateVisit(selected);
        toggleVisited(selected.id);
      }} onPlan={() => { if (selected) togglePlanned(selected.id); }} onMap={() => { if (selected) showOnMap(selected); }}
      onDirections={() => { if (selected) directionsTo(selected); }} onOpenNearby={selectPlace} /> : null}

    {searchMounted ? <QuietSearchSheet title={t('Yer ara')} appearance="minimal" visible={searchOpen} region={region} places={searchable} placeholder={t('Şehir, ülke veya yer')}
      savedIds={savedPlaceIds} onSave={savePlace} onClose={closeSearch} onDismiss={onSearchDismiss}
      onPlace={onSearchPlace} onLocation={onSearchLocation} leadingAction={searchLeading} /> : null}

    <QuietWeatherSheet appearance="minimal" location={locationLabel} report={report} loading={Boolean(weather?.loading)} stale={Boolean(weather?.stale)}
      visible={weatherOpen} onClose={closeWeather} onRetry={retryWeather} />
  </>;
});

/* ───────────── Parçalar ───────────── */

const QuietSearchSheet = memo(function QuietSearchSheet(props: ComponentProps<typeof SearchSheet>) {
  const { SearchSheet: SheetView } = require('../components/SearchSheet') as typeof import('../components/SearchSheet');
  return <SheetView {...props} />;
});
const QuietWeatherSheet = memo(WeatherForecastSheet);

type RouteIdea = { label: string; icon: IconName; tint: string; interest: 'Karışık' | 'Tarih' | 'Doğa'; mode?: 'Araç' | 'Yaya' };
const routeIdeas: readonly RouteIdea[] = [
  { label: 'Tarihi Rota', icon: 'business-outline', tint: '#B5651D', interest: 'Tarih' },
  { label: 'Doğa Rotası', icon: 'leaf-outline', tint: '#1E9E6A', interest: 'Doğa' },
  { label: 'Şehir Turu', icon: 'walk-outline', tint: '#2F6BFF', interest: 'Karışık', mode: 'Yaya' },
];

const categories: ReadonlyArray<{ id: Intent; label: string; shortLabel?: string; icon: IconName }> = [
  { id: 'forYou', label: 'Tümü', icon: 'grid-outline' },
  { id: 'popular', label: 'Popüler', icon: 'flame-outline' },
  { id: 'history', label: 'Tarih', icon: 'business-outline' },
  { id: 'nature', label: 'Doğa', icon: 'leaf-outline' },
  { id: 'museums', label: 'Müzeler', shortLabel: 'Müze', icon: 'color-palette-outline' },
  { id: 'views', label: 'Manzara', icon: 'camera-outline' },
  { id: 'hidden', label: 'Saklı Köşeler', shortLabel: 'Saklı', icon: 'sparkles-outline' },
  { id: 'saved', label: 'Kaydedilenler', icon: 'bookmark-outline' },
];

const cappadociaArtwork: ImageSourcePropType = require('../../assets/experience/orvian-discover-cappadocia.webp');
const nearbyMascot: ImageSourcePropType = require('../../assets/experience/orvian-nearby-fox.webp');
const fallbackFeatures = seedPlaces.filter(({ id }) => id === 'sardes' || id === 'bafa-park');
const manisaFeatures = seedPlaces.filter(({ id }) => id === 'sardes' || id === 'spil');
const sultanPlace: Place = {
  id: 'wd-Q7636705', name: 'Hafsa Sultan Camii', district: 'Şehzadeler', region: 'Manisa', regionKeys: ['Manisa', 'Şehzadeler'],
  country: 'Türkiye', category: 'Mimari miras', kind: 'Bilinen tarihî yer', typeLabel: 'Tarihî cami',
  description: 'Şehzadeler’deki Hafsa Sultan Külliyesi’nin tarihî camisi.',
  duration: '', coordinateLabel: '38.61064, 27.42731', verificationLabel: 'Wikidata · konum yaklaşık',
  sourceUrl: 'https://www.wikidata.org/wiki/Q7636705', icon: 'moon-outline', color: '#8674B5',
  mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
};
const localArtwork: Partial<Record<string, ImageSourcePropType>> = {
  sardes: require('../../assets/experience/orvian-editorial-sardes.webp'),
  [sultanPlace.id]: require('../../assets/experience/orvian-editorial-sultan.webp'),
  spil: require('../../assets/experience/orvian-editorial-spil.webp'),
};
const popularCities = ['Manisa', 'İzmir', 'İstanbul', 'Ankara', 'Antalya', 'Nevşehir']
  .flatMap((name) => provinces.find((province) => province.name === name) ?? []);

const recommendedRoutes = [
  { id: 'izmir-bodrum', title: 'Bodrum', source: require('../../assets/experience/orvian-route-bodrum.webp') },
  { id: 'bafa-lake', title: 'Bafa Gölü', source: require('../../assets/experience/orvian-route-bafa.webp') },
  { id: 'manisa-loop', title: 'Sardes', source: require('../../assets/experience/orvian-route-sardes.webp') },
] as const;

/** Öne Çıkanlar baş kartı adayları: seçki rotaları, konumu rotanın varış yerinden. */
const leadRoutes = ([
  { id: 'cappadocia-walk', title: 'Kapadokya', province: 'Nevşehir', placeId: 'goreme', source: cappadociaArtwork },
  { id: 'izmir-bodrum', title: 'Bodrum', province: 'Muğla', placeId: 'bodrum-castle', source: recommendedRoutes[0].source },
  { id: 'bafa-lake', title: 'Bafa Gölü', province: 'Aydın', placeId: 'bafa-park', source: recommendedRoutes[1].source },
  { id: 'manisa-loop', title: 'Sardes', province: 'Manisa', placeId: 'sardes', source: recommendedRoutes[2].source },
  { id: 'karadeniz-road', title: 'Sümela', province: 'Trabzon', placeId: 'sumela', source: require('../../assets/places/commons-sumela.jpg') as ImageSourcePropType },
]).flatMap((route) => {
  const place = seedPlaces.find(({ id }) => id === route.placeId);
  const point = place && getPlaceCoordinates(place);
  return point ? [{ ...route, point }] : [];
});

type EditorialTile = { label: string; image: ImageSourcePropType; colors: readonly [string, string, string] };
const editorialShortcuts: Record<'nature' | 'history' | 'city' | 'plan', EditorialTile> = {
  nature: { label: 'Doğa', image: require('../../assets/animations/shortcut-nature.webp'), colors: ['#E3F5E8', '#D9EEE5', '#F3F4FB'] },
  history: { label: 'Tarih', image: require('../../assets/animations/shortcut-history.webp'), colors: ['#FFF4E8', '#FBE4DA', '#FAF3F8'] },
  city: { label: 'Şehir', image: require('../../assets/animations/shortcut-city.webp'), colors: ['#EBE7FB', '#E9E3FA', '#F7F4FE'] },
  plan: { label: 'Rota Planla', image: require('../../assets/animations/shortcut-plan.webp'), colors: ['#FCEAF3', '#F4E9FB', '#FAF7FF'] },
};

const routeArt: Record<string, ImageSourcePropType> = {
  'izmir-bodrum': recommendedRoutes[0].source,
  'bafa-lake': recommendedRoutes[1].source,
  'manisa-loop': recommendedRoutes[2].source,
  'karadeniz-road': require('../../assets/places/commons-sumela.jpg'),
  'cappadocia-walk': require('../../assets/places/commons-pasabag.jpg'),
};
const routeNames: Partial<Record<string, string>> = {
  'manisa-loop': 'Spil Dağı ve Sardes',
  'izmir-bodrum': 'İzmir’den Bodrum’a',
  'bafa-lake': 'Bafa Gölü Rotası',
  'karadeniz-road': 'Sümela ve Rize',
  'cappadocia-walk': 'Kapadokya Yürüyüşü',
};

const ROUTE_WIDTH = 145;
const ROUTE_GAP = 9;

/** true'ya geçişi `delayMs` geciktirir, false'a geçiş hemen. İlk açılışta gecikme yok. */
function useSettledTrue(value: boolean, delayMs: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (!value) { setSettled(false); return undefined; }
    const timer = setTimeout(() => setSettled(true), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return value && settled;
}

function ActionTile({ tile, active, index, largeText, onPress }: {
  tile: EditorialTile; active:boolean; index: number; largeText: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [styles.action, largeText && styles.actionLarge, pressed && styles.pressed]}>
    <View pointerEvents="none" style={styles.actionSurface}>
      <LinearGradient colors={tile.colors} start={{ x: 0.06, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.actionGlow} />
    </View>
    <View style={[styles.actionImage,largeText&&styles.actionImageLarge]}>
      <ShortcutArt source={tile.image} index={index} active={active}/>
    </View>
    <Text style={styles.actionText} numberOfLines={2} maxFontSizeMultiplier={1.65}>{tx(tile.label)}</Text>
  </Pressable>;
}

function CategoryTile({ label, accessibleLabel, icon, active, width, onPress }: {
  label: string; accessibleLabel?: string; icon: IconName; active: boolean; width?: number; onPress: () => void;
}) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={accessibleLabel ?? label} onPress={onPress}
    style={({ pressed }) => [styles.category, width === undefined ? styles.sheetCategory : { width }, active && styles.categoryActive, pressed && styles.pressed]}>
    <Ionicons name={icon} size={21} color={active ? travel.inverse : travel.ink} />
    <Text style={[styles.categoryText, active && styles.categoryTextActive]} numberOfLines={2}>{tx(label)}</Text>
  </Pressable>;
}

/** Yakınında kartı: fotoğraf, ad, uzaklık; fotoğrafın sağ üstünde kaydet. */
const NearbyCard = memo(function NearbyCard({ place, distance, saved, loadPhoto, onOpen, onSave }: {
  place: Place; distance?: number; saved: boolean; loadPhoto: boolean; onOpen: (place: Place) => void; onSave: (place: Place) => void;
}) {
  const { source } = usePlacePhoto(place, loadPhoto);
  const meta = placeMeta(place, distance);
  return <View style={styles.nearCard}>
    <Pressable accessibilityRole="button" accessibilityLabel={place.name + (meta ? ', ' + meta : '')} onPress={() => onOpen(place)}
      style={({ pressed }) => [styles.nearPress, pressed && styles.pressed]}>
      <PlaceArtwork source={localArtwork[place.id] ?? source} icon={place.icon} style={styles.nearPhoto} />
      <View style={styles.nearCopy}>
        <Text style={styles.nearTitle} numberOfLines={2}>{tx(place.name)}</Text>
        <View style={styles.nearMetaRow}>
          <Ionicons name="location-outline" size={13} color={travel.muted} />
          <Text style={styles.nearMeta} numberOfLines={1}>{distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : place.district || place.region}</Text>
        </View>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }} accessibilityLabel={place.name + (saved ? ' kaydını kaldır' : ' kaydet')}
      onPress={() => { haptics.selection(); onSave(place); }} style={styles.nearSave}>
      <View style={[styles.nearSaveGlyph, saved && styles.nearSaved]}>
        <Ionicons name={saved ? 'heart' : 'heart-outline'} size={18} color={saved ? travel.inverse : travel.ink} />
      </View>
    </Pressable>
  </View>;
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
        <Text style={styles.routeTitle} numberOfLines={2}>{tx(title)}</Text>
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
  screen: { flex: 1, backgroundColor: '#F5F4FC' },
  backdrop: { overflow: 'hidden' },
  greenCloud: { position: 'absolute', right: -8, top: -43, height: 110, borderBottomLeftRadius: 92, transform: [{ rotate: '7deg' }] },
  blueCloud: { position: 'absolute', left: -65, bottom: -83, width: 180, height: 136, borderRadius: 67, transform: [{ rotate: '17deg' }] },
  column: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  action: { flex: 1, minWidth: 0, minHeight: 78, aspectRatio: 1.02, paddingTop: 4, paddingBottom: 6,
    alignItems: 'center', justifyContent: 'space-around', borderRadius: 24, borderCurve: 'continuous',
    backgroundColor: '#F4F2FC', ...cardShadowSoft },
  actionLarge: { minHeight: 104 },
  actionSurface: { ...StyleSheet.absoluteFill, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFFDB' },
  actionGlow: { position: 'absolute', top: -16, left: -13, width: '84%', height: '90%', borderRadius: 25,
    transform: [{ rotate: '-24deg' }], backgroundColor: '#FFFFFF55' },
  actionImage: { width: '76%', height: '66%', maxHeight: 86, minHeight: 43 },
  actionImageLarge: { height: 47 },
  actionText: { color: '#100F28', fontSize: 11.5, lineHeight: 14, fontWeight: '800',
    paddingHorizontal: 2, textAlign: 'center' },
  editorialFeature: { marginTop: 26, marginHorizontal: -8 },
  editorialRoutes: { marginTop: 25 },
  locationNotice: { marginTop: 12, borderRadius: 20, padding: 12, gap: 9 },
  sectionTitle: { color: '#15142B', fontSize: 27, lineHeight: 34, fontWeight: '900', letterSpacing: -0.65 },
  placeShelf: { marginTop: 26, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#EAE5F5' },
  placeShelfHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 94, paddingHorizontal: 17, paddingVertical: 9, gap: 8 },
  shelfTitle: { flex: 1, minWidth: 0, gap: 2, zIndex: 1 },
  shelfCity: { color: '#5E5578', fontSize: 14, lineHeight: 19, fontWeight: '600' },
  shelfMascot: { width: '27%', maxWidth: 120, height: 78 },
  shelfMapText: { fontSize: 14, lineHeight: 19, fontWeight: '800', color: '#4934A5' },
  placeShelfRows: { paddingHorizontal: 12 },
  shelfEmpty: { color: travel.muted, fontSize: 14, lineHeight: 20, paddingHorizontal: 8, paddingVertical: 14 },
  shelfAll: { minHeight: 52, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E9E4F1',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, gap: 12 },
  ideas: { gap: 9, paddingHorizontal: 18, paddingVertical: 2 },
  idea: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 15, borderRadius: 23,
    borderCurve: 'continuous', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FFFFFF', ...cardShadowSoft },
  ideaIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  ideaText: { color: travel.ink, fontSize: 14, fontWeight: '800' },
  nearCard: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ECE7F4' },
  nearPress: { flex: 1, minWidth: 0, minHeight: 73, flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 11 },
  nearPhoto: { width: 60, height: 55, borderRadius: 13, borderCurve: 'continuous' },
  nearCopy: { flex: 1, minWidth: 0, gap: 4 },
  nearTitle: { color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '800', letterSpacing: -0.2 },
  nearMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  nearMeta: { flexShrink: 1, color: travel.muted, fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  nearSave: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  nearSaveGlyph: { width: 33, height: 33, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EDFD' },
  nearSaved: { backgroundColor: travel.pine },
  citySheet: { gap: 13, paddingBottom: 6 },
  citySearch: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, gap: 10,
    backgroundColor: '#FFFFFF', borderColor: '#EAE4F5', borderWidth: 1, borderRadius: 27 },
  citySearchText: { color: '#625A75', fontSize: 15, lineHeight: 21, fontWeight: '600' },
  currentCity: { minHeight: 76, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10, borderRadius: 23, backgroundColor: '#EEE9FA' },
  currentCityIcon: { width: 41, height: 41, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FBF9FF' },
  cityKicker: { color: '#605681', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  currentCityName: { color: '#18152C', fontSize: 18, lineHeight: 22, fontWeight: '900' },
  cityWeather: { minWidth: 48, minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, paddingHorizontal: 7 },
  citySectionTitle: { color: '#17152B', fontSize: 17, lineHeight: 22, fontWeight: '900', marginTop: 6 },
  cityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cityPill: { minHeight: 44, flexDirection: 'row', paddingHorizontal: 13, justifyContent: 'center', alignItems: 'center', gap: 6,
    borderRadius: 19, backgroundColor: '#FFFFFF', borderColor: '#E8E2F2', borderWidth: 1 },
  cityPillOn: { backgroundColor: '#EDE6FF', borderColor: '#D8C9F7' },
  cityPillText: { color: '#292042', fontSize: 14, fontWeight: '700' },
  category: { minHeight: 53, gap: 3, alignItems: 'center', justifyContent: 'center', padding: 3, borderRadius: 15, borderCurve: 'continuous',
    backgroundColor: '#F6F0FFE8', borderWidth: 1, borderColor: '#FFFFFF', ...cardShadowSoft },
  categoryActive: { backgroundColor: travel.pine, borderColor: travel.pine },
  categoryText: { color: travel.ink, fontSize: 10.5, fontWeight: '800', textAlign: 'center' },
  categoryTextActive: { color: travel.inverse },
  filtersSheet: { gap: 13, paddingVertical: 3 },
  filterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sheetCategory: { flexGrow: 1, flexBasis: '29%', minHeight: 61 },
  routes: { gap: ROUTE_GAP, paddingHorizontal: 18, paddingVertical: 2 },
  route: { width: ROUTE_WIDTH, height: 104, borderRadius: 16, borderCurve: 'continuous', ...cardShadowSoft },
  routeLink: { flex: 1, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night, justifyContent: 'flex-end' },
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
