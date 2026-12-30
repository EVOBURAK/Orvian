import { InboxAction } from '../components/social/InboxAction';
import { JourneyLink } from '../features/journey/JourneyLink';
import { RecapCard, recapSeason } from '../features/journey/RecapCard';
import { ProfileIdentity, ProfilePortrait, ProfileStats } from '../components/profile/ProfileIdentity';
import { useAuth } from '../context/AuthContext';
import { useStored } from '../features/storage';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../services/appAlert';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { CityBadgeCollection } from '../components/CityBadgeCollection';
import { EmptyState, Group, PlaceRow, Row } from '../components/ProfileUI';
import { BusinessCard } from '../components/business/BusinessCard';
import { AccountBadge } from '../components/PlusBadge';
import { PlusBanner } from '../components/PlusBanner';
import { usePremium } from '../context/PremiumContext';
import { TravelButton as Button, TravelIconButton as IconButton, travel } from '../components/TravelUI';
import { BadgeWall } from '../components/profile/BadgeWall';
import type { Seal } from '../components/profile/BadgeWall';
import { MemoryGrid, placesWithoutPhoto, recentMemories } from '../components/profile/MemoryGrid';
import type { Memory } from '../components/profile/MemoryGrid';
import { PostGrid } from '../components/profile/PostGrid';
import { ProfileCanvas, useCoverHeight } from '../components/profile/ProfileCanvas';
import { ProfileCover } from '../components/profile/ProfileCover';
import { ProfileEditPanel } from '../components/profile/ProfileEditPanel';
import { EntryRow, ProfileTabs, SectionHeader, TabEmpty } from '../components/profile/ProfileParts';
import type { ProvinceStamp } from '../components/profile/ShareCards';
import { TravelMap } from '../components/profile/TravelMap';
import { liquid } from '../components/liquid';
import { Rise } from '../components/motion';
import { Sheet } from '../components/Sheet';
import { GuestPage } from '../components/account/GuestPage';
import { SignInPrompt } from '../components/account/SignInPrompt';
import { FriendsCard } from '../components/social/FriendsCard';
import { HighlightsRow } from '../components/story/Highlights';
import { DuelCard } from '../components/social/ProvinceDuel';
import { DiscoverNotifications } from '../components/DiscoverNotifications';
import { useKeepMounted } from '../components/useKeepMounted';
import { useSocial } from '../context/SocialContext';
import { useMyBusiness } from '../services/social/accounts';
import { useRemoteFeed } from '../services/social/useRemoteFeed';
import type { RemotePost, SocialPerson } from '../services/social/api';
import { useDiscovery } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { collectCityBadges } from '../data/cityBadges';
import { getPlaceCoordinates, places } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import { provinces } from '../data/provinces';
import { routeExamples } from '../data/routes';
import { useSceneFocused } from '../navigation/sceneFocus';
import type { RootTabParamList } from '../navigation/types';
import { rootGlow } from '../components/screenGlow';
import { useTabScrollToTop } from '../navigation/useTabScrollToTop';
import { accountNeeded } from '../services/accountGate';
import { haptics } from '../services/haptics';
import { storePhoto } from '../services/localPhotos';
import { stopFromLocation } from '../services/stopSearch';
import { provincesFromPoints } from '../services/timelineImport';
import { useCurrentLocation } from '../services/currentLocation';
import { provinceNameAt } from '../data/provinceLocation';

import { t, tx, tn } from '../i18n';
import { localRouteText } from '../i18n/routeUnits';
import { countLabel } from '../i18n/places';
const passportArt = require('../../assets/experience/orvian-passport-clay.webp');
const defaultAccent = '#522AA2';
/** Listede "Orvian" iki kez duruyordu; eskisini seçmiş olan düzenlerken yenisine geçer. */
const oldAccent = '#5B39B8';
const { ink, muted, line } = travel;
const MEMORY_PAGE = 18;
const emptyPlaceIndex = new Map<string, Place>();
/** Sekmede görünen anı sayısı; tek sayı olunca ilki tam genişlik çizilir. */
const MEMORY_PREVIEW = 7;
type ProfileTab = 'map' | 'memories' | 'badges' | 'shares';
const profileTabs = [
  { id: 'map', label: 'Haritam', icon: 'map-outline', iconOn: 'map' },
  { id: 'memories', label: 'Anılar', icon: 'images-outline', iconOn: 'images' },
  { id: 'badges', label: 'Rozetler', icon: 'ribbon-outline', iconOn: 'ribbon' },
  { id: 'shares', label: 'Paylaşımlar', icon: 'grid-outline', iconOn: 'grid' },
] as const satisfies readonly { id: ProfileTab; label: string; icon: string; iconOn: string }[];
const accents = [
  { color: defaultAccent, name: 'Orvian' },
  { color: '#146957', name: 'Orman' },
  { color: '#365C8A', name: 'Deniz' },
  { color: '#A64436', name: 'Mercan' },
  { color: '#6A4E91', name: 'Lavanta' },
  { color: '#89571C', name: 'Toprak' },
  { color: '#D9622B', name: 'Gün batımı' },
  { color: '#23305C', name: 'Gece' },
];

