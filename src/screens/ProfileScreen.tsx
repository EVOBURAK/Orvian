import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { CityBadge } from '../components/CityBadge';
import { CityBadgeCollection } from '../components/CityBadgeCollection';
import { EmptyState, Group, Heading, PlaceCard, PlaceImage, PlaceRow, Row, Stat } from '../components/ProfileUI';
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
import type { Place } from '../data/places';
import { provinces } from '../data/provinces';
import { routeExamples } from '../data/routes';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { haptics } from '../services/haptics';
import { storePhoto } from '../services/localPhotos';
import { provincesFromPoints } from '../services/timelineImport';
import { SettingsSheet } from './SettingsSheet';

const defaultAccent = '#146957';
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
type Panel = ArchiveSection | 'passport' | 'design' | 'badges' | 'edit' | 'settings' | 'share' | 'add' | 'premium' | 'showcase';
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
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);
  const focused = useIsFocused();
  const {
    region, regionPoint, userPlaces, catalogPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, trips, likedPostIds, savedRouteIds, toggleSavedRoute,
    savedUserRoutes, removeSavedRoute, addSavedRoute, addDiscovery, removeDiscovery, userPosts, removeFeedPost,
    profileName, profileBio, profilePhotoUri, profileAccent, profileShowcaseIds, toggleProfileShowcase,
    updateProfile, passportStyle, updatePassportStyle, coordsVersion,
    requestRoutePlan, requestSavedRoutePlan, travelPoints,
  } = useDiscovery();
  const { showUndo } = useUndo();
  const timeline = useTimelineImport();
  const [panel, setPanel] = useState<Panel>();
  const [section, setSection] = useState<ProfileSection>('showcase');
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [accent, setAccent] = useState(profileAccent);
  const [photo, setPhoto] = useState<string | null | undefined>();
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
  const heroStats = useMemo(() => [
    { label: 'Ziyaret', value: visited.length, onPress: openPanel('visited') },
    { label: 'Şehir', value: cityCount, onPress: openPanel('badges') },
    { label: 'Rota', value: routeCount, onPress: openPanel('routes') },
    { label: 'Kayıt', value: saved.length, onPress: openPanel('places') },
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
      updateProfile({ name, bio, accent, photoUri: nextPhoto });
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
  const recentVisits = useMemo(() => visited.slice(-5).reverse(), [visited]);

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


  const columnWidth = Math.min(screenWidth, 740) - 40;
  const half = Math.floor((columnWidth - 10) / 2);
  const wrapStats = fontScale >= 1.4;
  const level = travelerLevel(visited.length);
  const coverage = visitedProvinces.length / provinces.length;

  return (
    <>
      <TravelScreen ref={scroll} title={profileName || 'Profil'} titleAfter={190}
        titleAction={<IconButton icon="settings-outline" label="Ayarlar" onPress={openSettings} />}>
        {focused ? <StatusBar style="dark" /> : null}
        <View style={styles.main}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.screenTitle}>Profil</Text>
            <IconButton icon="share-outline" label="Profili paylaş" onPress={openShare} />
            <IconButton icon="settings-outline" label="Ayarlar" onPress={openSettings} />
          </View>

          <View style={styles.identity}>
            <LinearGradient pointerEvents="none" colors={['#F0F5FA', '#E3DDED', '#EFF8F4']} locations={[0, 0.56, 1]}
              start={{ x: 0.05, y: 0.04 }} end={{ x: 0.94, y: 1 }} style={StyleSheet.absoluteFill} />
            <LinearGradient pointerEvents="none" colors={['#FFFFFFA6', '#FFFFFF00']} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }}
              style={StyleSheet.absoluteFill} />
            <View style={styles.identityRow}>
              <ProfilePortrait name={profileName} uri={profilePhotoUri} accent={profileAccent} />
              <View style={styles.flex}>
                <Text style={styles.name}>{profileName || 'Gezgin'}</Text>
                <View style={styles.location}>
                  <Ionicons name="location-outline" size={15} color={travel.muted} />
                  <Text style={styles.meta}>{region}</Text>
                </View>
              </View>
            </View>
            {profileBio ? <Text style={styles.bio}>{profileBio}</Text> : null}
            <View style={styles.identityFooter}>
              <View style={styles.levelBadge} accessible accessibilityLabel={level.title + (level.next ? ', ' + visited.length + '/' + level.next + ' ziyaret' : '')}>
                <Ionicons name="compass-outline" size={19} color={travel.ink} />
                <View style={styles.levelCopy}>
                  <Text style={styles.level}>{level.title}</Text>
                  {level.next ? <Text style={styles.levelDetail}>{visited.length}/{level.next} ziyaret</Text> : null}
                </View>
              </View>
              <Button secondary title="Düzenle" icon="create-outline" onPress={showEditRef} />
            </View>
          </View>

          <TravelPanel style={[styles.stats, wrapStats && styles.statsWrap]}>
            {heroStats.map((stat, index) => <View key={stat.label} style={[styles.statCell, wrapStats && styles.statCellWrap, index > 0 && !wrapStats && styles.statDivider]}>
              <Stat value={stat.value} label={stat.label} onPress={stat.onPress} />
            </View>)}
          </TravelPanel>

          <Pressable accessibilityRole="button" accessibilityLabel={visitedProvinces.length + ' / 81 il, gezgin pasaportunu aç'} onPress={openPassport}
            style={({ pressed }) => [styles.coverage, pressed && styles.pressed]}>
            <TravelMaterial radius={22} />
            <View style={styles.passportIcon}><Ionicons name="book-outline" size={21} color={travel.ink} /></View>
            <View style={styles.flex}>
              <Text style={styles.coverageTitle}>Gezgin pasaportu</Text>
              <Text style={styles.coverageNote}>{visitedProvinces.length} / 81 il · {earnedCount} mühür</Text>
              <View style={styles.track}><View style={[styles.fill, { width: coverage * 100 + '%' }]} /></View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={travel.faint} />
          </Pressable>

          <ProfileTabs selected={section} onSelect={setSection} />

          {section === 'showcase' ? <>
            {showcase.length ? <View style={styles.section}>
              <Heading title="Vitrinim" action="Düzenle" onAction={openShowcase} />
              <View style={styles.grid}>
                {showcase.map((place, index) => <PlaceCard key={place.id} place={place}
                  width={showcase.length % 2 === 1 && index === 0 ? columnWidth : half}
                  visited={visitedSet.has(place.id)} onOpen={openPlace} />)}
              </View>
            </View> : <Group>
              <Row icon="heart-outline" title="Vitrinini oluştur" subtitle="Favori yerlerini profiline sabitle"
                onPress={openShowcase} last />
            </Group>}

            {visited.length ? <View style={styles.section}>
              <Heading title="Son gittiklerim" action={visited.length > 5 ? 'Tümü' : undefined} onAction={() => setPanel('visited')} />
              <Group>
                {recentVisits.map((place, index) => <PlaceRow key={place.id} place={place} saved={savedIds.has(place.id)} visited
                  last={index === recentVisits.length - 1} onOpen={openPlace} />)}
              </Group>
            </View> : null}

            <Group>
              <Row icon="compass-outline" title="Haritada keşfet" onPress={openMap} />
              <Row icon="add-outline" title="Yeni keşif notu" onPress={() => setPanel('add')} last />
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
              <Row icon="sparkles-outline" title="Veyora Plus" subtitle={premiumActive ? 'Üyeliğin etkin' : 'Gezi dosyaları ve GPX aktarımı'}
                onPress={() => setPanel('premium')} last />
            </Group>
          </> : null}
        </View>
      </TravelScreen>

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
  main: { gap: 13 },
  pressed: { opacity: 0.66 },
  dim: { opacity: 0.4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  screenTitle: { flex: 1, color: travel.ink, fontSize: 36, lineHeight: 43, fontWeight: '800', letterSpacing: -1.2 },
  identity: { borderWidth: 1, borderColor: '#FFFFFFE6', backgroundColor: '#E5F1EB',
    borderRadius: 30, overflow: 'hidden', padding: 17, gap: 14 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  portrait: { width: 67, height: 67, borderRadius: 34, backgroundColor: '#FFFFFFCF', borderWidth: 2, borderColor: '#FFFFFF',
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  portraitImage: { width: '100%', height: '100%' },
  initials: { color: travel.ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.4 },
  name: { fontSize: 27, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: travel.ink },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  meta: { flexShrink: 1, fontSize: 13, color: travel.muted },
  bio: { fontSize: 14, lineHeight: 20, color: travel.muted },
  identityFooter: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 9 },
  levelBadge: { flexShrink: 1, minHeight: 43, flexDirection: 'row', gap: 7, alignItems: 'center', paddingHorizontal: 11,
    paddingVertical: 6, backgroundColor: '#FFFFFFA6', borderWidth: 1, borderColor: '#FFFFFFD9', borderRadius: 17 },
  levelCopy: { flexShrink: 1 },
  level: { color: travel.ink, fontSize: 12, lineHeight: 16, fontWeight: '800' },
  levelDetail: { color: travel.muted, fontSize: 11, lineHeight: 15 },
  stats: { flexDirection: 'row', borderRadius: 22, paddingVertical: 5 },
  statsWrap: { flexWrap: 'wrap' },
  statCell: { flex: 1, minWidth: 0 },
  statCellWrap: { flexBasis: '50%', minHeight: 59 },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: travel.line },
  coverage: { flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFFD9',
    overflow: 'hidden', backgroundColor: '#FFFFFF80', padding: 13 },
  coverageTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: travel.ink },
  coverageEyebrow: { fontSize: 14, fontWeight: '700', color: travel.muted },
  coverageCount: { fontSize: 33, lineHeight: 40, fontWeight: '800', letterSpacing: -0.5, color: travel.ink, fontVariant: ['tabular-nums'] },
  coverageOf: { fontSize: 16, fontWeight: '600', color: travel.muted },
  passportIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E2DCEC' },
  track: { height: 4, marginTop: 7, borderRadius: 2, backgroundColor: '#E4DFED', overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: '#443166' },
  coverageNote: { fontSize: 13, color: travel.muted, marginTop: 1 },
  tabs: { flexDirection: 'row', marginTop: 2, gap: 4, padding: 4, borderRadius: 23, overflow: 'hidden',
    borderWidth: 1, borderColor: '#FFFFFFD9', backgroundColor: '#FFFFFF80' },
  tab: { flex: 1, minHeight: 43, paddingHorizontal: 3, paddingVertical: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  tabSelected: { backgroundColor: travel.mint },
  tabText: { fontSize: 14, fontWeight: '600', color: travel.muted, textAlign: 'center' },
  tabTextSelected: { color: travel.ink, fontWeight: '800' },
  section: { gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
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
