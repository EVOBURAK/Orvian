import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, ImageBackground, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ambientForWeather } from '../components/Ambient';
import { AnimatedIcon } from '../components/AnimatedIcon';
import { DiscoveryRow } from '../components/DiscoveryRow';
import { Glass } from '../components/Glass';
import { LocationProbe } from '../components/LocationProbe';
import { Rise, SpringPressable } from '../components/motion';
import { PlaceBadges } from '../components/PlaceBadges';
import { PlaceInsights, placeImage, usePlaceSummary } from '../components/PlaceInsights';
import { PhotoCredit } from '../components/PhotoCredit';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { CartoonIcon } from '../components/CartoonIcon';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { ActionButton, Screen, StatusCard, ui } from '../components/ScreenKit';
import { useVisitCelebration } from '../components/PassportStamp';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { WeatherForecastSheet, weatherIcon } from '../components/WeatherCard';
import { WeatherScene } from '../components/WeatherScene';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { brandSymbol, homeEntryArtwork } from '../data/entryArtwork';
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
import { cardShadow, colors, radius, spacing, type } from '../theme';

/**
 * Keşfet — uygulamanın kalbi. Sıfırdan tasarım:
 *  1. Hava durumuna göre canlanan kapak: konum, sıcaklık, selam, arama.
 *  2. "Bugünün keşfi": havaya, saate ve yakınlığa göre seçilmiş tek büyük öneri.
 *  3. Niyet çipleri: Senin için · Saklı köşeler · Müzeler · Manzara · Tarih · Doğa · Kaydettiklerim.
 *  4. Küratörlü yatay raflar: saklı köşeler, müzeler ve tarih, manzara ve doğa.
 *  5. Araçlar (20 özellik) ve yakınındaki her şeyin listesi.
 * Öneriler her zaman bulunduğun yere göre (Yakınında modu) ya da seçtiğin şehre göre.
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

const isMuseum = (place: Place) => place.typeLabel === 'Müze' || /müze/i.test(place.name);
const isOutdoor = (place: Place) => place.category === 'Manzara' || place.category === 'Doğa' || place.category === 'Yürüyüş';

function greeting(hour = new Date().getHours()) {
  if (hour < 5) return 'İyi geceler';
  if (hour < 12) return 'Günaydın';
  if (hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

export function DiscoverScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const focused = useIsFocused();
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const {
    region, regionPoint, setRegion, userPlaces, catalogPlaces, registerPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, toggleVisited,
    plannedPlaceIds, togglePlanned, requestRoutePlan, profileName, profilePhotoUri, addRecentSearch, coordsVersion,
  } = useDiscovery();
  const celebrateVisit = useVisitCelebration();

  /* ── Konum: "Yakınında" modu ── */
  const broad = region === 'Türkiye' || region === 'Tüm dünya';
  const nearMe = useNearMeMode() && !broad;
  const { location, status: locationStatus } = useCurrentLocation();
  const [probing, setProbing] = useState(false);
  const wantsNearMe = useRef(false);
  const pointKey = regionPoint.latitude.toFixed(2) + ',' + regionPoint.longitude.toFixed(2);
  const [placeName, setPlaceName] = useState<{ key: string; short: string; full: string }>();

  function applyLocation(point: GeoPoint) {
    const rounded = { latitude: Number(point.latitude.toFixed(4)), longitude: Number(point.longitude.toFixed(4)) };
    setNearMeMode(true);
    setRegion(nearestProvince(rounded)?.name ?? 'Yakınında', rounded);
  }
  function locateMe() {
    haptics.selection();
    wantsNearMe.current = true;
    const fix = getLastLocation();
    if (isFresh(fix)) { wantsNearMe.current = false; applyLocation(fix); } else setProbing(true);
  }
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

  /* ── Yerler: önbellek + akışlı tarama ── */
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
    setStatus('loading');
    loadCachedPlaces(cacheKey).then((cached) => {
      if (controller.signal.aborted || !cached || shown) return;
      shown = true;
      setNearby({ key: scanKey, places: cached.places });
      setStatus('ready');
    }).catch(() => undefined);
    findNearbyPlaces({ ...regionPoint, latitudeDelta: span, longitudeDelta: span * 1.25 }, region, controller.signal, {
      onPartial: (places) => { if (controller.signal.aborted) return; shown = true; setNearby({ key: scanKey, places }); registerPlaces(places); setStatus('ready'); },
    }).then((places) => {
      if (controller.signal.aborted) return;
      setNearby({ key: scanKey, places });
      registerPlaces(places);
      setStatus('ready');
      setPulled(false);
      if (places.length) void saveCachedPlaces(cacheKey, places);
    }).catch(() => { if (!controller.signal.aborted) { setStatus(shown ? 'ready' : 'error'); setPulled(false); } });
    return () => controller.abort();
  }, [scanKey, broad, region, regionPoint, retry, registerPlaces]);

  const all = useMemo(() => {
    const unique = new Map(getPlacesForRegion(region, userPlaces, regionPoint).map((place) => [place.id, place]));
    for (const place of nearby?.key === scanKey ? nearby.places : catalogPlaces.filter((item) => item.region === region)) unique.set(place.id, place);
    const radius = nearMe ? 40_000 : 65_000;
    return [...unique.values()].flatMap((place) => {
      const point = getPlaceCoordinates(place);
      const distance = point ? distanceMeters(regionPoint, point) : Number.POSITIVE_INFINITY;
      return broad || distance <= radius ? [{ place, distance }] : [];
    }).sort((a, b) => a.distance - b.distance);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, regionPoint, userPlaces, catalogPlaces, nearby, scanKey, nearMe, broad, coordsVersion]);
  const distanceOf = (place: Place) => all.find((item) => item.place.id === place.id)?.distance;

  /* ── Bugünün keşfi: havaya, ışığa, yakınlığa ve fotoğrafa göre puan ── */
  const pick = useMemo(() => {
    let best: { place: Place; score: number } | null = null;
    for (const [index, { place, distance }] of all.entries()) {
      let score = 0;
      if (placeImage(place)) score += 4;
      if (place.lesserKnown) score += 3;
      if (place.details?.unesco) score += 3;
      if (place.details?.heritageRef) score += 1;
      if (indoorDay) score += isMuseum(place) ? 6 : isOutdoor(place) ? -5 : 0;
      if (brightDay && isOutdoor(place)) score += 3;
      if (visitedPlaceIds.includes(place.id)) score -= 4;
      score += Math.max(0, 3 - distance / 10_000) - index * 0.02;
      if (!best || score > best.score) best = { place, score };
    }
    return best?.place;
  }, [all, indoorDay, brightDay, visitedPlaceIds]);

  const shelves = useMemo(() => {
    const list = all.map(({ place }) => place).filter((place) => place.id !== pick?.id);
    return {
      hidden: list.filter((place) => place.lesserKnown).slice(0, 10),
      museums: list.filter((place) => isMuseum(place) || place.category === 'Tarih' || place.category === 'Mimari miras').slice(0, 10),
      outdoors: list.filter(isOutdoor).slice(0, 10),
    };
  }, [all, pick]);

  const [intent, setIntent] = useState<Intent>('forYou');
  const [pageSize, setPageSize] = useState(10);
  const feed = useMemo(() => all.map(({ place }) => place).filter((place) => {
    switch (intent) {
      case 'hidden': return Boolean(place.lesserKnown);
      case 'museums': return isMuseum(place);
      case 'views': return place.category === 'Manzara';
      case 'history': return place.category === 'Tarih' || place.category === 'Mimari miras';
      case 'nature': return place.category === 'Doğa' || place.category === 'Yürüyüş';
      case 'saved': return savedPlaceIds.includes(place.id);
      default: return true;
    }
  }), [all, intent, savedPlaceIds]);

  /* ── Ayrıntı, arama ── */
  const [selected, setSelected] = useState<Place | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchable = useMemo(() => all.map(({ place }) => place), [all]);

  function openPlace(place: Place) { haptics.light(); setSelected(place); }
  function showOnMap(place: Place) { setSelected(null); navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() }); }
  // Yol tarifi uygulamanın kendi haritasında açılır (Google/Apple Haritalar'a gitmez).
  function directionsTo(place: Place) {
    const point = getPlaceCoordinates(place);
    if (!point) return;
    haptics.light();
    setSelected(null);
    navigation.navigate('Harita', { directionsTo: { name: place.name, latitude: point.latitude, longitude: point.longitude } });
  }
  function chooseRegion(name: string, point: GeoPoint, subtitle?: string) {
    setNearMeMode(false);
    wantsNearMe.current = false;
    setProbing(false);
    addRecentSearch({ name, subtitle, point });
    setRegion(name, point);
    setIntent('forYou');
    setPageSize(10);
  }

  const firstName = profileName.trim().split(/\s+/)[0] || 'Gezgin';
  const tip = !sky ? (nearMe ? 'Bulunduğun yere en yakın saklı köşeler ve müzeler.' : 'Seçtiğin bölgenin saklı köşeleri.')
    : indoorDay ? 'Hava kapalı: bugün müzeler ve kapalı mekânlar öne çıktı.'
      : brightDay ? 'Hava açık: manzaralar, şelaleler ve yürüyüşler için güzel bir gün.'
        : sky.kind === 'foggy' ? 'Sisli bir gün: tarihî yerler ve müzeler için ideal.'
          : !sky.isDay ? 'Akşam oldu: yakındaki tarihî yerler ve seyir noktaları.' : 'Bugün yakınında neler var, bak.';
  const cardWidth = Math.min(300, width * 0.74);

  const hero = <ImageBackground source={homeEntryArtwork} resizeMode="cover" style={[styles.hero, { paddingTop: top + spacing.xs }]} accessibilityIgnoresInvertColors>
    <LinearGradient pointerEvents="none" colors={['#0B1A3A80', '#0B1A3A10', '#0B1A3A40', '#0B1A3AF2']} locations={[0, 0.3, 0.6, 1]} style={StyleSheet.absoluteFill} />
    <WeatherScene kind={sky?.kind} isDay={sky?.isDay} active={focused && !searchOpen && !selected && !weatherOpen} />
    <View style={styles.heroTop}>
      <Image source={brandSymbol} style={styles.heroBrand} accessibilityLabel="Veyora" />
      <Pressable accessibilityRole="button" accessibilityLabel={'Konum: ' + locationLabel + '. Değiştir'} onPress={() => setSearchOpen(true)} style={styles.locationPill}>
        <Glass dark clear pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Ionicons name={nearMe ? 'navigate' : 'location'} size={14} color={colors.onDark} />
        <Text style={styles.locationText} numberOfLines={1}>{nearMe ? 'Yakınında · ' : ''}{locationLabel}</Text>
        {probing && locationStatus === 'locating' ? <ActivityIndicator size="small" color={colors.onDark} /> : <Ionicons name="chevron-down" size={14} color={colors.onDark} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Profil" onPress={() => navigation.navigate('Profil')} style={styles.avatar}>
        {profilePhotoUri ? <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{profileInitials(profileName)}</Text>}
      </Pressable>
    </View>
    <Rise style={styles.heroBody}>
      <Text style={styles.hello}>{greeting()}, {firstName}</Text>
      <Text accessibilityRole="header" style={styles.heroTitle}>Bugün nereyi{'\n'}keşfediyoruz?</Text>
      {sky ? <Pressable accessibilityRole="button" accessibilityLabel={'Hava ' + sky.temperature + ' derece, ' + sky.label + '. Haftalık tahmin'} onPress={() => setWeatherOpen(true)} style={styles.weatherRow}>
        <Ionicons name={weatherIcon(report)} size={20} color={colors.onDark} />
        <Text style={styles.temp}>{sky.temperature}°</Text>
        <Text style={styles.weatherLabel} numberOfLines={1}>{sky.label}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.onDarkMuted} />
      </Pressable> : null}
      <Text style={styles.tip}>{tip}</Text>
      <Pressable accessibilityRole="search" accessibilityLabel="Yer, şehir veya müze ara" onPress={() => setSearchOpen(true)} style={styles.search}>
        <Glass dark pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Ionicons name="search" size={19} color={colors.onDark} />
        <Text style={styles.searchText}>Yer, şehir veya müze ara</Text>
        {!nearMe ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma göre öner" hitSlop={8} onPress={locateMe} style={styles.locate}>
          <Ionicons name="locate" size={17} color={colors.onDark} />
        </Pressable> : null}
      </Pressable>
    </Rise>
  </ImageBackground>;

  return <>
    {probing && focused ? <LocationProbe onFix={() => setProbing(false)} /> : null}
    <Screen hero={hero} title="Keşfet" ambient={ambientForWeather(sky?.kind, sky?.isDay)}
      refreshControl={<RefreshControl refreshing={pulled && status === 'loading'} tintColor={colors.onDark}
        onRefresh={() => { setPulled(true); forceWeather.current = true; setWeatherRetry((value) => value + 1); setRetry((value) => value + 1); }} />}>
      {focused ? <StatusBar style="light" /> : null}

      {/* Hızlı eylemler */}
      <View style={styles.quick}>
        <QuickAction icon="navigate" label="Rota" tone={colors.greenDark} onPress={() => { requestRoutePlan(); navigation.navigate('Harita'); }} />
        <QuickAction icon="map" label="Harita" tone={colors.green} onPress={() => navigation.navigate('Harita')} />
        <QuickAction icon="airplane" label="Geziler" tone={colors.coral} onPress={() => navigation.navigate('Geziler')} />
      </View>

      {probing && locationStatus === 'unavailable' ? <StatusCard icon="location-outline" title="Konumuna ulaşılamadı"
        detail="Ayarlar’dan Veyora için konum iznini açabilir ya da aramadan bir şehir seçebilirsin."
        action={<ActionButton title="Ayarları aç" icon="settings-outline" secondary onPress={() => { setProbing(false); void Linking.openSettings(); }} />} /> : null}

      {/* Bugünün keşfi */}
      {pick ? <>
        <SectionHead eyebrow={nearMe ? 'BUGÜNÜN KEŞFİ · YAKININDA' : 'BUGÜNÜN KEŞFİ'} title={indoorDay ? 'Yağmura inat' : brightDay ? 'Işık tam yerinde' : 'Sana özel'} />
        <Rise><PlaceCard place={pick} width={width - 40} height={340} distance={distanceOf(pick)} saved={savedPlaceIds.includes(pick.id)} visited={visitedPlaceIds.includes(pick.id)}
          onPress={() => openPlace(pick)} onSave={() => toggleSaved(pick.id)} feature /></Rise>
      </> : status === 'loading' && !broad ? <SkeletonHero width={width - 40} /> : null}

      {/* Niyet çipleri */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.intents} style={styles.bleed}>
        {intents.map((item) => {
          const active = intent === item.id;
          return <SpringPressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: active }} scaleTo={0.94}
            onPress={() => { haptics.selection(); setIntent(item.id); setPageSize(10); }} style={[styles.intent, active && styles.intentActive]}>
            {active ? null : <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />}
            <Ionicons name={item.icon} size={15} color={active ? colors.onDark : colors.green} />
            <Text style={[styles.intentText, active && styles.intentTextActive]}>{item.label}</Text>
          </SpringPressable>;
        })}
      </ScrollView>

      {/* Raflar (yalnızca "Senin için") */}
      {intent === 'forYou' ? <>
        <Shelf title="Saklı köşeler" eyebrow="AZ BİLİNEN" places={shelves.hidden} width={cardWidth} distanceOf={distanceOf} savedIds={savedPlaceIds} visitedIds={visitedPlaceIds}
          onOpen={openPlace} onSave={(place) => toggleSaved(place.id)} onMore={() => setIntent('hidden')} />
        <Shelf title={indoorDay ? 'Bugün için müzeler' : 'Müzeler ve tarih'} eyebrow="KÜLTÜR" places={shelves.museums} width={cardWidth * 0.82} distanceOf={distanceOf} savedIds={savedPlaceIds} visitedIds={visitedPlaceIds}
          onOpen={openPlace} onSave={(place) => toggleSaved(place.id)} onMore={() => setIntent('museums')} />
        <Shelf title="Manzara ve doğa" eyebrow={brightDay ? 'HAVA TAM ZAMANI' : 'AÇIK HAVA'} places={shelves.outdoors} width={cardWidth * 0.82} distanceOf={distanceOf} savedIds={savedPlaceIds} visitedIds={visitedPlaceIds}
          onOpen={openPlace} onSave={(place) => toggleSaved(place.id)} onMore={() => setIntent('views')} />
      </> : null}

      {/* Yakınındaki her şey */}
      <SectionHead eyebrow={nearMe ? 'KONUMUNA GÖRE · 40 KM' : 'BU BÖLGEDE'} title={intent === 'forYou' ? 'Yakınındaki her şey' : intents.find((item) => item.id === intent)!.label}
        trailing={status === 'loading' && !broad ? <ActivityIndicator size="small" color={colors.green} /> : <Text style={styles.count}>{feed.length}</Text>} />
      {feed.length ? <View style={styles.listCard}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
        {feed.slice(0, pageSize).map((place, index) => <Rise key={place.id} delay={Math.min(index % 10, 9) * 35}>
          <DiscoveryRow place={place} saved={savedPlaceIds.includes(place.id)} visited={visitedPlaceIds.includes(place.id)}
            last={index === Math.min(pageSize, feed.length) - 1} distance={broad ? undefined : formatDistance(distanceOf(place) ?? 0)}
            onOpen={() => openPlace(place)} onSave={() => toggleSaved(place.id)} />
        </Rise>)}
      </View> : status === 'loading' && !broad ? <SkeletonList /> : <View style={styles.empty}>
        <AnimatedIcon name="search" size={64} mode="loop" />
        <Text style={ui.itemTitle}>{intent === 'saved' ? 'Bu bölgede kaydettiğin yer yok' : 'Burada henüz bir şey bulamadık'}</Text>
        <Text style={[ui.muted, styles.center]}>{status === 'error' ? 'Bağlantı koptu; aşağı çekerek yenile.' : 'Başka bir kategori seç ya da haritada çevreye bak.'}</Text>
      </View>}
      {feed.length > pageSize ? <Pressable accessibilityRole="button" onPress={() => setPageSize(pageSize + 10)} style={styles.more}>
        <Text style={styles.moreText}>Daha fazla göster</Text><Ionicons name="chevron-down" size={16} color={colors.green} />
      </Pressable> : null}
      <Text style={styles.credit}>Veri: OpenStreetMap · Wikidata · Wikipedia · Open-Meteo</Text>
    </Screen>

    <Sheet title={selected?.name ?? ''} visible={Boolean(selected)} onClose={() => setSelected(null)}>
      {selected ? <PlaceDetail place={selected} distance={distanceOf(selected)} onDirections={() => directionsTo(selected)} saved={savedPlaceIds.includes(selected.id)} visited={visitedPlaceIds.includes(selected.id)}
        planned={plannedPlaceIds.includes(selected.id)}
        nearby={all.filter(({ place, distance }) => place.id !== selected.id && distance < 30_000).slice(0, 6).map(({ place }) => place)}
        onSave={() => toggleSaved(selected.id)} onVisited={() => {
          if (visitedPlaceIds.includes(selected.id)) haptics.light(); else celebrateVisit(selected);
          toggleVisited(selected.id);
        }}
        onPlan={() => togglePlanned(selected.id)} onMap={() => showOnMap(selected)} onOpenNearby={setSelected} /> : null}
    </Sheet>

    <SearchSheet title="Nereyi keşfedelim?" visible={searchOpen} region={region} places={searchable} placeholder="Yer, şehir, müze veya adres"
      savedIds={savedPlaceIds} onSave={(place) => toggleSaved(place.id)} onClose={() => setSearchOpen(false)}
      onPlace={(place) => { setSearchOpen(false); setSelected(place); }}
      onLocation={(result) => { setSearchOpen(false); chooseRegion(result.name, result.point, result.subtitle); }}
      leadingAction={<SearchResultRow title="Konumumu kullan" detail="Bulunduğun yerin çevresi" icon="navigate-outline" onPress={() => { setSearchOpen(false); locateMe(); }} />} />

    <WeatherForecastSheet location={locationLabel} report={report} loading={Boolean(weather?.loading)} stale={Boolean(weather?.stale)}
      visible={weatherOpen} onClose={() => setWeatherOpen(false)} onRetry={() => { forceWeather.current = true; setWeatherRetry((value) => value + 1); }} />
  </>;
}

