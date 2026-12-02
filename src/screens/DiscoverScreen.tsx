import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import { LocationProbe } from '../components/LocationProbe';
import { PhotoCredit } from '../components/PhotoCredit';
import { PlaceInsights, placeImage, usePlaceSummary } from '../components/PlaceInsights';
import { useVisitCelebration } from '../components/PassportStamp';
import { PlacePhotoGallery } from '../components/PlacePhotoGallery';
import { TravelButton, TravelMaterial, TravelPanel, TravelScreen, travel } from '../components/TravelUI';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { useUserPlacePhotos } from '../components/useUserPlacePhotos';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { brandSymbol } from '../data/entryArtwork';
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

type Intent = 'forYou' | 'hidden' | 'museums' | 'views' | 'history' | 'nature' | 'saved';

/** Taramanın kısmi sonuçları ekrana en çok bu aralıkla yansır. */
const PARTIAL_MS = 1_000;
const PAGE = 10;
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

export function DiscoverScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const focused = useIsFocused();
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
  const { location, status: locationStatus } = useCurrentLocation();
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
      if (visitedSet.has(place.id)) score -= 4;
      score += Math.max(0, 3 - distance / 10_000) - index * 0.02;
      return { place, score, image: Boolean(image) };
    });
    // Kartlar büyük fotoğraflı: fotoğrafı olanlar önce.
    return scored.sort((a, b) => Number(b.image) - Number(a.image) || b.score - a.score).slice(0, 3).map(({ place }) => place);
  }, [all, indoorDay, brightDay, visitedSet]);
  const pick = picks[0];

  const [intent, setIntent] = useState<Intent>('forYou');
  const [pageSize, setPageSize] = useState(PAGE);
  // "Kaydettiklerim" dışında kayıt listesi değişince filtre yeniden çalışmaz.
  const intentSaved = intent === 'saved' ? savedSet : undefined;
  const feed = useMemo(() => {
    const matches = all.map(({ place }) => place).filter((place) => matchesIntent(place, intent, intentSaved ?? new Set()));
    return intent === 'forYou' && matches.length > 1 ? matches.filter((place) => place.id !== pick?.id) : matches;
  }, [all, intent, intentSaved, pick]);
  const searchable = useMemo(() => all.map(({ place }) => place), [all]);

  /* ── Sabit geri çağrılar (memo bileşenler bunlar sayesinde yeniden çizilmez) ── */
  const [selected, setSelected] = useState<Place | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const placeAfterSearch = useRef<Place | null>(null);
  const openPlace = useCallback((place: Place) => { haptics.light(); setSelected(place); }, []);
  const savePlace = useCallback((place: Place) => toggleSaved(place.id), [toggleSaved]);
  const chooseIntent = useCallback((next: Intent) => { setIntent(next); setPageSize(PAGE); }, []);
  const openSearch = useCallback(() => setSearchOpen(true), []);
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

  function showOnMap(place: Place) { setSelected(null); navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() }); }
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
      locating={probing && locationStatus === 'locating'} onSearch={openSearch} onWeather={openWeather} onLocate={locateMe}
      onProfile={() => navigation.navigate('Profil')} onFeed={() => navigation.navigate('Akış')} />
  );
  const turkeyRoutes = useMemo(() => routeExamples.filter((route) => routeArt[route.id]), []);
  const savedRoutes = useMemo(() => new Set(savedRouteIds), [savedRouteIds]);
  const openRoute = useCallback((id: string) => { haptics.selection(); requestRoutePlan(id); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const showSaved = useCallback(() => { haptics.selection(); chooseIntent('saved'); }, [chooseIntent]);

  return <>
    {focused ? <StatusBar style="dark" /> : null}
    {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <TravelScreen hero={intro} topColor="#EFE8FC"
      refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={travel.ink}
        colors={[travel.ink]} onRefresh={refresh} />}>
      {/* Kısayollar: dört kutu */}
      <View style={styles.shortcuts}>
        <Shortcut label="Harita" icon="map-outline" primary onPress={() => navigation.navigate('Harita')} />
        <Shortcut label="Rota Planla" icon="git-branch-outline" onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
        <Shortcut label="Gezilerim" icon="briefcase-outline" onPress={() => navigation.navigate('Geziler')} />
        <Shortcut label="Kaydedilenler" icon="bookmark-outline" onPress={showSaved} />
      </View>

      {probing && locationStatus === 'unavailable' ? <TravelPanel style={styles.locationNotice}>
        <Text style={styles.caption}>Konumuna ulaşılamadı. Aramadan bir şehir seçebilirsin.</Text>
        <TravelButton secondary title="Konum ayarları" onPress={() => { setProbing(false); void Linking.openSettings(); }} />
      </TravelPanel> : null}

      {/* Günün önerisi: en iyi üç yer, kaydırmalı */}
      {picks.length ? <View style={styles.section}>
        <SectionHeading title="Günün Önerisi" action="Haritada gör" onAction={() => navigation.navigate('Harita')} />
        <FeaturedCarousel places={picks} distances={broad ? undefined : distances} onOpen={openPlace} />
      </View> : loading ? <View style={styles.featureSkeleton} accessible accessibilityLabel="Öneriler hazırlanıyor" /> : null}

      {/* Keşif kategorileri */}
      <View style={styles.section}>
        <SectionHeading title="Keşif Kategorileri" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories} style={styles.bleed}
          accessibilityRole="tablist">
          {categories.map((item) => <CategoryTile key={item.id} label={item.label} icon={item.icon} active={item.id === intent}
            onPress={() => { haptics.selection(); chooseIntent(item.id); }} />)}
        </ScrollView>
      </View>

      {/* Senin için rotalar */}
      {turkeyRoutes.length ? <View style={styles.section}>
        <SectionHeading title="Senin İçin Rotalar" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.routes} style={styles.bleed}
          snapToInterval={ROUTE_WIDTH + 12} decelerationRate="fast">
          {turkeyRoutes.map((route) => <RouteCard key={route.id} route={route} saved={savedRoutes.has(route.id)}
            onOpen={openRoute} onSave={toggleSavedRoute} />)}
        </ScrollView>
      </View> : null}

      {/* Seçili kategoriye göre yakındaki yerler */}
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{intent === 'saved' ? 'Kaydedilenler' : intent === 'forYou' ? 'Yakınındaki Yerler'
            : categories.find((item) => item.id === intent)?.label ?? 'Yerler'}</Text>
          {loading ? <ActivityIndicator size="small" color={travel.muted} /> : <Text style={styles.caption}>{feed.length.toLocaleString('tr-TR')} yer</Text>}
        </View>
        {feed.length ? <PlaceList places={feed} pageSize={pageSize} broad={broad} distances={distances}
          savedIds={savedSet} visitedIds={visitedSet} onOpen={openPlace} onSave={savePlace} /> : (
          <TravelPanel style={styles.empty}>
            <Text style={styles.emptyTitle}>{loading ? 'Yakındaki yerler aranıyor'
              : intent === 'saved' ? 'Bu bölgede kaydettiğin yer yok' : 'Bu kategoride yer bulunamadı'}</Text>
            {!loading ? <Text style={styles.caption}>{status === 'error' ? 'Yenilemek için ekranı aşağı çek.'
              : 'Başka bir kategori veya bölge seçebilirsin.'}</Text> : null}
          </TravelPanel>
        )}
        {feed.length > pageSize ? <TravelButton secondary icon="chevron-down" title="Daha fazla göster" onPress={showMore} style={styles.more} /> : null}
      </View>

      <Text style={styles.credit}>© OpenStreetMap katkıcıları · Wikidata · Wikipedia · Open-Meteo · Fotoğraflar: Wikimedia Commons katkıcıları</Text>
    </TravelScreen>

    <Sheet title={selected?.name ?? ''} visible={Boolean(selected)} onClose={closeDetail} appearance="minimal">
      {selected ? <PlaceSheetBody key={selected.id} place={selected} distance={distances.get(selected.id)} saved={savedSet.has(selected.id)} visited={visitedSet.has(selected.id)}
        planned={plannedPlaceIds.includes(selected.id)}
        nearby={all.filter(({ place, distance }) => place.id !== selected.id && distance < 30_000).slice(0, 6).map(({ place }) => place)}
        onSave={() => toggleSaved(selected.id)} onVisited={() => {
          if (visitedSet.has(selected.id)) haptics.light(); else celebrateVisit(selected);
          toggleVisited(selected.id);
        }}
        onPlan={() => togglePlanned(selected.id)} onMap={() => showOnMap(selected)} onDirections={() => directionsTo(selected)} onOpenNearby={setSelected} /> : null}
    </Sheet>

    <QuietSearchSheet title="Yer ara" appearance="minimal" visible={searchOpen} region={region} places={searchable} placeholder="Yer, şehir, müze veya adres"
      savedIds={savedPlaceIds} onSave={savePlace} onClose={closeSearch} onDismiss={onSearchDismiss}
      onPlace={onSearchPlace} onLocation={onSearchLocation} leadingAction={searchLeading} />

    <QuietWeatherSheet appearance="minimal" location={locationLabel} report={report} loading={Boolean(weather?.loading)} stale={Boolean(weather?.stale)}
      visible={weatherOpen} onClose={closeWeather} onRetry={retryWeather} />
  </>;
}

