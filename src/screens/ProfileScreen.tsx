import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useRoute, useScrollToTop } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { CityBadge } from '../components/CityBadge';
import { CityBadgeCollection } from '../components/CityBadgeCollection';
import { EmptyState, Group, Heading, PlaceCard, PlaceImage, PlaceRow, Row } from '../components/ProfileUI';
import { SpringPressable } from '../components/motion';
import { PassportBanner } from '../components/PassportAppearance';
import { PassportDesigner } from '../components/PassportDesigner';
import { ProfileShareSheet } from '../components/ProfileShareSheet';
import { PremiumPanel } from '../components/PremiumPanel';
import { usePremium } from '../context/PremiumContext';
import { TravelButton as Button, TravelIconButton as IconButton, TravelMaterial, TravelPanel, TravelScreen, travel } from '../components/TravelUI';
import { Sheet } from '../components/Sheet';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { useTimelineImport } from '../context/useTimelineImport';
import { collectCityBadges } from '../data/cityBadges';
import { getPlaceCoordinates, getPlacesForRegion, places } from '../data/places';
import { normalizeSearch } from '../data/searchCatalog';
import { placePhotos } from '../data/placePhotos';
import { distanceMeters } from '../services/mapGeometry';
import type { FeedPost, Place } from '../data/places';
import { profileInterestOptions } from '../data/profileInterests';
import type { ProfileInterest } from '../data/profileInterests';
import { provinces } from '../data/provinces';
import { routeExamples } from '../data/routes';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { haptics } from '../services/haptics';
import { storePhoto } from '../services/localPhotos';
import { provincesFromPoints } from '../services/timelineImport';
import { SettingsSheet } from './SettingsSheet';

const profileArt = require('../../assets/experience/veroya-profile-hero.webp');
const defaultAccent = '#146957';
const MEMORY_PAGE = 18;
const accents = [
  { color: defaultAccent, name: 'Orman' },
  { color: '#365C8A', name: 'Deniz' },
  { color: '#A64436', name: 'Mercan' },
  { color: '#6A4E91', name: 'Lavanta' },
  { color: '#89571C', name: 'Toprak' },
];

const archiveSections = [
  { id: 'places', title: 'Kaydedilen yerler', icon: 'bookmark-outline' },
  { id: 'routes', title: 'Kaydedilen rotalar', icon: 'navigate-outline' },
  { id: 'visited', title: 'Gittiğim yerler', icon: 'footsteps-outline' },
  { id: 'notes', title: 'Keşif notlarım', icon: 'journal-outline' },
] as const;

type ArchiveSection = typeof archiveSections[number]['id'];
type Panel = ArchiveSection | 'passport' | 'design' | 'badges' | 'edit' | 'settings' | 'share' | 'add' | 'premium' | 'showcase' | 'memories' | 'memory' | 'routeNotes';
type Memory = { kind: 'place'; place: Place } | { kind: 'note'; post: FeedPost };
type Stamp = { id: string; title: string; detail: string; icon: IconName; earned: boolean };

type ProfileSection = 'showcase' | 'passport' | 'archive';
const sections: Array<{ id: ProfileSection; label: string }> = [
  { id: 'showcase', label: 'Vitrin' },
  { id: 'passport', label: 'Pasaport' },
  { id: 'archive', label: 'Arşiv' },
];

export function travelerLevel(visited: number) {
  if (visited >= 50) return { title: 'Usta kâşif', next: undefined };
  if (visited >= 20) return { title: 'Kâşif', next: 50 };
  if (visited >= 8) return { title: 'Gezgin', next: 20 };
  if (visited >= 1) return { title: 'Yolcu', next: 8 };
  return { title: 'Yeni gezgin', next: 1 };
}

