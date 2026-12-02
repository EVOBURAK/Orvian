import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';

import { useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Image, ImageBackground, Keyboard, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CityBadgeNotice } from '../components/CityBadge';
import { DiscoveryCategoryChoice } from '../components/DiscoveryCategoryChoice';
import { DiscoveryRow } from '../components/DiscoveryRow';
import { LocationProbe } from '../components/LocationProbe';
import { WeatherScene } from '../components/WeatherScene';
import { WeatherCard, WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NEAR_ME, getLastLocation, isFresh, nearestProvince, reversePlaceName, setNearMeMode, useCurrentLocation, useNearMeMode } from '../services/currentLocation';
import { ActionButton, Choice, GlassCard, Screen, StatusCard, ui } from '../components/ScreenKit';
import { SearchGroup, SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { StaysSheet } from '../components/StaysSheet';
import { useDiscovery } from '../context/DiscoveryContext';
import type { RegionSelection } from '../context/DiscoveryContext';
import { discoveryArtwork } from '../data/badgeArtwork';
import { brandSymbol, homeEntryArtwork } from '../data/entryArtwork';
import { getPlaceCoordinates, getPlacesForRegion } from '../data/places';
import { destinationPhoto, placePhotos } from '../data/placePhotos';
import { heritageGroupId } from '../data/worldHeritage';
import type { Place } from '../data/places';
import type { RootTabParamList } from '../navigation/types';
import type { GeoPoint } from '../services/geocoding';
import { distanceMeters } from '../services/mapGeometry';
import { findNearbyPlaces } from '../services/nearbyPlaces';
import { areaKey, loadCachedPlaces, saveCachedPlaces } from '../services/placeCache';

import { getCachedWeather, getWeatherReport } from '../services/weather';
import type { WeatherReport } from '../services/weather';
import { countdownLabel, daysFromToday, parseISODate } from '../services/dates';
import { formatDistance } from '../services/routing';
import { geoRegions, provinces } from '../data/provinces';
import { Glass } from '../components/Glass';
import { PlaceInsights, placeImage, usePlaceSummary } from '../components/PlaceInsights';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { PlaceBadges } from '../components/PlaceBadges';
import { Rise, SpringPressable } from '../components/motion';
import { cardShadow, colors, radius, spacing, type } from '../theme';
import { PhotoCredit } from '../components/PhotoCredit';

const categories = ['Tümü', 'Az bilinen', 'Tarih ve müze', 'Manzara', 'Doğa', 'Mikro keşif'] as const;
type Category = typeof categories[number];
const categoryArt: Partial<Record<Category, keyof typeof discoveryArtwork>> = { 'Tarih ve müze': 'heritage', Manzara: 'viewpoint', 'Mikro keşif': 'micro' };
const worldCities: Array<{ name: string; subtitle: string; point: GeoPoint }> = [
  { name: 'Paris', subtitle: 'Fransa', point: { latitude: 48.86, longitude: 2.35 } },
  { name: 'Roma', subtitle: 'İtalya', point: { latitude: 41.90, longitude: 12.50 } },
  { name: 'Kyoto', subtitle: 'Japonya', point: { latitude: 35.01, longitude: 135.77 } },
  { name: 'Londra', subtitle: 'Birleşik Krallık', point: { latitude: 51.51, longitude: -0.13 } },
  { name: 'Meksiko', subtitle: 'Meksika', point: { latitude: 19.43, longitude: -99.13 } },
  { name: 'Kahire', subtitle: 'Mısır', point: { latitude: 30.04, longitude: 31.24 } },
  { name: 'Cape Town', subtitle: 'Güney Afrika', point: { latitude: -33.93, longitude: 18.42 } },
];
const shortcuts: Array<{ name: string; point: GeoPoint; subtitle?: string }> = [
  { name: 'Manisa', point: { latitude: 38.62, longitude: 27.43 } },
  { name: 'İstanbul', point: { latitude: 41.01, longitude: 28.97 } },
  { name: 'Nevşehir', point: { latitude: 38.63, longitude: 34.72 } },
  { name: 'İzmir', point: { latitude: 38.42, longitude: 27.14 } },
  ...worldCities.slice(0, 3),
  { name: 'Türkiye', point: { latitude: 39.2, longitude: 35.3 } },
  { name: 'Tüm dünya', point: { latitude: 25, longitude: 8 } },
];


export function HomeScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const { top } = useSafeAreaInsets();
  const {
    region, regionPoint, regionSelection, setRegion, userPlaces, catalogPlaces, registerPlaces, savedPlaceIds, toggleSaved, plannedPlaceIds, togglePlanned, requestRoutePlan,
    visitedPlaceIds, toggleVisited, recentSearches, addRecentSearch, clearRecentSearches, trips, coordsVersion,
  } = useDiscovery();
  const focused = useIsFocused();
  const [category, setCategory] = useState<Category>('Tümü');
  const [pageSize, setPageSize] = useState(8);
  const [selected, setSelected] = useState<Place | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [failedHero, setFailedHero] = useState<string>();
  const [stayTarget, setStayTarget] = useState<{ region: string; subtitle?: string; point: GeoPoint }>();
  const [placeStatus, setPlaceStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [placeRetry, setPlaceRetry] = useState(0);
  const [pulled, setPulled] = useState(false);
  const [nearby, setNearby] = useState<{ key: string; places: Place[] }>();
  const [weather, setWeather] = useState<{ key: string; report?: WeatherReport; loading: boolean; stale: boolean }>();
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [weatherRetry, setWeatherRetry] = useState(0);
  const forceWeather = useRef(false);
  const key = region + ':' + regionPoint.latitude + ',' + regionPoint.longitude;
  const broad = region === 'Türkiye' || region === 'Tüm dünya' || regionSelection?.kind === 'country';
  // "Konumum" modu: öneriler uzak şehirlerden değil, bulunduğun noktanın çevresinden gelir.
  const nearMeMode = useNearMeMode();
  const nearMe = nearMeMode && !broad;
  const { location, status: locationStatus } = useCurrentLocation();
  const [probing, setProbing] = useState(false);
  const wantsNearMe = useRef(false);
  const nearLabel = nearMe ? nearestProvince(regionPoint) : null;
  // Gerçek yer adı (ilçe/şehir; yurt dışında şehir, ülke). İl merkezine 150 km'den uzaksa da çalışır.
  const [placeName, setPlaceName] = useState<{ key: string; short: string; full: string }>();
  const pointKey = regionPoint.latitude.toFixed(2) + ',' + regionPoint.longitude.toFixed(2);
  useEffect(() => {
    if (!nearMe) return undefined;
    const controller = new AbortController();
    reversePlaceName(regionPoint, controller.signal).then((value) => {
      if (value && !controller.signal.aborted) setPlaceName({ key: pointKey, ...value });
    }).catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearMe, pointKey]);
  const here = placeName?.key === pointKey ? placeName : undefined;
  const hereLabel = here?.full ?? (nearLabel ? nearLabel.name + ' yakınları' : 'Bulunduğun yer');
  const hereShort = here?.short ?? nearLabel?.name ?? 'Bulunduğun yer';
  /** Bölge adı her zaman gerçek bir yer adıdır (Yakınında modunda en yakın il). */
  const sourceRegion = region;

  /** Konumu bölge olarak uygular: ad en yakın il, nokta gerçek konum. */
  function applyLocation(point: GeoPoint) {
    const rounded = { latitude: Number(point.latitude.toFixed(4)), longitude: Number(point.longitude.toFixed(4)) };
    setNearMeMode(true);
    setRegion(nearestProvince(rounded)?.name ?? 'Yakınında', rounded);
    setCategory('Tümü');
    setPageSize(8);
  }

  function locateMe() {
    wantsNearMe.current = true;
    const fix = getLastLocation();
    if (isFresh(fix)) { wantsNearMe.current = false; applyLocation(fix); }
    else setProbing(true);
  }
  // Önceki sürümden kalan "Konumum" bölge adını gerçek il adına çevir.
  useEffect(() => {
    if (region !== NEAR_ME) return;
    setNearMeMode(true);
    setRegion(nearestProvince(regionPoint)?.name ?? 'Yakınında', regionPoint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region]);
  // İlk açılışta bir kez: konuma göre öneriye geç (izin penceresi sistemden gelir).
  useEffect(() => {
    AsyncStorage.getItem('roamly.nearme.asked.v1').then((asked) => {
      if (asked) return;
      void AsyncStorage.setItem('roamly.nearme.asked.v1', '1');
      locateMe();
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Konumum modundaysa açılışta konumu tazele.
  useEffect(() => { if (nearMe && focused && !isFresh(getLastLocation())) setProbing(true); }, [nearMe, focused]);
  // Konum değişince listeyi güncelle — yalnızca Ana menü açıkken ve ~3 km'den fazla yer değiştirince.
  // (Arka planda, ör. navigasyon sırasında, bölge değişip haritayı ve taramaları tetiklemesin.)
  useEffect(() => {
    if (!location || !focused) return;
    if (wantsNearMe.current) { wantsNearMe.current = false; applyLocation(location); return; }
    if (nearMe && distanceMeters(location, regionPoint) > 3_000) applyLocation(location);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, nearMe, focused]);

  useEffect(() => {
    if (broad || !focused) return;
    const controller = new AbortController();
    const cached = getCachedWeather(regionPoint);
    const force = forceWeather.current;
    forceWeather.current = false;
    setWeather({ key, report: cached, loading: true, stale: false });
    void getWeatherReport(regionPoint, controller.signal, force).then((report) => {
      if (!controller.signal.aborted) setWeather({ key, report, loading: false, stale: false });
    }).catch(() => {
      if (!controller.signal.aborted) setWeather({ key, report: cached, loading: false, stale: Boolean(cached) });
    });
    return () => controller.abort();
  }, [broad, focused, key, regionPoint, weatherRetry]);

  useEffect(() => {
    if (broad) return;
    const controller = new AbortController();
    // 1) Önbellek: bu bölge daha önce tarandıysa liste anında açılır.
    // 2) Kaynaklar paralel sorgulanır; ilk cevap veren kaynağın sonuçları hemen gösterilir.
    // 3) Hepsi bitince sonuç önbelleğe yazılır.
    const span = 0.36;
    const cacheKey = areaKey(sourceRegion, regionPoint, span);
    const area = { ...regionPoint, latitudeDelta: span, longitudeDelta: span * 1.25 };
    let shown = false;
    setPlaceStatus('loading');
    loadCachedPlaces(cacheKey).then((cached) => {
      if (controller.signal.aborted || !cached || shown) return;
      shown = true;
      setNearby({ key, places: cached.places });
      setPlaceStatus('ready');
    }).catch(() => undefined);
    findNearbyPlaces(area, sourceRegion, controller.signal, {
      onPartial: (places) => {
        if (controller.signal.aborted) return;
        shown = true;
        setNearby({ key, places });
        registerPlaces(places);
        setPlaceStatus('ready');
      },
    })
      .then((places) => {
        if (controller.signal.aborted) return;
        setNearby({ key, places });
        registerPlaces(places);
        setPlaceStatus('ready');
        setPulled(false);
        if (places.length) void saveCachedPlaces(cacheKey, places);
      })
      .catch(() => { if (!controller.signal.aborted) { setPlaceStatus(shown ? 'ready' : 'error'); setPulled(false); } });
    return () => controller.abort();
  }, [key, broad, sourceRegion, regionPoint, placeRetry, registerPlaces]);

  const regionalPlaces = useMemo(() => {
    const local = getPlacesForRegion(sourceRegion, userPlaces, broad ? undefined : regionPoint);
    const cached = catalogPlaces.filter((place) => place.region === sourceRegion);
    const unique = new Map(local.map((place) => [place.id, place]));
    for (const place of nearby?.key === key ? nearby.places : cached) {
      const point = getPlaceCoordinates(place);
      const name = place.name.toLocaleLowerCase('tr-TR');
      const existing = point && local.some((item) => {
        const other = getPlaceCoordinates(item);
        return item.name.toLocaleLowerCase('tr-TR') === name && other && distanceMeters(point, other) < 600;
      });
      if (!existing) unique.set(place.id, place);
    }
    // Yakından uzağa sırala; Konumum modunda 40 km dışındakileri (il genelindeki uzak yerleri) çıkar.
    const withDistance = [...unique.values()].map((place) => {
      const point = getPlaceCoordinates(place);
      return { place, distance: point ? distanceMeters(regionPoint, point) : Number.POSITIVE_INFINITY };
    });
    const ordered = broad ? withDistance : withDistance
      .filter(({ distance }) => !nearMe || distance <= 40_000)
      .sort((a, b) => a.distance - b.distance);
    const seen = new Set<string>();
    return ordered.flatMap(({ place }) => {
      const group = heritageGroupId(place.id);
      if (seen.has(group) || place.category === 'Konaklama') return [];
      seen.add(group);
      return [place];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceRegion, regionPoint, userPlaces, catalogPlaces, nearby, key, coordsVersion, nearMe, broad]);
  const filtered = regionalPlaces.filter((place) => {
    if (category === 'Tarih ve müze') return place.category === 'Tarih' || place.category === 'Mimari miras';
    if (category === 'Manzara') return place.category === 'Manzara';
    if (category === 'Mikro keşif') return place.kind === 'Keşif adayı' || place.kind === 'Gizli seyir noktası';
    if (category === 'Az bilinen') return Boolean(place.lesserKnown);
    if (category === 'Doğa') return place.category === 'Doğa' || place.category === 'Yürüyüş';
    return true;
  });
  // Öne çıkanlar: UNESCO ve tescilli yerler, fotoğraflı ve az bilinen yerler önce.
  // Hava durumuna göre öneri: yağmur/kar/fırtınada müzeler ve kapalı yerler, güneşte manzara ve doğa öne çıkar.
  const weatherState = weather?.key === key ? weather : undefined;
  const report = weatherState ? weatherState.report : !broad ? getCachedWeather(regionPoint) : undefined;
  const currentWeather = report?.current;
  const weatherLoading = weatherState?.loading ?? true;
  const weatherLocation = nearMe ? hereShort : region;
  const indoorWeather = ['rainy', 'stormy', 'snowy'].some((kind) => kind === currentWeather?.kind);
  const outdoorWeather = currentWeather?.kind === 'sunny' && currentWeather.isDay;
  // Konumum modunda: az bilinen yerler ve müzeler, yakınlığa göre ağırlıklı.
  const featured = useMemo(() => regionalPlaces
    .map((place, index) => {
      const museum = place.typeLabel === 'Müze' || /müze/i.test(place.name);
      const base = (place.details?.unesco ? 6 : 0) + (place.details?.heritageRef ? 3 : 0) + (placeImage(place) ? 4 : 0) + (place.lesserKnown ? 2 : 0) + (place.category === 'Manzara' ? 1 : 0);
      // regionalPlaces yakından uzağa sıralı: sıra numarası yakınlık puanına çevrilir.
      const near = nearMe ? (place.lesserKnown ? 5 : 0) + (museum ? 5 : 0) + Math.max(0, 4 - index / 6) : 0;
      const outdoors = place.category === 'Manzara' || place.category === 'Doğa' || place.category === 'Yürüyüş';
      const fit = indoorWeather ? (museum ? 6 : outdoors ? -4 : 0) : outdoorWeather ? (outdoors ? 3 : 0) : 0;
      return { place, score: base + near + fit };
    })
    .filter(({ score }) => score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ place }) => place), [regionalPlaces, nearMe, indoorWeather, outdoorWeather]);
  const highlight = category === 'Tümü' && !broad ? featured.find((place) => placePhotos[place.id]) ?? featured[0] : undefined;
  const list = highlight ? filtered.filter((place) => place.id !== highlight.id) : filtered;
  const searchablePlaces = useMemo(() => [...new Map([...catalogPlaces, ...(nearby?.places ?? []), ...userPlaces]
    .map((place) => [place.id, place])).values()], [catalogPlaces, nearby, userPlaces]);

  function closeSearch() { setSearchOpen(false); }

  function selectRegion(name: string, point: GeoPoint, subtitle?: string, kind?: RegionSelection['kind']) {
    setNearMeMode(false);
    wantsNearMe.current = false;
    setProbing(false);
    if (name !== 'Türkiye' && name !== 'Tüm dünya') addRecentSearch({ name, subtitle, point, kind });
    setRegion(name, point, { subtitle, kind });
    setCategory('Tümü');
    setPageSize(8);
    closeSearch();
  }

  function openMap(place?: Place) {
    if (place) navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() });
    else navigation.navigate('Harita');
  }

  const upcoming = trips.map((trip) => ({ trip, start: parseISODate(trip.startDate) }))
    .filter((item): item is { trip: typeof trips[number]; start: Date } => Boolean(item.start) && daysFromToday(item.start!) + item.trip.days.length > 0)
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
  const distanceTo = (place: Place) => {
    if (broad) return undefined;
    const point = getPlaceCoordinates(place);
    return point ? formatDistance(distanceMeters(regionPoint, point)) : undefined;
  };
  const openSearch = () => setSearchOpen(true);
  const matchedPhoto = broad ? undefined : destinationPhoto(region, regionPoint);
  const heroPhoto = matchedPhoto && failedHero !== matchedPhoto.attributionUrl ? matchedPhoto : undefined;

  function refreshWeather() {
    forceWeather.current = true;
    setWeatherRetry((value) => value + 1);
  }

  const hero = (
    <ImageBackground source={heroPhoto?.source ?? homeEntryArtwork} resizeMode="cover" style={[styles.hero, { paddingTop: top + spacing.sm }]}
      onError={heroPhoto ? () => setFailedHero(heroPhoto.attributionUrl) : undefined}
      accessibilityIgnoresInvertColors>
      <LinearGradient pointerEvents="none" colors={['#0E1F1B66', '#0E1F1B00', '#0E1F1B00', '#0E1F1BE6']} locations={[0, 0.28, 0.5, 1]} style={StyleSheet.absoluteFill} />
      <WeatherScene kind={currentWeather?.kind} isDay={currentWeather?.isDay}
        active={focused && !searchOpen && !selected && !weatherOpen} />
      <View style={styles.heroTop}>
        <View style={styles.brand}>
          <Image source={brandSymbol} accessible={false} style={styles.brandSymbol} />
          <Text style={styles.brandText}>Veroya</Text>
        </View>
        {!broad ? <Glass dark clear style={styles.weatherChip}>
          <Pressable accessibilityRole="button" accessibilityLabel={currentWeather
            ? 'Hava durumu, ' + weatherLocation + ', ' + currentWeather.temperature + ' derece' : 'Hava durumu'}
            onPress={() => setWeatherOpen(true)} style={styles.weatherInner}>
            <Ionicons name={weatherIcon(report)} size={19} color={colors.onDark} />
            <Text numberOfLines={1} style={styles.weatherText}>{currentWeather ? currentWeather.temperature + '°' : 'Hava durumu'}</Text>
          </Pressable>
        </Glass> : null}
      </View>
      <Rise style={styles.heroCopy}>
        <Pressable accessibilityRole="button" accessibilityLabel={'Bölge değiştir, ' + region} onPress={openSearch} style={styles.regionButton}>
          <Text accessibilityRole="header" numberOfLines={2} style={styles.heroTitle}>{nearMe ? 'Yakınında' : region}</Text>
          <View style={styles.regionChevron}><Ionicons name="chevron-down" size={16} color={colors.onDark} /></View>
        </Pressable>
        {nearMe ? <Text numberOfLines={1} style={styles.heroSub}>{hereLabel}{probing && locationStatus === 'locating' ? ' · güncelleniyor' : ''}</Text> : null}
        <Glass dark interactive style={styles.heroSearch}>
          <View style={styles.heroSearchRow}>
            <Pressable accessibilityRole="search" accessibilityLabel="Şehir, müze veya yer ara" onPress={openSearch} style={styles.heroSearchHit}>
              <Ionicons name="search" size={19} color={colors.onDark} />
              <Text style={styles.heroSearchText}>Şehir, müze veya yer ara</Text>
            </Pressable>
            {!nearMe ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma göre öner" onPress={locateMe} style={styles.heroLocate}>
              {probing ? <ActivityIndicator size="small" color={colors.onDark} /> : <Ionicons name="locate" size={18} color={colors.onDark} />}
            </Pressable> : null}
          </View>
        </Glass>
      </Rise>
    </ImageBackground>
  );

  return (
    <>
      {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
      <Screen hero={hero} ambient={false} refreshControl={broad ? undefined :
        <RefreshControl refreshing={pulled && placeStatus === 'loading'} tintColor={colors.onDark}
          onRefresh={() => { refreshWeather(); setPulled(true); setPlaceRetry((value) => value + 1); }} />}>
        {focused ? <StatusBar style="light" /> : null}
        {heroPhoto ? <View style={styles.heroCredit}><PhotoCredit photo={heroPhoto} showSubject /></View> : null}
        <View style={styles.actions}>
          <QuickAction icon="map-outline" title="Harita" onPress={() => openMap()} />
          <QuickAction divided icon="navigate-outline" title="Rota" detail={plannedPlaceIds.length ? plannedPlaceIds.length + ' durak' : undefined}
            onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
          {!broad ? <QuickAction divided icon="bed-outline" title="Konaklama" onPress={() => setStayTarget({
            region: nearMe ? weatherLocation : region, subtitle: nearMe ? undefined : regionSelection?.subtitle, point: regionPoint,
          })} /> : null}
        </View>

        {broad ? <View style={styles.world}>
          <Text accessibilityRole="header" style={ui.section}>Bir şehir keşfet</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.worldCities}>
            {worldCities.map((city) => <Choice key={city.name} label={city.name} icon="location-outline" selected={false}
              onPress={() => selectRegion(city.name, city.point, city.subtitle, 'city')} />)}
          </ScrollView>
        </View> : null}

        <View style={styles.sectionHead}>
          <Text accessibilityRole="header" style={ui.section}>Gezilecek yerler</Text>
          {!broad && placeStatus === 'loading' && list.length ? <ActivityIndicator size="small" color={colors.green} /> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroller} contentContainerStyle={styles.chips}>
          {categories.map((label) => {
            const artwork = categoryArt[label];
            return <DiscoveryCategoryChoice key={label} label={label} artwork={artwork ? discoveryArtwork[artwork] : undefined}
              selected={category === label} onPress={() => { setCategory(label); setPageSize(8); }} />;
          })}
        </ScrollView>
        {highlight ? <FeaturedCard place={highlight} distance={distanceTo(highlight)} onPress={() => setSelected(highlight)} /> : null}
        {list.length ? (
          <GlassCard style={styles.list}>
            {list.slice(0, pageSize).map((place, index) => <Rise key={place.id} delay={Math.min(index % 8, 7) * 45}>
              <DiscoveryRow place={place} saved={savedPlaceIds.includes(place.id)}
                last={index === Math.min(pageSize, list.length) - 1} visited={visitedPlaceIds.includes(place.id)} distance={distanceTo(place)}
                onOpen={() => setSelected(place)} onSave={() => toggleSaved(place.id)} />
            </Rise>)}
          </GlassCard>
        ) : (
          highlight ? null : placeStatus === 'loading' && !broad ? <View accessible accessibilityLabel="Yakındaki yerler yükleniyor" style={[ui.card, styles.list]}>
            {[0, 1, 2, 3].map((index) => <View key={index} style={styles.skeletonRow}>
              <View style={styles.skeletonThumb} />
              <View style={styles.skeletonLines}><View style={[styles.skeletonLine, { width: `${70 - index * 8}%` }]} /><View style={[styles.skeletonLine, styles.skeletonShort]} /></View>
            </View>)}
          </View> : <StatusCard icon="leaf-outline" title="Burada henüz bir şey yok"
            detail={category === 'Az bilinen' ? 'Bu çevrede az bilinen kayıt bulunamadı. Haritada başka bir bölgeye bak.' : 'Başka bir kategori seç ya da haritada biraz yakınlaş.'} />
        )}
        {list.length > pageSize ? <Pressable accessibilityRole="button" onPress={() => setPageSize(pageSize + 8)} style={styles.more}>
          <Text style={styles.moreText}>Daha fazla göster</Text><Ionicons name="chevron-down" size={16} color={colors.green} />
        </Pressable> : null}
        {!broad && placeStatus === 'error' ? <Pressable accessibilityRole="button" style={styles.more} onPress={() => setPlaceRetry((value) => value + 1)}>
          <Text style={styles.moreText}>Bağlantı koptu, yeniden dene</Text><Ionicons name="refresh-outline" size={16} color={colors.green} />
        </Pressable> : null}

        {!broad ? <View style={styles.world}>
          <Text accessibilityRole="header" style={ui.section}>Dünyadan şehirler</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.worldCities}>
            {worldCities.filter((city) => city.name !== region).map((city) => <Choice key={city.name} label={city.name} icon="location-outline" selected={false}
              onPress={() => selectRegion(city.name, city.point, city.subtitle, 'city')} />)}
          </ScrollView>
        </View> : null}
        {upcoming ? <SpringPressable accessibilityRole="button" scaleTo={0.98} onPress={() => navigation.navigate('Geziler', { openTripId: upcoming.trip.id })} style={styles.tripBanner}>
          <View style={[styles.tripDot, { backgroundColor: upcoming.trip.color }]}><Ionicons name="airplane" size={16} color={colors.onDark} /></View>
          <View style={ui.flex}>
            <Text style={ui.itemTitle} numberOfLines={1}>{upcoming.trip.title}</Text>
            <Text style={ui.muted}>{countdownLabel(upcoming.start, upcoming.trip.days.length)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color={colors.muted} />
        </SpringPressable> : null}

        {!broad ? <WeatherCard location={weatherLocation} report={report} loading={weatherLoading} stale={Boolean(weatherState?.stale)}
          onPress={() => setWeatherOpen(true)} /> : null}

        <Text style={styles.credit}>GeoNames · OpenStreetMap katkıcıları · Wikipedia · Open-Meteo</Text>
        <Text accessibilityRole="link" onPress={() => { void Linking.openURL('https://data.unesco.org/explore/dataset/whc001/').catch(() => undefined); }}
          style={styles.sourceLink}>UNESCO Dünya Mirası Listesi · CC BY-SA 4.0</Text>
      </Screen>

      <SearchSheet title="Nereye gidiyoruz?" visible={searchOpen} onClose={closeSearch} region={region} places={searchablePlaces}
        savedIds={savedPlaceIds} onSave={(place) => toggleSaved(place.id)}
        onPlace={(place) => { closeSearch(); openMap(place); }}
        onLocation={(result) => selectRegion(result.name, result.point, result.subtitle, result.kind)}
        emptyContent={<HomeSearchStart region={region} nearMe={nearMe} recentSearches={recentSearches}
          onClear={clearRecentSearches} onLocate={() => { closeSearch(); locateMe(); }} onSelect={selectRegion} />} />

      <StaysSheet visible={Boolean(stayTarget)} region={stayTarget?.region ?? region} subtitle={stayTarget?.subtitle}
        point={stayTarget?.point ?? regionPoint} onClose={() => setStayTarget(undefined)}
        onPlace={(place) => { registerPlaces([place]); setStayTarget(undefined); openMap(place); }} />

      <WeatherForecastSheet location={weatherLocation} report={report} loading={weatherLoading} stale={Boolean(weatherState?.stale)}
        visible={weatherOpen && !broad} onClose={() => setWeatherOpen(false)} onRetry={refreshWeather} />

      <Sheet title={selected?.name ?? 'Keşif noktası'} visible={Boolean(selected)} onClose={() => setSelected(null)}>
        {selected ? <PlaceSheetBody place={selected} planned={plannedPlaceIds.includes(selected.id)} visited={visitedPlaceIds.includes(selected.id)}
          nearby={regionalPlaces.filter((item) => item.id !== selected.id).flatMap((item) => {
            const a = getPlaceCoordinates(selected);
            const b = getPlaceCoordinates(item);
            const distance = a && b ? distanceMeters(a, b) : Infinity;
            return distance < 15_000 ? [{ item, distance }] : [];
          }).sort((x, y) => x.distance - y.distance).slice(0, 8).map(({ item }) => item)}
          onNearby={(place) => setSelected(place)}
          onMap={() => { openMap(selected); setSelected(null); }} onPlan={() => togglePlanned(selected.id)} onVisited={() => toggleVisited(selected.id)} /> : null}
      </Sheet>
    </>
  );
}

function HomeSearchStart({ region, nearMe, recentSearches, onClear, onLocate, onSelect }: {
  region: string; nearMe: boolean; recentSearches: ReturnType<typeof useDiscovery>['recentSearches'];
  onClear: () => void; onLocate: () => void; onSelect: (name: string, point: GeoPoint, subtitle?: string, kind?: RegionSelection['kind']) => void;
}) {
  const [showProvinces, setShowProvinces] = useState(false);
  return (
    <View style={styles.searchStart}>
      <SearchResultRow title="Konumumu kullan" detail={nearMe ? 'Konumun seçili' : 'Yakınındaki yerleri bul'} icon="navigate-outline" onPress={onLocate} />
      {recentSearches.length ? <SearchGroup title="Son aramalar" action={
        <Pressable accessibilityRole="button" onPress={onClear} style={styles.clearAction}><Text style={styles.clear}>Temizle</Text></Pressable>
      }>
        {recentSearches.map((item, index) => <SearchResultRow key={item.name} title={item.name} detail={item.subtitle}
          icon="time-outline" divided={index < recentSearches.length - 1} onPress={() => onSelect(item.name, item.point, item.subtitle, item.kind)} />)}
      </SearchGroup> : null}
      <View style={styles.searchStart}>
        <Text accessibilityRole="header" style={ui.itemTitle}>Hızlı seçim</Text>
        <View style={styles.shortcuts}>
          {shortcuts.map(({ name, point, subtitle }) => <Choice key={name} label={name} selected={!nearMe && name === region} onPress={() => onSelect(name, point, subtitle, name === 'Türkiye' ? 'country' : name === 'Tüm dünya' ? 'region' : 'city')} />)}
        </View>
      </View>
      <ActionButton secondary icon={showProvinces ? 'chevron-up' : 'chevron-down'} title={showProvinces ? 'İl listesini kapat' : 'Türkiye’nin 81 ili'}
        onPress={() => { Keyboard.dismiss(); setShowProvinces((open) => !open); }} />
      {showProvinces ? geoRegions.map((geo) => <View key={geo} style={styles.provinceGroup}>
        <Text style={styles.provinceRegion}>{geo}</Text>
        <View style={styles.shortcuts}>
          {provinces.filter((item) => item.region === geo).sort((a, b) => a.name.localeCompare(b.name, 'tr')).map((item) =>
            <Choice key={item.plate} label={item.name} selected={!nearMe && item.name === region}
              onPress={() => onSelect(item.name, item.point, geo + ' · ' + item.plate)} />)}
        </View>
      </View>) : null}
    </View>
  );
}

function QuickAction({ icon, title, detail, divided, onPress }: {
  icon: 'map-outline' | 'navigate-outline' | 'bed-outline'; title: string; detail?: string; divided?: boolean; onPress: () => void;
}) {
  return (
    <SpringPressable accessibilityRole="button" accessibilityLabel={[title, detail].filter(Boolean).join(', ')}
      onPress={onPress} scaleTo={0.98} style={[styles.quickAction, divided && styles.quickDivider]}>
      <View style={styles.quickIcon}><Ionicons name={icon} size={17} color={colors.greenDark} /></View>
      <Text style={styles.quickActionText}>{title}</Text>
      {detail ? <Text style={styles.quickDetail}>{detail}</Text> : null}
    </SpringPressable>
  );
}

function FeaturedCard({ place, distance, onPress }: { place: Place; distance?: string; onPress: () => void }) {
  const [failed, setFailed] = useState<string>();
  const { source, credit } = usePlacePhoto(place);
  const image = failed === place.id ? undefined : source;
  const kind = place.typeLabel ?? place.category;
  const photo = image ? credit : undefined;
  return (
    <View style={styles.featuredGroup}>
    <SpringPressable accessibilityRole="button" accessibilityLabel={[place.name, kind, place.district, distance].filter(Boolean).join(', ')}
      scaleTo={0.98} onPress={onPress} style={[styles.featured, !image && styles.featuredCompact]}>
      {image ? <View style={styles.featuredMedia}>
        <Image source={image} style={styles.featuredPhoto} resizeMode="cover" accessible={false} onError={() => setFailed(place.id)} />
      </View> : <View style={styles.featuredSymbol}><Ionicons name={place.icon} size={25} color={colors.greenDark} /></View>}
      <View style={[styles.featuredCopy, !image && styles.compactCopy]}>
        <Text style={styles.featuredKind} numberOfLines={1}>{kind}</Text>
        <Text style={styles.featuredName} numberOfLines={2}>{place.name}</Text>
        <Text style={styles.featuredMeta} numberOfLines={1}>{[place.district, distance].filter(Boolean).join(' · ')}</Text>
        <PlaceBadges place={place} max={2} />
      </View>
      {!image ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
    </SpringPressable>
    {photo ? <PhotoCredit photo={photo} showSubject /> : null}
    </View>
  );
}

function PlaceSheetBody({ place, planned, visited, nearby, onNearby, onMap, onPlan, onVisited }: {
  place: Place; planned: boolean; visited: boolean; nearby: Place[]; onNearby: (place: Place) => void; onMap: () => void; onPlan: () => void; onVisited: () => void;
}) {
  const summary = usePlaceSummary(place);
  const [failed, setFailed] = useState<string>();
  const { source: image, credit: credited } = usePlacePhoto(place);
  return <View style={styles.detail}>
    {image && failed !== place.id ? <View style={styles.photoFrame}>
      <Image source={image} style={styles.placePhoto} accessibilityLabel={place.name} onError={() => setFailed(place.id)} />
    </View> : null}
    {credited && failed !== place.id ? <PhotoCredit photo={credited} showSubject /> : null}
    <View style={styles.metaRow}>
      <Text style={styles.metaPill}>{place.typeLabel ?? place.category}</Text>
      <Text style={ui.muted} numberOfLines={1}>{place.district}</Text>
    </View>
    {place.description && (!summary.value || place.author) ? <Text style={styles.detailText}>{place.description}</Text> : null}
    <PlaceInsights place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onNearby} />
    <Text style={styles.verify}>{place.verificationLabel}</Text>
    {place.sourceUrl && !summary.value ? <Text accessibilityRole="link" style={styles.moreText} onPress={() => { Linking.openURL(place.sourceUrl!).catch(() => undefined); }}>Kaynağı aç ↗</Text> : null}
    <View style={styles.detailActions}>
      <ActionButton title="Haritada göster" icon="map-outline" onPress={onMap} />
      <ActionButton secondary title={planned ? 'Duraktan çıkar' : 'Rotaya durak ekle'} icon={planned ? 'checkmark' : 'add'} onPress={onPlan} />
      <Choice icon={visited ? 'checkmark-circle' : 'flag-outline'} label={visited ? 'Gittim' : 'Buraya gittim'} selected={visited} onPress={onVisited} />
    </View>
    <CityBadgeNotice place={place} visited={visited} />
  </View>;
}

const styles = StyleSheet.create({
  hero: { minHeight: 252, paddingHorizontal: spacing.lg - 4, paddingBottom: spacing.lg, justifyContent: 'space-between', backgroundColor: colors.greenDark },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandSymbol: { width: 24, height: 24 },
  brandText: { fontFamily: type.title.fontFamily, color: colors.onDark, fontSize: 19, letterSpacing: 0.2 },
  weatherChip: { maxWidth: '60%', borderRadius: radius.pill },
  weatherText: { color: colors.onDark, fontSize: 15, fontWeight: '700' },
  heroCopy: { gap: spacing.xs, maxWidth: 520 },
  regionButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', maxWidth: '100%' },
  heroTitle: { ...type.hero, flexShrink: 1, color: colors.onDark, textShadowColor: '#0006', textShadowRadius: 12 },
  regionChevron: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF33', marginTop: 6 },
  heroSub: { ...type.body, color: colors.onDarkMuted, maxWidth: 320 },
  heroSearch: { marginTop: spacing.sm, borderRadius: radius.pill },
  heroSearchRow: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.xxs },
  heroSearchHit: { flex: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.md },
  heroSearchText: { flex: 1, color: colors.onDark, fontSize: 16, fontWeight: '500' },
  heroCredit: { paddingTop: spacing.xs },
  weatherInner: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 7, paddingHorizontal: 13, paddingVertical: 7 },
  tripBanner: { marginTop: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.surface, ...cardShadow },
  tripDot: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  clear: { color: colors.green, fontWeight: '700', fontSize: 13 },
  actions: { flexDirection: 'row', marginTop: spacing.md, marginBottom: spacing.lg, backgroundColor: colors.surface,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  quickAction: { flex: 1, minWidth: 0, minHeight: 64, paddingHorizontal: spacing.xxs, paddingVertical: spacing.xs, gap: 3,
    alignItems: 'center', justifyContent: 'center' },
  quickDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.line },
  quickIcon: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.paleMint },
  quickActionText: { ...type.caption, color: colors.greenDark, fontWeight: '700', textAlign: 'center' },
  quickDetail: { fontSize: 11, color: colors.muted, textAlign: 'center' },
  world: { gap: spacing.xs, marginBottom: spacing.sm },
  worldCities: { gap: spacing.xs, paddingVertical: spacing.xxs },
  sourceLink: { ...type.caption, color: colors.greenDark, textDecorationLine: 'underline' },
  featuredGroup: { marginBottom: spacing.sm, gap: spacing.xxs },
  featured: { width: '100%', borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line, ...cardShadow },
  featuredMedia: { height: 144, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleMint, overflow: 'hidden',
    borderTopLeftRadius: radius.lg - 1, borderTopRightRadius: radius.lg - 1 },
  featuredPhoto: { width: '100%', height: '100%' },
  featuredCompact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  featuredSymbol: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  featuredCopy: { padding: spacing.sm, gap: 4 },
  compactCopy: { flex: 1, minWidth: 0, padding: 0 },
  featuredKind: { ...type.caption, color: colors.greenDark, fontWeight: '700' },
  featuredName: { ...type.title, fontSize: 18, lineHeight: 22, color: colors.ink },
  featuredMeta: { ...type.caption, color: colors.muted },
  chipScroller: { marginHorizontal: -(spacing.lg - 4) },
  chips: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg - 4, gap: spacing.xs },
  list: { paddingVertical: spacing.xxs },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 68, paddingHorizontal: spacing.sm },
  skeletonThumb: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.paperDeep },
  skeletonLines: { flex: 1, gap: 8 },
  skeletonLine: { height: 12, borderRadius: 6, backgroundColor: colors.paperDeep },
  skeletonShort: { width: '40%' },
  more: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  moreText: { fontSize: 14, color: colors.green, fontWeight: '700' },
  credit: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: spacing.md },
  heroLocate: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  searchStart: { gap: spacing.sm },
  clearAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  provinceGroup: { gap: 6, marginTop: spacing.sm },
  provinceRegion: { ...type.headline, fontSize: 14, color: colors.ink },
  detail: { gap: spacing.sm },
  photoFrame: { borderRadius: radius.lg, overflow: 'hidden', transform: [{ rotate: '-0.6deg' }], borderWidth: 5, borderColor: colors.surface, ...cardShadow },
  placePhoto: { width: '100%', height: 210, backgroundColor: colors.line },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  metaPill: { overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.mint, color: colors.greenDark, fontSize: 12, fontWeight: '700' },
  detailText: { ...type.body, fontSize: 17, lineHeight: 26, color: colors.ink },
  verify: { ...type.caption, color: colors.muted, fontStyle: 'italic' },
  detailActions: { gap: spacing.xs, marginTop: spacing.xs },
});