/* ───────────── Parçalar ───────────── */

const QuietSearchSheet = memo(SearchSheet);
const QuietWeatherSheet = memo(WeatherForecastSheet);

/*
 * KEŞFET (2 Aralık 2026, kullanıcının verdiği tasarıma göre):
 *   [simge] Veyora                         (profil)
 *   [📍 Manisa ⌄]                     [⛅ 6° Kapalı]
 *   Keşfet,                      ╭~~ manzara (sağa taşar,
 *   planla,                      │   sola doğru zemine erir)
 *   yola çık.  (mor)
 *   açıklama
 *   [🔍 Şehir, mekân veya rota ara        | ⌖ ]
 *   [Harita] [Rota Planla] [Gezilerim] [Kaydedilenler]
 *   Günün Önerisi — kaydırmalı büyük fotoğraf kartları, noktalar
 *   Keşif Kategorileri — simgeli kutular (seçili mor)
 *   Senin İçin Rotalar — fotoğraflı rota kartları
 *   Yakınındaki Yerler — seçili kategoriye göre liste
 * Tasarımdaki zil ve "Lezzet/Kamp" konmadı: uygulamada bildirim ve o kategorilerde veri yok (çalışmayan öğe konmaz).
 */
const categories: ReadonlyArray<{ id: Intent; label: string; icon: IconName }> = [
  { id: 'forYou', label: 'Tümü', icon: 'grid-outline' },
  { id: 'history', label: 'Tarih', icon: 'business-outline' },
  { id: 'nature', label: 'Doğa', icon: 'leaf-outline' },
  { id: 'views', label: 'Manzara', icon: 'camera-outline' },
  { id: 'museums', label: 'Müzeler', icon: 'color-palette-outline' },
  { id: 'hidden', label: 'Saklı Köşeler', icon: 'sparkles-outline' },
];

