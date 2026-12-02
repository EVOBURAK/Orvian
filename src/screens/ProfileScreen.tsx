import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { CityBadge } from '../components/CityBadge';
import { CityBadgeCollection } from '../components/CityBadgeCollection';
import { Glass } from '../components/Glass';
import { EmptyGlass, GlassButton, GlassCapsule, GlassChips, GlassIconButton, GlassStat, GlassTile, InsetGroup, ListRow, PhotoCard,
  PlaceImage, PlaceListRow, SectionTitle, glass } from '../components/glass/GlassKit';
import { SpringPressable } from '../components/motion';
import { PassportBanner } from '../components/PassportAppearance';
import { PassportDesigner } from '../components/PassportDesigner';
import { ProfileShareSheet } from '../components/ProfileShareSheet';
import { PremiumPanel } from '../components/PremiumPanel';
import { usePremium } from '../context/PremiumContext';
import { Screen } from '../components/ScreenKit';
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
import { colors } from '../theme';
import { SettingsSheet } from './SettingsSheet';

const accents = [
  { color: '#146957', name: 'Orman' },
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
type Stamp = { id: string; title: string; detail: string; icon: IconName; earned: boolean; color: string };

type ProfileSection = 'showcase' | 'passport' | 'archive';
const sections: Array<{ id: ProfileSection; label: string; icon: IconName }> = [
  { id: 'showcase', label: 'Vitrin', icon: 'heart-outline' },
  { id: 'passport', label: 'Pasaport', icon: 'book-outline' },
  { id: 'archive', label: 'Arşiv', icon: 'archive-outline' },
];
const archiveTint: Record<ArchiveSection, string> = { places: '#3E8B4E', routes: '#3E7CB1', visited: '#C98A00', notes: '#B4475A' };

export function travelerLevel(visited: number) {
  if (visited >= 50) return { title: 'Usta kâşif', next: undefined };
  if (visited >= 20) return { title: 'Kâşif', next: 50 };
  if (visited >= 8) return { title: 'Gezgin', next: 20 };
  if (visited >= 1) return { title: 'Yolcu', next: 8 };
  return { title: 'Yeni gezgin', next: 1 };
}

/**
 * Profil kapağı (kenardan kenara): vitrindeki ya da son gidilen yerin fotoğrafı (yoksa profil renginde degrade), altta
 * sayfa rengine yumuşak geçiş, köşede cam paylaş/ayarlar, ortada beyaz halkalı büyük portre.
 */
const ProfileCover = memo(function ProfileCover({ name, uri, accent, coverPlace, onShare, onSettings }: {
  name: string; uri?: string; accent: string; coverPlace?: Place; onShare: () => void; onSettings: () => void;
}) {
  const { top } = useSafeAreaInsets();
  return <View style={[styles.cover, { height: 250 + top }]}>
    <LinearGradient colors={[accent, '#161A17']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    {coverPlace ? <PlaceImage place={coverPlace} style={StyleSheet.absoluteFill} iconSize={110} /> : null}
    <LinearGradient pointerEvents="none" colors={['#00000066', '#00000000', '#00000000', colors.background]} locations={[0, 0.3, 0.62, 1]} style={StyleSheet.absoluteFill} />
    <View style={[styles.coverButtons, { top: top + 8 }]}>
      <GlassIconButton icon="share-outline" label="Profili paylaş" color={colors.onDark} onPress={onShare} />
      <GlassIconButton icon="settings-outline" label="Ayarlar" color={colors.onDark} onPress={onSettings} />
    </View>
    {coverPlace ? <Glass clear dark pointerEvents="none" style={[styles.coverCaption, { top: top + 14 }]}>
      <View style={styles.coverCaptionRow}><Ionicons name="location" size={12} color={colors.onDark} /><Text style={styles.coverCaptionText} numberOfLines={1}>{coverPlace.name}</Text></View>
    </Glass> : null}
    <View style={[styles.portrait, { backgroundColor: accent }]}>
      {uri ? <Image source={{ uri }} style={styles.portraitImage} /> : <Text style={styles.initials}>{profileInitials(name || 'Gezgin')}</Text>}
    </View>
  </View>;
});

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
  const { width: screenWidth } = useWindowDimensions();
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
    { id: 'first-save', title: 'İlk iz', detail: 'Bir yer kaydet', icon: 'bookmark', earned: saved.length >= 1, color: colors.green },
    { id: 'explorer', title: 'Kâşif', detail: 'Kendi keşfini ekle', icon: 'sparkles', earned: userPlaces.length >= 1, color: colors.coral },
    { id: 'traveler', title: 'Yolcu', detail: '3 yere git', icon: 'footsteps', earned: visited.length >= 3, color: colors.amber },
    { id: 'wanderer', title: 'Gezgin', detail: '10 yere git', icon: 'earth', earned: visited.length >= 10, color: colors.blue },
    { id: 'planner', title: 'Planlayıcı', detail: 'Bir gezi oluştur', icon: 'airplane', earned: trips.length >= 1, color: colors.greenDark },
    { id: 'itinerary', title: 'Programcı', detail: '3 günü doldur', icon: 'calendar', earned: plannedDays >= 3, color: '#5B4A86' },
    { id: 'packed', title: 'Hazırlıklı', detail: 'Bir bavulu tamamla', icon: 'bag-check', earned: packedTrip, color: colors.green },
    { id: 'navigator', title: 'Rotacı', detail: '3 rota kaydet', icon: 'navigate', earned: routeCount >= 3, color: colors.coral },
    { id: 'social', title: 'Hayran', detail: '5 gönderi beğen', icon: 'heart', earned: likedPostIds.length >= 5, color: colors.coral },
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
  const heroCover = showcase[0] ?? visited[visited.length - 1] ?? saved[0];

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
  // Kapağa sabit kimlikli sarmalayıcılar (memo kapak, profil her çizildiğinde yeniden çizilmesin).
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


  const half = Math.floor((screenWidth - glass.gutter * 2 - 12) / 2);
  const level = travelerLevel(visited.length);
  const coverage = visitedProvinces.length / provinces.length;

  return (
    <>
      <Screen ref={scroll} ambient={false} title={profileName || 'Profil'} titleAfter={300}
        titleAction={<GlassIconButton icon="settings-outline" label="Ayarlar" onPress={openSettings} />}
        hero={<ProfileCover name={profileName} uri={profilePhotoUri} accent={profileAccent} coverPlace={heroCover} onShare={openShare} onSettings={openSettings} />}>
        {focused ? <StatusBar style="light" /> : null}

        {/* Kimlik: büyük ad, seviye kapsülü, konum, biyografi, düzenle */}
        <View style={styles.identity}>
          <Text accessibilityRole="header" style={styles.name} numberOfLines={2}>{profileName || 'Gezgin'}</Text>
          <View style={styles.badges}>
            <GlassCapsule icon="ribbon" text={level.title + (level.next ? ' · ' + visited.length + '/' + level.next : '')} />
            <GlassCapsule icon="location-outline" text={region} />
          </View>
          {profileBio ? <Text style={styles.bio}>{profileBio}</Text> : null}
          <GlassButton title="Profili düzenle" icon="create-outline" secondary onPress={showEditRef} style={styles.edit} />
        </View>

        {/* Sayılar: 4 cam kutu */}
        <View style={styles.stats}>
          {heroStats.map((stat) => <GlassStat key={stat.label} value={stat.value} label={stat.label} onPress={stat.onPress} />)}
        </View>

        {/* Türkiye ilerlemesi: büyük sayaç + çubuk → pasaport */}
        <SpringPressable accessibilityRole="button" accessibilityLabel={visitedProvinces.length + ' / 81 il, gezgin pasaportunu aç'} scaleTo={0.98} onPress={openPassport} style={styles.coverage}>
          <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={styles.coverageHead}>
            <View style={styles.flex}>
              <Text style={styles.coverageEyebrow}>TÜRKİYE</Text>
              <Text style={styles.coverageCount}>{visitedProvinces.length}<Text style={styles.coverageOf}> / 81 il</Text></Text>
            </View>
            <View style={[styles.passportIcon, { backgroundColor: profileAccent }]}><Ionicons name="book" size={22} color={colors.onDark} /></View>
          </View>
          <View style={styles.track}><View style={[styles.fill, { width: Math.max(2, coverage * 100) + '%', backgroundColor: profileAccent }]} /></View>
          <Text style={styles.coverageNote}>{earnedCount} mühür · {cityProgress.size} şehir rozeti · pasaportu aç</Text>
        </SpringPressable>

        <View style={styles.chips}><GlassChips items={sections} value={section} onChange={setSection} /></View>

        {section === 'showcase' ? <>
          <SectionTitle title="Vitrinim" subtitle={showcase.length ? showcase.length + ' / 6 yer' : 'Favori yerlerini profiline sabitle'}
            action={showcase.length ? 'Düzenle' : undefined} onAction={openShowcase} />
          {showcase.length ? <View style={styles.grid}>
            {showcase.map((place, index) => <PhotoCard key={place.id} place={place} width={showcase.length % 2 === 1 && index === 0 ? screenWidth - glass.gutter * 2 : half}
              height={showcase.length % 2 === 1 && index === 0 ? Math.round(half * 1.1) : Math.round(half * 1.25)} saved={savedIds.has(place.id)}
              visited={visitedSet.has(place.id)} onOpen={openPlace} />)}
          </View> : <GlassTile icon="heart" color="#E0245E" title="Vitrinini oluştur" subtitle="En sevdiğin 6 yeri seç" onPress={openShowcase} />}

          {visited.length ? <>
            <SectionTitle title="Son gittiklerim" action={visited.length > 5 ? 'Tümü' : undefined} onAction={() => setPanel('visited')} />
            <View style={styles.group}>
              {recentVisits.map((place, index) => <PlaceListRow key={place.id} place={place} saved={savedIds.has(place.id)} visited
                last={index === recentVisits.length - 1} onOpen={openPlace} />)}
            </View>
          </> : null}

          {nearby.length ? <>
            <SectionTitle title="Yakın keşifler" subtitle={region} action="Harita" onAction={openMap} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.shelf}>
              {nearby.map((place) => <PhotoCard key={place.id} place={place} width={200} height={250} saved={savedIds.has(place.id)} onOpen={openPlace} />)}
            </ScrollView>
          </> : null}

          <InsetGroup>
            <ListRow icon="compass" color="#3E7CB1" title="Haritada keşfet" value={region} onPress={openMap} />
            <ListRow icon="add" color={colors.green} title="Yeni keşif notu" subtitle="Fotoğraf, not ya da gizli bir köşe" onPress={() => setPanel('add')} last />
          </InsetGroup>
        </> : null}

        {section === 'passport' ? <>
          <SpringPressable accessibilityRole="button" accessibilityLabel="Gezgin pasaportunu aç" scaleTo={0.98} onPress={openPassport} style={styles.passport}>
            <PassportBanner cover={passportStyle.cover} compact />
          </SpringPressable>
          <InsetGroup>
            <ListRow icon="color-palette" color="#6F5BC4" title="Kapak ve çerçeve" onPress={() => setPanel('design')} />
            <ListRow icon="ribbon" color="#C98A00" title="Şehir rozetleri" value={String(cityProgress.size)} onPress={() => setPanel('badges')} />
            <ListRow icon="time" color="#3E7CB1" title={timeline.busy ? 'Geçmiş aktarılıyor…' : 'Google Haritalar geçmişini aktar'}
              subtitle={travelPoints.length ? travelPoints.length.toLocaleString('tr-TR') + ' konum noktası aktarıldı' : 'Gittiğin illeri otomatik işaretler'}
              onPress={timeline.busy ? undefined : timeline.start} last />
          </InsetGroup>
          {recentBadges.length ? <>
            <SectionTitle title="Son rozetler" action="Tümü" onAction={() => setPanel('badges')} />
            <View style={styles.badgeShelf}>
              {recentBadges.map((city) => <Pressable key={city.id} accessibilityRole="button" accessibilityLabel={city.name + ' rozeti'}
                onPress={() => { haptics.selection(); setPanel('badges'); }} style={({ pressed }) => [styles.badgeCell, pressed && styles.pressed]}>
                <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
                <CityBadge city={city} earned size={52} />
                <Text style={styles.badgeName} numberOfLines={2}>{city.name}</Text>
              </Pressable>)}
            </View>
          </> : null}
        </> : null}

        {section === 'archive' ? <>
          <InsetGroup title="Arşiv">
            {archiveSections.map((item, index) => <ListRow key={item.id} icon={item.icon} color={archiveTint[item.id]} title={item.title}
              value={archiveCounts[item.id].toLocaleString('tr-TR')} onPress={() => setPanel(item.id)} last={index === archiveSections.length - 1} />)}
          </InsetGroup>
          <InsetGroup title="Üyelik">
            <ListRow icon="sparkles" color="#C98A00" title="Veyora Plus" subtitle={premiumActive ? 'Üyeliğin etkin' : 'Gezi dosyaları ve GPX aktarımı'} onPress={() => setPanel('premium')} last />
          </InsetGroup>
        </> : null}
      </Screen>

      {/* Gezgin pasaportu: kapak, il ilerlemesi, mühürler */}
      <Sheet title={panel === 'design' ? 'Pasaportu tasarla' : 'Gezgin pasaportu'} visible={passportOpen} onClose={close} swipeToClose
        onBack={panel === 'design' ? () => setPanel('passport') : undefined}>
        {panel === 'design' ? (
          <PassportDesigner value={passportStyle} name={profileName} uri={profilePhotoUri}
            onSave={(next) => { updatePassportStyle(next); setPanel('passport'); }} />
        ) : (
          <View style={styles.sheet}>
            <View style={styles.passportBanner}><PassportBanner cover={passportStyle.cover} compact /></View>
            <GlassButton secondary title="Kapak ve çerçeveyi değiştir" icon="color-palette-outline" onPress={() => setPanel('design')} />

            <View style={styles.sheetCard}>
              <Text style={styles.coverageEyebrow}>TÜRKİYE’DE ZİYARETLERİN</Text>
              <Text style={styles.coverageCount}>{visitedProvinces.length}<Text style={styles.coverageOf}> / 81 il</Text></Text>
              <View style={styles.track}><View style={[styles.fill, { width: Math.max(2, coverage * 100) + '%', backgroundColor: profileAccent }]} /></View>
              <Text style={styles.sheetNote}>{visitedProvinces.length ? visitedProvinces.map((item) => item.name).join(' · ')
                : 'Gittiğin yerleri haritada işaretlediğinde iller burada birikir.'}</Text>
            </View>
            <InsetGroup>
              <ListRow icon="time" color="#3E7CB1" title={timeline.busy ? 'Geçmiş aktarılıyor…' : 'Google Haritalar geçmişini aktar'}
                subtitle={travelPoints.length ? travelPoints.length.toLocaleString('tr-TR') + ' konum noktası aktarıldı' : undefined}
                onPress={timeline.busy ? undefined : timeline.start} last />
            </InsetGroup>

            <InsetGroup title={'Mühürler · ' + earnedCount + ' / ' + stamps.length}>
              {stamps.map((stamp, index) => <ListRow key={stamp.id} icon={stamp.earned ? stamp.icon : 'lock-closed'} color={stamp.earned ? stamp.color : '#AEAEB2'}
                title={stamp.title} subtitle={stamp.detail} last={index === stamps.length - 1}
                trailing={stamp.earned ? <Ionicons name="checkmark-circle" size={20} color={colors.green} /> : <View />} />)}
            </InsetGroup>
          </View>
        )}
      </Sheet>
      <CityBadgeCollection progress={cityProgress} visible={panel === 'badges'} onClose={close} onPlace={openPlace} />

      {/* Vitrin düzenleme: cam arama alanı + seçim listesi */}
      <Sheet title="Vitrini düzenle" visible={panel === 'showcase'} onClose={close} swipeToClose>
        <View style={styles.sheet}>
          <View style={styles.searchField}>
            <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
            <Ionicons name="search" size={17} color={colors.muted} />
            <TextInput accessibilityLabel="Vitrine yer ara" placeholder="Yer ara" placeholderTextColor={colors.muted}
              value={showcaseSearch} onChangeText={setShowcaseSearch} style={styles.searchInput} />
            <Text style={styles.searchCount}>{showcase.length} / 6</Text>
          </View>
          {matchingShowcase.length ? <InsetGroup>{matchingShowcase.map((place, index) => {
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
                <Ionicons name={pinned ? 'checkmark-circle' : 'ellipse-outline'} color={pinned ? colors.green : '#C4C4C7'} size={24} />
              </View>
            </Pressable>;
          })}</InsetGroup> : <EmptyGlass icon="search" title="Uygun yer bulunamadı" body="Yakın keşiflerden veya kaydettiğin yerlerden seçim yapabilirsin." />}
        </View>
      </Sheet>

      {/* Arşiv: kayıtlar, rotalar, gidilenler, notlar */}
      <Sheet title={archive?.title ?? 'Arşiv'} visible={Boolean(archive)} onClose={close} swipeToClose>
        <View style={styles.sheet}>
          {panel === 'places' && (saved.length ? <InsetGroup>{saved.map((place, index) =>
            <PlaceListRow key={place.id} place={place} saved last={index === saved.length - 1} onSave={(item) => toggleSaved(item.id)} onOpen={openPlace} />
          )}</InsetGroup> : <EmptyGlass icon="bookmark-outline" title="Henüz yer kaydetmedin" body="Haritada veya Akış’ta yer işaretine dokun." />)}

          {panel === 'routes' && (routeCount ? <InsetGroup>
            {savedUserRoutes.map((route, index) => <ListRow key={route.id} icon="navigate" color="#3E7CB1" title={route.title}
              subtitle={route.mode + ' · ' + route.distance + ' · ' + route.duration} last={index === routeCount - 1}
              onPress={() => { requestSavedRoutePlan(route); openMap(); }}
              trailing={<TrashButton label={route.title + ' rotasını kaldır'}
                onPress={() => { haptics.warning(); removeSavedRoute(route.id); showUndo('“' + route.title + '” silindi', () => addSavedRoute(route)); }} />} />)}
            {olderRoutes.map((route, index) => <ListRow key={route.id} icon="map" color="#3E8B4E" title={route.title} subtitle="Örnek rota"
              last={index === olderRoutes.length - 1} onPress={() => { requestRoutePlan(route.id); openMap(); }}
              trailing={<TrashButton label={route.title + ' rotasını kaldır'} onPress={() => toggleSavedRoute(route.id)} />} />)}
          </InsetGroup> : <EmptyGlass icon="navigate-outline" title="Henüz rota kaydetmedin" body="Haritada bir rota oluşturup kaydedebilirsin."
            action={<GlassButton icon="map" title="Rota planla" onPress={() => { requestRoutePlan(); openMap(); }} />} />)}

          {panel === 'visited' && (visited.length ? <InsetGroup>{visited.map((place, index) =>
            <PlaceListRow key={place.id} place={place} visited saved={savedIds.has(place.id)} last={index === visited.length - 1}
              onSave={(item) => toggleSaved(item.id)} onOpen={openPlace} />
          )}</InsetGroup> : <EmptyGlass icon="flag-outline" title="Henüz ziyaret işaretlemedin" body="Bir yerin ayrıntısında “Buraya gittim”e dokun." />)}

          {panel === 'notes' && (archiveCounts.notes ? <InsetGroup>
            {photoNotes.map((post, index) => {
              const title = post.title || (post.photoUri ? 'Fotoğraf notu' : 'Keşif notu');
              return <View key={post.id} style={styles.noteRow}>
                <View style={styles.noteThumb}>
                  {post.photoUri ? <Image source={{ uri: post.photoUri }} style={styles.noteImage} resizeMode="cover" accessible={false} />
                    : <Ionicons name="reader" color={colors.onDark} size={20} />}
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
                <PlaceListRow place={place} saved={savedIds.has(place.id)} last={index === userPlaces.length - 1}
                  onSave={(item) => toggleSaved(item.id)} onOpen={openPlace} />
              </View>
              <TrashButton label={place.name + ' notunu sil'} onPress={() => confirmDelete(place.name, () => removeDiscovery(place.id))} />
            </View>)}
          </InsetGroup> : <EmptyGlass icon="journal-outline" title="Henüz keşif notun yok" body="Profil veya Akış’tan yeni bir not ekleyebilirsin."
            action={<GlassButton icon="add" title="Not ekle" onPress={() => setPanel('add')} />} />)}
        </View>
      </Sheet>

      {/* Profil düzenleme: büyük portre, cam alanlar, renk seçimi */}
      <Sheet title="Profili düzenle" visible={panel === 'edit'} onClose={close}>
        <View style={styles.sheet}>
          <View style={styles.editHead}>
            <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'} onPress={choosePhoto}
              style={({ pressed }) => [styles.editPortrait, { backgroundColor: accent }, pressed && styles.pressed]}>
              {photo ? <Image source={{ uri: photo }} style={styles.portraitImage} /> : <Text style={styles.initials}>{profileInitials(name || 'Gezgin')}</Text>}
              <View style={styles.editCamera}><Ionicons name="camera" size={15} color={colors.onDark} /></View>
            </Pressable>
            <View style={styles.editActions}>
              <GlassCapsule icon="image-outline" text={pickingPhoto ? 'Açılıyor…' : photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'} onPress={choosePhoto} />
              {photo ? <GlassCapsule icon="trash-outline" text="Kaldır" onPress={() => { setPhoto(null); setPhotoChanged(true); }} /> : null}
            </View>
          </View>
          <InsetGroup title="Ad">
            <TextInput accessibilityLabel="Ad" value={name} onChangeText={setName} maxLength={48} placeholder="Profilinde görünecek ad"
              placeholderTextColor={colors.muted} style={styles.input} />
          </InsetGroup>
          <InsetGroup title="Hakkında" footer={bio.length + ' / 160'}>
            <TextInput accessibilityLabel="Hakkında" value={bio} onChangeText={setBio} multiline maxLength={160} placeholder="Nasıl bir gezginsin?"
              placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} />
          </InsetGroup>
          <InsetGroup title="Profil rengi">
            <View style={styles.swatches}>{accents.map((item) => <Pressable key={item.color} accessibilityRole="button" accessibilityLabel={item.name}
              accessibilityState={{ selected: accent === item.color }} onPress={() => { haptics.selection(); setAccent(item.color); }}
              style={[styles.swatch, { backgroundColor: item.color }, accent === item.color && styles.swatchOn]}>
              {accent === item.color ? <Ionicons name="checkmark" color={colors.onDark} size={22} /> : null}
            </Pressable>)}</View>
          </InsetGroup>
          {editError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{editError}</Text> : null}
          <GlassButton title="Değişiklikleri kaydet" icon="checkmark" busy={pickingPhoto} onPress={saveProfile} />
        </View>
      </Sheet>
      {panel === 'share' ? <ProfileShareSheet name={profileName} photo={profilePhotoUri} bio={profileBio} design={passportStyle}
        visits={visited.length} cityCount={cityCount} badges={recentBadges} showcase={showcase} onClose={close} /> : null}
      {panel === 'premium' ? <Sheet title="Üyelik" visible onClose={close} swipeToClose><PremiumPanel /></Sheet> : null}
      <SettingsSheet visible={panel === 'settings'} onClose={close} onEditProfile={showEdit} />
      <AddDiscoveryModal visible={panel === 'add'} region={region} onClose={close} onSubmit={addDiscovery} />
    </>
  );
}

function TrashButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress}
    style={({ pressed }) => [styles.trash, pressed && styles.pressed]}>
    <Ionicons name="trash-outline" size={18} color="#E5484D" />
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  dim: { opacity: 0.4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#3C3C431F' },
  bleed: { marginHorizontal: -glass.gutter, flexGrow: 0 },
  shelf: { paddingHorizontal: glass.gutter, gap: 12 },

  // Kapak
  cover: { width: '100%', overflow: 'hidden', backgroundColor: '#161A17' },
  coverButtons: { position: 'absolute', right: glass.gutter, flexDirection: 'row', gap: 10 },
  coverCaption: { position: 'absolute', left: glass.gutter, maxWidth: '52%', borderRadius: 16, paddingHorizontal: 11, paddingVertical: 7 },
  coverCaptionRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coverCaptionText: { color: colors.onDark, fontSize: 13, fontWeight: '600' },
  portrait: { position: 'absolute', bottom: 6, alignSelf: 'center', width: 112, height: 112, borderRadius: 56, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.background,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  portraitImage: { width: '100%', height: '100%' },
  initials: { color: colors.onDark, fontSize: 38, fontWeight: '800', letterSpacing: -0.5 },

  // Kimlik
  identity: { alignItems: 'center', gap: 10, marginTop: 6 },
  name: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.8, color: colors.ink, textAlign: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  bio: { fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center', maxWidth: 420 },
  edit: { alignSelf: 'stretch', marginTop: 4 },

  stats: { flexDirection: 'row', gap: 8, marginTop: 22 },

  // Türkiye ilerlemesi
  coverage: { marginTop: 14, borderRadius: glass.tile, padding: 18, gap: 10, overflow: 'hidden' },
  coverageHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  coverageEyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: colors.muted },
  coverageCount: { fontSize: 40, lineHeight: 46, fontWeight: '800', letterSpacing: -1.2, color: colors.ink, fontVariant: ['tabular-nums'] },
  coverageOf: { fontSize: 18, fontWeight: '600', letterSpacing: 0, color: colors.muted },
  passportIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#78788029', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  coverageNote: { fontSize: 13, color: colors.muted },

  chips: { marginTop: 22, marginBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  group: { borderRadius: glass.group, backgroundColor: '#FFFFFF', overflow: 'hidden' },

  passport: { marginTop: 14, borderRadius: glass.tile, overflow: 'hidden' },
  badgeShelf: { flexDirection: 'row', gap: 10 },
  badgeCell: { flex: 1, minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderRadius: glass.tile, overflow: 'hidden' },
  badgeName: { fontSize: 13, fontWeight: '600', color: colors.ink, textAlign: 'center' },

  // Alt sayfalar
  sheet: { gap: 16, paddingBottom: 12 },
  passportBanner: { borderRadius: glass.tile, overflow: 'hidden' },
  sheetCard: { borderRadius: glass.group, backgroundColor: '#FFFFFF', padding: 18, gap: 8 },
  sheetNote: { fontSize: 14, lineHeight: 20, color: colors.muted },
  searchField: { minHeight: 48, borderRadius: 24, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontSize: 17, color: colors.ink, paddingVertical: 10 },
  searchCount: { fontSize: 13, fontWeight: '600', color: colors.muted, fontVariant: ['tabular-nums'] },
  pickRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, minHeight: 64 },
  pickThumb: { width: 44, height: 44, borderRadius: 11, overflow: 'hidden' },
  pickBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 12, paddingRight: 14, paddingVertical: 10, minHeight: 64 },
  pickTitle: { fontSize: 16, fontWeight: '600', color: colors.ink },
  pickMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  noteRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14 },
  noteThumb: { width: 44, height: 44, borderRadius: 11, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#B4475A' },
  noteImage: { width: '100%', height: '100%' },
  notePlace: { flexDirection: 'row', alignItems: 'center', paddingRight: 14 },
  trash: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E5484D14' },

  editHead: { alignItems: 'center', gap: 12, paddingTop: 4 },
  editPortrait: { width: 104, height: 104, borderRadius: 52, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  editCamera: { position: 'absolute', right: 6, bottom: 6, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#00000073' },
  editActions: { flexDirection: 'row', gap: 8 },
  input: { minHeight: 50, paddingHorizontal: 16, color: colors.ink, fontSize: 17 },
  multiline: { minHeight: 104, paddingTop: 14, paddingBottom: 14, textAlignVertical: 'top' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 14 },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 3, borderColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  error: { color: '#E5484D', fontSize: 14, textAlign: 'center' },
});