/* ───────────── Parçalar ───────────── */

function QuickAction({ icon, label, tone, onPress }: { icon: IconName; label: string; tone: string; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={label} scaleTo={0.95} onPress={() => { haptics.light(); onPress(); }} style={styles.quickItem}>
    <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
    <View style={[styles.quickIcon, { backgroundColor: tone }]}><Ionicons name={icon} size={18} color={colors.onDark} /></View>
    <Text style={styles.quickLabel} numberOfLines={1}>{label}</Text>
  </SpringPressable>;
}

function SectionHead({ eyebrow, title, trailing, onMore }: { eyebrow: string; title: string; trailing?: ReactNode; onMore?: () => void }) {
  return <View style={styles.sectionHead}>
    <View style={ui.flex}><Text style={styles.eyebrow}>{eyebrow}</Text><Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text></View>
    {trailing}
    {onMore ? <Pressable accessibilityRole="button" accessibilityLabel={title + ', tümü'} hitSlop={10} onPress={onMore} style={styles.seeAll}>
      <Text style={styles.seeAllText}>Tümü</Text><Ionicons name="chevron-forward" size={14} color={colors.green} />
    </Pressable> : null}
  </View>;
}

function Shelf({ title, eyebrow, places, width, distanceOf, savedIds, visitedIds, onOpen, onSave, onMore }: {
  title: string; eyebrow: string; places: Place[]; width: number; distanceOf: (place: Place) => number | undefined; savedIds: string[]; visitedIds: string[];
  onOpen: (place: Place) => void; onSave: (place: Place) => void; onMore: () => void;
}) {
  if (places.length < 2) return null;
  return <>
    <SectionHead eyebrow={eyebrow} title={title} onMore={onMore} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shelf}
      snapToInterval={width + spacing.sm} decelerationRate="fast">
      {places.map((place, index) => <Rise key={place.id} delay={Math.min(index, 4) * 60}>
        <PlaceCard place={place} width={width} height={width * 1.12} distance={distanceOf(place)} saved={savedIds.includes(place.id)} visited={visitedIds.includes(place.id)}
          onPress={() => onOpen(place)} onSave={() => onSave(place)} />
      </Rise>)}
    </ScrollView>
  </>;
}