/** Hazır Türkiye rotalarının kapak fotoğrafları (Wikimedia Commons; kaynaklar assets/places/README.md). */
const routeArt: Record<string, ImageSourcePropType> = {
  'izmir-bodrum': require('../../assets/places/lake-bafa.jpg'),
  'manisa-loop': require('../../assets/places/commons-spil.jpg'),
  'karadeniz-road': require('../../assets/places/commons-sumela.jpg'),
  'cappadocia-walk': require('../../assets/places/commons-pasabag.jpg'),
};
const heroArt = require('../../assets/experience/cover-trail.jpg');
const ROUTE_WIDTH = 232;

function DiscoverIntro({ city, nearMe, showWeather, report, locating, profileName, profilePhotoUri, onSearch, onWeather, onLocate, onProfile, onFeed }: {
  city: string; nearMe: boolean; showWeather: boolean; report?: WeatherReport; locating: boolean; profileName: string; profilePhotoUri?: string;
  onSearch: () => void; onWeather: () => void; onLocate: () => void; onProfile: () => void; onFeed: () => void;
}) {
  const current = report?.current;
  const { width } = useWindowDimensions();
  const artWidth = Math.min(width * 0.62, 420);
  return <View style={styles.intro}>
    <View style={styles.topBar}>
      <View style={styles.wordmark} accessible accessibilityRole="header" accessibilityLabel="Veyora, Keşfet">
        <Image source={brandSymbol} style={styles.brandIcon} accessible={false} />
        <Text style={styles.wordmarkText}>Veyora</Text>
      </View>
      <View style={styles.topActions}>
        {/* Akış alt çubuktan kalktı (tasarımdaki zilin yeri): gezgin paylaşımları buradan açılır. */}
        <Pressable accessibilityRole="button" accessibilityLabel="Akış: gezgin paylaşımları" onPress={() => { haptics.selection(); onFeed(); }}
          style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
          <Ionicons name="albums-outline" size={22} color={travel.ink} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Profil" onPress={onProfile} style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}>
          {profilePhotoUri ? <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} />
            : <Text style={styles.avatarText}>{profileInitials(profileName)}</Text>}
        </Pressable>
      </View>
    </View>

    <View style={styles.context}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Bölgeyi değiştir, ' + city} onPress={onSearch}
        style={({ pressed }) => [styles.pill, styles.locationPill, pressed && styles.pressed]}>
        <Ionicons name={nearMe ? 'navigate-outline' : 'location-outline'} size={20} color={travel.pine} />
        <Text style={styles.pillText} numberOfLines={1}>{city}</Text>
        <Ionicons name="chevron-down" size={16} color={travel.ink} />
      </Pressable>
      {showWeather ? <Pressable accessibilityRole="button" accessibilityLabel={current
        ? 'Hava durumu, ' + current.temperature + ' derece, ' + current.label : 'Hava durumu'}
        onPress={onWeather} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
        <Ionicons name={weatherIcon(report)} size={22} color={travel.pine} />
        {current ? <Text style={styles.weatherValue}>{current.temperature}°</Text> : null}
        <Text style={styles.weatherLabel} numberOfLines={1}>{current?.label ?? 'Hava'}</Text>
      </Pressable> : null}
    </View>

    {/* Kapak: solda başlık, sağda kenara taşan ve sola doğru zemine eriyen manzara */}
    <View style={styles.hero}>
      <View pointerEvents="none" style={[styles.heroArt, { width: artWidth }]}>
        <Image source={heroArt} resizeMode="cover" style={styles.cover} accessible={false} />
        <LinearGradient colors={[travel.background, '#F8F5FEB0', '#F8F5FE00']} locations={[0, 0.28, 0.6]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['#F8F5FE00', '#F8F5FE00', travel.background]} locations={[0, 0.72, 1]} style={StyleSheet.absoluteFill} />
      </View>
      <Text accessibilityRole="header" style={styles.heroTitle}>Keşfet,{'\n'}planla,{'\n'}<Text style={styles.heroAccent}>yola çık.</Text></Text>
      <Text style={styles.heroLead}>Yeni rotalar, saklı duraklar ve unutulmaz yerler seni bekliyor.</Text>
    </View>

    <View style={styles.searchBar}>
      <Pressable accessibilityRole="search" accessibilityLabel="Şehir, mekân veya rota ara" onPress={onSearch} style={styles.searchAction}>
        <Ionicons name="search" size={22} color={travel.ink} />
        <Text style={styles.searchText} numberOfLines={1}>Şehir, mekân veya rota ara</Text>
      </Pressable>
      {!nearMe ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma göre öner" accessibilityState={{ busy: locating, disabled: locating }}
        disabled={locating} onPress={onLocate} style={styles.locate}>
        {locating ? <ActivityIndicator size="small" color={travel.ink} /> : <Ionicons name="locate-outline" size={22} color={travel.ink} />}
      </Pressable> : null}
    </View>
  </View>;
}

