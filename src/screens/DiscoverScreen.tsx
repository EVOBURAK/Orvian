import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { EmptyGlass, GlassButton, GlassCapsule, GlassChips, GlassIconButton, GlassSearchField, GlassTile, InsetGroup, LargeTitle, ListRow,
  PhotoCard, PlaceImage, PlaceListRow, SectionTitle, glass } from '../components/glass/GlassKit';
import { LocationProbe } from '../components/LocationProbe';
import { PhotoCredit } from '../components/PhotoCredit';
import { PlaceInsights, placeImage, usePlaceSummary } from '../components/PlaceInsights';
import { useVisitCelebration } from '../components/PassportStamp';
import { Screen } from '../components/ScreenKit';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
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
import { colors } from '../theme';

/*
 * KEŞFET — sıfırdan, Apple Liquid Glass diliyle (2 Aralık 2026). Ekranın bütün görünümü components/glass/GlassKit üzerine
 * yeniden yazıldı; veri mantığı (konum/"Yakınında", hava, akışlı tarama, bugünün önerisi, raflar) korunur.
 *
 *  1. Büyük başlık "Keşfet" — üstünde selam ve tarih, sağda cam profil düğmesi.
 *  2. Cam bağlam kapsülleri: konum (dokununca arama), hava (dokununca haftalık tahmin), konumuma göre.
 *  3. Cam arama alanı.
 *  4. Bugünün keşfi: ekran genişliğinde fotoğraf kartı; ad ve açıklama fotoğrafın üstünde şeffaf cam şeritte.
 *  5. 2 × 2 cam hızlı eylem kutusu (rota planla, haritada keşfet, gezilerim, kaydettiklerim).
 *  6. Cam kategori çipleri, 7. fotoğraf rafları, 8. iOS gruplu liste.
 *  Yer sayfası: büyük görsel, "Yol tarifi" belirgin cam düğme + cam kaydet/gittim/harita, rota planı, bilgi.
 */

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

  const { width } = useWindowDimensions();
  const contentWidth = width - glass.gutter * 2;
  const heroHeight = Math.round(Math.min(520, contentWidth * 1.18));
  const shelfWidth = Math.round(Math.min(230, width * 0.58));
  const loading = status === 'loading' && !broad;
  const firstName = profileName.trim().split(/\s+/)[0] || 'Gezgin';
  const today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
  const tip = !sky ? 'Çevrendeki tarihî yerler, müzeler ve saklı köşeler'
    : indoorDay ? 'Hava kapalı · bugün müzeler ve kapalı mekânlar öne çıktı'
      : brightDay ? 'Hava açık · manzaralar ve yürüyüşler için güzel bir gün'
        : sky.kind === 'foggy' ? 'Sisli bir gün · tarihî yerler ve müzeler için ideal'
          : !sky.isDay ? 'Akşam oldu · yakındaki tarihî yerler ve seyir noktaları' : 'Bugün yakınında neler var';

  return <>
    {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <Screen title="Keşfet" titleAfter={70} ambient={false}
      refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={colors.green} colors={[colors.green]} onRefresh={refresh} />}>
      {focused ? <StatusBar style="dark" /> : null}

      {/* 1. Büyük başlık + profil */}
      <LargeTitle eyebrow={greeting() + ', ' + firstName + ' · ' + today} title="Keşfet"
        trailing={<GlassIconButton label="Profil" onPress={openProfile} image={profilePhotoUri ? { uri: profilePhotoUri } : undefined}
          initials={profilePhotoUri ? undefined : profileInitials(profileName)} />} />

      {/* 2. Bağlam kapsülleri: konum, hava, konumuma göre */}
      <View style={styles.context}>
        <GlassCapsule icon={nearMe ? 'navigate' : 'location'} text={(nearMe ? 'Yakınında · ' : '') + locationLabel} trailingIcon="chevron-down"
          label={'Konum: ' + locationLabel + '. Değiştir'} onPress={openSearch} style={styles.flexShrink} />
        {sky ? <GlassCapsule icon={weatherIcon(report)} text={sky.temperature + '°'} label={'Hava ' + sky.temperature + ' derece, ' + sky.label} onPress={openWeather} /> : null}
        {!nearMe ? <GlassIconButton icon={probing && locationStatus === 'locating' ? 'hourglass-outline' : 'locate'} label="Konumuma göre öner" size={38} color={colors.green} onPress={locateMe} /> : null}
      </View>

      {/* 3. Arama */}
      <GlassSearchField placeholder="Yer, şehir, müze ara" onPress={openSearch} />

      {probing && locationStatus === 'unavailable' ? <InsetGroup footer="Ayarlar'dan Veyora için konum iznini açabilir ya da aramadan bir şehir seçebilirsin.">
        <ListRow icon="location" color="#E5484D" title="Konumuna ulaşılamadı" onPress={() => { setProbing(false); void Linking.openSettings(); }} value="Ayarlar" last />
      </InsetGroup> : null}

      {/* 4. Bugünün keşfi: büyük fotoğraf kartı, yazı cam şerit üstünde */}
      <SectionTitle title={indoorDay ? 'Yağmura inat' : brightDay ? 'Işık tam yerinde' : 'Bugün senin için'} subtitle={tip} />
      {pick ? <PhotoCard key={pick.id} place={pick} width={contentWidth} height={heroHeight} distance={broad ? undefined : distances.get(pick.id)}
        saved={savedSet.has(pick.id)} visited={visitedSet.has(pick.id)} onOpen={openPlace} onSave={savePlace} large />
        : loading ? <View style={[styles.skeleton, { height: heroHeight }]} accessible accessibilityLabel="Öneriler hazırlanıyor" />
          : <EmptyGlass icon="compass-outline" title="Burada henüz öneri yok" body={status === 'error' ? 'Bağlantı koptu; aşağı çekerek yenile.' : 'Aramadan bir şehir seç ya da haritada çevreye bak.'} />}

      {/* 5. Hızlı eylemler: 2 × 2 cam kutu */}
      <View style={styles.tiles}>
        <View style={styles.tileRow}>
          <GlassTile icon="navigate" color={colors.green} title="Rota planla" subtitle="Durakları seç, yola çık" onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
          <GlassTile icon="map" color="#3E7CB1" title="Haritada keşfet" subtitle={all.length ? all.length + ' yer çevrende' : 'Çevreni tara'} onPress={() => navigation.navigate('Harita')} />
        </View>
        <View style={styles.tileRow}>
          <GlassTile icon="airplane" color="#C98A00" title="Gezilerim" subtitle="Günleri planla" onPress={() => navigation.navigate('Geziler')} />
          <GlassTile icon="bookmark" color="#B4475A" title="Kaydettiklerim" subtitle={savedPlaceIds.length + ' yer'} onPress={() => chooseIntent('saved')} />
        </View>
      </View>

      {/* 6. Kategoriler */}
      <SectionTitle title="Keşif noktaları" subtitle={loading ? 'Çevre taranıyor…' : feed.length + ' yer · ' + (broad ? region : locationLabel)} />
      <GlassChips items={intents} value={intent} onChange={chooseIntent} />

      {/* 7. Raflar (yalnız "Senin için") */}
      {intent === 'forYou' ? <>
        <Shelf title="Saklı köşeler" subtitle="Az bilinen, kalabalıktan uzak" places={shelves.hidden} width={shelfWidth} distances={distances} broad={broad}
          savedIds={savedSet} visitedIds={visitedSet} onOpen={openPlace} onSave={savePlace} more="hidden" onMore={chooseIntent} />
        <Shelf title={indoorDay ? 'Bugün için müzeler' : 'Müzeler ve tarih'} subtitle="Kale, saray, cami, ören yeri" places={shelves.museums} width={shelfWidth}
          distances={distances} broad={broad} savedIds={savedSet} visitedIds={visitedSet} onOpen={openPlace} onSave={savePlace} more="museums" onMore={chooseIntent} />
        <Shelf title="Manzara ve doğa" subtitle="Şelale, kanyon, göl, seyir noktası" places={shelves.outdoors} width={shelfWidth} distances={distances} broad={broad}
          savedIds={savedSet} visitedIds={visitedSet} onOpen={openPlace} onSave={savePlace} more="views" onMore={chooseIntent} />
      </> : null}

      {/* 8. Liste: iOS gruplu liste */}
      <SectionTitle title={intent === 'forYou' ? 'Yakınındaki her şey' : intents.find((item) => item.id === intent)!.label}
        subtitle={nearMe ? 'Konumuna göre, en yakından' : undefined} />
      {feed.length ? <FeedGroup places={feed} pageSize={pageSize} broad={broad} distances={distances} savedIds={savedSet} visitedIds={visitedSet}
        onOpen={openPlace} onSave={savePlace} />
        : loading ? <View style={[styles.skeleton, { height: 220 }]} />
          : <EmptyGlass icon={intent === 'saved' ? 'bookmark-outline' : 'search'} title={intent === 'saved' ? 'Bu bölgede kaydettiğin yer yok' : 'Bu kategoride yer bulunamadı'}
            body="Başka bir kategori seç ya da haritada çevreye bak." />}
      {feed.length > pageSize ? <GlassButton title="Daha fazla göster" icon="chevron-down" secondary onPress={showMore} style={styles.more} /> : null}
      <Text style={styles.credit}>© OpenStreetMap katkıcıları · Wikidata · Wikipedia · Open-Meteo</Text>
    </Screen>

    <Sheet title={selected?.name ?? ''} visible={Boolean(selected)} onClose={closeDetail}>
      {selected ? <PlaceSheetBody place={selected} distance={distances.get(selected.id)} saved={savedSet.has(selected.id)} visited={visitedSet.has(selected.id)}
        planned={plannedPlaceIds.includes(selected.id)}
        nearby={all.filter(({ place, distance }) => place.id !== selected.id && distance < 30_000).slice(0, 6).map(({ place }) => place)}
        onSave={() => toggleSaved(selected.id)} onVisited={() => {
          if (visitedSet.has(selected.id)) haptics.light(); else celebrateVisit(selected);
          toggleVisited(selected.id);
        }}
        onPlan={() => togglePlanned(selected.id)} onMap={() => showOnMap(selected)} onDirections={() => directionsTo(selected)} onOpenNearby={setSelected} /> : null}
    </Sheet>

    <QuietSearchSheet title="Nereyi keşfedelim?" visible={searchOpen} region={region} places={searchable} placeholder="Yer, şehir, müze veya adres"
      savedIds={savedPlaceIds} onSave={savePlace} onClose={closeSearch} onPlace={onSearchPlace} onLocation={onSearchLocation} leadingAction={searchLeading} />

    <QuietWeatherSheet location={locationLabel} report={report} loading={Boolean(weather?.loading)} stale={Boolean(weather?.stale)}
      visible={weatherOpen} onClose={closeWeather} onRetry={retryWeather} />
  </>;
}