export function ProfileScreen() {
  const { active: premiumActive } = usePremium();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList, 'Profil'>>();
  const route = useRoute<RouteProp<RootTabParamList, 'Profil'>>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const profileDetails = useRef<ComponentRef<typeof View>>(null);
  useScrollToTop(scroll);
  const focused = useIsFocused();
  const {
    region, regionPoint, userPlaces, catalogPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, trips, likedPostIds, savedRouteIds, toggleSavedRoute,
    savedUserRoutes, removeSavedRoute, addSavedRoute, addDiscovery, removeDiscovery, userPosts, removeFeedPost,
    profileName, profileBio, profilePhotoUri, profileAccent, profileInterests, profileShowcaseIds, toggleProfileShowcase,
    updateProfile, passportStyle, updatePassportStyle, coordsVersion,
    requestRoutePlan, requestSavedRoutePlan, travelPoints,
  } = useDiscovery();
  const { showUndo } = useUndo();
  const timeline = useTimelineImport();
  const [panel, setPanel] = useState<Panel>();
  const [section, setSection] = useState<ProfileSection>('showcase');
  const [memoryPost, setMemoryPost] = useState<FeedPost>();
  const [memoryFromList, setMemoryFromList] = useState(false);
  const [memoryLimit, setMemoryLimit] = useState(MEMORY_PAGE);
  const sheetAction = useRef<(() => void) | null>(null);
  const revealArchive = useCallback((animated = true) => {
    setSection('archive');
    const scroller = scroll.current;
    const content = scroller?.getInnerViewRef();
    if (scroller && content) {
      profileDetails.current?.measureLayout(content, (_, y) => scroller.scrollTo({ y: Math.max(0, y - 8), animated }), () => undefined);
    }
  }, []);
  useEffect(() => {
    if (!focused || !route.params?.openArchive) return;
    const frame = requestAnimationFrame(() => {
      revealArchive(false);
      navigation.setParams({ openArchive: undefined });
    });
    return () => cancelAnimationFrame(frame);
  }, [focused, navigation, revealArchive, route.params?.openArchive]);
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [accent, setAccent] = useState(profileAccent);
  const [photo, setPhoto] = useState<string | null | undefined>();
  const [interests, setInterests] = useState<ProfileInterest[]>([]);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [editError, setEditError] = useState('');
  const [showcaseSearch, setShowcaseSearch] = useState('');
  // PERFORMANS (1 Aralık 2026, telefonda ölçülerek): açılış 92 ms idi. Her çizimde vitrin adayları (Türkçe arama
  // normalleştirmesiyle), 81 il süzgeci, rozet ve sayılar baştan hesaplanıyordu; hepsi memo. Vitrin adayları yalnız
  // vitrin sayfası açıkken hesaplanır. Kapak bileşenine giden istatistikler ve geri çağrılar sabit.
  const all = useMemo(() => new Map([...places, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])), [catalogPlaces, userPlaces]);
  const savedIds = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const visitedSet = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);
  const saved = useMemo(() => savedPlaceIds.flatMap((id) => { const place = all.get(id); return place ? [place] : []; }), [all, savedPlaceIds]);
  const olderRoutes = useMemo(() => routeExamples.filter((item) => savedRouteIds.includes(item.id)), [savedRouteIds]);
  const visited = useMemo(() => visitedPlaceIds.flatMap((id) => {
    const place = all.get(id);
    return place ? [place] : [];
  }), [all, visitedPlaceIds]);
  const suggestions = useMemo(() => {
    const seen = new Set(visitedPlaceIds);
    const local = getPlacesForRegion(region, catalogPlaces, regionPoint);
    const sorted = [...new Map(local.map((place) => [place.id, place])).values()].flatMap((place) => {
      const point = getPlaceCoordinates(place);
      return !point || seen.has(place.id) || place.id.startsWith('g-') ? [] : [{ place, distance: distanceMeters(regionPoint, point) }];
    }).sort((a, b) => a.distance - b.distance).map(({ place }) => place);
    const pictured = sorted.filter((place) => {
      const point = getPlaceCoordinates(place);
      return placePhotos[place.id] && point && distanceMeters(regionPoint, point) <= 35_000;
    });
    const lesserKnown = [...pictured, ...sorted].find((place) => place.lesserKnown || place.kind !== 'Bilinen tarihî yer');
    return [...new Map([...(lesserKnown ? [lesserKnown] : []), ...pictured.slice(0, 2), ...sorted]
      .map((place) => [place.id, place])).values()].slice(0, 5);
  }, [catalogPlaces, coordsVersion, region, regionPoint, visitedPlaceIds]);
  const cityProgress = useMemo(() => collectCityBadges(visited), [visited, coordsVersion]);
  const recentBadges = useMemo(() => Array.from(cityProgress.values(), ({ city }) => city).reverse().slice(0, 3), [cityProgress]);
  const showcase = useMemo(() => profileShowcaseIds.flatMap((id) => { const place = all.get(id); return place ? [place] : []; }), [all, profileShowcaseIds]);
  const showcaseSet = useMemo(() => new Set(profileShowcaseIds), [profileShowcaseIds]);
  const memories = useMemo<Memory[]>(() => {
    const photoPosts = userPosts.filter((post) => Boolean(post.photoUri)).map((post): Memory => ({ kind: 'note', post }));
    const places = [...new Map([...showcase, ...visited.slice().reverse()].map((place) => [place.id, place])).values()];
    return [...photoPosts, ...places.map((place): Memory => ({ kind: 'place', place }))];
  }, [showcase, userPosts, visited]);
  const routeNotes = useMemo(() => trips.filter((trip) => trip.notes.trim() || trip.days.some((day) => day.note.trim())), [trips]);
  const nearby = useMemo(() => suggestions.filter((place) => !showcaseSet.has(place.id)).slice(0, 3), [suggestions, showcaseSet]);
  const showcaseOpen = panel === 'showcase';
  const matchingShowcase = useMemo(() => {
    if (!showcaseOpen) return [];
    const candidates = [...new Map([...showcase, ...saved, ...visited, ...userPlaces, ...suggestions]
      .filter((place) => !place.id.startsWith('g-')).map((place) => [place.id, place])).values()];
    const query = normalizeSearch(showcaseSearch);
    return candidates.filter((place) => !query || normalizeSearch(place.name + ' ' + place.district).includes(query)).slice(0, 36);
  }, [showcaseOpen, showcase, saved, visited, userPlaces, suggestions, showcaseSearch]);
  const timelineProvinces = useMemo(() => new Set(provincesFromPoints(travelPoints)), [travelPoints]);
  const visitedProvinces = useMemo(() => provinces.filter((item) => cityProgress.has('tr-' + item.plate) || timelineProvinces.has(item.name)), [cityProgress, timelineProvinces]);
  const cityCount = useMemo(() => new Set([...cityProgress.keys(), ...visitedProvinces.map((item) => 'tr-' + item.plate)]).size, [cityProgress, visitedProvinces]);
  const routeCount = savedUserRoutes.length + olderRoutes.length;
  const photoNotes = userPosts.filter((post) => !post.placeId);
  const archiveCounts = { places: saved.length, routes: routeCount, visited: visited.length, notes: userPlaces.length + photoNotes.length };
  const packedTrip = trips.some((trip) => trip.packing.length > 0 && trip.packing.every((item) => item.done));
  const plannedDays = trips.reduce((sum, trip) => sum + trip.days.filter((day) => day.placeIds.length).length, 0);
  const stamps: Stamp[] = [
    { id: 'first-save', title: 'İlk iz', detail: 'Bir yer kaydet', icon: 'bookmark', earned: saved.length >= 1 },
    { id: 'explorer', title: 'Kâşif', detail: 'Kendi keşfini ekle', icon: 'sparkles', earned: userPlaces.length >= 1 },
    { id: 'traveler', title: 'Yolcu', detail: '3 yere git', icon: 'footsteps', earned: visited.length >= 3 },
    { id: 'wanderer', title: 'Gezgin', detail: '10 yere git', icon: 'earth', earned: visited.length >= 10 },
    { id: 'planner', title: 'Planlayıcı', detail: 'Bir gezi oluştur', icon: 'airplane', earned: trips.length >= 1 },
    { id: 'itinerary', title: 'Programcı', detail: '3 günü doldur', icon: 'calendar', earned: plannedDays >= 3 },
    { id: 'packed', title: 'Hazırlıklı', detail: 'Bir bavulu tamamla', icon: 'bag-check', earned: packedTrip },
    { id: 'navigator', title: 'Rotacı', detail: '3 rota kaydet', icon: 'navigate', earned: routeCount >= 3 },
    { id: 'social', title: 'Hayran', detail: '5 gönderi beğen', icon: 'heart', earned: likedPostIds.length >= 5 },
  ];
  const earnedCount = stamps.filter((stamp) => stamp.earned).length;
  const archive = archiveSections.find((item) => item.id === panel);
  const passportOpen = panel === 'passport' || panel === 'design';

  const close = useCallback(() => setPanel(undefined), []);
  const openPanel = useCallback((next: Panel) => () => setPanel(next), []);

  function afterDismiss(action: () => void) {
    if (Platform.OS === 'ios') sheetAction.current = action;
    close();
    if (Platform.OS !== 'ios') action();
  }

  function finishDismiss() {
    const action = sheetAction.current;
    sheetAction.current = null;
    action?.();
  }
  const heroStats = useMemo(() => [
    { icon: 'location-outline' as const, label: 'Ziyaret', value: visited.length, onPress: openPanel('visited') },
    { icon: 'business-outline' as const, label: 'Şehir', value: cityCount, onPress: openPanel('badges') },
    { icon: 'git-branch-outline' as const, label: 'Rota', value: routeCount, onPress: openPanel('routes') },
    { icon: 'bookmark-outline' as const, label: 'Kayıt', value: saved.length, onPress: openPanel('places') },
  ], [visited.length, cityCount, routeCount, saved.length, openPanel]);

  function openShowcase() {
    setShowcaseSearch('');
    setPanel('showcase');
  }

  function showEdit() {
    setName(profileName);
    setBio(profileBio);
    setAccent(profileAccent);
    setPhoto(profilePhotoUri);
    setInterests(profileInterests);
    setPhotoChanged(false);
    setEditError('');
    setPanel('edit');
  }
  const showEditLatest = useRef(showEdit);
  showEditLatest.current = showEdit;
  const showEditRef = useCallback(() => showEditLatest.current(), []);
  const openPassport = useMemo(() => openPanel('passport'), [openPanel]);
  const openShare = useMemo(() => openPanel('share'), [openPanel]);
  const openSettings = useMemo(() => openPanel('settings'), [openPanel]);

  async function choosePhoto() {
    if (pickingPhoto) return;
    setPickingPhoto(true);
    setEditError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.75 });
      const uri = !result.canceled ? result.assets[0]?.uri : undefined;
      if (uri) { setPhoto(uri); setPhotoChanged(true); }
    } catch {
      setEditError('Fotoğraf açılamadı. Tekrar deneyebilirsin.');
    } finally {
      setPickingPhoto(false);
    }
  }

  function saveProfile() {
    if (!name.trim()) { setEditError('Profilinde görünecek adı yaz.'); return; }
    try {
      const nextPhoto = photoChanged ? photo ? storePhoto(photo) : null : undefined;
      updateProfile({ name, bio, accent, photoUri: nextPhoto, interests });
      haptics.success();
      close();
    } catch {
      setEditError('Fotoğraf kaydedilemedi. Başka bir fotoğraf seçebilirsin.');
    }
  }

  const openPlace = useCallback((place: Place) => {
    if (!getPlaceCoordinates(place)) {
      Alert.alert('Konum bilgisi bulunamadı', 'Bu yerin haritadaki konumu henüz eklenmemiş.');
      return;
    }
    close();
    navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() });
  }, [close, navigation]);
  function openAllMemories() {
    setMemoryLimit(MEMORY_PAGE);
    setPanel('memories');
  }

  function openMemory(item: Memory, fromList = false) {
    if (item.kind === 'place') { openPlace(item.place); return; }
    setMemoryPost(item.post);
    setMemoryFromList(fromList);
    setPanel('memory');
  }

  function openMap() {
    close();
    navigation.navigate('Harita');
  }

  function confirmDelete(title: string, remove: () => void) {
    Alert.alert('Keşif notu silinsin mi?', title + ' ve ekli fotoğraf bu cihazdan kaldırılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => { haptics.success(); remove(); } },
    ]);
  }


  const memoryWidth = Math.max(119, Math.min(169, (Math.min(screenWidth, 740) - 42) / 2.55));
  const wrapStats = fontScale >= 1.35;
  const detailsVisible = panel === 'memories' || panel === 'memory';
  const memoryPlace = memoryPost?.placeId ? all.get(memoryPost.placeId) : undefined;
  const level = travelerLevel(visited.length);
  const coverage = visitedProvinces.length / provinces.length;

  return (
    <>
      <TravelScreen ref={scroll} title={profileName || 'Profil'} titleAfter={190}
        topColor="#EDE3FB" titleAction={<IconButton icon="settings-outline" label="Ayarlar" onPress={openSettings} />}>
        {focused ? <StatusBar style="dark" /> : null}
        <View style={styles.main}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.screenTitle}>Profil</Text>
            <IconButton icon="share-outline" label="Profili paylaş" size={44} floating onPress={openShare} />
            <IconButton icon="settings-outline" label="Ayarlar" size={44} floating onPress={openSettings} />
          </View>

          <View style={styles.identity}>
            <LinearGradient pointerEvents="none" colors={['#FBF7FFE8', '#E9DFF8', '#DED3FA']}
              start={{ x: 0.04, y: 0 }} end={{ x: 0.95, y: 1 }} style={StyleSheet.absoluteFill} />
            <Image source={profileArt} style={styles.identityArtwork} resizeMode="stretch" accessible={false} />
            <LinearGradient pointerEvents="none" colors={['#F8F4FF', '#F8F4FFD9', '#F8F4FF00']}
              locations={[0, 0.47, 0.76]} start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 0.3 }} style={StyleSheet.absoluteFill} />
            <View style={styles.identityRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Profil fotoğrafını düzenle" onPress={showEditRef}
                style={({ pressed }) => pressed && styles.pressed}>
                <ProfilePortrait name={profileName} uri={profilePhotoUri} accent={profileAccent} />
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.name}>{profileName || 'Gezgin'}</Text>
                <View style={styles.location}>
                  <Ionicons name="location-outline" size={16} color={travel.pine} />
                  <Text style={styles.locationName}>{region}</Text>
                </View>
                <View style={styles.levelBadge} accessible accessibilityLabel={level.title + (level.next ? ', ' + visited.length + '/' + level.next + ' ziyaret' : '')}>
                  <Ionicons name="compass-outline" size={14} color={travel.pine} />
                  <Text style={styles.level}>{level.title}</Text>
                </View>
              </View>
            </View>
            {profileBio ? <Text style={styles.bio} numberOfLines={2}>{profileBio}</Text> : null}
            <Button title="Profili Düzenle" icon="create-outline" onPress={showEditRef} style={styles.profileEdit} />
          </View>

          <TravelPanel style={[styles.stats, wrapStats && styles.statsWrap]}>
            {heroStats.map((stat, index) => <Pressable key={stat.label} accessibilityRole="button"
              accessibilityLabel={stat.value.toLocaleString('tr-TR') + ' ' + stat.label}
              onPress={() => { haptics.selection(); stat.onPress(); }}
              style={({ pressed }) => [styles.statCell, wrapStats && styles.statCellWrap, index > 0 && !wrapStats && styles.statDivider, pressed && styles.pressed]}>
              <Ionicons name={stat.icon} size={22} color={travel.ink} />
              <Text style={styles.statValue}>{stat.value.toLocaleString('tr-TR')}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </Pressable>)}
          </TravelPanel>

          <TravelPanel style={styles.coverage}>
            <Pressable accessibilityRole="button" accessibilityLabel={visitedProvinces.length + ' / ' + provinces.length + ' il, gezgin pasaportunu aç'}
              onPress={openPassport} style={({ pressed }) => [styles.coverageMain, pressed && styles.pressed]}>
              <View style={styles.passportIcon}><Ionicons name="book-outline" size={24} color={travel.pine} /></View>
              <View style={styles.flex}>
                <Text style={styles.coverageTitle}>Gezgin pasaportu</Text>
                <Text style={styles.coverageNote}>{visitedProvinces.length} / {provinces.length} il · {earnedCount} mühür</Text>
                <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: provinces.length, now: visitedProvinces.length }} style={styles.track}>
                  <View style={[styles.fill, { width: coverage * 100 + '%' }]} />
                </View>
              </View>
              <Ionicons name="chevron-forward" size={17} color={travel.muted} />
            </Pressable>
            <View style={styles.interestRow}>
              {profileInterests.length ? profileInterestOptions.filter((item) => profileInterests.includes(item.id)).map((item) =>
                <InterestPill key={item.id} id={item.id} label={item.label} icon={item.icon} onPress={showEditRef} />
              ) : <InterestPill label="İlgi alanı ekle" icon="add-outline" onPress={showEditRef} />}
            </View>
          </TravelPanel>

          <View style={styles.memorySection}>
            <View style={styles.compactHeading}>
              <Text accessibilityRole="header" style={styles.compactTitle}>Anılarım</Text>
              {memories.length ? <Pressable accessibilityRole="button" accessibilityLabel="Tüm anıları gör" onPress={openAllMemories}
                style={({ pressed }) => [styles.memoryLink, pressed && styles.pressed]}>
                <Text style={styles.memoryLinkText}>Tümünü gör</Text>
                <Ionicons name="arrow-forward" size={17} color={travel.pine} />
              </Pressable> : null}
            </View>
            {memories.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.memoryRail} contentContainerStyle={styles.memoryItems}>
              {memories.slice(0, 8).map((item) => <MemoryCard key={memoryKey(item)} item={item} width={memoryWidth}
                saved={item.kind === 'place' && savedIds.has(item.place.id)} onOpen={() => openMemory(item)}
                onSave={item.kind === 'place' ? () => toggleSaved(item.place.id) : undefined} />)}
            </ScrollView> : <EmptyState icon="images-outline" title="Henüz anı yok" body="Bir fotoğraf ekle veya ziyaret ettiğin yerleri işaretle."
              action={<Button secondary title="Anı ekle" icon="add" onPress={openPanel('add')} />} />}
          </View>

          <View style={styles.quickActions}>
            <ProfileQuickAction icon="bookmark-outline" label="Kaydedilenler" onPress={openPanel('places')} wide={wrapStats} />
            <ProfileQuickAction icon="create-outline" label="Rota notlarım" onPress={openPanel('routeNotes')} wide={wrapStats} />
            <ProfileQuickAction icon="compass-outline" label="Haritada keşfet" onPress={openMap} wide={wrapStats} />
            <ProfileQuickAction icon="briefcase-outline" label="Arşiv" onPress={() => revealArchive()} wide={wrapStats} />
          </View>

          <View ref={profileDetails} collapsable={false} style={styles.secondarySections}>
            <ProfileTabs selected={section} onSelect={setSection} />

            {section === 'showcase' ? <>
              <Group>
                <Row icon="heart-outline" title="Vitrini düzenle" subtitle="Favori yerlerini Anılarım bölümüne ekle" onPress={openShowcase} />
                <Row icon="add-outline" title="Yeni keşif notu" onPress={openPanel('add')} last />
              </Group>

              {nearby.length ? <View style={styles.section}>
                <Heading title="Yakın keşifler" action="Harita" onAction={openMap} />
                <Group>
                  {nearby.map((place, index) => <PlaceRow key={place.id} place={place} saved={savedIds.has(place.id)}
                    last={index === nearby.length - 1} onOpen={openPlace} />)}
                </Group>
              </View> : null}
            </> : null}

            {section === 'passport' ? <>
              <SpringPressable accessibilityRole="button" accessibilityLabel="Gezgin pasaportunu aç" scaleTo={0.98} onPress={openPassport} style={styles.passportBanner}>
                <PassportBanner cover={passportStyle.cover} compact />
              </SpringPressable>
              <Group>
                <Row icon="color-palette-outline" title="Kapak ve çerçeve" onPress={() => setPanel('design')} />
                <Row icon="ribbon-outline" title="Şehir rozetleri" value={String(cityProgress.size)} onPress={() => setPanel('badges')} />
                <Row icon="time-outline" title={timeline.busy ? 'Geçmiş aktarılıyor…' : 'Google Haritalar geçmişini aktar'}
                  subtitle={travelPoints.length ? travelPoints.length.toLocaleString('tr-TR') + ' konum noktası aktarıldı' : undefined}
                  onPress={timeline.busy ? undefined : timeline.start} last />
              </Group>
              {recentBadges.length ? <View style={styles.section}>
                <Heading title="Son rozetler" action="Tümü" onAction={() => setPanel('badges')} />
                <View style={styles.badgeShelf}>
                  {recentBadges.map((city) => <Pressable key={city.id} accessibilityRole="button" accessibilityLabel={city.name + ' rozeti'}
                    onPress={() => { haptics.selection(); setPanel('badges'); }} style={({ pressed }) => [styles.badgeCell, pressed && styles.pressed]}>
                    <CityBadge city={city} earned size={45} />
                    <Text style={styles.badgeName} numberOfLines={2}>{city.name}</Text>
                  </Pressable>)}
                </View>
              </View> : null}
            </> : null}

            {section === 'archive' ? <>
              <Group>
                {archiveSections.map((item, index) => <Row key={item.id} icon={item.icon} title={item.title}
                  value={archiveCounts[item.id].toLocaleString('tr-TR')} onPress={() => setPanel(item.id)} last={index === archiveSections.length - 1} />)}
              </Group>
              <Group title="Üyelik">
                <Row icon="sparkles-outline" title="Veroya Plus" subtitle={premiumActive ? 'Üyeliğin etkin' : 'Gezi dosyaları ve GPX aktarımı'}
                  onPress={() => setPanel('premium')} last />
              </Group>
            </> : null}
          </View>
        </View>
      </TravelScreen>

      <Sheet appearance="minimal" title={panel === 'memory' ? memoryPost?.title || 'Gezi anısı' : 'Anılarım'}
        visible={detailsVisible} onClose={close} onDismiss={finishDismiss} swipeToClose onBack={panel === 'memory' && memoryFromList ? openPanel('memories') : undefined}>
        {panel === 'memory' && memoryPost ? <View style={styles.sheet}>
          {memoryPost.photoUri ? <Image source={{ uri: memoryPost.photoUri }} resizeMode="contain" style={styles.memoryPreview}
            accessibilityLabel={memoryPost.title || 'Gezi anısının fotoğrafı'} /> : null}
          {memoryPost.location || memoryPost.text ? <TravelPanel style={styles.sheetCard}>
            {memoryPost.location ? <Text style={styles.coverageTitle}>{memoryPost.location}</Text> : null}
            {memoryPost.text ? <Text style={styles.sheetNote}>{memoryPost.text}</Text> : null}
          </TravelPanel> : null}
          {memoryPlace ? <Button secondary title="Haritada göster" icon="map-outline" onPress={() => afterDismiss(() => openPlace(memoryPlace))} /> : null}
        </View> : null}

        {panel === 'memories' ? <View style={styles.sheet}>
          <View style={styles.memoryGrid}>
            {memories.slice(0, memoryLimit).map((item) => item.kind === 'place' ? <PlaceCard key={memoryKey(item)} place={item.place}
              width={memoryWidth} visited={visitedSet.has(item.place.id)} onOpen={(place) => afterDismiss(() => openPlace(place))} />
              : <MemoryCard key={memoryKey(item)} item={item} width={memoryWidth} onOpen={() => openMemory(item, true)} />)}
          </View>
          {memories.length > memoryLimit ? <Button secondary title="Daha fazla anı göster" icon="chevron-down" onPress={() => setMemoryLimit((limit) => limit + MEMORY_PAGE)} /> : null}
          <Button secondary title="Vitrini düzenle" icon="heart-outline" onPress={() => afterDismiss(openShowcase)} />
        </View> : null}
      </Sheet>

      <Sheet appearance="minimal" title="Rota notlarım" visible={panel === 'routeNotes'} onClose={close} onDismiss={finishDismiss} swipeToClose>
        {panel === 'routeNotes' ? <View style={styles.sheet}>
          {routeNotes.length ? <Group>{routeNotes.map((trip, index) => {
            const note = trip.notes.trim() || trip.days.find((day) => day.note.trim())?.note.trim();
            return <Row key={trip.id} icon="journal-outline" title={trip.title} subtitle={note} last={index === routeNotes.length - 1}
              onPress={() => afterDismiss(() => navigation.navigate('Geziler', { openTripId: trip.id }))} />;
          })}</Group> : <EmptyState icon="journal-outline" title="Henüz rota notun yok" body="Bir gezinin ayrıntılarından gezi veya gün notu ekleyebilirsin."
            action={<Button secondary title="Gezilerime git" icon="briefcase-outline" onPress={() => afterDismiss(() => navigation.navigate('Geziler'))} />} />}
          <Button secondary title="Keşif notlarımı aç" icon="reader-outline" onPress={() => afterDismiss(openPanel('notes'))} />
        </View> : null}
      </Sheet>

      {/* Gezgin pasaportu: kapak, il ilerlemesi, mühürler */}
      <Sheet appearance="minimal" title={panel === 'design' ? 'Pasaportu tasarla' : 'Gezgin pasaportu'} visible={passportOpen} onClose={close} swipeToClose
        onBack={panel === 'design' ? () => setPanel('passport') : undefined}>
        {panel === 'design' ? (
          <PassportDesigner value={passportStyle} name={profileName} uri={profilePhotoUri}
            onSave={(next) => { updatePassportStyle(next); setPanel('passport'); }} />
        ) : (
          <View style={styles.sheet}>
            <View style={styles.passportBanner}><PassportBanner cover={passportStyle.cover} compact /></View>
            <Button secondary title="Kapak ve çerçeveyi değiştir" icon="color-palette-outline" onPress={() => setPanel('design')} />

            <TravelPanel style={styles.sheetCard}>
              <Text style={styles.coverageEyebrow}>Türkiye’de ziyaretlerin</Text>
              <Text style={styles.coverageCount}>{visitedProvinces.length}<Text style={styles.coverageOf}> / 81 il</Text></Text>
              <View style={styles.track}><View style={[styles.fill, { width: coverage * 100 + '%' }]} /></View>
              <Text style={styles.sheetNote}>{visitedProvinces.length ? visitedProvinces.map((item) => item.name).join(' · ')
                : 'Gittiğin yerleri haritada işaretlediğinde iller burada birikir.'}</Text>
            </TravelPanel>
            <Group>
              <Row icon="time" title={timeline.busy ? 'Geçmiş aktarılıyor…' : 'Google Haritalar geçmişini aktar'}
                subtitle={travelPoints.length ? travelPoints.length.toLocaleString('tr-TR') + ' konum noktası aktarıldı' : undefined}
                onPress={timeline.busy ? undefined : timeline.start} last />
            </Group>

            <Group title={'Mühürler · ' + earnedCount + ' / ' + stamps.length}>
              {stamps.map((stamp, index) => <Row key={stamp.id} icon={stamp.earned ? stamp.icon : 'lock-closed'}
                title={stamp.title} subtitle={stamp.detail} last={index === stamps.length - 1}
                trailing={stamp.earned ? <Ionicons name="checkmark-circle" size={20} color={travel.ink} /> : <View />} />)}
            </Group>
          </View>
        )}
      </Sheet>
      <CityBadgeCollection progress={cityProgress} visible={panel === 'badges'} onClose={close} onPlace={openPlace} />

      <Sheet appearance="minimal" title="Vitrini düzenle" visible={panel === 'showcase'} onClose={close} swipeToClose>
        <View style={styles.sheet}>
          <View style={styles.searchField}>
            <TravelMaterial radius={19} />
            <Ionicons name="search" size={17} color={travel.muted} />
            <TextInput accessibilityLabel="Vitrine yer ara" placeholder="Yer ara" placeholderTextColor={travel.muted}
              value={showcaseSearch} onChangeText={setShowcaseSearch} style={styles.searchInput} />
            <Text style={styles.searchCount}>{showcase.length} / 6</Text>
          </View>
          {matchingShowcase.length ? <Group>{matchingShowcase.map((place, index) => {
            const pinned = showcaseSet.has(place.id);
            const limitReached = !pinned && showcase.length >= 6;
            return <Pressable key={place.id} accessibilityRole="checkbox" accessibilityState={{ checked: pinned, disabled: limitReached }}
              accessibilityLabel={place.name} disabled={limitReached} onPress={() => { haptics.selection(); toggleProfileShowcase(place); }}
              style={({ pressed }) => [styles.pickRow, limitReached && styles.dim, pressed && styles.pressed]}>
              <PlaceImage place={place} style={styles.pickThumb} iconSize={30} />
              <View style={[styles.pickBody, index < matchingShowcase.length - 1 && styles.divider]}>
                <View style={styles.flex}>
                  <Text style={styles.pickTitle} numberOfLines={1}>{place.name}</Text>
                  <Text style={styles.pickMeta} numberOfLines={1}>{place.district}</Text>
                </View>
                <Ionicons name={pinned ? 'checkmark-circle' : 'ellipse-outline'} color={pinned ? travel.ink : '#C4C4C7'} size={24} />
              </View>
            </Pressable>;
          })}</Group> : <EmptyState icon="search" title="Uygun yer bulunamadı" body="Yakın keşiflerden veya kaydettiğin yerlerden seçim yapabilirsin." />}
        </View>
      </Sheet>

      {/* Arşiv: kayıtlar, rotalar, gidilenler, notlar */}
      <Sheet appearance="minimal" title={archive?.title ?? 'Arşiv'} visible={Boolean(archive)} onClose={close} swipeToClose>
        <View style={styles.sheet}>
          {panel === 'places' && (saved.length ? <Group>{saved.map((place, index) =>
            <PlaceRow key={place.id} place={place} saved last={index === saved.length - 1} onSave={(item) => toggleSaved(item.id)} onOpen={openPlace} />
          )}</Group> : <EmptyState icon="bookmark-outline" title="Henüz yer kaydetmedin" body="Haritada veya Akış’ta yer işaretine dokun." />)}

          {panel === 'routes' && (routeCount ? <Group>
            {savedUserRoutes.map((route, index) => <Row key={route.id} icon="navigate" title={route.title}
              subtitle={route.mode + ' · ' + route.distance + ' · ' + route.duration} last={index === routeCount - 1}
              onPress={() => { requestSavedRoutePlan(route); openMap(); }}
              trailing={<TrashButton label={route.title + ' rotasını kaldır'}
                onPress={() => { haptics.warning(); removeSavedRoute(route.id); showUndo('“' + route.title + '” silindi', () => addSavedRoute(route)); }} />} />)}
            {olderRoutes.map((route, index) => <Row key={route.id} icon="map" title={route.title} subtitle="Örnek rota"
              last={index === olderRoutes.length - 1} onPress={() => { requestRoutePlan(route.id); openMap(); }}
              trailing={<TrashButton label={route.title + ' rotasını kaldır'} onPress={() => toggleSavedRoute(route.id)} />} />)}
          </Group> : <EmptyState icon="navigate-outline" title="Henüz rota kaydetmedin" body="Haritada bir rota oluşturup kaydedebilirsin."
            action={<Button icon="map" title="Rota planla" onPress={() => { requestRoutePlan(); openMap(); }} />} />)}

          {panel === 'visited' && (visited.length ? <Group>{visited.map((place, index) =>
            <PlaceRow key={place.id} place={place} visited saved={savedIds.has(place.id)} last={index === visited.length - 1}
              onSave={(item) => toggleSaved(item.id)} onOpen={openPlace} />
          )}</Group> : <EmptyState icon="flag-outline" title="Henüz ziyaret işaretlemedin" body="Bir yerin ayrıntısında “Buraya gittim”e dokun." />)}

          {panel === 'notes' && (archiveCounts.notes ? <Group>
            {photoNotes.map((post, index) => {
              const title = post.title || (post.photoUri ? 'Fotoğraf notu' : 'Keşif notu');
              return <View key={post.id} style={styles.noteRow}>
                <View style={styles.noteThumb}>
                  {post.photoUri ? <Image source={{ uri: post.photoUri }} style={styles.noteImage} resizeMode="cover" accessible={false} />
                    : <Ionicons name="reader" color={travel.muted} size={20} />}
                </View>
                <View style={[styles.pickBody, (index < photoNotes.length - 1 || userPlaces.length > 0) && styles.divider]}>
                  <View style={styles.flex}>
                    <Text style={styles.pickTitle} numberOfLines={2}>{title}</Text>
                    {post.text || post.location ? <Text style={styles.pickMeta} numberOfLines={3}>{post.text || post.location}</Text> : null}
                  </View>
                  <TrashButton label={title + ' sil'} onPress={() => confirmDelete(title, () => removeFeedPost(post.id))} />
                </View>
              </View>;
            })}
            {userPlaces.map((place, index) => <View key={place.id} style={styles.notePlace}>
              <View style={styles.flex}>
                <PlaceRow place={place} saved={savedIds.has(place.id)} last={index === userPlaces.length - 1}
                  onSave={(item) => toggleSaved(item.id)} onOpen={openPlace} />
              </View>
              <TrashButton label={place.name + ' notunu sil'} onPress={() => confirmDelete(place.name, () => removeDiscovery(place.id))} />
            </View>)}
          </Group> : <EmptyState icon="journal-outline" title="Henüz keşif notun yok" body="Profil veya Akış’tan yeni bir not ekleyebilirsin."
            action={<Button icon="add" title="Not ekle" onPress={() => setPanel('add')} />} />)}
        </View>
      </Sheet>

      <Sheet appearance="minimal" title="Profili düzenle" visible={panel === 'edit'} onClose={close}>
        <View style={styles.sheet}>
          <View style={styles.editHead}>
            <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'} onPress={choosePhoto}
              style={({ pressed }) => [styles.editPortrait, { backgroundColor: accent }, pressed && styles.pressed]}>
              {photo ? <Image source={{ uri: photo }} style={styles.portraitImage} /> : <Text style={[styles.initials, styles.previewInitials]}>{profileInitials(name || 'Gezgin')}</Text>}
              <View style={styles.editCamera}><Ionicons name="camera" size={15} color={travel.inverse} /></View>
            </Pressable>
            <View style={styles.editActions}>
              <Button secondary icon="image-outline" title={pickingPhoto ? 'Açılıyor…' : photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'} onPress={choosePhoto} />
              {photo ? <Button secondary icon="trash-outline" title="Kaldır" onPress={() => { setPhoto(null); setPhotoChanged(true); }} /> : null}
            </View>
          </View>
          <Group title="Ad">
            <TextInput accessibilityLabel="Ad" value={name} onChangeText={setName} maxLength={48} placeholder="Profilinde görünecek ad"
              placeholderTextColor={travel.muted} style={styles.input} />
          </Group>
          <Group title="Hakkında" footer={bio.length + ' / 160'}>
            <TextInput accessibilityLabel="Hakkında" value={bio} onChangeText={setBio} multiline maxLength={160} placeholder="Nasıl bir gezginsin?"
              placeholderTextColor={travel.muted} style={[styles.input, styles.multiline]} />
          </Group>
          <Group title="İlgi alanları">
            <View style={styles.editInterests}>{profileInterestOptions.map((item) => {
              const active = interests.includes(item.id);
              return <InterestPill key={item.id} id={item.id} label={item.label} icon={item.icon} checked={active}
                onPress={() => { haptics.selection(); setInterests((items) => items.includes(item.id)
                  ? items.filter((value) => value !== item.id) : [...items, item.id]); }} />;
            })}</View>
          </Group>
          <Group title="Profil rengi">
            <View style={styles.swatches}>{accents.map((item) => <Pressable key={item.color} accessibilityRole="button" accessibilityLabel={item.name}
              accessibilityState={{ selected: accent === item.color }} onPress={() => { haptics.selection(); setAccent(item.color); }}
              style={[styles.swatch, { backgroundColor: item.color }, accent === item.color && styles.swatchOn]}>
              {accent === item.color ? <Ionicons name="checkmark" color={travel.inverse} size={22} /> : null}
            </Pressable>)}</View>
          </Group>
          {editError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{editError}</Text> : null}
          <Button title="Değişiklikleri kaydet" icon="checkmark" busy={pickingPhoto} onPress={saveProfile} />
        </View>
      </Sheet>
      {panel === 'share' ? <ProfileShareSheet name={profileName} photo={profilePhotoUri} bio={profileBio} design={passportStyle}
        visits={visited.length} cityCount={cityCount} badges={recentBadges} showcase={showcase} onClose={close} /> : null}
      {panel === 'premium' ? <Sheet appearance="minimal" title="Üyelik" visible onClose={close} swipeToClose><PremiumPanel /></Sheet> : null}
      <SettingsSheet visible={panel === 'settings'} onClose={close} onEditProfile={showEdit} />
      <AddDiscoveryModal appearance="minimal" visible={panel === 'add'} region={region} onClose={close} onSubmit={addDiscovery} />
    </>
  );
}