const archiveSections = [
  { id: 'places', title: 'Kaydedilen yerler', icon: 'bookmark-outline' },
  { id: 'routes', title: 'Kaydedilen rotalar', icon: 'navigate-outline' },
  { id: 'visited', title: 'Gittiğim yerler', icon: 'footsteps-outline' },
  { id: 'notes', title: 'Keşif notlarım', icon: 'journal-outline' },
] as const;

type ArchiveSection = typeof archiveSections[number]['id'];
type Panel = ArchiveSection | 'passport' | 'design' | 'badges' | 'edit' | 'settings' | 'share' | 'add' | 'memories' | 'memory' | 'routeNotes' | 'inbox' | 'chat' | 'tools';
export function travelerLevel(visited: number) {
  if (visited >= 50) return { title: 'Usta kâşif', next: undefined };
  if (visited >= 20) return { title: 'Kâşif', next: 50 };
  if (visited >= 8) return { title: 'Gezgin', next: 20 };
  if (visited >= 1) return { title: 'Yolcu', next: 8 };
  return { title: 'Yeni gezgin', next: 1 };
}

const glow = rootGlow('profile');

/** Kaydı olmayan misafir profil yerine giriş sayfasını görür; ayarlar ve güvenlik araçları yine buradan açılır. */
export function ProfileScreen() {
  const { status } = useAuth();
  const { savedPlaceIds, savedRouteIds, savedUserRoutes, visitedPlaceIds, userPlaces, userPosts } = useDiscovery();
  const [empty] = useState(() => ![savedPlaceIds, savedRouteIds, savedUserRoutes, visitedPlaceIds, userPlaces, userPosts].some((list) => list.length));
  return status === 'guest' && empty ? <GuestProfile /> : <Profile />;
}

function GuestProfile() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList, 'Profil'>>();
  const focused = useSceneFocused();
  const [panel, setPanel] = useState<'settings' | 'tools'>();
  const settingsOpened = useKeepMounted(panel === 'settings', 1000);
  const toolsOpened = useKeepMounted(panel === 'tools', 1000);
  const SettingsSheet = settingsOpened ? (require('./SettingsSheet') as typeof import('./SettingsSheet')).SettingsSheet : undefined;
  const TravelToolsSheet = toolsOpened ? (require('../features/ToolsHub') as typeof import('../features/ToolsHub')).TravelToolsSheet : undefined;
  const close = useCallback(() => setPanel(undefined), []);
  const openSettings = useCallback(() => setPanel('settings'), []);
  return <>
    {focused ? <StatusBar style="dark" /> : null}
    <GuestPage page="profile" action={<SettingsAction active={!panel} floating open={openSettings} />} />
    {SettingsSheet ? <SettingsSheet visible={panel === 'settings'} onClose={close} onEditProfile={close} shortcuts={[
      { title: 'Gezgin araçları', items: [
        { icon: 'compass-outline', title: 'Yol ve keşif araçları', detail: 'Sesli rehber, yakın hizmetler ve daha fazlası', onPress: () => setPanel('tools') },
      ] },
    ]} /> : null}
    {TravelToolsSheet ? <TravelToolsSheet visible={panel === 'tools'} onClose={close}
      onOpenPlace={(place) => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() })}
      onDirections={(target) => navigation.navigate('Harita', { directionsTo: target })} /> : null}
  </>;
}

// Navigation focus changes should not re-render the journal, passport and all
// of the edit panels. Only propagate data the profile is actually displaying.
function Profile() {
  const route = useRoute<RouteProp<RootTabParamList, 'Profil'>>();
  const [tab, setTab] = useState<ProfileTab>('map');
  const focused = useSceneFocused();
  // Profildeki konum SENİN bulunduğun il. Eskiden Keşfet'te o an seçili bölge (region) yazıyordu: Manisa'ya bakınca
  // profilde "Manisa" görünüyordu. Konum bilinmiyorsa satırda yalnız kullanıcı adı kalır.
  const { location: here } = useCurrentLocation(!focused);
  const hereKey = here ? here.latitude.toFixed(2) + ',' + here.longitude.toFixed(2) : '';
  const homeProvince = useMemo(() => {
    if (!hereKey) return '';
    const [latitude, longitude] = hereKey.split(',').map(Number);
    return provinceNameAt({ latitude, longitude }, '');
  }, [hereKey]);
  return <ProfileContent homeProvince={homeProvince} openArchive={!!(focused && route.params?.openArchive)} openBusiness={focused ? route.params?.openBusiness : undefined}
    tab={tab} setTab={setTab} showShares={focused && tab === 'shares'} />;
}

function SettingsAction({ active, floating, open }: { active: boolean; floating?: boolean; open: () => void }) {
  const focused = useSceneFocused();
  return <IconButton animate={focused && active} icon="settings-outline" label={t('Ayarlar')} floating={floating} onPress={open} />;
}