/** Fotoğraflı, katmanlı keşif kartı. Fotoğraf yoksa kobalt-balkabağı geçişli zemin ve ikon. */
function PlaceCard({ place, width, height, distance, saved, visited, onPress, onSave, feature }: {
  place: Place; width: number; height: number; distance?: number; saved: boolean; visited: boolean; onPress: () => void; onSave: () => void; feature?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { source: image, credit } = usePlacePhoto(place);
  const art = cardArt(place);
  const photo = Boolean(image && !failed);
  // Fotoğraf yokken (az bilinen yerlerin çoğu) ya da henüz yüklenmemişken kart kategori renginde, büyük çizgi film
  // ikonuyla görünür. Eskiden koyu lacivert zemin + koyu katman + soluk ikon yüzünden kart kapkara çıkıyordu.
  return <SpringPressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + (place.typeLabel ?? place.category) + (distance !== undefined ? ', ' + formatDistance(distance) : '')}
    scaleTo={0.97} onPress={onPress} style={[styles.card, { width, height, backgroundColor: art.colors[1] }]}>
    <LinearGradient colors={art.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.cardFallback]}>
      <View style={[styles.cardArtHalo, { width: width * 0.62, height: width * 0.62, borderRadius: width * 0.31 }]} />
      <CartoonIcon name={cartoonPlaceIcon(place)} size={Math.round(width * (feature ? 0.42 : 0.5))} />
    </LinearGradient>
    {photo ? <Image source={image!} style={[StyleSheet.absoluteFill, !loaded && styles.hiddenPhoto]} resizeMode="cover"
      onLoad={() => setLoaded(true)} onError={() => setFailed(true)} /> : null}
    <LinearGradient pointerEvents="none" colors={photo && loaded ? ['#0B1A3A55', '#0B1A3A00', '#0B1A3A00', '#0B1A3AE8'] : ['#0B1A3A00', '#0B1A3A00', '#0B1A3A1A', '#0B1A3AB3']}
      locations={[0, 0.25, 0.5, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.cardTop}>
      <View style={ui.flex}><PlaceBadges place={place} max={feature ? 3 : 2} onDark /></View>
      <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Kayıtlardan çıkar' : 'Kaydet'} hitSlop={8} onPress={() => { haptics.light(); onSave(); }} style={styles.saveButton}>
        <Glass dark clear pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={17} color={saved ? colors.coral : colors.onDark} />
      </Pressable>
    </View>
    <View style={styles.cardBottom}>
      <Text style={[styles.cardTitle, feature && styles.cardTitleFeature]} numberOfLines={2}>{place.name}</Text>
      <View style={styles.cardMeta}>
        <Text style={styles.cardMetaText} numberOfLines={1}>{[place.typeLabel ?? place.category, place.district].filter(Boolean).join(' · ')}</Text>
        {distance !== undefined && Number.isFinite(distance) ? <View style={styles.distance}><Ionicons name="walk-outline" size={12} color={colors.onDark} /><Text style={styles.distanceText}>{formatDistance(distance)}</Text></View> : null}
        {visited ? <View style={[styles.distance, styles.visited]}><Ionicons name="checkmark" size={12} color={colors.onDark} /></View> : null}
      </View>
      {feature && place.description ? <Text style={styles.cardDesc} numberOfLines={2}>{place.description}</Text> : null}
      {credit && photo && loaded ? <PhotoCredit photo={credit} onDark /> : null}
    </View>
  </SpringPressable>;
}

