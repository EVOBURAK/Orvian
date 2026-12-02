import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import { LocationProbe } from '../components/LocationProbe';
import { PhotoCredit } from '../components/PhotoCredit';
import { PlaceInsights, placeImage, usePlaceSummary } from '../components/PlaceInsights';
import { useVisitCelebration } from '../components/PassportStamp';
import { PlacePhotoGallery } from '../components/PlacePhotoGallery';
import { TravelButton, TravelIconButton, TravelMaterial, TravelPanel, TravelScreen, travel } from '../components/TravelUI';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { useUserPlacePhotos } from '../components/useUserPlacePhotos';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import { useDiscovery } from '../context/DiscoveryContext';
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
const intents: ReadonlyArray<{ id: Intent; label: string }> = [
  { id: 'forYou', label: 'Tümü' },
  { id: 'hidden', label: 'Saklı köşeler' },
  { id: 'museums', label: 'Müzeler' },
  { id: 'views', label: 'Manzara' },
  { id: 'history', label: 'Tarih' },
  { id: 'nature', label: 'Doğa' },
  { id: 'saved', label: 'Kaydettiklerim' },
];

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
    plannedPlaceIds, togglePlanned, requestRoutePlan, addRecentSearch, coordsVersion,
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
  const pick = useMemo(() => {
    let best: { place: Place; score: number } | null = null;
    all.forEach(({ place, distance }, index) => {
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
      if (!best || score > best.score) best = { place, score };
    });
    return (best as { place: Place } | null)?.place;
  }, [all, indoorDay, brightDay, visitedSet]);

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
    <DiscoverIntro city={cityLabel} nearMe={nearMe} showWeather={!broad} report={report}
      locating={probing && locationStatus === 'locating'} onSearch={openSearch} onWeather={openWeather} onLocate={locateMe} />
  );

  return <>
    {focused ? <StatusBar style="dark" /> : null}
    {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <TravelScreen hero={intro} topColor="#D8CEE8"
      refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={travel.ink}
        colors={[travel.ink]} onRefresh={refresh} />}>
      <View style={styles.shortcuts}>
        <TravelMaterial radius={28} />
        <Shortcut label="Harita" icon="map-outline" onPress={() => navigation.navigate('Harita')} />
        <Shortcut label="Rota planla" icon="trail-sign-outline" onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
        <Shortcut label="Gezilerim" icon="briefcase-outline" onPress={() => navigation.navigate('Geziler')} />
      </View>

      {probing && locationStatus === 'unavailable' ? <TravelPanel style={styles.locationNotice}>
        <Text style={styles.caption}>Konumuna ulaşılamadı. Aramadan bir şehir seçebilirsin.</Text>
        <TravelButton secondary title="Konum ayarları" onPress={() => { setProbing(false); void Linking.openSettings(); }} />
      </TravelPanel> : null}

      {pick ? <View style={styles.featureSection}>
        <Text accessibilityRole="header" style={styles.label}>Bugünün keşfi</Text>
        <FeaturedPlace key={pick.id} place={pick} saved={savedSet.has(pick.id)}
          distance={broad ? undefined : distances.get(pick.id)} onOpen={openPlace} onSave={savePlace} />
      </View> : loading ? <View style={styles.featureSkeleton} accessible accessibilityLabel="Öneriler hazırlanıyor" /> : null}

      <View style={styles.results}>
        <View style={styles.sectionHeading}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Keşif noktaları</Text>
          {loading ? <ActivityIndicator size="small" color={travel.muted} />
            : <Text style={styles.caption}>{feed.length.toLocaleString('tr-TR')} yer</Text>}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {intents.map((item) => {
            const active = item.id === intent;
            return <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
              onPress={() => { haptics.selection(); chooseIntent(item.id); }} style={[styles.tab, active && styles.activeTab]}>
              <Text style={[styles.tabText, active && styles.activeTabText]}>{item.label}</Text>
            </Pressable>;
          })}
        </ScrollView>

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

      <Text style={styles.credit}>© OpenStreetMap katkıcıları · Wikidata · Wikipedia · Open-Meteo</Text>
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