function Shortcut({ label, icon, onPress, primary }: { label: string; icon: IconName; onPress: () => void; primary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptics.light(); onPress(); }}
    style={({ pressed }) => [styles.shortcut, primary && styles.shortcutPrimary, pressed && styles.pressed]}>
    <Ionicons name={icon} size={26} color={travel.ink} />
    <Text style={styles.shortcutText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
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

function CategoryTile({ label, icon, active, onPress }: { label: string; icon: IconName; active: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.category, active && styles.categoryActive, pressed && styles.pressed]}>
    <Ionicons name={icon} size={24} color={active ? travel.inverse : travel.ink} />
    <Text style={[styles.categoryText, active && styles.categoryTextActive]} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

/** Günün önerisi: tam genişlik, sayfa sayfa kayan büyük fotoğraf kartları; altında noktalar. */
const FeaturedCarousel = memo(function FeaturedCarousel({ places, distances, onOpen }: {
  places: Place[]; distances?: Map<string, number>; onOpen: (place: Place) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width, 740) - 36;
  const [page, setPage] = useState(0);
  return <View>
    <ScrollView horizontal pagingEnabled={false} snapToInterval={cardWidth + 12} decelerationRate="fast" showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.featureRow} style={styles.bleed}
      onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / (cardWidth + 12)))}>
      {places.map((place, index) => <FeaturedPlace key={place.id} place={place} width={cardWidth} badge={index === 0 ? 'Günün keşfi' : place.details?.unesco ? 'UNESCO' : 'Öne çıkan'}
        distance={distances?.get(place.id)} onOpen={onOpen} />)}
    </ScrollView>
    {places.length > 1 ? <View style={styles.dots} accessible accessibilityLabel={(page + 1) + ' / ' + places.length}>
      {places.map((place, index) => <View key={place.id} style={[styles.dot, index === page && styles.dotActive]} />)}
    </View> : null}
  </View>;
});