/* ───────────── Parçalar ───────────── */

const QuietSearchSheet = memo(SearchSheet);
const QuietWeatherSheet = memo(WeatherForecastSheet);

function greeting(hour = new Date().getHours()) {
  if (hour < 5) return 'İyi geceler';
  if (hour < 12) return 'Günaydın';
  if (hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

/** Yatay raf: fotoğraf kartları, yazı cam şerit üstünde. */
const Shelf = memo(function Shelf({ title, subtitle, places, width, distances, broad, savedIds, visitedIds, onOpen, onSave, more, onMore }: {
  title: string; subtitle: string; places: Place[]; width: number; distances: Map<string, number>; broad: boolean; savedIds: Set<string>; visitedIds: Set<string>;
  onOpen: (place: Place) => void; onSave: (place: Place) => void; more: Intent; onMore: (intent: Intent) => void;
}) {
  if (places.length < 2) return null;
  return <>
    <SectionTitle title={title} subtitle={subtitle} action="Tümü" onAction={() => onMore(more)} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shelf}
      snapToInterval={width + 12} decelerationRate="fast">
      {places.map((place) => <PhotoCard key={place.id} place={place} width={width} height={Math.round(width * 1.3)} distance={broad ? undefined : distances.get(place.id)}
        saved={savedIds.has(place.id)} visited={visitedIds.has(place.id)} onOpen={onOpen} onSave={onSave} />)}
    </ScrollView>
  </>;
});

/** Gruplu liste: yer satırları (sayfalı). */
const FeedGroup = memo(function FeedGroup({ places, pageSize, broad, distances, savedIds, visitedIds, onOpen, onSave }: {
  places: Place[]; pageSize: number; broad: boolean; distances: Map<string, number>; savedIds: Set<string>; visitedIds: Set<string>;
  onOpen: (place: Place) => void; onSave: (place: Place) => void;
}) {
  const shown = places.slice(0, pageSize);
  return <View style={styles.group}>
    {shown.map((place, index) => <PlaceListRow key={place.id} place={place} distance={broad ? undefined : distances.get(place.id)} saved={savedIds.has(place.id)}
      visited={visitedIds.has(place.id)} last={index === shown.length - 1} onOpen={onOpen} onSave={onSave} />)}
  </View>;
});

/** Yer sayfası: büyük görsel, tür · ilçe · uzaklık, eylem sırası (yol tarifi + cam düğmeler), rota, bilgi. */
function PlaceSheetBody({ place, distance, saved, visited, planned, nearby, onSave, onVisited, onPlan, onMap, onDirections, onOpenNearby }: {
  place: Place; distance?: number; saved: boolean; visited: boolean; planned: boolean; nearby: Place[];
  onSave: () => void; onVisited: () => void; onPlan: () => void; onMap: () => void; onDirections: () => void; onOpenNearby: (place: Place) => void;
}) {
  const summary = usePlaceSummary(place);
  const { credit } = usePlacePhoto(place);
  const point = getPlaceCoordinates(place);
  const meta = [place.typeLabel ?? place.category, place.district, distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : ''].filter(Boolean).join(' · ');
  return <View style={styles.sheet}>
    <PlaceImage place={place} style={styles.sheetPhoto} iconSize={96} />
    {credit ? <PhotoCredit photo={credit} /> : null}
    <Text style={styles.sheetMeta}>{meta}</Text>
    <View style={styles.sheetActions}>
      {point ? <GlassButton title="Yol tarifi" icon="navigate" onPress={onDirections} style={styles.flex} /> : null}
      <GlassIconButton icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıtlardan çıkar' : 'Kaydet'} size={52} prominent={saved} color={colors.green} onPress={onSave} />
      <GlassIconButton icon={visited ? 'checkmark-circle' : 'flag-outline'} label={visited ? 'Gittim işaretini kaldır' : 'Gittim'} size={52} prominent={visited} color={colors.green} onPress={onVisited} />
      <GlassIconButton icon="map-outline" label="Haritada göster" size={52} color={colors.green} onPress={onMap} />
    </View>
    <InsetGroup>
      <ListRow icon={planned ? 'checkmark' : 'git-branch-outline'} color={planned ? colors.green : '#3E7CB1'} title={planned ? 'Rota planında' : 'Rota planına ekle'}
        subtitle={planned ? 'Haritada rota planında durak olarak görünür' : 'Haritada rota planına durak olarak eklenir'} onPress={onPlan} last />
    </InsetGroup>
    <PlaceInsights place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onOpenNearby} />
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  bleed: { marginHorizontal: -glass.gutter, flexGrow: 0 },
  context: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginBottom: 12 },
  skeleton: { borderRadius: glass.card, backgroundColor: colors.paperDeep },
  tiles: { gap: 10, marginTop: 14 },
  tileRow: { flexDirection: 'row', gap: 10 },
  shelf: { gap: 12, paddingHorizontal: glass.gutter },
  group: { borderRadius: glass.group, backgroundColor: colors.surface, overflow: 'hidden' },
  more: { marginTop: 12 },
  credit: { marginTop: 22, fontSize: 12, color: colors.muted, textAlign: 'center' },
  sheet: { gap: 14 },
  sheetPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: glass.card },
  sheetMeta: { fontSize: 15, fontWeight: '600', color: colors.muted },
  sheetActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