function DiscoverIntro({ city, nearMe, showWeather, report, locating, onSearch, onWeather, onLocate }: {
  city: string; nearMe: boolean; showWeather: boolean; report?: WeatherReport; locating: boolean;
  onSearch: () => void; onWeather: () => void; onLocate: () => void;
}) {
  const current = report?.current;
  return <View style={styles.intro}>
      <View style={styles.context}>
        <Pressable accessibilityRole="button" accessibilityLabel={'Bölgeyi değiştir, ' + city} onPress={onSearch}
          style={({ pressed }) => [styles.contextButton, pressed && styles.pressed]}>
          <View style={styles.contextIcon}>
            <TravelMaterial radius={22} />
            <Ionicons name={nearMe ? 'navigate' : 'location-outline'} size={20} color={travel.pine} />
          </View>
          <View style={styles.contextCopy}>
            <Text style={styles.contextLabel}>{nearMe ? 'Konumun' : 'Keşif bölgesi'}</Text>
            <Text style={styles.contextText} numberOfLines={1}>{city}</Text>
          </View>
          <Ionicons name="chevron-down" size={13} color={travel.muted} />
        </Pressable>
        {showWeather ? <Pressable accessibilityRole="button" accessibilityLabel={current
          ? 'Hava durumu, ' + current.temperature + ' derece, ' + current.label : 'Hava durumu'}
          onPress={onWeather} style={({ pressed }) => [styles.weather, pressed && styles.pressed]}>
          <TravelMaterial radius={23} />
          <Ionicons name={weatherIcon(report)} size={22} color={travel.pine} />
          <View style={styles.contextCopy}>
            {current ? <Text style={styles.weatherValue}>{current.temperature}°</Text> : null}
            <Text style={styles.contextLabel} numberOfLines={1}>{current?.label ?? 'Hava durumu'}</Text>
          </View>
        </Pressable> : null}
      </View>
      <Text accessibilityRole="header" style={styles.introTitle}>Keşfet</Text>
      <View style={styles.searchBar}>
        <TravelMaterial radius={28} />
        <Pressable accessibilityRole="button" accessibilityLabel="Şehir, müze veya yer ara" onPress={onSearch} style={styles.searchAction}>
          <Ionicons name="search-outline" size={21} color={travel.ink} />
          <Text style={styles.searchText}>Şehir, müze veya yer ara</Text>
        </Pressable>
        {!nearMe ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma göre öner" accessibilityState={{ busy: locating, disabled: locating }}
          disabled={locating} onPress={onLocate} style={styles.locate}>
          {locating ? <ActivityIndicator size="small" color={travel.ink} /> : <Ionicons name="locate-outline" size={21} color={travel.ink} />}
        </Pressable> : null}
      </View>
  </View>;
}

function Shortcut({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptics.light(); onPress(); }}
    style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}>
    <Ionicons name={icon} size={21} color={travel.ink} />
    <Text style={styles.shortcutText}>{label}</Text>
  </Pressable>;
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

const FeaturedPlace = memo(function FeaturedPlace({ place, distance, saved, onOpen, onSave }: PlaceActionProps) {
  const { source, credit } = usePlacePhoto(place);
  return <View style={styles.feature}>
    <Pressable accessibilityRole="button" accessibilityLabel={'Ayrıntıları aç, ' + place.name} onPress={() => onOpen(place)}
      style={({ pressed }) => [styles.featureLink, pressed && styles.pressed]}>
      <PlaceArtwork source={source} icon={place.icon} style={styles.featureArt} />
      <LinearGradient pointerEvents="none" colors={['#13082600', '#180F2822', '#0F071CF5']} locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill} />
      <View style={styles.featureCaption}>
        <View style={styles.rowCopy}>
          <Text style={styles.featureTitle} numberOfLines={2}>{place.name}</Text>
          <Text style={styles.featureMeta} numberOfLines={1}>{placeMeta(place, distance)}</Text>
        </View>
        <View style={styles.featureArrow}>
          <TravelMaterial radius={22} dark clear floating />
          <Ionicons name="arrow-forward-outline" size={20} color={travel.inverse} />
        </View>
      </View>
    </Pressable>
    <TravelIconButton icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? place.name + ' kaydını kaldır' : place.name + ' kaydet'}
      selected={saved} onPress={() => onSave(place)} style={styles.featureSave} dark floating />
    {credit ? <View style={styles.featureCredit}><PhotoCredit photo={credit} /></View> : null}
  </View>;
});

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

