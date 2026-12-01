import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useScrollToTop } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { CityBadge } from '../components/CityBadge';
import { CityBadgeCollection } from '../components/CityBadgeCollection';
import { CartoonIcon } from '../components/CartoonIcon';
import { DiscoveryRow } from '../components/DiscoveryRow';
import { PassportBanner } from '../components/PassportAppearance';
import { ProfilePassportCover, ProfilePlaceCollection, ProfileSections } from '../components/ProfileShowcase';
import { ProfileHero, RecentVisits, ShowcaseGrid } from '../components/ProfileHero';
import type { ProfileSection } from '../components/ProfileShowcase';
import { PassportDesigner } from '../components/PassportDesigner';
import { ProfileShareSheet } from '../components/ProfileShareSheet';
import { PremiumPanel } from '../components/PremiumPanel';
import { usePremium } from '../context/PremiumContext';
import { ActionButton, IconButton, Screen, SectionHeading, StatusCard, ui } from '../components/ScreenKit';
import { Sheet } from '../components/Sheet';
import { useDiscovery } from '../context/DiscoveryContext';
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
import { brand, colors, radius, spacing, type } from '../theme';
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

  return (
    <>
      <Screen ref={scroll} ambient="aurora" title={profileName || 'Profil'}
        titleAction={<IconButton icon="settings-outline" label="Ayarlar" onPress={() => setPanel('settings')} />}
        hero={<ProfileHero name={profileName} bio={profileBio} uri={profilePhotoUri} accent={profileAccent}
          coverPlace={heroCover} region={region} visited={visited.length} stats={heroStats}
          provinces={visitedProvinces.length} onProvinces={openPassport}
          onEdit={showEditRef} onShare={openShare} onSettings={openSettings} />}>
        {/* Kapak fotoğrafı koyu: en üstteyken saat/pil beyaz; kaydırınca Screen koyuya çevirir. */}
        {focused ? <StatusBar style="light" /> : null}
        <View style={styles.main}>
          <ProfileSections value={section} onChange={setSection} />

          {section === 'showcase' ? <View style={styles.tabContent}>
            {showcase.length ? <View style={styles.section}>
              <SectionHeading title="Vitrinim" action={<Pressable accessibilityRole="button" accessibilityLabel="Vitrini düzenle"
                onPress={openShowcase} style={styles.smallAction}><Text style={styles.smallActionText}>Düzenle</Text></Pressable>} />
              <ShowcaseGrid places={showcase} onOpen={openPlace} />
            </View> : <Pressable accessibilityRole="button" accessibilityLabel="Vitrinine yer ekle" onPress={openShowcase}
              style={({ pressed }) => [styles.emptyShowcase, pressed && ui.pressed]}>
              <View style={styles.addIcon}><CartoonIcon name="heart" size={37} /></View>
              <View style={ui.flex}>
                <Text style={ui.itemTitle}>Vitrinini oluştur</Text>
                <Text style={ui.muted}>Favori yerlerini profiline sabitle.</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.muted} />
            </Pressable>}

            {visited.length ? <View style={styles.section}>
              <SectionHeading title="Son gittiklerim" action={visited.length > 5 ? <Pressable accessibilityRole="button" accessibilityLabel="Tüm gittiğim yerler"
                onPress={() => setPanel('visited')} style={styles.smallAction}><Text style={styles.smallActionText}>Tümü</Text></Pressable> : undefined} />
              <RecentVisits places={recentVisits} onOpen={openPlace} />
            </View> : null}

            {nearby.length ? <View style={styles.section}>
              <SectionHeading title="Yakın keşifler" action={<Pressable accessibilityRole="button" accessibilityLabel="Haritada keşfet"
                onPress={openMap} style={styles.smallAction}><Text style={styles.smallActionText}>Haritaya bak</Text></Pressable>} />
              <ProfilePlaceCollection places={nearby} featured={!showcase.length} onOpen={openPlace} />
            </View> : <View style={styles.group}>
              <ProfileLink title="Haritada keşfet" icon="compass-outline" detail={region} onPress={openMap} />
            </View>}
            <View style={styles.group}>
              <ProfileLink title="Yeni keşif notu" icon="add-outline" onPress={() => setPanel('add')} />
            </View>
          </View> : null}

          {section === 'passport' ? <View style={styles.tabContent}>
            <ProfilePassportCover design={passportStyle} provinces={visitedProvinces.length} stamps={earnedCount} onOpen={() => setPanel('passport')} />
            <View style={styles.group}>
              <ProfileLink title="Kapak ve çerçeve" icon="color-palette-outline" divided onPress={() => setPanel('design')} />
              <ProfileLink title="Şehir rozetleri" icon="ribbon-outline" count={cityProgress.size} onPress={() => setPanel('badges')} />
            </View>
            {recentBadges.length ? <View style={styles.section}>
              <SectionHeading title="Son rozetler" />
              <View style={styles.badgeShelf}>
                {recentBadges.map((city) => <Pressable key={city.id} accessibilityRole="button" accessibilityLabel={city.name + ' rozeti'}
                  onPress={() => setPanel('badges')} style={({ pressed }) => [styles.badgeCell, pressed && ui.pressed]}>
                  <CityBadge city={city} earned size={48} />
                  <Text style={ui.muted} numberOfLines={2}>{city.name}</Text>
                </Pressable>)}
              </View>
            </View> : null}
          </View> : null}

          {section === 'archive' ? <View style={styles.tabContent}>
            <View style={styles.group}>
              {archiveSections.map((item, index) => <ProfileLink key={item.id} title={item.title} icon={item.icon}
                count={archiveCounts[item.id]} divided={index < archiveSections.length - 1} onPress={() => setPanel(item.id)} />)}
            </View>
            <View style={styles.group}>
              <ProfileLink title="Veyora Plus" detail={premiumActive ? 'Üyeliğin etkin' : 'Gezi dosyaları ve GPX aktarımı'}
                icon="sparkles-outline" onPress={() => setPanel('premium')} />
            </View>
          </View> : null}
        </View>
      </Screen>

      <Sheet title={panel === 'design' ? 'Pasaportu tasarla' : 'Gezgin pasaportu'} visible={passportOpen} onClose={close} swipeToClose
        onBack={panel === 'design' ? () => setPanel('passport') : undefined}>
        {panel === 'design' ? (
          <PassportDesigner value={passportStyle} name={profileName} uri={profilePhotoUri}
            onSave={(next) => { updatePassportStyle(next); setPanel('passport'); }} />
        ) : (
          <View style={styles.section}>
            <View style={styles.passportBanner}><PassportBanner cover={passportStyle.cover} compact /></View>
            <ActionButton secondary title="Kapak ve çerçeveyi değiştir" icon="color-palette-outline" onPress={() => setPanel('design')} />

            <SectionHeading title="Türkiye’de ziyaretlerin" />
            <View style={[styles.group, styles.coverage]}>
              <Text style={styles.coverageCount}>{visitedProvinces.length}<Text style={styles.coverageOf}> / 81 il</Text></Text>
              <View style={styles.coverageTrack}>
                <View style={[styles.coverageFill, { width: (visitedProvinces.length / provinces.length) * 100 + '%', backgroundColor: profileAccent }]} />
              </View>
              {visitedProvinces.length ? (
                <Text style={styles.bio}>{visitedProvinces.map((item) => item.name).join(' · ')}</Text>
              ) : <Text style={ui.muted}>Gittiğin yerleri haritada işaretlediğinde iller burada birikir.</Text>}
            </View>
            <View style={styles.group}>
              <ProfileLink title={timeline.busy ? 'Geçmiş aktarılıyor…' : 'Google Haritalar geçmişini aktar'} icon="time-outline"
                detail={travelPoints.length ? travelPoints.length.toLocaleString('tr-TR') + ' konum noktası aktarıldı' : undefined}
                disabled={timeline.busy} onPress={timeline.start} />
            </View>

            <SectionHeading title="Mühürler" />
            <View style={styles.group}>
              {stamps.map((stamp, index) => <View key={stamp.id} style={[styles.stampRow, index < stamps.length - 1 && styles.divided]}
                accessible accessibilityLabel={stamp.title + (stamp.earned ? ', kazanıldı. ' : ', kilitli. ') + stamp.detail}>
                <View style={styles.rowIcon}><Ionicons name={stamp.earned ? stamp.icon : 'lock-closed-outline'} size={19}
                  color={stamp.earned ? stamp.color : colors.muted} /></View>
                <View style={ui.flex}><Text style={ui.itemTitle}>{stamp.title}</Text><Text style={ui.muted}>{stamp.detail}</Text></View>
                {stamp.earned ? <Ionicons name="checkmark-circle" size={20} color={colors.green} /> : null}
              </View>)}
            </View>
          </View>
        )}
      </Sheet>
      <CityBadgeCollection progress={cityProgress} visible={panel === 'badges'} onClose={close} onPlace={openPlace} />

      <Sheet title="Vitrini düzenle" visible={panel === 'showcase'} onClose={close} swipeToClose>
        <View style={styles.section}>
          <Text style={ui.muted}>{showcase.length} / 6 yer seçili</Text>
          <TextInput accessibilityLabel="Vitrine yer ara" placeholder="Yer ara" placeholderTextColor={colors.muted}
            value={showcaseSearch} onChangeText={setShowcaseSearch} style={styles.input} />
          {matchingShowcase.length ? <View style={styles.group}>{matchingShowcase.map((place, index) => {
            const pinned = showcaseSet.has(place.id);
            const limitReached = !pinned && showcase.length >= 6;
            return <Pressable key={place.id} accessibilityRole="checkbox" accessibilityState={{ checked: pinned, disabled: limitReached }}
              accessibilityLabel={place.name} disabled={limitReached} style={[styles.link, index < matchingShowcase.length - 1 && styles.divided]}
              onPress={() => { haptics.selection(); toggleProfileShowcase(place); }}>
              <View style={styles.rowIcon}><Ionicons name={place.icon} size={18} color={brand.goldInk} /></View>
              <View style={ui.flex}><Text style={ui.itemTitle}>{place.name}</Text><Text style={ui.muted}>{place.district}</Text></View>
              <Ionicons name={pinned ? 'checkmark-circle' : 'ellipse-outline'} color={pinned ? colors.green : colors.muted} size={22} />
            </Pressable>;
          })}</View> : <StatusCard icon="search-outline" title="Uygun yer bulunamadı" detail="Yakın keşiflerden veya kaydettiğin yerlerden seçim yapabilirsin." />}
        </View>
      </Sheet>

      <Sheet title={archive?.title ?? 'Arşiv'} visible={Boolean(archive)} onClose={close} swipeToClose>
        {panel === 'places' && (saved.length ? <View style={styles.group}>{saved.map((place, index) =>
          <DiscoveryRow key={place.id} place={place} saved last={index === saved.length - 1} onSave={() => toggleSaved(place.id)}
            onOpen={() => openPlace(place)} />
        )}</View> : <StatusCard icon="bookmark-outline" title="Henüz yer kaydetmedin" detail="Haritada veya Akış’ta yer işaretine dokun." />)}
        {panel === 'routes' && (routeCount ? <View style={styles.group}>
          {savedUserRoutes.map((route, index) => <RouteRow key={route.id} title={route.title} meta={route.mode + ' · ' + route.distance + ' · ' + route.duration}
            divided={index < routeCount - 1} onOpen={() => { requestSavedRoutePlan(route); openMap(); }}
            onRemove={() => { haptics.warning(); removeSavedRoute(route.id); showUndo('“' + route.title + '” silindi', () => addSavedRoute(route)); }} />)}
          {olderRoutes.map((route, index) => <RouteRow key={route.id} title={route.title} meta="Örnek rota" divided={index < olderRoutes.length - 1}
            onOpen={() => { requestRoutePlan(route.id); openMap(); }} onRemove={() => toggleSavedRoute(route.id)} />)}
        </View> : <StatusCard icon="navigate-outline" title="Henüz rota kaydetmedin" detail="Haritada bir rota oluşturup kaydedebilirsin."
          action={<ActionButton secondary icon="map-outline" title="Rota planla" onPress={() => { requestRoutePlan(); openMap(); }} />} />)}
        {panel === 'visited' && (visited.length ? <View style={styles.group}>{visited.map((place, index) =>
          <DiscoveryRow key={place.id} place={place} visited saved={savedIds.has(place.id)} last={index === visited.length - 1}
            onSave={() => toggleSaved(place.id)} onOpen={() => openPlace(place)} />
        )}</View> : <StatusCard icon="flag-outline" title="Henüz ziyaret işaretlemedin" detail="Bir yerin ayrıntısında “Buraya gittim”e dokun." />)}
        {panel === 'notes' && (archiveCounts.notes ? <View style={styles.group}>
          {photoNotes.map((post, index) => {
            const title = post.title || (post.photoUri ? 'Fotoğraf notu' : 'Keşif notu');
            return <View key={post.id} style={[styles.photoNote, (index < photoNotes.length - 1 || userPlaces.length > 0) && styles.divided]}>
              <View style={styles.noteThumb}>
                {post.photoUri ? <Image source={{ uri: post.photoUri }} style={styles.noteImage} resizeMode="cover" accessible={false} />
                  : <Ionicons name="reader-outline" color={brand.navy} size={21} />}
              </View>
              <View style={ui.flex}>
                <Text style={ui.itemTitle} numberOfLines={2}>{title}</Text>
                {post.text || post.location ? <Text style={ui.muted} numberOfLines={3}>{post.text || post.location}</Text> : null}
              </View>
              <IconButton icon="trash-outline" label={title + ' sil'} onPress={() => confirmDelete(title, () => removeFeedPost(post.id))} />
            </View>;
          })}
          {userPlaces.map((place, index) =>
          <View key={place.id} style={[styles.noteRow, index < userPlaces.length - 1 && styles.divided]}>
            <View style={ui.flex}>
              <DiscoveryRow place={place} saved={savedIds.has(place.id)} last
                onSave={() => toggleSaved(place.id)} onOpen={() => openPlace(place)} />
            </View>
            <IconButton icon="trash-outline" label={place.name + ' notunu sil'} onPress={() => confirmDelete(place.name, () => removeDiscovery(place.id))} />
          </View>
        )}</View> : <StatusCard icon="journal-outline" title="Henüz keşif notun yok" detail="Profil veya Akış’tan yeni bir not ekleyebilirsin." />)}
      </Sheet>

      <Sheet title="Profili düzenle" visible={panel === 'edit'} onClose={close}>
        <View style={styles.form}>
          <View style={styles.choices}>
            {photo ? <Image source={{ uri: photo }} style={styles.preview} /> : null}
            <ActionButton secondary busy={pickingPhoto} icon="image-outline" title={photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'} onPress={choosePhoto} />
            {photo ? <IconButton icon="trash-outline" label="Profil fotoğrafını kaldır" onPress={() => { setPhoto(null); setPhotoChanged(true); }} /> : null}
          </View>
          <Text style={ui.itemTitle}>Ad</Text>
          <TextInput accessibilityLabel="Ad" value={name} onChangeText={setName} maxLength={48} style={styles.input} />
          <Text style={ui.itemTitle}>Hakkında</Text>
          <TextInput accessibilityLabel="Hakkında" value={bio} onChangeText={setBio} multiline maxLength={160} style={[styles.input, styles.multiline]} />
          <Text style={ui.itemTitle}>Profil rengi</Text>
          <View style={styles.choices}>{accents.map((item) => <Pressable key={item.color} accessibilityRole="button" accessibilityLabel={item.name}
            accessibilityState={{ selected: accent === item.color }} onPress={() => setAccent(item.color)} style={[styles.swatch, { backgroundColor: item.color }]}>
            {accent === item.color ? <Ionicons name="checkmark" color={colors.onDark} size={22} /> : null}
          </Pressable>)}</View>
          {editError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{editError}</Text> : null}
          <ActionButton title="Değişiklikleri kaydet" icon="checkmark" busy={pickingPhoto} onPress={saveProfile} />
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

function ProfileLink({ title, icon, detail, count, divided, disabled, onPress }: {
  title: string; icon: IconName; detail?: string; count?: number; divided?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[title, detail, count?.toLocaleString('tr-TR')].filter(Boolean).join(', ')}
      accessibilityState={disabled ? { disabled: true, busy: true } : undefined}
      disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.link, divided && styles.divided, pressed && ui.pressed]}>
      <View style={styles.rowIcon} accessible={false}><Ionicons name={icon} size={19} color={colors.greenDark} /></View>
      <View style={ui.flex}>
        <Text style={ui.itemTitle}>{title}</Text>
        {detail ? <Text style={ui.muted}>{detail}</Text> : null}
      </View>
      {count !== undefined ? <Text style={styles.count}>{count.toLocaleString('tr-TR')}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

function RouteRow({ title, meta, onOpen, onRemove, divided }: {
  title: string; meta: string; onOpen: () => void; onRemove: () => void; divided?: boolean;
}) {
  return (
    <View style={[styles.routeRow, divided && styles.divided]}>
      <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [styles.routeLink, pressed && ui.pressed]}>
        <View style={styles.rowIcon}><Ionicons name="navigate-outline" size={19} color={colors.greenDark} /></View>
        <View style={ui.flex}><Text style={ui.itemTitle}>{title}</Text><Text style={ui.muted}>{meta}</Text></View>
      </Pressable>
      <IconButton icon="trash-outline" label={title + ' rotasını kaldır'} onPress={onRemove} />
    </View>
  );
}