/** Fotoğrafsız kartın zemini: kategoriye göre açık, sıcak renk geçişi. */
function cardArt(place: Place): { colors: [string, string, string] } {
  switch (place.category) {
    case 'Tarih': case 'Mimari miras': return { colors: ['#FBE7C6', '#F2BE7C', '#D9863F'] };
    case 'Doğa': case 'Yürüyüş': return { colors: ['#D7F0DF', '#8FCFAA', '#3F9670'] };
    case 'Manzara': return { colors: ['#FFE3CC', '#FFB27A', '#EE7623'] };
    case 'Konaklama': return { colors: ['#E6E0FA', '#B5A6EC', '#6F5BC4'] };
    default: return { colors: ['#DCE7FB', '#9DB8EE', '#1F4FB8'] };
  }
}

function PlaceDetail({ place, distance, saved, visited, planned, nearby, onSave, onVisited, onPlan, onMap, onDirections, onOpenNearby }: {
  place: Place; distance?: number; saved: boolean; visited: boolean; planned: boolean; nearby: Place[];
  onSave: () => void; onVisited: () => void; onPlan: () => void; onMap: () => void; onDirections: () => void; onOpenNearby: (place: Place) => void;
}) {
  const summary = usePlaceSummary(place);
  const { source: image, credit } = usePlacePhoto(place);
  const [failed, setFailed] = useState<string>();
  const point = getPlaceCoordinates(place);
  return <View style={styles.detail}>
    {image && failed !== place.id ? <Image source={image} style={styles.detailImage} resizeMode="cover" onError={() => setFailed(place.id)} /> : null}
    {credit && failed !== place.id ? <PhotoCredit photo={credit} /> : null}
    <View style={styles.detailMeta}>
      <PlaceBadges place={place} max={4} />
      <Text style={ui.muted}>{[place.typeLabel ?? place.category, place.district, distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : ''].filter(Boolean).join(' · ')}</Text>
    </View>
    <View style={styles.detailActions}>
      <DetailAction icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıtlı' : 'Kaydet'} active={saved} onPress={onSave} />
      <DetailAction icon={visited ? 'checkmark-circle' : 'flag-outline'} label={visited ? 'Gittim' : 'Gittim mi?'} active={visited} onPress={onVisited} />
      <DetailAction icon={planned ? 'git-commit' : 'git-branch-outline'} label={planned ? 'Rotada' : 'Rotaya ekle'} active={planned} onPress={onPlan} />
      <DetailAction icon="map-outline" label="Haritada" onPress={onMap} />
    </View>
    {point ? <ActionButton title="Yol tarifi al" icon="navigate" onPress={onDirections} /> : null}
    <PlaceInsights place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onOpenNearby} />
  </View>;
}