const FeaturedPlace = memo(function FeaturedPlace({ place, distance, width, badge, onOpen }: {
  place: Place; distance?: number; width: number; badge: string; onOpen: (place: Place) => void;
}) {
  const { source } = usePlacePhoto(place);
  return <Pressable accessibilityRole="button" accessibilityLabel={badge + ', ' + place.name + ', ' + placeMeta(place, distance)} onPress={() => onOpen(place)}
    style={({ pressed }) => [styles.feature, { width }, pressed && styles.pressed]}>
    <PlaceArtwork source={source} icon={place.icon} style={styles.featureArt} />
    <LinearGradient pointerEvents="none" colors={['#1C103500', '#1C103522', '#1C1035E6']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.badge}>
      <Ionicons name="sparkles-outline" size={14} color={travel.ink} />
      <Text style={styles.badgeText}>{badge}</Text>
    </View>
    <View style={styles.featureCaption}>
      <View style={styles.rowCopy}>
        <Text style={styles.featureTitle} numberOfLines={2}>{place.name}</Text>
        <View style={styles.featureMetaRow}>
          <Ionicons name="location-outline" size={15} color={travel.inverse} />
          <Text style={styles.featureMeta} numberOfLines={1}>{placeMeta(place, distance)}</Text>
        </View>
      </View>
      <View style={styles.featureArrow}><Ionicons name="arrow-forward" size={22} color={travel.ink} /></View>
    </View>
  </Pressable>;
});

/** Hazır rota kartı: kapak fotoğrafı, ad, uzaklık; sağ üstte kaydet. Dokununca haritada rota planı açılır. */
function RouteCard({ route, saved, onOpen, onSave }: { route: RouteExample; saved: boolean; onOpen: (id: string) => void; onSave: (id: string) => void }) {
  const [name, detail] = route.title.split(' · ');
  return <View style={styles.route}>
    <Pressable accessibilityRole="button" accessibilityLabel={route.title + ', ' + route.tollFree.distance + '. Rotayı haritada aç'} onPress={() => onOpen(route.id)}
      style={({ pressed }) => [styles.routeLink, pressed && styles.pressed]}>
      <Image source={routeArt[route.id]} resizeMode="cover" style={styles.cover} accessible={false} />
      <LinearGradient pointerEvents="none" colors={['#1C103500', '#1C1035D9']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.routeCaption}>
        <Text style={styles.routeTitle} numberOfLines={1}>{detail ?? name}</Text>
        <Text style={styles.routeMeta} numberOfLines={1}>{name} · {route.tollFree.distance.replace('≈ ', '')}</Text>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }} accessibilityLabel={saved ? 'Rotayı kayıtlardan çıkar' : 'Rotayı kaydet'}
      hitSlop={6} onPress={() => { haptics.light(); onSave(route.id); }} style={styles.routeSave}>
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={18} color={travel.inverse} />
    </Pressable>
  </View>;
}

