import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { AnimatedIcon } from '../components/AnimatedIcon';
import { LocationProbe } from '../components/LocationProbe';
import { SpringPressable } from '../components/motion';
import { DiscoverHeader, DiscoverOverview, discoverColors } from '../components/DiscoverHeader';
import { DiscoverPlaceCard } from '../components/DiscoverPlaceCard';
import { DiscoverPlaceDetail } from '../components/DiscoverPlaceDetail';
import { placeImage } from '../components/PlaceInsights';
import { ActionButton, Screen, StatusCard } from '../components/ScreenKit';
import { useVisitCelebration } from '../components/PassportStamp';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { WeatherForecastSheet } from '../components/WeatherCard';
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
import { getCachedWeather, getWeatherReport } from '../services/weather';
import type { WeatherReport } from '../services/weather';
import { spacing } from '../theme';

// Kısmi tarama sonuçlarını sınırlı sıklıkta göster. Liste ve raflarda kayıt ve mesafe
// kontrolleri, alan değişene kadar yeniden kullanılan Set ve Map üzerinden yapılır.
type Intent = 'forYou' | 'hidden' | 'museums' | 'views' | 'history' | 'nature' | 'saved';
const intents: Array<{ id: Intent; label: string; icon: IconName }> = [
  { id: 'forYou', label: 'Senin için', icon: 'sparkles' },
  { id: 'hidden', label: 'Saklı köşeler', icon: 'eye-outline' },
  { id: 'museums', label: 'Müzeler', icon: 'business-outline' },
  { id: 'views', label: 'Manzara', icon: 'image-outline' },
  { id: 'history', label: 'Tarih', icon: 'library-outline' },
  { id: 'nature', label: 'Doğa', icon: 'leaf-outline' },
  { id: 'saved', label: 'Kaydettiklerim', icon: 'bookmark-outline' },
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
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 320 || fontScale >= 1.45;
  const {
    region, regionPoint, setRegion, userPlaces, catalogPlaces, registerPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, toggleVisited,
    plannedPlaceIds, togglePlanned, requestRoutePlan, profileName, profilePhotoUri, addRecentSearch, coordsVersion,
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
  const locationLabel = nearMe ? here?.full ?? (nearestProvince(regionPoint)?.name ?? 'Bulunduğun yer') : region;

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
      if (placeImage(place)) score += 4;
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

  const shelves = useMemo(() => {
    const list = all.map(({ place }) => place).filter((place) => place.id !== pick?.id);
    return {
      hidden: list.filter((place) => place.lesserKnown).slice(0, 10),
      museums: list.filter((place) => isMuseum(place) || place.category === 'Tarih' || place.category === 'Mimari miras').slice(0, 10),
      outdoors: list.filter(isOutdoor).slice(0, 10),
    };
  }, [all, pick]);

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
  const openPlace = useCallback((place: Place) => { haptics.light(); setSelected(place); }, []);
  const savePlace = useCallback((place: Place) => toggleSaved(place.id), [toggleSaved]);
  const chooseIntent = useCallback((next: Intent) => { setIntent(next); setPageSize(PAGE); }, []);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const openWeather = useCallback(() => setWeatherOpen(true), []);
  const closeWeather = useCallback(() => setWeatherOpen(false), []);
  const retryWeather = useCallback(() => { forceWeather.current = true; setWeatherRetry((value) => value + 1); }, []);
  const openProfile = useCallback(() => navigation.navigate('Profil'), [navigation]);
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
  const onSearchPlace = useCallback((place: Place) => { setSearchOpen(false); setSelected(place); }, []);
  const onSearchLocation = useCallback((result: { name: string; point: GeoPoint; subtitle?: string }) => {
    setSearchOpen(false);
    chooseRegion(result.name, result.point, result.subtitle);
  }, [chooseRegion]);
  const searchLeading = useMemo(() => <SearchResultRow title="Konumumu kullan" detail="Bulunduğun yerin çevresi" icon="navigate-outline"
    onPress={() => { setSearchOpen(false); locateMe(); }} />, [locateMe]);

  const cardWidth = Math.min(240, width * 0.64);
  const loading = status === 'loading' && !broad;
  const showHighlights = Boolean(pick) || !broad;

  return <>
    {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <Screen title="Keşfet" titleAfter={135} ambient={false} style={styles.screen}
      refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={discoverColors.green}
        colors={[discoverColors.green]} onRefresh={refresh} />}>
      {focused ? <StatusBar style="dark" /> : null}

      <DiscoverHeader locationLabel={locationLabel} nearMe={nearMe} locating={probing && locationStatus === 'locating'}
        profileName={profileName} profilePhotoUri={profilePhotoUri} onSearch={openSearch} onLocate={locateMe} onProfile={openProfile} />

      {showHighlights ? (
        <View style={[styles.highlights, stacked && styles.stacked]}>
          <View style={[styles.overviewSlot, (stacked || (!pick && !loading)) && styles.fullWidthSlot]}>
            <DiscoverOverview count={all.length} loading={loading && !all.length} report={report} showWeather={!broad} onWeather={openWeather} />
          </View>
          {pick ? (
            <View style={[styles.featureSlot, stacked && styles.fullWidthSlot]}>
              <DiscoverPlaceCard key={pick.id} place={pick} variant="feature" distance={broad ? undefined : distances.get(pick.id)}
                saved={savedSet.has(pick.id)} visited={visitedSet.has(pick.id)} onOpen={openPlace} onSave={savePlace} />
            </View>
          ) : loading ? <View style={[styles.featureSlot, styles.skeletonFeature, stacked && styles.fullWidthSlot]}
            accessible accessibilityLabel="Öneriler hazırlanıyor" /> : null}
        </View>
      ) : null}

      <QuickActions navigation={navigation} requestRoutePlan={requestRoutePlan} stacked={stacked} />

      {probing && locationStatus === 'unavailable' ? <StatusCard icon="location-outline" title="Konumuna ulaşılamadı"
        detail="Ayarlar’dan Veyora için konum iznini açabilir ya da aramadan bir şehir seçebilirsin."
        action={<ActionButton title="Ayarları aç" icon="settings-outline" secondary onPress={() => { setProbing(false); void Linking.openSettings(); }} />} /> : null}

      <SectionHead title="Keşif noktaları"
        trailing={loading ? <ActivityIndicator size="small" color={discoverColors.green} />
          : intent !== 'forYou' ? <Text style={styles.count}>{feed.length}</Text> : null} />
      <IntentChips intent={intent} onChange={chooseIntent} />

      {feed.length ? <FeedList places={feed} pageSize={pageSize} broad={broad} stacked={stacked}
        distances={distances} savedIds={savedSet} visitedIds={visitedSet} onOpen={openPlace} onSave={savePlace} />
        : loading ? <SkeletonGrid stacked={stacked} /> : <View style={styles.empty}>
          <AnimatedIcon name="search" size={58} mode="loop" />
          <Text style={styles.emptyTitle}>{intent === 'saved' ? 'Bu bölgede kaydettiğin yer yok' : 'Bu kategoride yer bulunamadı'}</Text>
          <Text style={styles.emptyBody}>{status === 'error' ? 'Aşağı çekerek yeniden deneyebilirsin.' : 'Başka bir kategori seç ya da haritada çevreye bak.'}</Text>
        </View>}
      {feed.length > pageSize ? <Pressable accessibilityRole="button" onPress={showMore} style={styles.more}>
        <Text style={styles.moreText}>Daha fazla göster</Text><Ionicons name="chevron-down" size={16} color={discoverColors.green} />
      </Pressable> : null}

      {intent === 'forYou' ? <>
        <Shelf title="Saklı köşeler" places={shelves.hidden} width={cardWidth} distances={distances} savedIds={savedSet} visitedIds={visitedSet}
          broad={broad} onOpen={openPlace} onSave={savePlace} more="hidden" onMore={chooseIntent} />
        <Shelf title={indoorDay ? 'Bugün için müzeler' : 'Müzeler ve tarih'} places={shelves.museums} width={cardWidth} distances={distances}
          savedIds={savedSet} visitedIds={visitedSet} broad={broad} onOpen={openPlace} onSave={savePlace} more="museums" onMore={chooseIntent} />
        <Shelf title="Manzara ve doğa" places={shelves.outdoors} width={cardWidth} distances={distances} savedIds={savedSet} visitedIds={visitedSet}
          broad={broad} onOpen={openPlace} onSave={savePlace} more="views" onMore={chooseIntent} />
      </> : null}
      <Text style={styles.credit}>© OpenStreetMap katkıda bulunanlar · Wikidata · Wikipedia · Open-Meteo</Text>
    </Screen>

    <Sheet title={selected?.name ?? ''} visible={Boolean(selected)} onClose={closeDetail}>
      {selected ? <DiscoverPlaceDetail place={selected} distance={distances.get(selected.id)} onDirections={() => directionsTo(selected)} saved={savedSet.has(selected.id)}
        visited={visitedSet.has(selected.id)} planned={plannedPlaceIds.includes(selected.id)}
        nearby={all.filter(({ place, distance }) => place.id !== selected.id && distance < 30_000).slice(0, 6).map(({ place }) => place)}
        onSave={() => toggleSaved(selected.id)} onVisited={() => {
          if (visitedSet.has(selected.id)) haptics.light(); else celebrateVisit(selected);
          toggleVisited(selected.id);
        }}
        onPlan={() => togglePlanned(selected.id)} onMap={() => showOnMap(selected)} onOpenNearby={setSelected} /> : null}
    </Sheet>

    <QuietSearchSheet title="Şehir veya yer ara" visible={searchOpen} region={region} places={searchable} placeholder="Yer, şehir, müze veya adres"
      savedIds={savedPlaceIds} onSave={savePlace} onClose={closeSearch} onPlace={onSearchPlace} onLocation={onSearchLocation} leadingAction={searchLeading} />

    <QuietWeatherSheet location={locationLabel} report={report} loading={Boolean(weather?.loading)} stale={Boolean(weather?.stale)}
      visible={weatherOpen} onClose={closeWeather} onRetry={retryWeather} />
  </>;
}

/* ───────────── Parçalar (hepsi memo) ───────────── */

// Kapalıyken de ağaçta duran sayfalar: yalnız kendi girdileri değişince çizilir.
const QuietSearchSheet = memo(SearchSheet);
const QuietWeatherSheet = memo(WeatherForecastSheet);

/**
 * Hızlı eylemler (waypath listesi): beyaz kart içinde satırlar — sarı dairede ikon, başlık + açıklama, sağda ok dairesi;
 * altında yeşil ana düğme.
 */
const QuickActions = memo(function QuickActions({ navigation, requestRoutePlan }: {
  navigation: BottomTabNavigationProp<RootTabParamList>; requestRoutePlan: (id?: string) => void; stacked: boolean;
}) {
  return <View style={styles.quick}>
    <View style={styles.quickCard}>
      <QuickRow icon="trail-sign-outline" title="Rota planla" detail="Rotanı çiz, yol üstü durakları gör"
        onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
      <QuickRow icon="calendar-outline" title="Gezilerim" detail="Günlere böl, otomatik planla" onPress={() => navigation.navigate('Geziler')} last />
    </View>
    <SpringPressable accessibilityRole="button" scaleTo={0.97} onPress={() => { haptics.light(); navigation.navigate('Harita'); }} style={styles.continue}>
      <Text style={styles.continueText}>Haritada keşfet</Text>
    </SpringPressable>
  </View>;
});

function QuickRow({ icon, title, detail, onPress, last }: { icon: IconName; title: string; detail: string; onPress: () => void; last?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + detail} onPress={() => { haptics.light(); onPress(); }}
    style={({ pressed }) => [styles.quickRow, !last && styles.quickDivider, pressed && styles.quickPressed]}>
    <View style={styles.quickIcon}><Ionicons name={icon} size={20} color={discoverColors.ink} /></View>
    <View style={styles.quickText}>
      <Text style={styles.quickTitle} numberOfLines={1}>{title}</Text>
      <Text style={styles.quickDetail} numberOfLines={1}>{detail}</Text>
    </View>
    <View style={styles.quickArrow}><Ionicons name="arrow-forward" size={18} color={discoverColors.ink} /></View>
  </Pressable>;
}

const IntentChips = memo(function IntentChips({ intent, onChange }: { intent: Intent; onChange: (intent: Intent) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.intents} style={styles.bleed}>
    {intents.map((item) => {
      const active = intent === item.id;
      return <SpringPressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: active }} scaleTo={0.94}
        onPress={() => { haptics.selection(); onChange(item.id); }} style={[styles.intent, active && styles.intentActive]}>
        <Ionicons name={item.icon} size={15} color={active ? discoverColors.surface : discoverColors.green} />
        <Text style={[styles.intentText, active && styles.intentTextActive]}>{item.label}</Text>
      </SpringPressable>;
    })}
  </ScrollView>;
});