const styles = StyleSheet.create({
  photoNote: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  noteThumb: { width: 52, height: 52, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: brand.goldWash },
  noteImage: { width: '100%', height: '100%' },
  main: { width: '100%', maxWidth: 610, alignSelf: 'center', gap: spacing.md },
  section: { gap: spacing.sm },
  group: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { ...type.title, color: brand.navy, fontSize: 24 },
  tabContent: { gap: spacing.md },
  addIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: brand.goldWash, alignItems: 'center', justifyContent: 'center' },
  badgeShelf: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badgeCell: { minWidth: 78, flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: spacing.sm,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  smallAction: { paddingHorizontal: spacing.sm, minHeight: 40, justifyContent: 'center' },
  smallActionText: { ...type.caption, fontWeight: '700', color: brand.goldInk },
  emptyShowcase: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderColor: brand.gold, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg },
  bio: { ...type.body, color: colors.muted, marginTop: spacing.xxs },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 55, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowIcon: { width: 36, height: 36, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleMint },
  count: { ...type.caption, color: colors.muted, fontVariant: ['tabular-nums'] },
  passportBanner: { borderRadius: radius.lg, overflow: 'hidden' },
  coverage: { padding: spacing.md, gap: spacing.xs },
  coverageCount: { ...type.display, color: colors.ink },
  coverageOf: { ...type.headline, color: colors.muted },
  coverageTrack: { height: 6, borderRadius: 3, backgroundColor: colors.paperDeep, overflow: 'hidden' },
  coverageFill: { height: 6, borderRadius: 3 },
  stampRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 55, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  noteRow: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.xs },
  routeRow: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  routeLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  form: { gap: spacing.xs },
  choices: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs, marginVertical: spacing.xs },
  preview: { height: 56, width: 56, borderRadius: 28 },
  input: { minHeight: 50, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    paddingHorizontal: spacing.md, color: colors.ink, fontSize: 17 },
  multiline: { minHeight: 96, paddingTop: spacing.sm, textAlignVertical: 'top' },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  error: { color: '#A64436', fontSize: 14 },
});