function placeMeta(place: Place, distance?: number) {
  return [place.district || place.region, distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : ''].filter(Boolean).join(' · ');
}

function PlaceArtwork({ source, icon, style, label }: {
  source?: ImageSourcePropType; icon: IconName; style: StyleProp<ViewStyle>; label?: string;
}) {
  const uri = source ? Image.resolveAssetSource(source)?.uri : undefined;
  const [failed, setFailed] = useState<string>();
  return <View style={[styles.artwork, style]}>
    {source && uri !== failed ? <Image source={source} resizeMode="cover" style={styles.cover}
      accessible={Boolean(label)} accessibilityLabel={label} onError={() => setFailed(uri)} />
      : <Ionicons name={icon} size={23} color={travel.faint} />}
  </View>;
}

type PlaceActionProps = { place: Place; distance?: number; saved: boolean; onOpen: (place: Place) => void; onSave: (place: Place) => void };

const PlaceList = memo(function PlaceList({ places, pageSize, broad, distances, savedIds, visitedIds, onOpen, onSave }: {
  places: Place[]; pageSize: number; distances: Map<string, number>; broad: boolean; savedIds: Set<string>; visitedIds: Set<string>;
  onOpen: (place: Place) => void; onSave: (place: Place) => void;
}) {
  return <TravelPanel style={styles.placeGroup}>{places.slice(0, pageSize).map((place, index) => <PlaceRow key={place.id} place={place} first={index === 0}
    distance={broad ? undefined : distances.get(place.id)} saved={savedIds.has(place.id)} visited={visitedIds.has(place.id)}
    onOpen={onOpen} onSave={onSave} />)}</TravelPanel>;
});

const PlaceRow = memo(function PlaceRow({ place, distance, saved, visited, onOpen, onSave, first }: PlaceActionProps & { visited: boolean; first: boolean }) {
  const { source } = usePlacePhoto(place);
  return <View style={[styles.placeRow, !first && styles.rowDivider]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[place.name, place.typeLabel ?? place.category, visited ? 'Gidildi' : undefined].filter(Boolean).join(', ')}
      onPress={() => onOpen(place)} style={({ pressed }) => [styles.rowOpen, pressed && styles.pressed]}>
      <PlaceArtwork source={source} icon={place.icon} style={styles.thumb} />
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle} numberOfLines={2}>{place.name}</Text>
        <Text style={styles.caption} numberOfLines={1}>{[place.typeLabel ?? place.category, placeMeta(place, distance)].filter(Boolean).join(' · ')}</Text>
      </View>
      {visited ? <Ionicons name="checkmark-circle-outline" size={17} color={travel.muted} /> : null}
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }} accessibilityLabel={saved ? place.name + ' kaydını kaldır' : place.name + ' kaydet'}
      onPress={() => onSave(place)} style={({ pressed }) => [styles.rowSave, pressed && styles.pressed]}>
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={travel.ink} />
    </Pressable>
  </View>;
});