function memoryKey(item: Memory) {
  return item.kind === 'place' ? 'place-' + item.place.id : 'note-' + item.post.id;
}

function MemoryCard({ item, width, saved, onOpen, onSave }: {
  item: Memory; width: number; saved?: boolean; onOpen: () => void; onSave?: () => void;
}) {
  const title = item.kind === 'place' ? item.place.name : item.post.title || 'Gezi anısı';
  const location = item.kind === 'place' ? item.place.district || item.place.region : item.post.location;
  return <View style={[styles.memoryCard, { width, minHeight: Math.round(width * 0.78) }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[title, location].filter(Boolean).join(', ')}
      onPress={() => { haptics.selection(); onOpen(); }} style={({ pressed }) => [styles.memoryOpen, pressed && styles.pressed]}>
      {item.kind === 'place' ? <PlaceImage place={item.place} style={styles.memoryPlaceImage} />
        : item.post.photoUri ? <Image source={{ uri: item.post.photoUri }} style={styles.memoryPhoto} resizeMode="cover" accessible={false} /> : null}
      <LinearGradient pointerEvents="none" colors={['#120B1A00', '#120B1A24', '#120B1AEE']} locations={[0.14, 0.53, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.memoryCaption}>
        <Text style={styles.memoryTitle} numberOfLines={2}>{title}</Text>
        {location ? <View style={styles.memoryLocation}>
          <Ionicons name="location-outline" size={13} color={travel.inverse} />
          <Text style={styles.memoryMeta} numberOfLines={1}>{location}</Text>
        </View> : null}
      </View>
    </Pressable>
    {onSave ? <Pressable accessibilityRole="button" accessibilityLabel={title + (saved ? ' kaydını kaldır' : ' kaydet')}
      accessibilityState={{ selected: Boolean(saved) }}
      onPress={() => { haptics.selection(); onSave(); }} style={({ pressed }) => [styles.memorySave, pressed && styles.pressed]}>
      <View style={[styles.memorySaveBubble, saved && styles.memorySaveActive]}>
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color={travel.inverse} />
      </View>
    </Pressable> : null}
  </View>;
}

function ProfileQuickAction({ label, icon, onPress, wide }: { label: string; icon: IconName; onPress: () => void; wide: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.quickAction, wide && styles.quickActionWide, pressed && styles.pressed]}>
    <View style={styles.quickIcon}><Ionicons name={icon} size={19} color={travel.ink} /></View>
    <Text style={styles.quickLabel}>{label}</Text>
    <Ionicons name="chevron-forward" size={15} color={travel.muted} />
  </Pressable>;
}

const interestTone: Partial<Record<ProfileInterest, { fill: string; ink: string }>> = {
  nature: { fill: '#E5F2E9', ink: '#21563B' },
  food: { fill: '#FAEBE0', ink: '#8C3818' },
  coast: { fill: '#E4EDF9', ink: '#315580' },
  camping: { fill: '#E9EFDE', ink: '#3F5531' },
  hiking: { fill: '#E9EFDE', ink: '#3F5531' },
  photography: { fill: '#F3E8F6', ink: '#673A71' },
};

function InterestPill({ id, label, icon, checked, onPress }: {
  id?: ProfileInterest; label: string; icon: IconName; checked?: boolean; onPress: () => void;
}) {
  const theme = id ? interestTone[id] : undefined;
  const color = checked ? travel.inverse : theme?.ink ?? travel.pine;
  return <Pressable accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
    accessibilityLabel={label} accessibilityState={checked === undefined ? undefined : { checked }} onPress={onPress}
    style={({ pressed }) => [styles.interestPill, theme && { backgroundColor: theme.fill }, checked !== undefined && styles.interestEditor,
      checked && styles.interestSelected, pressed && styles.pressed]}>
    <Ionicons name={checked ? 'checkmark' : icon} size={15} color={color} />
    <Text style={[styles.interestLabel, { color }]}>{label}</Text>
  </Pressable>;
}

function ProfilePortrait({ name, uri, accent }: { name: string; uri?: string; accent: string }) {
  const [failedUri, setFailedUri] = useState<string>();
  return <View style={[styles.portrait, accent !== defaultAccent ? { borderColor: accent, borderWidth: 2 } : null]}>
    {uri && failedUri !== uri ? <Image source={{ uri }} style={styles.portraitImage} accessible={false} onError={() => setFailedUri(uri)} />
      : <Text style={styles.initials}>{profileInitials(name || 'Gezgin')}</Text>}
  </View>;
}

function ProfileTabs({ selected, onSelect }: { selected: ProfileSection; onSelect: (section: ProfileSection) => void }) {
  return <View accessibilityRole="tablist" style={styles.tabs}>
    <TravelMaterial radius={23} />
    {sections.map((section) => {
      const active = selected === section.id;
      return <Pressable key={section.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
        onPress={() => { if (!active) { haptics.selection(); onSelect(section.id); } }}
        style={({ pressed }) => [styles.tab, active && styles.tabSelected, pressed && styles.pressed]}>
        <Text style={[styles.tabText, active && styles.tabTextSelected]}>{section.label}</Text>
      </Pressable>;
    })}
  </View>;
}

function TrashButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.trash, pressed && styles.pressed]}>
    <Ionicons name="trash-outline" size={18} color={travel.ink} />
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  main: { gap: 10 },
  pressed: { opacity: 0.66 },
  dim: { opacity: 0.4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 1 },
  screenTitle: { flex: 1, color: travel.ink, fontSize: 33, lineHeight: 40, fontWeight: '900', letterSpacing: -1.15 },
  identity: { borderWidth: 1, borderColor: '#FFFFFFF2', backgroundColor: '#E9DEF9', borderCurve: 'continuous',
    borderRadius: 27, overflow: 'hidden', padding: 12, gap: 9 },
  identityArtwork: { position: 'absolute', right: 0, bottom: 0, width: '100%', height: '100%' },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  portrait: { width: 63, height: 63, borderRadius: 32, backgroundColor: '#FAF7FFEB', borderWidth: 1, borderColor: '#FFFFFF',
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  portraitImage: { width: '100%', height: '100%' },
  initials: { color: travel.ink, fontSize: 23, fontWeight: '900', letterSpacing: -0.35 },
  name: { maxWidth: '91%', fontSize: 22, lineHeight: 26, fontWeight: '900', letterSpacing: -0.65, color: travel.ink },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  locationName: { flexShrink: 1, color: travel.muted, fontSize: 12.5, fontWeight: '700' },
  bio: { maxWidth: '78%', fontSize: 12, lineHeight: 17, color: travel.muted },
  profileEdit: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 12 },
  levelBadge: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 23, flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 7,
    paddingVertical: 3, marginTop: 4, backgroundColor: '#E9D9FBDE', borderRadius: 13 },
  level: { flexShrink: 1, color: travel.pine, fontSize: 11, lineHeight: 14, fontWeight: '800' },
  stats: { flexDirection: 'row', borderRadius: 22, paddingVertical: 6 },
  statsWrap: { flexWrap: 'wrap' },
  statCell: { flex: 1, minWidth: 0, minHeight: 61, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, gap: 1 },
  statCellWrap: { flexBasis: '50%' },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: travel.line },
  statValue: { fontSize: 21, lineHeight: 24, color: travel.ink, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { textAlign: 'center', fontSize: 11.5, color: travel.muted, fontWeight: '700' },
  coverage: { borderRadius: 22, padding: 10, gap: 6 },
  coverageMain: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 51 },
  coverageTitle: { fontSize: 15, lineHeight: 20, fontWeight: '900', color: travel.ink },
  coverageEyebrow: { fontSize: 14, fontWeight: '700', color: travel.muted },
  coverageCount: { fontSize: 33, lineHeight: 40, fontWeight: '800', letterSpacing: -0.5, color: travel.ink, fontVariant: ['tabular-nums'] },
  coverageOf: { fontSize: 16, fontWeight: '600', color: travel.muted },
  passportIcon: { width: 45, height: 45, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9DDF8' },
  track: { height: 6, marginTop: 6, borderRadius: 3, backgroundColor: '#E5DAF2', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: travel.pine },
  coverageNote: { fontSize: 12, color: travel.muted, marginTop: 1, fontWeight: '600' },
  interestRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginLeft: 53 },
  interestPill: { minHeight: 35, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 8, paddingVertical: 4, gap: 4, backgroundColor: '#EEE2FB' },
  interestEditor: { minHeight: 44, paddingHorizontal: 11 },
  interestSelected: { backgroundColor: travel.pine },
  interestLabel: { flexShrink: 1, fontSize: 11.5, fontWeight: '800' },
  editInterests: { flexDirection: 'row', flexWrap: 'wrap', padding: 11, gap: 7 },
  memorySection: { gap: 3 },
  compactHeading: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6 },
  compactTitle: { flex: 1, color: travel.ink, fontSize: 21, lineHeight: 26, fontWeight: '900', letterSpacing: -0.5 },
  memoryLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 3 },
  memoryLinkText: { color: travel.pine, fontSize: 12, fontWeight: '800' },
  memoryRail: { marginHorizontal: -18 },
  memoryItems: { paddingHorizontal: 18, gap: 7, paddingBottom: 1 },
  memoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' },
  memoryCard: { borderRadius: 17, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night },
  memoryOpen: { flex: 1, justifyContent: 'flex-end', minHeight: 92 },
  memoryPlaceImage: StyleSheet.absoluteFill,
  memoryPhoto: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  memoryCaption: { paddingHorizontal: 9, paddingBottom: 7, paddingTop: 38, gap: 3 },
  memoryTitle: { color: travel.inverse, fontSize: 13.5, lineHeight: 16, fontWeight: '900' },
  memoryLocation: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  memoryMeta: { flexShrink: 1, color: '#FFFFFFED', fontSize: 10.5, fontWeight: '600' },
  memorySave: { position: 'absolute', right: 1, top: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  memorySaveBubble: { width: 30, height: 30, borderRadius: 16, backgroundColor: '#20142995', alignItems: 'center', justifyContent: 'center' },
  memorySaveActive: { backgroundColor: travel.pine },
  memoryPreview: { width: '100%', height: 280, backgroundColor: travel.subtle, borderRadius: 19 },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 1 },
  quickAction: { flexBasis: '48%', flexGrow: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 7,
    paddingVertical: 5, borderWidth: 1, borderColor: '#FFFFFFF0', borderRadius: 17, borderCurve: 'continuous', backgroundColor: '#FFFFFFD8' },
  quickActionWide: { flexBasis: '100%' },
  quickIcon: { width: 31, height: 31, borderRadius: 11, backgroundColor: '#EEE2FB', alignItems: 'center', justifyContent: 'center' },
  quickLabel: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 12, fontWeight: '800' },
  secondarySections: { gap: 10, marginTop: 5 },
  tabs: { flexDirection: 'row', marginTop: 2, gap: 4, padding: 4, borderRadius: 23, overflow: 'hidden',
    borderWidth: 1, borderColor: '#FFFFFFD9', backgroundColor: '#FFFFFF80' },
  tab: { flex: 1, minHeight: 43, paddingHorizontal: 3, paddingVertical: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  tabSelected: { backgroundColor: travel.mint },
  tabText: { fontSize: 14, fontWeight: '600', color: travel.muted, textAlign: 'center' },
  tabTextSelected: { color: travel.ink, fontWeight: '800' },
  section: { gap: 6 },
  badgeShelf: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badgeCell: { flex: 1, minWidth: 78, minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 5, padding: 9,
    borderRadius: 18, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  badgeName: { fontSize: 13, fontWeight: '600', color: travel.ink, textAlign: 'center' },
  sheet: { gap: 13, paddingBottom: 12 },
  passportBanner: { borderRadius: 23, overflow: 'hidden' },
  sheetCard: { borderRadius: 22, padding: 15, gap: 7 },
  sheetNote: { fontSize: 14, lineHeight: 20, color: travel.muted },
  searchField: { minHeight: 48, borderRadius: 19, overflow: 'hidden', borderWidth: 1, borderColor: travel.line,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13 },
  searchInput: { flex: 1, fontSize: 16, color: travel.ink, paddingVertical: 10 },
  searchCount: { fontSize: 13, fontWeight: '600', color: travel.muted, fontVariant: ['tabular-nums'] },
  pickRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, minHeight: 61 },
  pickThumb: { width: 42, height: 42, borderRadius: 9 },
  pickBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, marginLeft: 10, paddingRight: 12, paddingVertical: 8, minHeight: 61 },
  pickTitle: { fontSize: 15, fontWeight: '700', color: travel.ink },
  pickMeta: { fontSize: 13, color: travel.muted, marginTop: 2 },
  noteRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12 },
  noteThumb: { width: 42, height: 42, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  noteImage: { width: '100%', height: '100%' },
  notePlace: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  trash: { width: 44, height: 44, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  editHead: { alignItems: 'center', gap: 10, paddingTop: 4 },
  editPortrait: { width: 84, height: 84, borderRadius: 42, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  previewInitials: { color: travel.inverse },
  editCamera: { position: 'absolute', right: 5, bottom: 5, width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#00000080' },
  editActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  input: { minHeight: 48, paddingHorizontal: 13, color: travel.ink, fontSize: 16 },
  multiline: { minHeight: 92, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12 },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 3, borderColor: travel.inverse },
  error: { color: travel.ink, fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