function SectionHead({ title, trailing, onMore }: { title: string; trailing?: ReactNode; onMore?: () => void }) {
  return <View style={styles.sectionHead}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    {trailing}
    {onMore ? <Pressable accessibilityRole="button" accessibilityLabel={title + ', tümü'} onPress={onMore} style={styles.seeAll}>
      <Text style={styles.seeAllText}>Tümü</Text><Ionicons name="chevron-forward" size={14} color={discoverColors.green} />
    </Pressable> : null}
  </View>;
}

type PlaceCollectionProps = {
  places: Place[]; broad: boolean; distances: Map<string, number>; savedIds: Set<string>; visitedIds: Set<string>;
  onOpen: (place: Place) => void; onSave: (place: Place) => void;
};

const Shelf = memo(function Shelf({ title, places, width, broad, distances, savedIds, visitedIds, onOpen, onSave, more, onMore }: PlaceCollectionProps & {
  title: string; width: number; more: Intent; onMore: (intent: Intent) => void;
}) {
  if (places.length < 2) return null;
  return <>
    <SectionHead title={title} onMore={() => onMore(more)} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shelf}
      snapToInterval={width + spacing.sm} decelerationRate="fast">
      {places.map((place) => <DiscoverPlaceCard key={place.id} place={place} variant="shelf" width={width}
        distance={broad ? undefined : distances.get(place.id)} saved={savedIds.has(place.id)} visited={visitedIds.has(place.id)}
        onOpen={onOpen} onSave={onSave} />)}
    </ScrollView>
  </>;
});