function DetailAction({ icon, label, active, onPress }: { icon: IconName; label: string; active?: boolean; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }} scaleTo={0.93}
    onPress={() => { haptics.selection(); onPress(); }} style={styles.detailAction}>
    <View style={[styles.detailActionIcon, active && styles.detailActionActive]}>
      {active ? null : <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />}
      <Ionicons name={icon} size={20} color={active ? colors.onDark : colors.green} />
    </View>
    <Text style={styles.detailActionText} numberOfLines={1}>{label}</Text>
  </SpringPressable>;
}

function SkeletonHero({ width }: { width: number }) {
  return <View style={[styles.skeleton, { width, height: 340 }]} accessible accessibilityLabel="Öneriler hazırlanıyor" />;
}

function SkeletonList() {
  return <View style={styles.listCard} accessible accessibilityLabel="Yakındaki yerler yükleniyor">
    {[0, 1, 2, 3].map((index) => <View key={index} style={styles.skeletonRow}>
      <View style={styles.skeletonThumb} />
      <View style={ui.flex}><View style={[styles.skeletonLine, { width: `${72 - index * 8}%` }]} /><View style={[styles.skeletonLine, styles.skeletonShort]} /></View>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  hero: { minHeight: 520, paddingHorizontal: spacing.lg - 4, paddingBottom: spacing.lg, justifyContent: 'space-between', backgroundColor: colors.greenDark },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroBrand: { width: 39, height: 39, borderRadius: radius.sm, borderColor: '#FFFFFF70', borderWidth: StyleSheet.hairlineWidth },
  locationPill: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, overflow: 'hidden', marginRight: 'auto' },
  locationText: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: colors.onDark },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.coral, borderWidth: 2, borderColor: '#FFFFFFCC' },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { fontSize: 15, fontWeight: '800', color: colors.onDark },
  heroBody: { gap: spacing.xs },
  hello: { fontSize: 15, fontWeight: '600', color: colors.onDarkMuted },
  heroTitle: { ...type.hero, fontSize: 38, lineHeight: 42, color: colors.onDark, letterSpacing: -1.2 },
  weatherRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  temp: { fontSize: 22, fontWeight: '800', color: colors.onDark, fontVariant: ['tabular-nums'] },
  weatherLabel: { fontSize: 15, fontWeight: '600', color: colors.onDark },
  tip: { fontSize: 15, lineHeight: 21, color: colors.onDarkMuted, maxWidth: 520 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 54, paddingHorizontal: spacing.md, borderRadius: radius.pill, overflow: 'hidden', marginTop: spacing.xs },
  searchText: { flex: 1, fontSize: 16, fontWeight: '500', color: colors.onDark },
  locate: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26' },
  quick: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md },
  quickItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 56, paddingHorizontal: spacing.sm, borderRadius: radius.lg, overflow: 'hidden' },
  quickIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.ink },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
  eyebrow: { ...type.eyebrow, color: colors.coral },
  sectionTitle: { ...type.title, fontSize: 23, color: colors.ink },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingBottom: 3 },
  seeAllText: { fontSize: 14, fontWeight: '700', color: colors.green },
  count: { fontSize: 14, fontWeight: '700', color: colors.muted, paddingBottom: 3 },
  bleed: { marginHorizontal: -(spacing.lg - 4), flexGrow: 0 },
  intents: { gap: 8, paddingHorizontal: spacing.lg - 4, paddingVertical: spacing.sm, marginTop: spacing.sm },
  intent: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, overflow: 'hidden' },
  intentActive: { backgroundColor: colors.greenDark },
  intentText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  intentTextActive: { color: colors.onDark },
  shelf: { gap: spacing.sm, paddingHorizontal: spacing.lg - 4, paddingBottom: 4 },
  card: { borderRadius: radius.xl, overflow: 'hidden', justifyContent: 'space-between', backgroundColor: colors.greenDark, ...cardShadow },
  cardFallback: { alignItems: 'center', justifyContent: 'center', paddingBottom: '18%' },
  cardArtHalo: { position: 'absolute', top: '16%', backgroundColor: '#FFFFFF59' },
  hiddenPhoto: { opacity: 0 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, padding: spacing.sm },
  saveButton: { width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cardBottom: { padding: spacing.md, gap: 4 },
  cardTitle: { fontSize: 20, lineHeight: 24, fontWeight: '800', color: colors.onDark, letterSpacing: -0.4 },
  cardTitleFeature: { fontSize: 28, lineHeight: 32, letterSpacing: -0.8 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardMetaText: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.onDarkMuted },
  distance: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: '#FFFFFF2E' },
  distanceText: { fontSize: 12, fontWeight: '700', color: colors.onDark },
  visited: { backgroundColor: colors.coral },
  cardDesc: { fontSize: 14, lineHeight: 19, color: colors.onDarkMuted, marginTop: 2 },
  listCard: { borderRadius: radius.lg, overflow: 'hidden', paddingVertical: spacing.xxs },
  empty: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl },
  center: { textAlign: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 48 },
  moreText: { fontSize: 15, fontWeight: '700', color: colors.green },
  credit: { marginTop: spacing.lg, fontSize: 12, color: colors.muted, textAlign: 'center' },
  detail: { gap: spacing.sm },
  detailImage: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.lg },
  detailMeta: { gap: 6 },
  detailActions: { flexDirection: 'row', justifyContent: 'space-between' },
  detailAction: { alignItems: 'center', gap: 6, width: 76 },
  detailActionIcon: { width: 52, height: 52, borderRadius: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  detailActionActive: { backgroundColor: colors.green },
  detailActionText: { fontSize: 12, fontWeight: '600', color: colors.ink },
  skeleton: { borderRadius: radius.xl, backgroundColor: colors.paperDeep },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  skeletonThumb: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.paperDeep },
  skeletonLine: { height: 12, borderRadius: 6, backgroundColor: colors.paperDeep, marginBottom: 8 },
  skeletonShort: { width: '40%' },
});
