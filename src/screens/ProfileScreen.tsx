import { JourneyLink } from '../features/journey/JourneyLink';
import { ProfileCover } from '../components/profile/ProfileCover';
import { useAuth } from '../context/AuthContext';
import { useStored } from '../features/storage';
import { windowLayout } from '../components/windowLayout';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useRoute, useScrollToTop } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { CityBadge } from '../components/CityBadge';
import { CityBadgeCollection } from '../components/CityBadgeCollection';
import { EmptyState, Group, Heading, PlaceCard, PlaceImage, PlaceRow, Row } from '../components/ProfileUI';
import { PassportBanner } from '../components/PassportAppearance';
import { PremiumPanel } from '../components/PremiumPanel';
import { usePremium } from '../context/PremiumContext';
import { useGlassMode } from '../components/Glass';
import { TravelButton as Button, TravelIconButton as IconButton, TravelMaterial, TravelPanel, TravelScreen, TravelTabs, travel } from '../components/TravelUI';
import { ProfileEditPanel } from '../components/profile/ProfileEditPanel';
import { Stagger } from '../components/motion';
import { Sheet } from '../components/Sheet';
import { FriendsCard } from '../components/social/FriendsCard';
import { DiscoverNotifications } from '../components/DiscoverNotifications';
import { useKeepMounted } from '../components/useKeepMounted';
import { useSocial } from '../context/SocialContext';
import { useRemoteFeed } from '../services/social/useRemoteFeed';
import type { SocialPerson } from '../services/social/api';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { collectCityBadges } from '../data/cityBadges';
import { getPlaceCoordinates, places } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import { provinces } from '../data/provinces';
import { routeExamples } from '../data/routes';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { haptics } from '../services/haptics';
import { storePhoto } from '../services/localPhotos';
import { provincesFromPoints } from '../services/timelineImport';
import { useCurrentLocation } from '../services/currentLocation';
import { provinceNameAt } from '../data/provinceLocation';

import { t, tx } from '../i18n';
const passportArt = require('../../assets/experience/orvian-passport-clay.webp');
const defaultAccent = '#146957';
const { ink, muted, line, accent: profileTint } = travel;
const MEMORY_PAGE = 18;
const emptyPlaceIndex = new Map<string, Place>();
const galleryTabs = ['memories', 'shares'] as const;
const galleryLabels = { memories: 'Anılar', shares: 'Paylaşımlar' };
const galleryIcons = { memories: 'images-outline', shares: 'albums-outline' } as const;
const accents = [
  { color: defaultAccent, name: 'Orman' },
  { color: '#365C8A', name: 'Deniz' },
  { color: '#A64436', name: 'Mercan' },
  { color: '#6A4E91', name: 'Lavanta' },
  { color: '#89571C', name: 'Toprak' },
  { color: '#D9622B', name: 'Gün batımı' },
  { color: '#5B39B8', name: 'Orvian' },
  { color: '#23305C', name: 'Gece' },
];

const archiveSections = [
  { id: 'places', title: 'Kaydedilen yerler', icon: 'bookmark-outline' },
  { id: 'routes', title: 'Kaydedilen rotalar', icon: 'navigate-outline' },
  { id: 'visited', title: 'Gittiğim yerler', icon: 'footsteps-outline' },
  { id: 'notes', title: 'Keşif notlarım', icon: 'journal-outline' },
] as const;

type ArchiveSection = typeof archiveSections[number]['id'];
type Panel = ArchiveSection | 'passport' | 'design' | 'badges' | 'edit' | 'settings' | 'share' | 'add' | 'premium' | 'showcase' | 'memories' | 'memory' | 'routeNotes' | 'inbox' | 'chat' | 'tools';
type Memory = { kind: 'place'; place: Place } | { kind: 'note'; post: FeedPost };
type Stamp = { id: string; title: string; detail: string; icon: IconName; earned: boolean };

function recentMemories(photos: FeedPost[], visited: Place[], limit: number): Memory[] {
  const items = photos.slice(0, limit).map((post): Memory => ({ kind: 'note', post }));
  for (let index = visited.length - 1; index >= 0 && items.length < limit; index--) {
    items.push({ kind: 'place', place: visited[index] });
  }
  return items;
}

export function travelerLevel(visited: number) {
  if (visited >= 50) return { title: 'Usta kâşif', next: undefined };
  if (visited >= 20) return { title: 'Kâşif', next: 50 };
  if (visited >= 8) return { title: 'Gezgin', next: 20 };
  if (visited >= 1) return { title: 'Yolcu', next: 8 };
  return { title: 'Yeni gezgin', next: 1 };
}

// Navigation focus changes should not re-render the journal, passport and all
// of the edit panels. Only propagate data the profile is actually displaying.
export function ProfileScreen() {
  const route = useRoute<RouteProp<RootTabParamList, 'Profil'>>();
  const [gallery, setGallery] = useState<'memories' | 'shares'>('memories');
  const focused = useIsFocused();
  // Profildeki konum SENİN bulunduğun il. Eskiden Keşfet'te o an seçili bölge (region) yazıyordu: Manisa'ya bakınca
  // profilde "Manisa" görünüyordu. Konum bilinmiyorsa satırda yalnız kullanıcı adı kalır.
  const { location: here } = useCurrentLocation(!focused);
  const hereKey = here ? here.latitude.toFixed(2) + ',' + here.longitude.toFixed(2) : '';
  const homeProvince = useMemo(() => {
    if (!hereKey) return '';
    const [latitude, longitude] = hereKey.split(',').map(Number);
    return provinceNameAt({ latitude, longitude }, '');
  }, [hereKey]);
  return <>
    {focused ? <StatusBar style="dark" /> : null}
    <ProfileContent homeProvince={homeProvince} openArchive={!!(focused && route.params?.openArchive)}
      gallery={gallery} setGallery={setGallery} showShares={focused && gallery === 'shares'} />
  </>;
}

function SettingsAction({ active, floating, open }: { active: boolean; floating?: boolean; open: () => void }) {
  const focused = useIsFocused();
  return <IconButton animate={focused && active} icon="settings-outline" label={t('Ayarlar')} floating={floating} onPress={open} />;
}