const ProfileContent = memo(function ProfileContent({ homeProvince, tab, setTab, showShares, openArchive, openBusiness }: {
  homeProvince: string; tab: ProfileTab; setTab: (value: ProfileTab) => void; showShares: boolean; openArchive: boolean; openBusiness?: number;
}) {
  const { active: premiumActive } = usePremium();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList, 'Profil'>>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useTabScrollToTop(scroll);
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
  const [settingsPage, setSettingsPage] = useState<'company'>();
  const manageBusiness = useCallback(() => { setSettingsPage('company'); setPanel('settings'); }, []);
  useEffect(() => {
    if (!openBusiness) return;
    manageBusiness();
    navigation.setParams({ openBusiness: undefined });
  }, [openBusiness, manageBusiness, navigation]);
  const business = useMyBusiness(Boolean(social.me?.biz));
  const ownFace = business?.logo ?? profilePhotoUri;
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const coverHeight = useCoverHeight();
  const inner = Math.min(screenWidth, 740) - 36;
  const sheetWidth = Math.min(screenWidth, 690) - 40;
  const tabsTop = useRef(0);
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
  const [passportDraft, setPassportDraft] = useState(passportStyle);
  // PERFORMANS (1 Aralık 2026, telefonda ölçülerek): açılış 92 ms idi. Her çizimde vitrin adayları (Türkçe arama
  // normalleştirmesiyle), 81 il süzgeci, rozet ve sayılar baştan hesaplanıyordu; hepsi memo. Vitrin adayları yalnız
  // vitrin sayfası açıkken hesaplanır. Kapak bileşenine giden istatistikler ve geri çağrılar sabit.
  const needsPlaces = Boolean(savedPlaceIds.length || visitedPlaceIds.length || memoryPost?.placeId);
  const all = useMemo(() => needsPlaces ? new Map([...places, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])) : emptyPlaceIndex,
    [catalogPlaces, userPlaces, needsPlaces]);
  const savedIds = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const saved = useMemo(() => savedPlaceIds.flatMap((id) => { const place = all.get(id); return place ? [place] : []; }), [all, savedPlaceIds]);
  const olderRoutes = useMemo(() => routeExamples.filter((item) => savedRouteIds.includes(item.id)), [savedRouteIds]);
  const visited = useMemo(() => visitedPlaceIds.flatMap((id) => {
    const place = all.get(id);
    return place ? [place] : [];
  }), [all, visitedPlaceIds]);
  const cityProgress = useMemo(() => collectCityBadges(visited), [visited, coordsVersion]);
  const badges = useMemo(() => Array.from(cityProgress.values(), ({ city }) => city).reverse(), [cityProgress]);
  const photoPosts = useMemo(() => userPosts.filter((post) => Boolean(post.photoUri)), [userPosts]);
  const memoryPlaces = useMemo(() => placesWithoutPhoto(photoPosts, visited), [photoPosts, visited]);
  const memoryCount = photoPosts.length + memoryPlaces.length;
  const memoryPreview = useMemo(() => tab === 'memories' ? recentMemories(photoPosts, memoryPlaces, MEMORY_PREVIEW) : [], [tab, photoPosts, memoryPlaces]);
  const galleryOpen = panel === 'memories';
  const memoryPage = useMemo(() => galleryOpen ? recentMemories(photoPosts, memoryPlaces, memoryLimit) : [],
    [galleryOpen, memoryLimit, photoPosts, memoryPlaces]);
  const routeNotesOpen = panel === 'routeNotes';
  const routeNotes = useMemo(() => routeNotesOpen ? trips.filter((trip) => trip.notes.trim() || trip.days.some((day) => day.note.trim())) : [],
    [routeNotesOpen, trips]);
  const timelineProvinces = useMemo(() => provincesFromPoints(travelPoints), [travelPoints]);
  const visitedProvinces = useMemo(() => provinces.filter((item) => cityProgress.has('tr-' + item.plate) || timelineProvinces.has(item.name)), [cityProgress, timelineProvinces]);
  /** Son gidilen il başta; yalnız zaman çizelgesinden bilinen iller sonda. */
  const provinceStamps = useMemo<ProvinceStamp[]>(() => {
    const left = new Map(visitedProvinces.map((item) => ['tr-' + item.plate, { plate: item.plate, name: item.name }]));
    const recent = [...cityProgress.keys()].reverse().flatMap((id) => { const item = left.get(id); left.delete(id); return item ? [item] : []; });
    return [...recent, ...left.values()];
  }, [cityProgress, visitedProvinces]);
  const cityCount = useMemo(() => new Set([...cityProgress.keys(), ...visitedProvinces.map((item) => 'tr-' + item.plate)]).size, [cityProgress, visitedProvinces]);
  const routeCount = savedUserRoutes.length + olderRoutes.length;
  const photoNotes = useMemo(() => userPosts.filter((post) => !post.placeId), [userPosts]);
  const archiveCounts = { places: saved.length, routes: routeCount, visited: visited.length, notes: userPlaces.length + photoNotes.length };
  const plannedDays = useMemo(() => trips.reduce((sum, trip) => sum + trip.days.filter((day) => day.placeIds.length).length, 0), [trips]);
  const seals: Seal[] = [
    { id: 'first-save', title: 'İlk iz', detail: 'Bir yer kaydet', icon: 'bookmark', earned: saved.length >= 1 },
    { id: 'explorer', title: 'Kâşif', detail: 'Kendi keşfini ekle', icon: 'sparkles', earned: userPlaces.length >= 1 },
    { id: 'traveler', title: 'Yolcu', detail: '3 yere git', icon: 'footsteps', earned: visited.length >= 3 },
    { id: 'wanderer', title: 'Gezgin', detail: '10 yere git', icon: 'earth', earned: visited.length >= 10 },
    { id: 'planner', title: 'Planlayıcı', detail: 'Bir gezi oluştur', icon: 'airplane', earned: trips.length >= 1 },
    { id: 'itinerary', title: 'Programcı', detail: '3 günü doldur', icon: 'calendar', earned: plannedDays >= 3 },
    { id: 'navigator', title: 'Rotacı', detail: '3 rota kaydet', icon: 'navigate', earned: routeCount >= 3 },
    { id: 'social', title: 'Hayran', detail: '5 gönderi beğen', icon: 'heart', earned: likedPostIds.length >= 5 },
  ];
  const archive = archiveSections.find((item) => item.id === panel);
  const passportOpen = panel === 'passport' || panel === 'design';

  const close = useCallback(() => setPanel(undefined), []);
  const openPanel = useCallback((next: Panel) => () => { if (next !== 'add' || !accountNeeded('share')) setPanel(next); }, []);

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
  function showTab(next: ProfileTab) {
    setTab(next);
    scroll.current?.scrollTo({ y: Math.max(0, tabsTop.current - insets.top - 78), animated: true });
  }
  const heroStats = [
    { label: 'Ziyaret', value: visited.length, onPress: openPanel('visited') },
    { label: countLabel('İl', 'İller', visitedProvinces.length), value: visitedProvinces.length, of: '/' + provinces.length, onPress: () => showTab('map') },
    { label: countLabel('Rota', 'Rotalar', routeCount), value: routeCount, onPress: openPanel('routes') },
    { label: 'Kayıt', value: saved.length, onPress: openPanel('places') },
  ];

  function showEdit() {
    if (accountNeeded('profile')) return;
    setName(profileName);
    setBio(profileBio);
    setCoverDraft(cover);
    setAccent(profileAccent === oldAccent ? defaultAccent : profileAccent);
    setPhoto(profilePhotoUri);
    setPhotoChanged(false);
    setEditError('');
    setPanel('edit');
  }
  const showEditLatest = useRef(showEdit);
  showEditLatest.current = showEdit;
  const showEditRef = useCallback(() => showEditLatest.current(), []);
  const openPassport = useMemo(() => openPanel('passport'), [openPanel]);
  const openBadges = useMemo(() => openPanel('badges'), [openPanel]);
  const explore = useCallback(() => navigation.navigate('Harita'), [navigation]);
  // Hikâyelerin yeri burası değil: kendi şeridinde ve Öne çıkanlar'da durur.
  const myPosts = useMemo(() => myFeed.posts.filter((post) => !post.story), [myFeed.posts]);
  /** Paylaşım penceresi Akış'tadır: kitle, grup ve hikâye seçimi orada; paylaşılan hemen akışta görünür. */
  const compose = (mode: 'post' | 'story') => navigation.navigate('Akış', { compose: { mode, request: Date.now() } });
  const openPost = useCallback((post: RemotePost) => navigation.navigate('Akış', { openPost: { id: post.id, request: Date.now() } }), [navigation]);
  const openDesign = useCallback(() => { setPassportDraft(passportStyle); setPanel('design'); }, [passportStyle]);
  const openShare = useMemo(() => openPanel('share'), [openPanel]);
  const openSettings = useCallback(() => { setSettingsPage(undefined); setPanel('settings'); }, []);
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
      setEditError(t('Fotoğraf açılamadı. Tekrar deneyebilirsin.'));
    } finally {
      setPickingPhoto(false);
    }
  }

  function saveProfile() {
    if (profileName && !name.trim()) { setEditError(t('Profilinde görünecek adı yaz.')); return; }
    try {
      const nextPhoto = photoChanged ? photo ? storePhoto(photo) : null : undefined;
      updateProfile({ name, bio, accent, photoUri: nextPhoto });
      setCover(coverDraft);
      haptics.success();
      close();
    } catch {
      setEditError(t('Fotoğraf kaydedilemedi. Başka bir fotoğraf seçebilirsin.'));
    }
  }

  const edited = photoChanged || name.trim() !== profileName.trim() || bio.trim() !== profileBio.trim() || coverDraft !== cover
    || accent !== (profileAccent === oldAccent ? defaultAccent : profileAccent);
  function leave(changed: boolean, exit: () => void) {
    if (!changed) { exit(); return; }
    Alert.alert(t('Değişiklikler kaydedilmedi'), t('Çıkarsan yaptığın değişiklikler silinir.'), [
      { text: t('Düzenlemeye devam et'), style: 'cancel' },
      { text: t('Kaydetmeden çık'), style: 'destructive', onPress: exit },
    ]);
  }
  const passportEdited = panel === 'design' && (passportDraft.cover !== passportStyle.cover || passportDraft.frame !== passportStyle.frame);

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
    Alert.alert(t('Keşif notu silinsin mi?'), t('{title} ve ekli fotoğraf bu cihazdan kaldırılır.', { title }), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Sil'), style: 'destructive', onPress: () => { haptics.success(); remove(); } },
    ]);
  }


  const detailsVisible = panel === 'memories' || panel === 'memory';
  const memoryPlace = memoryPost?.placeId ? all.get(memoryPost.placeId) : undefined;
  const level = travelerLevel(visited.length);
  // Yıl sonu kartı: yalnız mevsiminde ve anlatacak kaydı olana.
  const recapYear = visitedPlaceIds.length || trips.length || photoPosts.length ? recapSeason() : undefined;
  const SettingsSheet = settingsOpened ? (require('./SettingsSheet') as typeof import('./SettingsSheet')).SettingsSheet : undefined;
  const PassportDesigner = panel === 'design'
    ? (require('../components/PassportDesigner') as typeof import('../components/PassportDesigner')).PassportDesigner : undefined;
  const ProfileShareSheet = panel === 'share'
    ? (require('../components/ProfileShareSheet') as typeof import('../components/ProfileShareSheet')).ProfileShareSheet : undefined;
  const detailsMounted = useKeepMounted(detailsVisible, 1000);
  const notesMounted = useKeepMounted(panel === 'routeNotes', 1000);
  const passportMounted = useKeepMounted(passportOpen);
  const passportBook = passportMounted ? require('../components/profile/PassportBook') as typeof import('../components/profile/PassportBook') : undefined;
  const passport = { name: profileName || t('Gezgin'), photo: profilePhotoUri, handle: social.me?.handle, level: level.title, visits: visited.length, provinces: provinceStamps };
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
      <ProfileCanvas ref={scroll} glow={glow} coverHeight={coverHeight} cover={<ProfileCover index={cover} accent={profileAccent} bar />}
        toolbar={<>
          <InboxAction onOpen={openInbox} showing={panel === 'inbox' || panel === 'chat'} />
          <DiscoverNotifications badgeColor="#F93159" onOpenTrip={(openTripId) => navigation.navigate('Geziler', { openTripId })} />
          <SettingsAction active={!panel} floating open={openSettings} />
        </>}
        title={<View style={styles.barTitle}>
          <ProfilePortrait name={profileName} uri={ownFace} accent={profileAccent} size={34} rim={1} />
          <Text style={styles.barName} numberOfLines={1}>{profileName || t('Gezgin')}</Text>
          <AccountBadge of={{ plus: premiumActive, biz: social.me?.biz, mark: social.me?.mark }} size={18} />
        </View>}
        action={<SettingsAction active={!panel} open={openSettings} />}>
        <ProfileIdentity name={profileName} plus={premiumActive} biz={social.me?.biz} mark={social.me?.mark} uri={ownFace} accent={profileAccent}
          handle={social.me?.handle} city={homeProvince || undefined} badge={level.title} bio={profileBio} onEdit={showEditRef}
          link={social.status === 'guest' ? null : <FriendsCard onChat={openChat} />}
          actions={<>
            <Pressable accessibilityRole="button" onPress={showEditRef}
              style={({ pressed }) => [styles.mainAction, { backgroundColor: profileAccent, boxShadow: '0px 6px 16px ' + profileAccent + '3D' }, pressed && styles.pressed]}>
              <Text style={styles.mainActionText}>{t('Profili düzenle')}</Text>
            </Pressable>
            <Button secondary icon="share-outline" title={t('Paylaş')} onPress={openShare} style={styles.flex} />
          </>} />
        <ProfileStats items={heroStats} />
        {business ? <View style={styles.business}>
          <BusinessCard business={business} plus={premiumActive} onDirections={(directionsTo) => navigation.navigate('Harita', { directionsTo })} />
          <Button secondary title={t('Sayılarını gör ve düzenle')} icon="stats-chart-outline" onPress={manageBusiness} />
        </View> : null}
        {social.status === 'ready' && social.me ? <HighlightsRow own author={{ id: social.me.id, name: profileName || social.me.name, handle: social.me.handle, avatar: ownFace ?? social.me.avatar, plus: premiumActive }}
          onMap={({ name, ...point }) => openPlace(stopFromLocation({ id: 'story-' + point.latitude + ',' + point.longitude, name, fullName: name, subtitle: '', country: 'Türkiye', point }))} /> : null}
        {social.status === 'guest' ? <View style={styles.guest}><SignInPrompt icon="cloud-done-outline" title={t('Gezilerin seninle gelsin')}
          detail={t('Hesap açarsan gezilerin yedeklenir, yeni telefonunda da açılır; arkadaşlarınla mesajlaşıp birlikte plan yapabilirsin.')} /></View> : null}

        <View onLayout={(event) => { tabsTop.current = coverHeight + event.nativeEvent.layout.y; }}>
          <ProfileTabs items={profileTabs} value={tab} accent={profileAccent} onChange={showTab} />
        </View>
        <Rise key={tab} style={[styles.tabBody, { minHeight: screenHeight - insets.top - 220 }]}>
          {tab === 'map' ? <>
            <JourneyLink start="passport" visited={visitedProvinces}>{(open) => <TravelMap provinces={provinceStamps} width={inner} onOpen={open} />}</JourneyLink>
            <DuelCard count={visitedProvinces.length} />
            {recapYear ? <RecapCard year={recapYear} /> : null}
            <EntryRow image={<Image source={passportArt} style={styles.passportArt} resizeMode="contain" accessible={false} fadeDuration={0} />}
                title={t('Gezgin pasaportu')} detail={t('Damgaların, kapağın ve fotoğraf çerçeven')} onPress={openPassport} />
            <PlusBanner invite />
          </> : null}

          {tab === 'memories' ? memoryCount ? <>
            <SectionHeader title={t('Seyahat günlüğü')} note={String(memoryCount)} icon="add" action={t('Ekle')} onAction={openPanel('add')} />
            <MemoryGrid items={memoryPreview} width={inner} savedIds={savedIds} onOpen={openMemory} onSave={toggleSaved} />
            {memoryCount > memoryPreview.length ? <Button secondary title={t('Tüm anıları gör')} icon="images-outline" onPress={openAllMemories} /> : null}
          </> : <TabEmpty icon="images-outline" scene="foto" title={t('Henüz anı yok')} body={t('Bir fotoğraf veya ziyaret kaydı ekle.')}
            action={t('Anı ekle')} actionIcon="add" onAction={openPanel('add')} /> : null}

          {tab === 'badges' ? <BadgeWall cities={badges} seals={seals} width={inner} accent={profileAccent} onAll={openBadges} onExplore={explore} /> : null}

          {tab === 'shares' ? myPosts.length ? <>
            <SectionHeader title={t('Paylaşımların')} note={String(myPosts.length) + (myFeed.more ? '+' : '')} icon="add" action={t('Hikâye')} onAction={() => compose('story')} />
            <PostGrid posts={myPosts} onOpen={openPost} onAdd={() => compose('post')} />
            {myFeed.more ? <Button secondary title={t('Daha fazla')} icon="chevron-down" busy={myFeed.loading} onPress={() => { void myFeed.load('more'); }} /> : null}
          </> : myFeed.loading ? <Text style={styles.loading}>{t('Paylaşımlar yükleniyor…')}</Text>
            : <TabEmpty icon="albums-outline" scene="karavan" title={t('Henüz paylaşım yok')}
              body={t(social.status === 'guest' ? 'Akış’ta paylaşmak için hesabınla giriş yap.' : social.enabled ? 'Gezdiğin bir yeri fotoğrafıyla paylaş; paylaştıkların burada görünür.' : 'Paylaşımlar için topluluk bağlantısı gerekiyor.')}
              action={social.enabled && social.status !== 'guest' ? t('Yeni paylaşım') : undefined} actionIcon="add" onAction={() => compose('post')} /> : null}
        </Rise>
      </ProfileCanvas>

      {detailsMounted ? <Sheet appearance="minimal" title={panel === 'memory' ? memoryPost?.title || t('Gezi anısı') : t('Anılarım')}
        visible={detailsVisible} onClose={close} onDismiss={finishDismiss} onBack={panel === 'memory' && memoryFromList ? openPanel('memories') : undefined}>
        {panel === 'memory' && memoryPost ? <View style={styles.sheet}>
          {memoryPost.photoUri ? <Image source={{ uri: memoryPost.photoUri }} resizeMode="contain" style={styles.memoryPreview}
            accessibilityLabel={memoryPost.title || t('Gezi anısının fotoğrafı')} /> : null}
          {memoryPost.location || memoryPost.text ? <View style={styles.sheetCard}>
            {memoryPost.location ? <Text style={styles.sheetHeadline}>{tx(memoryPost.location)}</Text> : null}
            {memoryPost.text ? <Text style={styles.sheetNote}>{tx(memoryPost.text)}</Text> : null}
          </View> : null}
          {memoryPlace ? <Button secondary title={t('Haritada göster')} icon="map-outline" onPress={() => afterDismiss(() => openPlace(memoryPlace))} /> : null}
        </View> : null}

        {panel === 'memories' ? <View style={styles.sheet}>
          <MemoryGrid items={memoryPage} width={sheetWidth} savedIds={savedIds} onSave={toggleSaved}
            onOpen={(item) => item.kind === 'place' ? afterDismiss(() => openPlace(item.place)) : openMemory(item, true)} />
          {memoryCount > memoryLimit ? <Button secondary title={t('Daha fazla anı göster')} icon="chevron-down" onPress={() => setMemoryLimit((limit) => limit + MEMORY_PAGE)} /> : null}
        </View> : null}
      </Sheet> : null}

      {notesMounted ? <Sheet appearance="minimal" title={t('Rota notlarım')} visible={panel === 'routeNotes'} onClose={close} onDismiss={finishDismiss}>
        {panel === 'routeNotes' ? <View style={styles.sheet}>
          {routeNotes.length ? <Group>{routeNotes.map((trip, index) => {
            const note = trip.notes.trim() || trip.days.find((day) => day.note.trim())?.note.trim();
            return <Row key={trip.id} icon="journal-outline" title={trip.title} subtitle={note} last={index === routeNotes.length - 1}
              onPress={() => afterDismiss(() => navigation.navigate('Geziler', { openTripId: trip.id }))} />;
          })}</Group> : <EmptyState icon="journal-outline" title={t('Henüz rota notun yok')} body={t('Bir gezinin planında güne not ekleyebilirsin.')}
            action={<Button secondary title={t('Gezilerime git')} icon="briefcase-outline" onPress={() => afterDismiss(() => navigation.navigate('Geziler'))} />} />}
          <Button secondary title={t('Keşif notlarımı aç')} icon="reader-outline" onPress={() => afterDismiss(openPanel('notes'))} />
        </View> : null}
      </Sheet> : null}

      {/* Gezgin pasaportu: sayfası (kapak, sayılar, il damgaları) ve tasarımı */}
      {passportMounted ? <Sheet appearance="minimal" title={panel === 'design' ? t('Pasaportu tasarla') : t('Gezgin pasaportu')} visible={passportOpen}
        onClose={() => leave(passportEdited, close)} onBack={panel === 'design' ? () => leave(passportEdited, openPassport) : undefined}
        footer={panel === 'design' ? <Button title={t('Tasarımı kaydet')} icon="checkmark" disabled={!passportEdited}
          onPress={() => { haptics.success(); updatePassportStyle(passportDraft); setPanel('passport'); }} />
          : <Button secondary title={t('Kapak ve çerçeveyi değiştir')} icon="color-palette-outline" onPress={openDesign} />}>
        {passportBook && PassportDesigner ? <PassportDesigner value={passportDraft} name={passport.name} onChange={setPassportDraft}
          preview={<passportBook.PassportPreview {...passport} design={passportDraft} width={Math.min(sheetWidth, 380)} />} />
          : passportBook && passportOpen ? <View style={styles.sheet}>
            <passportBook.PassportBook {...passport} design={passportStyle} width={Math.min(sheetWidth, 440, Math.max(230, (screenHeight - 368) / 1.42))} />
            {provinceStamps.length ? null : <Text style={styles.passportHint}>{t('Bir ilin damgası, o ilin kilidini açınca basılır.')}</Text>}
          </View> : null}
      </Sheet> : null}
      {badgesMounted ? <CityBadgeCollection progress={cityProgress} visible={panel === 'badges'} onClose={close} onPlace={openPlace} /> : null}

      {/* Arşiv: kayıtlar, rotalar, gidilenler, notlar */}
      {archiveMounted ? <Sheet appearance="minimal" title={t(archive?.title ?? 'Arşiv')} visible={Boolean(archive)} onClose={close} onDismiss={finishDismiss}>
        <View style={styles.sheet}>
          {panel === 'places' && (saved.length ? <Group>{saved.map((place, index) =>
            <PlaceRow key={place.id} place={place} saved last={index === saved.length - 1} onSave={(item) => toggleSaved(item.id)}
              onOpen={(item) => afterDismiss(() => openPlace(item))} />
          )}</Group> : <EmptyState icon="bookmark-outline" title={t('Henüz yer kaydetmedin')} body={t('Haritada veya Akış’ta yer işaretine dokun.')} />)}

          {panel === 'routes' && (routeCount ? <Group>
            {savedUserRoutes.map((route, index) => <Row key={route.id} icon="navigate" title={route.title}
              subtitle={t(route.mode) + ' · ' + localRouteText(route.distance) + ' · ' + localRouteText(route.duration)} last={index === routeCount - 1}
              onPress={() => afterDismiss(() => { requestSavedRoutePlan(route); openMap(); })}
              trailing={<TrashButton label={t('{name} rotasını kaldır', { name: route.title })}
                onPress={() => { haptics.warning(); removeSavedRoute(route.id); showUndo(t('“{name}” silindi', { name: route.title }), () => addSavedRoute(route)); }} />} />)}
            {olderRoutes.map((route, index) => <Row key={route.id} icon="map" title={route.title} subtitle={t('Örnek rota')}
              last={index === olderRoutes.length - 1} onPress={() => afterDismiss(() => { requestRoutePlan(route.id); openMap(); })}
              trailing={<TrashButton label={t('{name} rotasını kaldır', { name: route.title })} onPress={() => toggleSavedRoute(route.id)} />} />)}
          </Group> : <EmptyState icon="navigate-outline" title={t('Henüz rota kaydetmedin')} body={t('Haritada bir rota oluşturup kaydedebilirsin.')}
            action={<Button icon="map" title={t('Rota planla')} onPress={() => afterDismiss(() => navigation.navigate('Harita', { dayPlan: { interest: 'Karışık', request: Date.now() } }))} />} />)}

          {panel === 'visited' && (visited.length ? <Group>{visited.map((place, index) =>
            <PlaceRow key={place.id} place={place} visited saved={savedIds.has(place.id)} last={index === visited.length - 1}
              onSave={(item) => toggleSaved(item.id)} onOpen={(item) => afterDismiss(() => openPlace(item))} />
          )}</Group> : <EmptyState icon="flag-outline" title={t('Henüz ziyaret işaretlemedin')} body={t('Bir yerin ayrıntısında “Buraya gittim”e dokun.')} />)}

          {panel === 'notes' && (archiveCounts.notes ? <Group>
            {photoNotes.map((post, index) => {
              const title = post.title || (post.photoUri ? t('Fotoğraf notu') : t('Keşif notu'));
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
                  <TrashButton label={t('{name} notunu sil', { name: title })} onPress={() => confirmDelete(title, () => removeFeedPost(post.id))} />
                </View>
              </View>;
            })}
            {userPlaces.map((place, index) => <View key={place.id} style={styles.notePlace}>
              <View style={styles.flex}>
                <PlaceRow place={place} saved={savedIds.has(place.id)} last={index === userPlaces.length - 1}
                  onSave={(item) => toggleSaved(item.id)} onOpen={(item) => afterDismiss(() => openPlace(item))} />
              </View>
              <TrashButton label={t('{name} notunu sil', { name: place.name })} onPress={() => confirmDelete(place.name, () => removeDiscovery(place.id))} />
            </View>)}
          </Group> : <EmptyState icon="journal-outline" title={t('Henüz keşif notun yok')} body={t('Profil veya Akış’tan yeni bir not ekleyebilirsin.')}
            action={<Button icon="add" title={t('Not ekle')} onPress={() => afterDismiss(openPanel('add'))} />} />)}
        </View>
      </Sheet> : null}

      {editMounted ? <Sheet appearance="minimal" title={t('Profili düzenle')} visible={panel === 'edit'} onClose={() => leave(edited, close)} avoidKeyboard
        footer={<Button title={t('Kaydet')} icon="checkmark" disabled={!edited} busy={pickingPhoto} onPress={saveProfile} />}>
        <ProfileEditPanel cover={coverDraft} onCover={setCoverDraft} name={name} bio={bio} accent={accent} photo={photo} marks={{ plus: premiumActive, biz: social.me?.biz, mark: social.me?.mark }} accents={accents} handle={social.me?.handle}
          pickingPhoto={pickingPhoto} error={editError} onName={setName} onBio={setBio} onAccent={setAccent}
          onChoosePhoto={() => { void choosePhoto(); }} onRemovePhoto={() => { setPhoto(null); setPhotoChanged(true); }} />
      </Sheet> : null}
      {ProfileShareSheet ? <ProfileShareSheet name={profileName || t('Gezgin')} photo={ownFace} bio={profileBio} design={passportStyle}
        cover={cover} level={level.title} visited={visited} visits={visited.length} cityCount={cityCount} provinces={provinceStamps}
        badges={badges} handle={social.me?.handle} onClose={close} /> : null}
      {SettingsSheet ? <SettingsSheet visible={panel === 'settings'} start={settingsPage} onClose={close} onEditProfile={showEditRef} shortcuts={[
        { title: 'Arşivim', items: [
          { icon: 'bookmark-outline', jelly: 'Bookmark', title: 'Kaydedilenler', detail: saved.length ? tn('{n} yer', saved.length) : undefined, onPress: () => setPanel('places') },
          { icon: 'git-branch-outline', jelly: 'Pin', title: 'Kaydedilen rotalar', detail: routeCount ? tn('{n} rota', routeCount) : undefined, onPress: () => setPanel('routes') },
          { icon: 'journal-outline', jelly: 'Knowledge', title: 'Rota notlarım', onPress: () => setPanel('routeNotes') },
          { icon: 'flag-outline', jelly: 'Location', title: 'Gittiklerim', detail: visited.length ? tn('{n} yer', visited.length) : undefined, onPress: () => setPanel('visited') },
        ] },
        { title: 'Gezgin araçları', items: [
          { icon: 'compass-outline', jelly: 'Compass', title: 'Yol ve keşif araçları', detail: 'Sesli rehber, yakın hizmetler ve daha fazlası', onPress: () => setPanel('tools') },
          { icon: 'color-palette-outline', jelly: 'Image', title: 'Kapak ve çerçeve', onPress: openDesign },
          { icon: 'ribbon-outline', jelly: 'Medal', title: 'Şehir rozetleri', detail: cityProgress.size ? tn('{n} rozet', cityProgress.size) : undefined, onPress: () => setPanel('badges') },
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

function TrashButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} onPress={onPress}
    style={({ pressed }) => [styles.trash, pressed && styles.pressed]}>
    <Ionicons name="trash-outline" size={18} color={travel.ink} />
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.67 },
  barTitle: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  barName: { flexShrink: 1, color: ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3 },
  mainAction: { ...liquid.primary, flex: 1, minHeight: 50, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 25, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  mainActionText: { color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '700', textAlign: 'center' },
  guest: { marginTop: 16 },
  business: { marginTop: 18, gap: 10 },
  tabBody: { gap: 12, paddingTop: 14 },
  entries: { gap: 2, marginBottom: -6 },
  passportArt: { width: 36, height: 36 },
  loading: { color: muted, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingVertical: 34 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  memoryPreview: { width: '100%', height: 270, backgroundColor: '#F1EAF8', borderRadius: 15 },
  sheet: { gap: 12, paddingBottom: 12 },
  passportPage: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: line },
  passportHint: { color: muted, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingHorizontal: 12 },
  sheetCard: { borderRadius: 16, padding: 13, gap: 7, backgroundColor: '#F7F0FC', borderWidth: StyleSheet.hairlineWidth, borderColor: line },
  sheetHeadline: { color: ink, fontSize: 17, fontWeight: '800' },
  sheetNote: { fontSize: 14, lineHeight: 20, color: muted },
  pickBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, marginLeft: 10, paddingRight: 12, paddingVertical: 8, minHeight: 61 },
  pickTitle: { fontSize: 15, fontWeight: '700', color: ink },
  pickMeta: { fontSize: 13, color: muted, marginTop: 2 },
  noteRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12 },
  noteThumb: { width: 42, height: 42, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEE4F6' },
  noteImage: { width: '100%', height: '100%' },
  notePlace: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  trash: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0E7F8' },
});