function PlaceSheetBody({ place, distance, saved, visited, planned, nearby, onSave, onVisited, onPlan, onMap, onDirections, onOpenNearby }: {
  place: Place; distance?: number; saved: boolean; visited: boolean; planned: boolean; nearby: Place[];
  onSave: () => void; onVisited: () => void; onPlan: () => void; onMap: () => void; onDirections: () => void; onOpenNearby: (place: Place) => void;
}) {
  const summary = usePlaceSummary(place);
  const { source, credit } = usePlacePhoto(place);
  const photos = useUserPlacePhotos(place.id);
  const [preview, setPreview] = useState<string>();
  const localPhoto = photos.find(({ uri }) => uri === preview) ?? photos[0];
  const point = getPlaceCoordinates(place);
  return <View style={styles.detail}>
    <View style={styles.media}>
      <PlaceArtwork source={localPhoto ? { uri: localPhoto.uri } : source} icon={place.icon} style={styles.detailArt} label={place.name + ' fotoğrafı'} />
      {credit && !localPhoto ? <PhotoCredit photo={credit} /> : null}
    </View>
    <Text style={styles.caption}>{[place.typeLabel ?? place.category, placeMeta(place, distance)].filter(Boolean).join(' · ')}</Text>
    {point ? <TravelButton title="Yol tarifi al" icon="navigate-outline" onPress={onDirections} /> : null}
    <View style={styles.detailActions}>
      <DetailAction icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıtlı' : 'Kaydet'} selected={saved} onPress={onSave} />
      <DetailAction icon={visited ? 'checkmark-circle' : 'flag-outline'} label={visited ? 'Gidildi' : 'Gittim'} selected={visited} onPress={onVisited} />
      <DetailAction icon={planned ? 'checkmark' : 'trail-sign-outline'} label={planned ? 'Rotada' : 'Rotaya ekle'} selected={planned} onPress={onPlan} />
      <DetailAction icon="map-outline" label="Haritada göster" onPress={onMap} />
    </View>
    <PlacePhotoGallery placeId={place.id} photos={photos} activeUri={localPhoto?.uri} onPreview={setPreview} />
    <PlaceInsights appearance="minimal" place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onOpenNearby} />
  </View>;
}

function DetailAction({ icon, label, selected, onPress }: { icon: IconName; label: string; selected?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.detailAction, selected && styles.detailSelected, pressed && styles.pressed]}>
    <TravelMaterial radius={23} />
    <Ionicons name={icon} size={18} color={travel.ink} />
    <Text style={styles.detailActionText}>{label}</Text>
  </Pressable>;
}

const cardShadowSoft = { shadowColor: '#1C1035', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 } as const;