const ProfileContent = memo(function ProfileContent({ homeProvince, gallery, setGallery, showShares, openArchive }: {
  homeProvince: string; gallery: 'memories' | 'shares'; setGallery: (value: 'memories' | 'shares') => void;
  showShares: boolean; openArchive: boolean;
}) {
  const { active: premiumActive } = usePremium();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList, 'Profil'>>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scroll);
  const {
    region, userPlaces, catalogPlaces, savedPlaceIds, toggleSaved, visitedPlaceIds, trips, likedPostIds, savedRouteIds, toggleSavedRoute,
    savedUserRoutes, removeSavedRoute, addSavedRoute, addDiscovery, removeDiscovery, userPosts, removeFeedPost,
    profileName, profileBio, profilePhotoUri, profileAccent,
    updateProfile, passportStyle, updatePassportStyle, coordsVersion,
    requestRoutePlan, requestSavedRoutePlan, travelPoints,
  } = useDiscovery();
  const { showUndo } = useUndo();
  const social = useSocial();
  const myFeed = useRemoteFeed('mine', social.enabled && social.status === 'ready', showShares);
  const [panel, setPanel] = useState<Panel>();
  const [chatPeer, setChatPeer] = useState<SocialPerson>();
  const [memoryPost, setMemoryPost] = useState<FeedPost>();
  const [memoryFromList, setMemoryFromList] = useState(false);
  const [memoryLimit, setMemoryLimit] = useState(MEMORY_PAGE);
  const settingsOpened = useKeepMounted(panel === 'settings', 1000);
  const sheetAction = useRef<(() => void) | null>(null);
  // Geziler → "Kaydedilenler": kayıtlı yerler listesi (eskiden Arşiv sekmesine kaydırıyordu; sekme 3 Aralık'ta kaldırıldı).
  useEffect(() => {
    if (!openArchive) return;
    setPanel('places');
    navigation.setParams({ openArchive: undefined });
  }, [openArchive, navigation]);
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { split, canvas, gap } = windowLayout(screenWidth - insets.left - insets.right, fontScale);
  const frame = split ? Math.floor((canvas - 36 - gap) / 2) + 36 : canvas;
  // Paylaşım karesi: 3 sütun, sayfa kenar boşluğu 20 + aralıklar 5 (aspectRatio yerine açık ölçü; iOS'ta kare çökmesin).
  const sharedSize = Math.floor((frame - 46) / 3);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const { account } = useAuth();
  const [cover, setCover] = useStored<number>('profile.cover.' + account?.id, 0);
  const [coverDraft, setCoverDraft] = useState(0);
  const [accent, setAccent] = useState(profileAccent);
  const [photo, setPhoto] = useState<string | null | undefined>();
  const [photoChanged, setPhotoChanged] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [editError, setEditError] = useState('');
  // PERFORMANS (1 Aralık 2026, telefonda ölçülerek): açılış 92 ms idi. Her çizimde vitrin adayları (Türkçe arama
  // normalleştirmesiyle), 81 il süzgeci, rozet ve sayılar baştan hesaplanıyordu; hepsi memo. Vitrin adayları yalnız
  // vitrin sayfası açıkken hesaplanır. Kapak bileşenine giden istatistikler ve geri çağrılar sabit.
  const needsPlaces = Boolean(savedPlaceIds.length || visitedPlaceIds.length || memoryPost?.placeId);
  const all = useMemo(() => needsPlaces ? new Map([...places, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])) : emptyPlaceIndex,
    [catalogPlaces, userPlaces, needsPlaces]);
  const savedIds = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const visitedSet = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);
  const saved = useMemo(() => savedPlaceIds.flatMap((id) => { const place = all.get(id); return place ? [place] : []; }), [all, savedPlaceIds]);
  const olderRoutes = useMemo(() => routeExamples.filter((item) => savedRouteIds.includes(item.id)), [savedRouteIds]);
  const visited = useMemo(() => visitedPlaceIds.flatMap((id) => {
    const place = all.get(id);
    return place ? [place] : [];
  }), [all, visitedPlaceIds]);
  const cityProgress = useMemo(() => collectCityBadges(visited), [visited, coordsVersion]);
  const recentBadges = useMemo(() => Array.from(cityProgress.values(), ({ city }) => city).reverse().slice(0, 3), [cityProgress]);
  const photoPosts = useMemo(() => userPosts.filter((post) => Boolean(post.photoUri)), [userPosts]);
  const memoryPreview = useMemo(() => recentMemories(photoPosts, visited, 4), [photoPosts, visited]);
  const galleryOpen = panel === 'memories';
  const memoryPage = useMemo(() => galleryOpen ? recentMemories(photoPosts, visited, memoryLimit) : [],
    [galleryOpen, memoryLimit, photoPosts, visited]);
  const memoryCount = photoPosts.length + visited.length;
  const routeNotesOpen = panel === 'routeNotes';
  const routeNotes = useMemo(() => routeNotesOpen ? trips.filter((trip) => trip.notes.trim() || trip.days.some((day) => day.note.trim())) : [],
    [routeNotesOpen, trips]);
  const timelineProvinces = useMemo(() => provincesFromPoints(travelPoints), [travelPoints]);
  const visitedProvinces = useMemo(() => provinces.filter((item) => cityProgress.has('tr-' + item.plate) || timelineProvinces.has(item.name)), [cityProgress, timelineProvinces]);
  const cityCount = useMemo(() => new Set([...cityProgress.keys(), ...visitedProvinces.map((item) => 'tr-' + item.plate)]).size, [cityProgress, visitedProvinces]);
  const routeCount = savedUserRoutes.length + olderRoutes.length;
  const photoNotes = useMemo(() => userPosts.filter((post) => !post.placeId), [userPosts]);
  const archiveCounts = { places: saved.length, routes: routeCount, visited: visited.length, notes: userPlaces.length + photoNotes.length };
  const plannedDays = useMemo(() => trips.reduce((sum, trip) => sum + trip.days.filter((day) => day.placeIds.length).length, 0), [trips]);
  const stamps: Stamp[] = [
    { id: 'first-save', title: 'İlk iz', detail: 'Bir yer kaydet', icon: 'bookmark', earned: saved.length >= 1 },
    { id: 'explorer', title: 'Kâşif', detail: 'Kendi keşfini ekle', icon: 'sparkles', earned: userPlaces.length >= 1 },
    { id: 'traveler', title: 'Yolcu', detail: '3 yere git', icon: 'footsteps', earned: visited.length >= 3 },
    { id: 'wanderer', title: 'Gezgin', detail: '10 yere git', icon: 'earth', earned: visited.length >= 10 },
    { id: 'planner', title: 'Planlayıcı', detail: 'Bir gezi oluştur', icon: 'airplane', earned: trips.length >= 1 },
    { id: 'itinerary', title: 'Programcı', detail: '3 günü doldur', icon: 'calendar', earned: plannedDays >= 3 },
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
    { label: 'Ziyaret', icon: 'location-outline' as const, value: visited.length, onPress: openPanel('visited') },
    { label: 'Şehir', icon: 'business-outline' as const, value: cityCount, onPress: openPanel('badges') },
    { label: 'Rota', icon: 'git-branch-outline' as const, value: routeCount, onPress: openPanel('routes') },
    { label: 'Kayıt', icon: 'bookmark-outline' as const, value: saved.length, onPress: openPanel('places') },
  ], [visited.length, cityCount, routeCount, saved.length, openPanel]);

  function showEdit() {
    setName(profileName);
    setBio(profileBio);
    setCoverDraft(cover);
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
  const openSettings = useCallback(() => setPanel('settings'), []);
  const openInbox = useMemo(() => openPanel('inbox'), [openPanel]);
  const openChat = useCallback((friend: SocialPerson) => { setChatPeer(friend); setPanel('chat'); }, []);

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
      setCover(coverDraft);
      haptics.success();
      close();
    } catch {
      setEditError('Fotoğraf kaydedilemedi. Başka bir fotoğraf seçebilirsin.');
    }
  }

  const openPlace = useCallback((place: Place) => {
    if (!getPlaceCoordinates(place)) {
      Alert.alert(t('Konum bilgisi bulunamadı'), t('Bu yerin haritadaki konumu henüz eklenmemiş.'));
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
    Alert.alert(t('Keşif notu silinsin mi?'), title + ' ve ekli fotoğraf bu cihazdan kaldırılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => { haptics.success(); remove(); } },
    ]);
  }


  const memoryWidth = Math.max(119, Math.min(169, (Math.min(screenWidth, 740) - 42) / 2.55));
  const journalWidth = Math.max(90, Math.floor((frame - 44) / 2));
  const wrapStats = fontScale >= 1.35;
  const detailsVisible = panel === 'memories' || panel === 'memory';
  const memoryPlace = memoryPost?.placeId ? all.get(memoryPost.placeId) : undefined;
  const level = travelerLevel(visited.length);
  const coverage = visitedProvinces.length / provinces.length;
  const SettingsSheet = settingsOpened ? (require('./SettingsSheet') as typeof import('./SettingsSheet')).SettingsSheet : undefined;
  const PassportDesigner = panel === 'design'
    ? (require('../components/PassportDesigner') as typeof import('../components/PassportDesigner')).PassportDesigner : undefined;
  const ProfileShareSheet = panel === 'share'
    ? (require('../components/ProfileShareSheet') as typeof import('../components/ProfileShareSheet')).ProfileShareSheet : undefined;
  const detailsMounted = useKeepMounted(detailsVisible, 1000);
  const notesMounted = useKeepMounted(panel === 'routeNotes', 1000);
  const passportMounted = useKeepMounted(passportOpen);
  const archiveMounted = useKeepMounted(Boolean(archive), 1000);
  const badgesMounted = useKeepMounted(panel === 'badges');
  const editMounted = useKeepMounted(panel === 'edit');
  const addMounted = useKeepMounted(panel === 'add');
  const inboxMounted = useKeepMounted(panel === 'inbox');
  const chatMounted = useKeepMounted(panel === 'chat');
  const toolsMounted = useKeepMounted(panel === 'tools', 1000);
  const TravelToolsSheet = toolsMounted ? (require('../features/ToolsHub') as typeof import('../features/ToolsHub')).TravelToolsSheet : undefined;
  const chats = inboxMounted || chatMounted
    ? require('../components/social/FriendChatSheet') as typeof import('../components/social/FriendChatSheet') : undefined;

  return (
    <>
      <TravelScreen contentWidth={canvas} ref={scroll} title={t('Profil')} titleAfter={160} topColor="#F0EAFF"
        titleAction={<SettingsAction active={!panel} open={openSettings} />}>
        <View style={styles.main}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.screenTitle}>{t('Profil')}</Text>
            <IconButton icon="share-outline" label={t('Profili paylaş')} floating onPress={openShare} />
            <DiscoverNotifications badgeColor="#F93159" onOpenTrip={(openTripId) => navigation.navigate('Geziler', { openTripId })} />
            <SettingsAction active={!panel} floating open={openSettings} />
          </View>
          <View style={{ flexDirection: split ? 'row' : 'column', gap: split ? gap : 14 }}>
          <View style={[styles.main, split && styles.flex]}><Stagger>
          <TravelPanel style={styles.identity}>
            <ProfileCover index={cover} accent={profileAccent} onEdit={showEditRef} />
            <View style={styles.profileToolbar}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Profil fotoğrafını düzenle')} onPress={showEditRef}
                style={({pressed})=>[styles.portraitRim,pressed && styles.pressed]}>
                <ProfilePortrait name={profileName} uri={profilePhotoUri} accent={profileAccent} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={showEditRef}
                style={({pressed})=>[styles.profileEdit,{backgroundColor:profileAccent},pressed && styles.pressed]}>
                <Text style={styles.editLabel}>{t('Profili düzenle')}</Text>
              </Pressable>
            </View>
            <View style={styles.identityCopy}>
              <Text accessibilityRole="header" style={styles.name}>{profileName || t('Gezgin')}</Text>
              <View style={styles.identityMeta}>
                {social.me?.handle ? <Text style={styles.handle}>@{social.me.handle}</Text> : null}
                {homeProvince ? <View style={styles.location}>
                  <Ionicons name="location-outline" size={15} color={profileAccent} />
                  <Text style={styles.locationName}>{tx(homeProvince)}</Text>
                </View> : null}
                <Text style={[styles.level,{color:profileAccent,backgroundColor:profileAccent+'12'}]}>{tx(level.title)}</Text>
              </View>
              {profileBio ? <Text style={styles.bio}>{profileBio}</Text> : null}
            </View>
            <View style={[styles.stats, wrapStats && styles.statsWrap]}>
              {heroStats.map((stat) => <Pressable key={stat.label} accessibilityRole="button"
                accessibilityLabel={stat.value.toLocaleString('tr-TR') + ' ' + stat.label}
                onPress={() => { haptics.selection(); stat.onPress(); }}
                style={({ pressed }) => [styles.statCell, wrapStats && styles.statCellWrap, pressed && styles.pressed]}>
                <View style={styles.statIcon}><Ionicons name={stat.icon} size={17} color={profileAccent} /></View>
                <Text style={styles.statValue}>{stat.value.toLocaleString('tr-TR')}</Text>
                <Text style={styles.statLabel}>{tx(stat.label)}</Text>
              </Pressable>)}
            </View>
          </TravelPanel>

          <FriendsCard onMessages={openInbox} onChat={openChat} />

          <TravelPanel style={styles.coverage}>
            <PassportPreview provincesVisited={visitedProvinces.length} seals={earnedCount} onOpen={openPassport} />
          </TravelPanel>
          <JourneyLink start="passport" visited={visitedProvinces} />

          </Stagger></View>
          <View style={[styles.main, split && styles.flex]}><Stagger>
          <View style={styles.journal}>
            <View style={styles.journalHeader}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Seyahat günlüğü')}</Text>
              {gallery === 'memories' && memoryPreview.length ? <Pressable accessibilityRole="button" accessibilityLabel={t('Tüm anıları gör')}
                onPress={openAllMemories} style={({ pressed }) => [styles.memoryLink, pressed && styles.pressed]}>
                <Text style={styles.memoryLinkText}>{t('Tümü')}</Text>
                <Ionicons name="arrow-forward" size={16} color={profileTint} />
              </Pressable> : gallery === 'shares' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Akışı aç')}
                onPress={() => navigation.navigate('Akış')} style={({ pressed }) => [styles.memoryLink, pressed && styles.pressed]}>
                <Text style={styles.memoryLinkText}>{t('Akış')}</Text>
                <Ionicons name="arrow-forward" size={16} color={profileTint} />
              </Pressable> : null}
            </View>
            <TravelTabs values={galleryTabs} value={gallery} onChange={setGallery} icons={galleryIcons} labels={galleryLabels} />

            {gallery === 'shares' ? myFeed.posts.length ? <View style={styles.sharedGrid}>
              {myFeed.posts.slice(0, 9).map((post) => <Pressable key={post.id} accessibilityRole="button"
                accessibilityLabel={(post.title || post.location || 'Paylaşım') + ', ' + post.likes + ' beğeni, ' + post.comments + ' yorum'}
                onPress={() => navigation.navigate('Akış', { openPost: { id: post.id, request: Date.now() } })}
                style={({ pressed }) => [styles.sharedCell, { width: sharedSize, height: sharedSize }, pressed && styles.pressed]}>
                {post.photo ? <><View style={styles.sharedPlaceholder}><Ionicons name="image-outline" size={22} color={muted} /></View>
                  <Image source={{ uri: post.photo }} style={StyleSheet.absoluteFill} resizeMode="cover" /></>
                  : <View style={styles.sharedText}><Text style={styles.sharedTextValue} numberOfLines={4}>{post.title || post.text}</Text></View>}
                <View style={styles.sharedMeta}>
                  <Ionicons name="heart" size={11} color="#FFFFFF" /><Text style={styles.sharedMetaText}>{tx(post.likes)}</Text>
                  <Ionicons name="chatbubble" size={10} color="#FFFFFF" /><Text style={styles.sharedMetaText}>{tx(post.comments)}</Text>
                </View>
                {post.visibility === 'friends' ? <View style={styles.sharedLock}><Ionicons name="people" size={11} color="#FFFFFF" /></View> : null}
              </Pressable>)}
            </View> : <Text style={styles.sharedEmpty}>{myFeed.loading ? 'Paylaşımlar yükleniyor…'
              : social.enabled ? 'Akış’ta paylaştıkların burada görünür.' : 'Paylaşımlar için topluluk bağlantısı gerekiyor.'}</Text>
              : memoryPreview.length ? <View style={styles.memoryGrid}>
                {memoryPreview.map((item) => <MemoryCard key={memoryKey(item)} item={item} width={journalWidth}
                  saved={item.kind === 'place' && savedIds.has(item.place.id)} onOpen={() => openMemory(item)}
                  onSave={item.kind === 'place' ? () => toggleSaved(item.place.id) : undefined} />)}
              </View> : <View style={styles.journalEmpty}>
                <View style={styles.journalEmptyIcon}><Ionicons name="images-outline" size={24} color={profileTint} /></View>
                <View style={styles.flex}>
                  <Text style={styles.journalEmptyTitle}>{t('Henüz anı yok')}</Text>
                  <Text style={styles.journalEmptyNote}>{t('Bir fotoğraf veya ziyaret kaydı ekle.')}</Text>
                </View>
                <IconButton icon="add" label={t('Anı ekle')} onPress={openPanel('add')} />
              </View>}
          </View>

          {/* 12 Aralık 2026 (kullanıcı isteği): Arşiv ve Gezgin araçları listeleri Ayarlar'a taşındı (settingsShortcuts). */}
          {recentBadges.length ? <View style={styles.section}>
            <Heading title={t('Son rozetler')} action="Tümü" onAction={openPanel('badges')} />
            <View style={styles.badgeShelf}>
              {recentBadges.map((city) => <Pressable key={city.id} accessibilityRole="button" accessibilityLabel={city.name + ' rozeti'}
                onPress={openPanel('badges')} style={({ pressed }) => [styles.badgeCell, pressed && styles.pressed]}>
                <CityBadge city={city} earned size={42} />
                <Text style={styles.badgeName} numberOfLines={2}>{tx(city.name)}</Text>
              </Pressable>)}
            </View>
          </View> : null}
          </Stagger></View>
          </View>
        </View>
      </TravelScreen>

      {detailsMounted ? <Sheet appearance="minimal" title={panel === 'memory' ? memoryPost?.title || 'Gezi anısı' : 'Anılarım'}
        visible={detailsVisible} onClose={close} onDismiss={finishDismiss} swipeToClose onBack={panel === 'memory' && memoryFromList ? openPanel('memories') : undefined}>
        {panel === 'memory' && memoryPost ? <View style={styles.sheet}>
          {memoryPost.photoUri ? <Image source={{ uri: memoryPost.photoUri }} resizeMode="contain" style={styles.memoryPreview}
            accessibilityLabel={memoryPost.title || 'Gezi anısının fotoğrafı'} /> : null}
          {memoryPost.location || memoryPost.text ? <View style={styles.sheetCard}>
            {memoryPost.location ? <Text style={styles.sheetHeadline}>{tx(memoryPost.location)}</Text> : null}
            {memoryPost.text ? <Text style={styles.sheetNote}>{tx(memoryPost.text)}</Text> : null}
          </View> : null}
          {memoryPlace ? <Button secondary title={t('Haritada göster')} icon="map-outline" onPress={() => afterDismiss(() => openPlace(memoryPlace))} /> : null}
        </View> : null}

        {panel === 'memories' ? <View style={styles.sheet}>
          <View style={styles.memoryGrid}>
            {memoryPage.map((item) => item.kind === 'place' ? <PlaceCard key={memoryKey(item)} place={item.place}
              width={memoryWidth} visited={visitedSet.has(item.place.id)} onOpen={(place) => afterDismiss(() => openPlace(place))} />
              : <MemoryCard key={memoryKey(item)} item={item} width={memoryWidth} onOpen={() => openMemory(item, true)} />)}
          </View>
          {memoryCount > memoryLimit ? <Button secondary title={t('Daha fazla anı göster')} icon="chevron-down" onPress={() => setMemoryLimit((limit) => limit + MEMORY_PAGE)} /> : null}
        </View> : null}
      </Sheet> : null}

      {notesMounted ? <Sheet appearance="minimal" title={t('Rota notlarım')} visible={panel === 'routeNotes'} onClose={close} onDismiss={finishDismiss} swipeToClose>
        {panel === 'routeNotes' ? <View style={styles.sheet}>
          {routeNotes.length ? <Group>{routeNotes.map((trip, index) => {
            const note = trip.notes.trim() || trip.days.find((day) => day.note.trim())?.note.trim();
            return <Row key={trip.id} icon="journal-outline" title={trip.title} subtitle={note} last={index === routeNotes.length - 1}
              onPress={() => afterDismiss(() => navigation.navigate('Geziler', { openTripId: trip.id }))} />;
          })}</Group> : <EmptyState icon="journal-outline" title={t('Henüz rota notun yok')} body="Bir gezinin planında güne not ekleyebilirsin."
            action={<Button secondary title={t('Gezilerime git')} icon="briefcase-outline" onPress={() => afterDismiss(() => navigation.navigate('Geziler'))} />} />}
          <Button secondary title={t('Keşif notlarımı aç')} icon="reader-outline" onPress={() => afterDismiss(openPanel('notes'))} />
        </View> : null}
      </Sheet> : null}

      {/* Gezgin pasaportu: kapak, il ilerlemesi, mühürler */}
      {passportMounted ? <Sheet appearance="minimal" title={panel === 'design' ? 'Pasaportu tasarla' : 'Gezgin pasaportu'} visible={passportOpen} onClose={close} swipeToClose
        onBack={panel === 'design' ? () => setPanel('passport') : undefined}>
        {PassportDesigner ? (
          <PassportDesigner value={passportStyle} name={profileName} uri={profilePhotoUri}
            onSave={(next) => { updatePassportStyle(next); setPanel('passport'); }} />
        ) : passportOpen ? (
          <View style={styles.sheet}>
            <View style={styles.passportBanner}><PassportBanner cover={passportStyle.cover} compact /></View>
            <Button secondary title={t('Kapak ve çerçeveyi değiştir')} icon="color-palette-outline" onPress={() => setPanel('design')} />

            <View style={styles.sheetCard}>
              <Text style={styles.coverageEyebrow}>{t('Türkiye’de ziyaretlerin')}</Text>
              <Text style={styles.coverageCount}>{visitedProvinces.length}<Text style={styles.coverageOf}> {t('/ 81 il')}</Text></Text>
              <View style={styles.track}><View style={[styles.fill, { width: coverage * 100 + '%' }]} /></View>
              <Text style={styles.sheetNote}>{visitedProvinces.length ? visitedProvinces.map((item) => item.name).join(' · ')
                : 'Gittiğin yerleri haritada işaretlediğinde iller burada birikir.'}</Text>
            </View>

            <Group title={'Mühürler · ' + earnedCount + ' / ' + stamps.length}>
              {stamps.map((stamp, index) => <Row key={stamp.id} icon={stamp.earned ? stamp.icon : 'lock-closed'}
                title={stamp.title} subtitle={stamp.detail} last={index === stamps.length - 1}
                trailing={stamp.earned ? <Ionicons name="checkmark-circle" size={20} color={travel.ink} /> : <View />} />)}
            </Group>
          </View>
        ) : null}
      </Sheet> : null}
      {badgesMounted ? <CityBadgeCollection progress={cityProgress} visible={panel === 'badges'} onClose={close} onPlace={openPlace} /> : null}

      {/* Arşiv: kayıtlar, rotalar, gidilenler, notlar */}
      {archiveMounted ? <Sheet appearance="minimal" title={archive?.title ?? 'Arşiv'} visible={Boolean(archive)} onClose={close} onDismiss={finishDismiss} swipeToClose>
        <View style={styles.sheet}>
          {panel === 'places' && (saved.length ? <Group>{saved.map((place, index) =>
            <PlaceRow key={place.id} place={place} saved last={index === saved.length - 1} onSave={(item) => toggleSaved(item.id)}
              onOpen={(item) => afterDismiss(() => openPlace(item))} />
          )}</Group> : <EmptyState icon="bookmark-outline" title={t('Henüz yer kaydetmedin')} body="Haritada veya Akış’ta yer işaretine dokun." />)}

          {panel === 'routes' && (routeCount ? <Group>
            {savedUserRoutes.map((route, index) => <Row key={route.id} icon="navigate" title={route.title}
              subtitle={route.mode + ' · ' + route.distance + ' · ' + route.duration} last={index === routeCount - 1}
              onPress={() => afterDismiss(() => { requestSavedRoutePlan(route); openMap(); })}
              trailing={<TrashButton label={route.title + ' rotasını kaldır'}
                onPress={() => { haptics.warning(); removeSavedRoute(route.id); showUndo('“' + route.title + '” silindi', () => addSavedRoute(route)); }} />} />)}
            {olderRoutes.map((route, index) => <Row key={route.id} icon="map" title={route.title} subtitle={t('Örnek rota')}
              last={index === olderRoutes.length - 1} onPress={() => afterDismiss(() => { requestRoutePlan(route.id); openMap(); })}
              trailing={<TrashButton label={route.title + ' rotasını kaldır'} onPress={() => toggleSavedRoute(route.id)} />} />)}
          </Group> : <EmptyState icon="navigate-outline" title={t('Henüz rota kaydetmedin')} body="Haritada bir rota oluşturup kaydedebilirsin."
            action={<Button icon="map" title={t('Rota planla')} onPress={() => afterDismiss(() => { requestRoutePlan(); openMap(); })} />} />)}

          {panel === 'visited' && (visited.length ? <Group>{visited.map((place, index) =>
            <PlaceRow key={place.id} place={place} visited saved={savedIds.has(place.id)} last={index === visited.length - 1}
              onSave={(item) => toggleSaved(item.id)} onOpen={(item) => afterDismiss(() => openPlace(item))} />
          )}</Group> : <EmptyState icon="flag-outline" title={t('Henüz ziyaret işaretlemedin')} body="Bir yerin ayrıntısında “Buraya gittim”e dokun." />)}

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
                    <Text style={styles.pickTitle} numberOfLines={2}>{tx(title)}</Text>
                    {post.text || post.location ? <Text style={styles.pickMeta} numberOfLines={3}>{post.text || post.location}</Text> : null}
                  </View>
                  <TrashButton label={title + ' sil'} onPress={() => confirmDelete(title, () => removeFeedPost(post.id))} />
                </View>
              </View>;
            })}
            {userPlaces.map((place, index) => <View key={place.id} style={styles.notePlace}>
              <View style={styles.flex}>
                <PlaceRow place={place} saved={savedIds.has(place.id)} last={index === userPlaces.length - 1}
                  onSave={(item) => toggleSaved(item.id)} onOpen={(item) => afterDismiss(() => openPlace(item))} />
              </View>
              <TrashButton label={place.name + ' notunu sil'} onPress={() => confirmDelete(place.name, () => removeDiscovery(place.id))} />
            </View>)}
          </Group> : <EmptyState icon="journal-outline" title={t('Henüz keşif notun yok')} body="Profil veya Akış’tan yeni bir not ekleyebilirsin."
            action={<Button icon="add" title={t('Not ekle')} onPress={() => afterDismiss(openPanel('add'))} />} />)}
        </View>
      </Sheet> : null}

      {editMounted ? <Sheet appearance="minimal" title={t('Profili düzenle')} visible={panel === 'edit'} onClose={close}>
        <ProfileEditPanel cover={coverDraft} onCover={setCoverDraft} name={name} bio={bio} accent={accent} photo={photo} accents={accents} handle={social.me?.handle} province={homeProvince ?? undefined} level={level.title}
          pickingPhoto={pickingPhoto} error={editError} onName={setName} onBio={setBio} onAccent={setAccent}
          onChoosePhoto={() => { void choosePhoto(); }} onRemovePhoto={() => { setPhoto(null); setPhotoChanged(true); }}
          onSave={saveProfile} />
      </Sheet> : null}
      {ProfileShareSheet ? <ProfileShareSheet name={profileName} photo={profilePhotoUri} bio={profileBio} design={passportStyle}
        visits={visited.length} cityCount={cityCount} badges={recentBadges} showcase={visited.slice(-6).reverse()} handle={social.me?.handle} onClose={close} /> : null}
      {panel === 'premium' ? <Sheet appearance="minimal" title={t('Üyelik')} visible onClose={close} swipeToClose><PremiumPanel /></Sheet> : null}
      {SettingsSheet ? <SettingsSheet visible={panel === 'settings'} onClose={close} onEditProfile={showEditRef} shortcuts={[
        { title: 'Arşivim', items: [
          { icon: 'bookmark-outline', title: 'Kaydedilenler', detail: saved.length ? saved.length + ' yer' : undefined, onPress: () => setPanel('places') },
          { icon: 'git-branch-outline', title: 'Kaydedilen rotalar', detail: routeCount ? routeCount + ' rota' : undefined, onPress: () => setPanel('routes') },
          { icon: 'journal-outline', title: 'Rota notlarım', onPress: () => setPanel('routeNotes') },
          { icon: 'flag-outline', title: 'Gittiklerim', detail: visited.length ? visited.length + ' yer' : undefined, onPress: () => setPanel('visited') },
        ] },
        { title: 'Gezgin araçları', items: [
          { icon: 'compass-outline', title: 'Yol ve keşif araçları', detail: 'Sesli rehber, yakın hizmetler ve daha fazlası', onPress: () => setPanel('tools') },
          { icon: 'color-palette-outline', title: 'Kapak ve çerçeve', onPress: () => setPanel('design') },
          { icon: 'ribbon-outline', title: 'Şehir rozetleri', detail: cityProgress.size ? cityProgress.size + ' rozet' : undefined, onPress: () => setPanel('badges') },
          { icon: 'sparkles-outline', title: 'Orvian Plus', detail: premiumActive ? 'Üyeliğin etkin' : 'Gezi dosyaları ve GPX', onPress: () => setPanel('premium') },
        ] },
      ]} /> : null}
      {TravelToolsSheet ? <TravelToolsSheet visible={panel === 'tools'} onClose={close} onOpenPlace={openPlace}
        onDirections={(target) => navigation.navigate('Harita', { directionsTo: target })} /> : null}
      {inboxMounted && chats ? <chats.FriendInboxSheet visible={panel === 'inbox'} onClose={close} /> : null}
      {chatMounted && chats && chatPeer ? <chats.FriendChatSheet visible={panel === 'chat'} friend={chatPeer} onClose={close} /> : null}
      {addMounted ? <AddDiscoveryModal appearance="minimal" visible={panel === 'add'} region={region} onClose={close} onSubmit={addDiscovery} /> : null}
    </>
  );
});