const FeedList = memo(function FeedList({ places, pageSize, broad, stacked, distances, savedIds, visitedIds, onOpen, onSave }: PlaceCollectionProps & {
  pageSize: number; stacked: boolean;
}) {
  return <View style={styles.grid}>
    {places.slice(0, pageSize).map((place) => <DiscoverPlaceCard key={place.id} place={place} wide={stacked}
      distance={broad ? undefined : distances.get(place.id)} saved={savedIds.has(place.id)} visited={visitedIds.has(place.id)}
      onOpen={onOpen} onSave={onSave} />)}
  </View>;
});

function SkeletonGrid({ stacked }: { stacked: boolean }) {
  return <View style={styles.grid} accessible accessibilityLabel="Yakındaki yerler yükleniyor">
    {[0, 1, 2, 3].map((index) => <View key={index} style={[styles.skeletonTile, stacked && styles.fullWidthSlot]} />)}
  </View>;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: discoverColors.background },
  highlights: { flexDirection: 'row', gap: 11, marginTop: 17 },
  stacked: { flexDirection: 'column' },
  overviewSlot: { flex: 2, minWidth: 0, minHeight: 204 },
  featureSlot: { flex: 3, minWidth: 0, minHeight: 204 },
  fullWidthSlot: { flex: 0, width: '100%' },
  skeletonFeature: { borderRadius: 22, backgroundColor: '#E7EBE2' },
  quick: { gap: 10, marginTop: 16 },
  quickCard: { borderRadius: 26, backgroundColor: discoverColors.surface, paddingHorizontal: 12 },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68 },
  quickDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: discoverColors.line },
  quickPressed: { opacity: 0.7 },
  quickIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: discoverColors.butter },
  quickText: { flex: 1, minWidth: 0 },
  quickTitle: { fontSize: 15.5, fontWeight: '800', color: discoverColors.ink },
  quickDetail: { fontSize: 12.5, fontWeight: '500', color: discoverColors.muted, marginTop: 1 },
  quickArrow: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: discoverColors.line },
  continue: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: discoverColors.green },
  continueText: { fontSize: 16, fontWeight: '800', color: discoverColors.surface },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22, marginBottom: 10 },
  sectionTitle: { flex: 1, fontSize: 23, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6, color: discoverColors.ink },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  seeAllText: { fontSize: 13, fontWeight: '700', color: discoverColors.green },
  count: { fontSize: 14, fontWeight: '700', color: discoverColors.muted },
  bleed: { marginHorizontal: -(spacing.lg - 4), flexGrow: 0 },
  intents: { gap: 7, paddingHorizontal: spacing.lg - 4, paddingBottom: 12 },
  intent: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 22, borderWidth: 1, borderColor: discoverColors.line, backgroundColor: discoverColors.surface },
  intentActive: { backgroundColor: discoverColors.green, borderColor: discoverColors.green },
  intentText: { fontSize: 12, fontWeight: '700', color: discoverColors.muted },
  intentTextActive: { color: discoverColors.surface },
  shelf: { gap: spacing.sm, paddingHorizontal: spacing.lg - 4, paddingBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', rowGap: 12, justifyContent: 'space-between' },
  skeletonTile: { width: '48.5%', height: 160, borderRadius: 20, backgroundColor: '#E7EBE2' },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 24, borderRadius: 20,
    backgroundColor: discoverColors.surface, borderWidth: 1, borderColor: discoverColors.line },
  emptyTitle: { color: discoverColors.ink, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: discoverColors.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 48 },
  moreText: { fontSize: 14, fontWeight: '700', color: discoverColors.green },
  credit: { marginTop: 22, fontSize: 11, lineHeight: 16, color: discoverColors.muted, textAlign: 'center' },
});