const styles = StyleSheet.create({
  // Üst bölüm
  intro: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 8 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandIcon: { width: 48, height: 48, resizeMode: 'contain', borderRadius: 13 },
  wordmarkText: { fontSize: 32, lineHeight: 38, fontWeight: '800', color: travel.ink, letterSpacing: -1 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topButton: { width: 48, height: 48, borderRadius: 16, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, ...cardShadowSoft },
  avatar: { width: 48, height: 48, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine,
    borderWidth: 2, borderColor: '#FFFFFF', ...cardShadowSoft },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: travel.inverse, fontSize: 17, fontWeight: '800' },
  context: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 16, zIndex: 2 },
  pill: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 24, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, ...cardShadowSoft },
  locationPill: { flexShrink: 1, maxWidth: '58%' },
  pillText: { flexShrink: 1, color: travel.ink, fontSize: 17, fontWeight: '700' },
  weatherValue: { color: travel.ink, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  weatherLabel: { flexShrink: 1, color: travel.muted, fontSize: 14, fontWeight: '600' },
  hero: { minHeight: 236, justifyContent: 'center', marginTop: 6 },
  // Sağa taşar (sayfa boşluğu 18), soldaki köşeleri büyük yuvarlak: organik kenar.
  heroArt: { position: 'absolute', right: -18, top: -6, bottom: -8, overflow: 'hidden', borderTopLeftRadius: 130, borderBottomLeftRadius: 90 },
  heroTitle: { fontSize: 42, lineHeight: 46, fontWeight: '800', color: travel.ink, letterSpacing: -1.4, maxWidth: '62%' },
  heroAccent: { color: travel.pine },
  heroLead: { marginTop: 10, maxWidth: '62%', color: travel.muted, fontSize: 16, lineHeight: 22 },
  searchBar: { flexDirection: 'row', alignItems: 'center', minHeight: 60, marginTop: 14, borderRadius: 30, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line,
    shadowColor: '#1C1035', shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  searchAction: { flex: 1, minWidth: 0, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18 },
  searchText: { flexShrink: 1, color: travel.muted, fontSize: 16, fontWeight: '500' },
  locate: { width: 60, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: travel.line },
  // Kısayollar
  shortcuts: { flexDirection: 'row', gap: 10 },
  shortcut: { flex: 1, minWidth: 0, minHeight: 96, gap: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, ...cardShadowSoft },
  shortcutPrimary: { backgroundColor: travel.mint, borderColor: '#DCCFF5' },
  shortcutText: { color: travel.ink, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  locationNotice: { marginTop: 12, borderRadius: 22, padding: 12, gap: 9 },
  // Bölümler
  section: { marginTop: 28, gap: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
  sectionTitle: { flex: 1, color: travel.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.7 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 },
  seeAllText: { color: travel.muted, fontSize: 15, fontWeight: '500' },
  bleed: { marginHorizontal: -18 },
  // Günün önerisi
  featureRow: { gap: 12, paddingHorizontal: 18 },
  feature: { height: 236, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night, justifyContent: 'space-between',
    shadowColor: '#1C1035', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  featureArt: { ...StyleSheet.absoluteFill, backgroundColor: '#3B1F73' },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, margin: 14, paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: 16, backgroundColor: '#FFFFFFF0' },
  badgeText: { color: travel.ink, fontSize: 13, fontWeight: '600' },
  featureCaption: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, padding: 18 },
  featureTitle: { fontSize: 28, lineHeight: 32, color: travel.inverse, fontWeight: '800', letterSpacing: -0.8 },
  featureMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  featureMeta: { flexShrink: 1, color: '#FFFFFFE6', fontSize: 15, fontWeight: '500' },
  featureArrow: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  featureSkeleton: { height: 236, backgroundColor: travel.subtle, borderRadius: 28, marginTop: 28 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D9CFEA' },
  dotActive: { width: 24, backgroundColor: travel.pine },
  // Kategoriler
  categories: { gap: 10, paddingHorizontal: 18, paddingVertical: 4 },
  category: { width: 96, minHeight: 82, gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, ...cardShadowSoft },
  categoryActive: { backgroundColor: travel.pine, borderColor: travel.pine },
  categoryText: { color: travel.ink, fontSize: 13, fontWeight: '600' },
  categoryTextActive: { color: travel.inverse },
  // Rotalar
  routes: { gap: 12, paddingHorizontal: 18, paddingVertical: 4 },
  route: { width: ROUTE_WIDTH, height: 168, borderRadius: 24, borderCurve: 'continuous', ...cardShadowSoft },
  routeLink: { flex: 1, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night, justifyContent: 'flex-end' },
  routeCaption: { padding: 14, gap: 2 },
  routeTitle: { color: travel.inverse, fontSize: 19, fontWeight: '800', letterSpacing: -0.4 },
  routeMeta: { color: '#FFFFFFD9', fontSize: 13, fontWeight: '500' },
  routeSave: { position: 'absolute', top: 10, right: 10, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C103573' },
  // Liste (değişmedi)
  artwork: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  cover: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  placeGroup: { paddingHorizontal: 11, paddingVertical: 2, borderRadius: 27 },
  placeRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center' },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  rowOpen: { flex: 1, minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 10 },
  thumb: { width: 55, height: 51, borderRadius: 15, borderCurve: 'continuous' },
  rowCopy: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontSize: 15, lineHeight: 19, color: travel.ink, fontWeight: '700' },
  caption: { fontSize: 13, lineHeight: 18, color: travel.muted },
  rowSave: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 18, gap: 5, borderRadius: 24 },
  emptyTitle: { fontSize: 15, color: travel.ink, fontWeight: '700' },
  more: { marginTop: 2 },
  credit: { marginTop: 23, fontSize: 11, lineHeight: 16, color: travel.faint, textAlign: 'center' },
  // Yer sayfası (değişmedi)
  detail: { gap: 13 },
  media: { gap: 5 },
  detailArt: { width: '100%', aspectRatio: 1.7, borderRadius: 27, borderCurve: 'continuous', minHeight: 135, maxHeight: 320 },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  detailAction: { flexGrow: 1, flexBasis: '44%', padding: 8, minHeight: 46, flexDirection: 'row', gap: 6,
    alignItems: 'center', justifyContent: 'center', borderRadius: 23, borderCurve: 'continuous' },
  detailSelected: { backgroundColor: '#3B226732' },
  detailActionText: { flexShrink: 1, color: travel.ink, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  pressed: { opacity: 0.65 },
});