function memoryKey(item: Memory) {
  return item.kind === 'place' ? 'place-' + item.place.id : 'note-' + item.post.id;
}

function MemoryCard({ item, width, saved, onOpen, onSave }: {
  item: Memory; width: number; saved?: boolean; onOpen: () => void; onSave?: () => void;
}) {
  const title = item.kind === 'place' ? item.place.name : item.post.title || 'Gezi anısı';
  const location = item.kind === 'place' ? item.place.district || item.place.region : item.post.location;
  const liquid = useGlassMode() === 'liquid';
  return <View style={[styles.memoryCard, liquid && styles.memoryGlass, { width }]}>
    {liquid ? <TravelMaterial radius={17} /> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={[title, location].filter(Boolean).join(', ')}
      onPress={() => { haptics.selection(); onOpen(); }} style={({ pressed }) => [styles.memoryOpen, pressed && styles.pressed]}>
      <View style={[styles.memoryThumbFrame, { height: Math.round(width / 1.65) }]}>
        {item.kind === 'place' ? <PlaceImage place={item.place} style={styles.memoryPlaceImage} />
          : item.post.photoUri ? <Image source={{ uri: item.post.photoUri }} style={styles.memoryPhoto} resizeMode="cover" accessible={false} /> : null}
      </View>
      <View style={styles.memoryCaption}>
        <Text style={styles.memoryTitle} numberOfLines={2}>{tx(title)}</Text>
        {location ? <View style={styles.memoryLocation}>
          <Ionicons name="location-outline" size={13} color={profileTint} />
          <Text style={styles.memoryMeta} numberOfLines={1}>{tx(location)}</Text>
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

function PassportPreview({ provincesVisited, seals, onOpen }: { provincesVisited: number; seals: number; onOpen: () => void }) {
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale > 1.35;
  const progress = provincesVisited / provinces.length;
  const details = provincesVisited + ' / ' + provinces.length + ' il · ' + seals + ' mühür';
  return <Pressable accessibilityRole="button" accessibilityLabel={'Gezgin pasaportu, ' + details} onPress={onOpen}
    style={({ pressed }) => [styles.coverageMain, pressed && styles.pressed]}>
    <LinearGradient pointerEvents="none" colors={['#FFFDFF', '#F0E7FF', '#EDE0FC']}
      start={{ x: 0.15, y: 0.37 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    {!largeText ? <Image source={passportArt} style={styles.passportArt} resizeMode="contain" accessible={false} fadeDuration={0} /> : null}
    <View style={[styles.passportCopy, largeText && styles.passportCopyWide]}>
      <View style={styles.passportTitleRow}>
        <PassportMark />
        <Text accessibilityRole="header" style={styles.coverageTitle}>{t('Gezgin pasaportu')}</Text>
      </View>
      <Text style={styles.coverageNote}>{tx(details)}</Text>
      <View style={styles.track}><View style={[styles.fill, { width: progress * 100 + '%' }]} /></View>
      <View style={styles.passportAction}>
        <Text style={styles.passportLink}>{t('Pasaportu aç')}</Text>
        <Ionicons name="arrow-forward" size={16} color={profileTint} />
      </View>
    </View>
  </Pressable>;
}

function PassportMark() {
  return <View style={styles.passportMark} pointerEvents="none" accessible={false}>
    <View style={styles.markBook}>
      <View style={styles.markGlobe}><View style={styles.markMeridian} /><View style={styles.markEquator} /></View>
      <View style={styles.markRule} />
    </View>
    <View style={styles.markSpine} />
  </View>;
}

function ProfilePortrait({ name, uri, accent }: { name: string; uri?: string; accent: string }) {
  const [failedUri, setFailedUri] = useState<string>();
  return <View style={[styles.portrait, accent !== defaultAccent ? { borderColor: accent, borderWidth: 2 } : null]}>
    {uri && failedUri !== uri ? <Image source={{ uri }} style={styles.portraitImage} accessible={false} onError={() => setFailedUri(uri)} />
      : <Text style={styles.initials}>{profileInitials(name || 'Gezgin')}</Text>}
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
  header: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 7 },
  screenTitle: { flex: 1, color: ink, fontSize: 40, lineHeight: 46, fontWeight: '900', letterSpacing: -1.65, includeFontPadding: false },
  main: { gap: 14 },
  pressed: { opacity: 0.67 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  identity: { gap: 6, padding: 8, borderRadius: 30 },
  profileToolbar: { flexDirection:'row', justifyContent:'space-between', alignItems:'flex-end', marginTop:-42, paddingHorizontal:10, gap:8 },
  portraitRim: { padding:4, backgroundColor:'white', borderRadius:44 },
  identityCopy: { paddingHorizontal:12, paddingBottom:8, gap:4 },
  editLabel: { fontWeight:'700',fontSize:14,color:'#FFF',textAlign:'center' },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 63 },
  portrait: { width: 76, height: 76, borderRadius: 38, borderCurve: 'continuous', backgroundColor: '#EDE4FB', borderWidth: 1, borderColor: '#FFFFFF',
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  portraitImage: { width: '100%', height: '100%' },
  initials: { color: ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.55 },
  name: { color: ink, fontSize: 25, lineHeight: 30, fontWeight: '900', letterSpacing: -0.65 },
  handle: { color: muted, fontSize: 13, lineHeight: 18, marginTop: 1 },
  identityMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 9, rowGap: 3, marginTop: 4 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%' },
  locationName: { flexShrink: 1, color: profileTint, fontSize: 13, fontWeight: '700' },
  level: { color: muted, fontSize: 12, fontWeight: '700' },
  bio: { fontSize: 15, lineHeight: 21, color: ink },
  profileEdit: { flexShrink:1, minHeight:44, paddingHorizontal:16, borderRadius:24, alignItems:'center',justifyContent:'center' },
  coverage: { gap: 6, padding: 8, borderRadius: 27 },
  coverageMain: { minHeight: 147, justifyContent: 'center', overflow: 'hidden', backgroundColor: '#F0E7FF',
    padding: 12, borderRadius: 22, borderCurve: 'continuous' },
  passportArt: { position: 'absolute', right: 7, top: 9, width: '35%', maxWidth: 178, height: 129 },
  passportCopy: { width: '64%', alignItems: 'flex-start', gap: 5 },
  passportCopyWide: { width: '100%' },
  passportTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  passportMark: { width: 27, height: 28, alignItems: 'center', justifyContent: 'center' },
  markBook: { width: 17, height: 22, borderWidth: 1.5, borderColor: profileTint, borderRadius: 3, alignItems: 'center', gap: 3, paddingTop: 3 },
  markSpine: { position: 'absolute', left: 7, top: 4, bottom: 4, width: 1, backgroundColor: profileTint },
  markGlobe: { width: 9, height: 9, borderWidth: 1, borderRadius: 5, borderColor: profileTint, alignItems: 'center', justifyContent: 'center' },
  markMeridian: { width: 3.5, height: '100%', borderLeftWidth: 1, borderRadius: 3, borderColor: profileTint },
  markEquator: { position: 'absolute', width: 7, height: 1, backgroundColor: profileTint },
  markRule: { width: 7, height: 1.3, borderRadius: 1, backgroundColor: profileTint },
  coverageTitle: { flexShrink: 1, color: ink, fontSize: 21, lineHeight: 26, letterSpacing: -0.55, fontWeight: '900' },
  coverageNote: { color: muted, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  passportAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30 },
  passportLink: { color: travel.pine, fontSize: 13, fontWeight: '800' },
  track: { height: 5, borderRadius: 3, alignSelf: 'stretch', marginTop: 3, backgroundColor: '#E3D4F6', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2, backgroundColor: '#6A48C6' },
  stats: { flexDirection: 'row' },
  statsWrap: { flexWrap: 'wrap' },
  statCell: { flex: 1, minWidth: 0, minHeight: 73, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', gap: 1 },
  statIcon: { width: 27, height: 27, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  statCellWrap: { flexBasis: '50%' },
  statValue: { color: ink, fontSize: 21, lineHeight: 24, fontWeight: '800', letterSpacing: -0.45, fontVariant: ['tabular-nums'] },
  statLabel: { color: muted, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  journal: { gap: 8, marginTop: 1 },
  journalHeader: { flexDirection: 'row', minHeight: 44, alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { flex: 1, minWidth: 0, color: ink, fontSize: 23, lineHeight: 29, fontWeight: '900', letterSpacing: -0.65 },
  memoryLink: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 4 },
  memoryLinkText: { color: profileTint, fontSize: 13, fontWeight: '800' },
  journalEmpty: { minHeight: 76, flexDirection: 'row', gap: 9, alignItems: 'center', marginTop: 5, padding: 9,
    borderWidth: StyleSheet.hairlineWidth, borderColor: line, borderRadius: 15, backgroundColor: '#F7F0FC' },
  journalEmptyIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  journalEmptyTitle: { color: ink, fontSize: 15, fontWeight: '800' },
  journalEmptyNote: { color: muted, fontSize: 13, lineHeight: 17 },
  sharedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, paddingTop: 4 },
  sharedCell: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#EAE3F3', borderCurve: 'continuous' },
  sharedPlaceholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  sharedText: { flex: 1, padding: 9, justifyContent: 'center' },
  sharedTextValue: { color: ink, fontSize: 12.5, lineHeight: 16, fontWeight: '700' },
  sharedMeta: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 9, backgroundColor: '#1A2019BB' },
  sharedMetaText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', marginRight: 3 },
  sharedLock: { position: 'absolute', right: 6, top: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: '#1A2019BB',
    alignItems: 'center', justifyContent: 'center' },
  sharedEmpty: { color: muted, fontSize: 14, lineHeight: 20, paddingVertical: 12 },
  memoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' },
  memoryCard: { borderRadius: 17, borderCurve: 'continuous', backgroundColor: '#FFFCFF', borderWidth: StyleSheet.hairlineWidth, borderColor: line },
  // flex: 1 YOK: yüksekliği belli olmayan kartta iOS'ta kart mümkün olan en büyük boya uzuyor, alttaki Arşiv üstüne biniyordu (11 Aralık).
  memoryOpen: {},
  memoryGlass: { backgroundColor: 'transparent', borderWidth: 0 },
  memoryThumbFrame: { overflow: 'hidden', borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: '#EEE7F6' },
  memoryPlaceImage: { ...StyleSheet.absoluteFill, backgroundColor: '#EEE7F6' },
  memoryPhoto: { ...StyleSheet.absoluteFill },
  memoryCaption: { paddingHorizontal: 8, paddingVertical: 7, gap: 2 },
  memoryTitle: { color: ink, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  memoryLocation: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  memoryMeta: { flexShrink: 1, color: muted, fontSize: 11, fontWeight: '600' },
  memorySave: { position: 'absolute', right: 1, top: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  memorySaveBubble: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#2A1F42A6', alignItems: 'center', justifyContent: 'center' },
  memorySaveActive: { backgroundColor: profileTint },
  memoryPreview: { width: '100%', height: 270, backgroundColor: '#F1EAF8', borderRadius: 15 },
  section: { gap: 6 },
  badgeShelf: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  badgeCell: { flex: 1, minWidth: 78, minHeight: 84, alignItems: 'center', justifyContent: 'center', gap: 5, padding: 8,
    borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: line, backgroundColor: '#F7F0FC' },
  badgeName: { fontSize: 13, fontWeight: '600', color: ink, textAlign: 'center' },
  sheet: { gap: 12, paddingBottom: 12 },
  passportBanner: { borderRadius: 17, overflow: 'hidden' },
  sheetCard: { borderRadius: 16, padding: 13, gap: 7, backgroundColor: '#F7F0FC', borderWidth: StyleSheet.hairlineWidth, borderColor: line },
  sheetHeadline: { color: ink, fontSize: 17, fontWeight: '800' },
  sheetNote: { fontSize: 14, lineHeight: 20, color: muted },
  coverageEyebrow: { fontSize: 14, fontWeight: '700', color: profileTint },
  coverageCount: { fontSize: 33, lineHeight: 40, fontWeight: '800', letterSpacing: -0.5, color: ink, fontVariant: ['tabular-nums'] },
  coverageOf: { fontSize: 16, fontWeight: '600', color: muted },
  pickBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, marginLeft: 10, paddingRight: 12, paddingVertical: 8, minHeight: 61 },
  pickTitle: { fontSize: 15, fontWeight: '700', color: ink },
  pickMeta: { fontSize: 13, color: muted, marginTop: 2 },
  noteRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12 },
  noteThumb: { width: 42, height: 42, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEE4F6' },
  noteImage: { width: '100%', height: '100%' },
  notePlace: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  trash: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0E7F8' },
});