const styles = StyleSheet.create({
  intro: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 8, gap: 12 },
  context: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 9 },
  contextButton: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9 },
  contextIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  contextCopy: { minWidth: 0, flexShrink: 1, gap: 1 },
  weather: { maxWidth: '46%', minHeight: 48, paddingHorizontal: 11, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 7 },
  contextLabel: { color: travel.muted, fontWeight: '600', fontSize: 11 },
  contextText: { color: travel.ink, fontWeight: '800', fontSize: 18, letterSpacing: -0.4 },
  weatherValue: { color: travel.ink, fontWeight: '700', fontSize: 16, fontVariant: ['tabular-nums'] },
  introTitle: { marginTop: 2, fontSize: 44, lineHeight: 49, fontWeight: '800', letterSpacing: -2, color: travel.ink },
  searchBar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 28, borderCurve: 'continuous',
    boxShadow: '0px 5px 20px #2E1F4718' },
  searchAction: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 9 },
  searchText: { flexShrink: 1, color: travel.muted, fontSize: 15, fontWeight: '600' },
  locate: { width: 55, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: travel.line },
  shortcuts: { flexDirection: 'row', paddingHorizontal: 5, paddingVertical: 4, gap: 3, borderRadius: 28, borderCurve: 'continuous',
    boxShadow: '0px 4px 18px #2E1F4712' },
  shortcut: { flex: 1, minWidth: 0, minHeight: 59, gap: 5, paddingVertical: 4, alignItems: 'center', justifyContent: 'center' },
  shortcutText: { color: travel.ink, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  locationNotice: { marginTop: 12, borderRadius: 22, padding: 12, gap: 9 },
  featureSection: { marginTop: 23, gap: 10 },
  label: { fontSize: 23, fontWeight: '800', letterSpacing: -0.65, color: travel.ink },
  feature: { borderRadius: 32, borderCurve: 'continuous', boxShadow: '0px 10px 25px #25183C26' },
  featureLink: { minHeight: 228, paddingTop: 115, justifyContent: 'flex-end', borderRadius: 32, borderCurve: 'continuous',
    backgroundColor: travel.pine, overflow: 'hidden' },
  featureArt: { ...StyleSheet.absoluteFill, backgroundColor: '#402E5F' },
  artwork: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  cover: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  featureSave: { position: 'absolute', right: 12, top: 12 },
  featureCaption: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 17 },
  featureArrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 25, lineHeight: 29, color: travel.inverse, fontWeight: '800', letterSpacing: -0.8 },
  featureMeta: { color: '#EBF7F0', fontSize: 13, fontWeight: '500' },
  featureCredit: { marginHorizontal: 15, marginTop: 5, paddingBottom: 5 },
  featureSkeleton: { height: 228, backgroundColor: travel.subtle, borderRadius: 32, marginTop: 20 },
  results: { marginTop: 22, gap: 10 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
  sectionTitle: { flex: 1, color: travel.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.7 },
  tabs: { gap: 6, paddingBottom: 2 },
  tab: { minHeight: 44, justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 13, borderRadius: 22, borderCurve: 'continuous',
    backgroundColor: '#FFFFFF86', borderWidth: 1, borderColor: '#FFFFFFA0' },
  activeTab: { backgroundColor: travel.pine, borderColor: travel.pine },
  tabText: { fontSize: 14, color: travel.muted, fontWeight: '600' },
  activeTabText: { color: travel.inverse, fontWeight: '700' },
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
