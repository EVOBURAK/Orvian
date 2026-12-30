import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GuestPage } from '../components/account/GuestPage';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { DiscoverNotifications } from '../components/DiscoverNotifications';
import { AudiencePicker, type Audience } from '../components/feed/AudiencePicker';
import { ComposeBar } from '../components/feed/ComposeBar';
import { FeedCard, type FeedPhoto } from '../components/feed/FeedCard';
import { FeedCommentsSheet, PhotoViewer, type FeedComposerMode } from '../components/feed/FeedSheets';
import { GlassTabs, type GlassTab } from '../components/feed/GlassTabs';
import { remoteToPost, sharePost } from '../components/feed/postTools';
import { RemoteCommentsSheet } from '../components/feed/RemoteComments';
import { TravelNotes } from '../components/feed/TravelNotes';
import { useRemoteCard, useRemoteMenu } from '../components/feed/useRemotePosts';
import { GroupsPanel } from '../components/groups/GroupsPanel';
import { EnterRow } from '../components/motion';
import { MotionGlyph } from '../components/OrvianMotion';
import { Pressable } from '../components/Pressable';
import { rootGlow } from '../components/screenGlow';
import { InboxAction } from '../components/social/InboxAction';
import { PeopleSearchResults, PeopleSheet, PersonAvatar } from '../components/social/PeopleSheet';
import { PersonProfileSheet } from '../components/social/PersonProfileSheet';
import { FeedAd } from '../components/sponsor/SponsorParts';
import type { NewStory } from '../components/story/StoryEditor';
import { StoryRail } from '../components/story/StoryRail';
import { TravelCanvas, journal } from '../components/TravelCanvas';
import { TravelButton, TravelIconButton, TravelScrollChrome, TravelTabs, travel, type ScrollTracker } from '../components/TravelUI';
import { useKeepMounted } from '../components/useKeepMounted';
import { useVisitToggle } from '../components/useVisit';
import { windowLayout } from '../components/windowLayout';
import { useDiscovery } from '../context/DiscoveryContext';
import type { FeedComment, NewDiscovery } from '../context/DiscoveryContext';
import { usePremium } from '../context/PremiumContext';
import { useSocial } from '../context/SocialContext';
import { useCampaigns, type HouseAd } from '../data/houseAds';
import { placePhotos } from '../data/placePhotos';
import { getPlaceCoordinates, parsePlaceCoordinates, places } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import { provincePlateAt } from '../data/provinceLocation';
import { provinces } from '../data/provinces';
import { normalizeSearch } from '../data/searchCatalog';
import { useStored } from '../features/storage';
import type { IconName } from '../icons';
import { setTabBarMinimized } from '../navigation/chrome';
import { useSceneFocused } from '../navigation/sceneFocus';
import type { DirectionsTarget, RootTabParamList } from '../navigation/types';
import { useTabScrollToTop } from '../navigation/useTabScrollToTop';
import { ageLabel } from '../services/age';
import { Alert } from '../services/appAlert';
import { useAppForeground } from '../services/appForeground';
import { haptics } from '../services/haptics';
import { storePhoto } from '../services/localPhotos';
import { plusOnly } from '../services/plusGate';
import { api } from '../services/social/api';
import type { RemotePost, SocialPerson } from '../services/social/api';
import { groupName, useGroups, type Group } from '../services/social/groups';
import { peopleFromPosts, removeStory, storyDuration, useStories, type Story, type StoryPerson } from '../services/social/stories';
import { useRemoteFeed, type FeedScope } from '../services/social/useRemoteFeed';
import { stopFromLocation } from '../services/stopSearch';

import { t, tn, tx, currentLanguage } from '../i18n';

/*
 * AKIŞ (30 Aralık 2026'da baştan yazıldı). Parmakla sürüklenen cam seçici: Herkes, Arkadaşlar, Gruplar, Sorular ve portre.
 * Portrenin altında iki bölüm var: Paylaşımlarım ve Kaydedilenler.
 * Paylaşım kartı fotoğraf öncelikli (feed/FeedCard), paylaşmak tek dokunuş (ComposeBar), gruplar groups/ klasöründe.
 */
type Tab = 'all' | 'friends' | 'groups' | 'questions' | 'saved' | 'mine';
const tabs: readonly { id: Tab; label: string; social?: boolean }[] = [
  { id: 'all', label: 'Herkes' }, { id: 'friends', label: 'Arkadaşlar', social: true }, { id: 'groups', label: 'Gruplar', social: true }, { id: 'questions', label: 'Sorular', social: true },
  { id: 'mine', label: 'Paylaşımlarım' }, { id: 'saved', label: 'Kaydedilenler' },
];
const ownTabs = ['mine', 'saved'] as const;
/** remote: sunucudaki gönderi. local: bu cihazdaki kaydı (sunucudaki kopyasıyla eşleşmişse ikisi de). */
type Entry = { post: FeedPost; place?: Place; remote?: RemotePost; local?: FeedPost };
type FeedRow = { key: string; entry: Entry } | { key: string; ad: HouseAd };
/** Akışta reklamın yeri: üçüncü paylaşımdan sonra, sonra her sekiz paylaşımda bir. */
const AD_FIRST = 3, AD_EVERY = 8;
type Panel = { kind: 'comments'; post: FeedPost } | { kind: 'place'; place: Place } | { kind: 'photo'; photo: FeedPhoto } | { kind: 'remoteComments'; post: RemotePost; place?: Place }
  | { kind: 'people' } | { kind: 'person'; person: SocialPerson };

const noComments: readonly FeedComment[] = [];
const rowKey = ({ key }: FeedRow) => key;
const searchTextByPost = new WeakMap<FeedPost, string>();
const { ink, accent } = journal;

/** Sunucunun metin temizliğiyle aynı (worker.js cleanText): satır sonu öncesi boşluk, kenar boşlukları. */
const serverText = (value: string | null | undefined) => (value ?? '').replace(/\s+\n/g, '\n').trim();

/**
 * Eşleşme yedeği (kimlik bağı olmayan eski paylaşımlar): aynı başlık + metin + tür, 10 dk içinde.
 * Konum karşılaştırılmaz: cihaz koordinatlı paylaşımda bölge adını kendisi dolduruyor, sunucuya boş gidiyordu (11 Aralık:
 * bu fark yüzünden paylaşım Akış'ta iki kez görünüyordu).
 */
function sameShare(local: FeedPost, remote: RemotePost) {
  return serverText(local.title) === serverText(remote.title) && serverText(local.text) === serverText(remote.text)
    && Boolean(local.isStory) === remote.story
    && Math.abs((local.createdAt ?? 0) - remote.createdAt) < 10 * 60_000;
}

function feedSearchText(post: FeedPost) {
  const cached = searchTextByPost.get(post);
  if (cached !== undefined) return cached;
  const text = normalizeSearch([post.title, post.text, post.location, post.author, ...post.tags].filter(Boolean).join(' '));
  searchTextByPost.set(post, text);
  return text;
}

/** Yalnız cihazdaki paylaşımın görseli: kendi fotoğrafı, yoksa bağlı olduğu yerin fotoğrafı. */
function localPhoto({ post, place }: Entry): FeedPhoto | undefined {
  if (post.photoUri) return { source: { uri: post.photoUri }, label: post.title };
  const picture = place && placePhotos[place.id];
  return picture ? { source: picture.source, label: picture.subject ?? place.name, credit: picture } : undefined;
}

const glow = rootGlow('feed');

/** Üye olmadan topluluk yerine giriş kartı: ağır akış hiç kurulmaz. */
export function FeedScreen() {
  const { status } = useSocial();
  if (status === 'guest') return <GuestPage page="feed" />;
  return <CommunityFeed />;
}

function CommunityFeed() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const focused = useSceneFocused();
  const [inboxOpen, setInboxOpen] = useState(false);
  const active = useAppForeground() && focused && !inboxOpen;
  const { bottom, top, left, right } = useSafeAreaInsets();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const { split, canvas, rail } = windowLayout(windowWidth - left - right, fontScale);
  const list = useRef<FlatList<FeedRow>>(null);
  const chromeTrack = useRef<ScrollTracker>(undefined);
  useTabScrollToTop(list);
  const toggleVisit = useVisitToggle();

  const {
    region, regionPoint, userPlaces, catalogPlaces, userPosts, profileName, profilePhotoUri, savedPlaceIds, savedPostIds, plannedPlaceIds,
    likedPostIds, feedComments, addDiscovery, removeFeedPost, toggleLike, toggleSaved, toggleSavedPost,
    togglePlanned, addFeedComment, removeFeedComment, visitedPlaceIds, registerPlaces,
  } = useDiscovery();
  const social = useSocial();
  const online = social.status === 'ready';
  const [tab, setTab] = useState<Tab>('all');
  // Kaydedilenler sekmesi açılırken listelenir: kaydı kaldırınca satır düşer, liste baştan yüklenmez.
  const [savedScope, setSavedScope] = useState<FeedScope>('saved:');
  const scope: FeedScope = tab === 'questions' ? 'all' : tab === 'saved' ? savedScope : tab;
  const remote = useRemoteFeed(scope, online, active && tab !== 'questions');
  const groups = useGroups(online ? social.me?.id : undefined);
  const [group, setGroup] = useState<{ id: string; initial?: Group }>();
  const [creating, setCreating] = useState(false);
  const GroupSheet = useKeepMounted(!!group) ? (require('../components/groups/GroupSheet') as typeof import('../components/groups/GroupSheet')).GroupSheet : undefined;
  const GroupEditor = creating ? (require('../components/groups/GroupEditor') as typeof import('../components/groups/GroupEditor')).GroupEditor : undefined;
  // Soruya eklenebilecek konum önerisi (sorular şehre göre süzülmez; bütün gezginler bir arada).
  const homeCity = useMemo(() => {
    if (tab !== 'questions') return '';
    const explicit = provinces.find((p) => p.name === region);
    if (explicit) return explicit.name;
    if (region === 'Türkiye' || region === 'Tüm dünya') return '';
    const plate = provincePlateAt(regionPoint);
    return provinces.find((p) => p.plate === plate)?.name ?? '';
  }, [region, regionPoint, tab]);
  const [audience, setAudience] = useState<Audience>('public');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(Date.now);
  const [panel, setPanel] = useState<Panel>();
  const [composer, setComposer] = useState<FeedComposerMode>();
  /** Hikâye düzenleyicisi bir gönderinin fotoğrafıyla açılacaksa. */
  const [storyPhoto, setStoryPhoto] = useState<ComponentProps<typeof import('../components/story/StoryEditor').StoryEditor>['initial']>();
  const [viewer, setViewer] = useState<{ people: readonly StoryPerson[]; start: number; from?: string }>();
  const [highlighting, setHighlighting] = useState<Story>();
  const keepInbox = useKeepMounted(inboxOpen);
  const FriendInboxSheet = keepInbox
    ? (require('../components/social/FriendChatSheet') as typeof import('../components/social/FriendChatSheet')).FriendInboxSheet : undefined;
  const openInbox = useCallback(() => setInboxOpen(true), []);
  const closeInbox = useCallback(() => { setInboxOpen(false); setChatRequest(undefined); }, []);
  const [chatRequest, setChatRequest] = useState<{ id: string; request: number }>();
  const openNotificationTrip = useCallback((openTripId: string) => navigation.navigate('Geziler', { openTripId }), [navigation]);
  const actionAfterDismiss = useRef<(() => void) | undefined>(undefined);
  const latestPostAt = useMemo(() => {
    let latest = 0;
    for (const posts of [userPosts, remote.posts]) {
      for (const { createdAt } of posts) {
        if (typeof createdAt === 'number' && Number.isFinite(createdAt)) latest = Math.max(latest, createdAt);
      }
    }
    return latest;
  }, [remote.posts, userPosts]);

  useEffect(() => {
    if (!active || !latestPostAt) return;
    const first = Date.now();
    setNow(first);
    if (first - latestPostAt >= storyDuration) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time - latestPostAt >= storyDuration) clearInterval(timer);
    }, 60_000);
    return () => clearInterval(timer);
  }, [active, latestPostAt]);

  const byId = useMemo(() => {
    const wanted = new Set(userPosts.map(({ placeId }) => placeId)), indexed = new Map<string, Place>();
    for (const source of [places, catalogPlaces, userPlaces]) for (const place of source) if (wanted.has(place.id)) indexed.set(place.id, place);
    return indexed;
  }, [catalogPlaces, userPlaces, userPosts]);
  const saved = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const savedPosts = useMemo(() => new Set(savedPostIds), [savedPostIds]);
  const planned = useMemo(() => new Set(plannedPlaceIds), [plannedPlaceIds]);
  const liked = useMemo(() => new Set(likedPostIds), [likedPostIds]);
  const commentsByPost = useMemo(() => {
    const grouped = new Map<string, FeedComment[]>();
    for (const comment of feedComments) {
      const known = grouped.get(comment.postId);
      if (known) known.push(comment);
      else grouped.set(comment.postId, [comment]);
    }
    return grouped;
  }, [feedComments]);

  // Cihaz gönderisi → sunucudaki kopyasının kimliği (paylaşırken kaydedilir; aynı paylaşım iki kez görünmesin).
  const [remoteLinks, setRemoteLinks] = useStored<Record<string, string>>('feed.remoteLinks', {});
  const linkedRemote = useMemo(() => new Set(Object.values(remoteLinks)), [remoteLinks]);
  // Hikâyeler: sunucudakiler kişi kişi gelir; yalnız bu telefonda duran (gönderilirken, bağlantı yokken) kendi hikâyelerin halkanın başına eklenir.
  const storyLine = useStories(online ? social.me?.id : undefined, active, remote.posts, now);
  const stories = useMemo<StoryPerson[]>(() => {
    // Kendi adın ve portren telefondaki hâliyle görünür (sunucuya yeni fotoğraf henüz gitmemiş olabilir).
    const people = storyLine.people.map((person) => person.own ? { ...person, author: { ...person.author, name: profileName || person.author.name, avatar: profilePhotoUri ?? person.author.avatar } } : person);
    const mine = people.find((person) => person.own);
    const sent = new Set(mine?.stories.map(({ id }) => id));
    const local = userPosts.flatMap((post): Story[] => {
      if (!post.isStory || !post.photoUri || !post.createdAt || now - post.createdAt >= storyDuration) return [];
      const linked = remoteLinks[post.id];
      // Sunucuya ulaşmış olan oradan gösterilir; bağı kaydedilmemiş eski paylaşım zamanından tanınır.
      if (linked ? online || sent.has(linked) : mine?.stories.some((story) => Math.abs(story.createdAt - post.createdAt!) < 60_000)) return [];
      return [{ id: post.id, photo: post.photoUri, aspect: post.photoAspectRatio ?? null, title: post.title ?? null, text: post.text, location: post.location || null, point: null,
        visibility: 'public', createdAt: post.createdAt, likes: 0, liked: false, seen: true, local: post }];
    });
    if (!local.length) return people;
    const own: StoryPerson = mine ?? { friend: false, own: true, stories: [], author: { id: social.me?.id ?? 'me', name: profileName || t('Gezgin'), handle: social.me?.handle ?? '', avatar: profilePhotoUri ?? social.me?.avatar ?? null, plus: social.me?.plus } };
    return [{ ...own, stories: [...own.stories, ...local].sort((a, b) => a.createdAt - b.createdAt) }, ...people.filter((person) => person !== mine)];
  }, [now, online, profileName, profilePhotoUri, remoteLinks, social.me, storyLine.people, userPosts]);
  const entries = useMemo<Entry[]>(() => {
    const mineRemote = remote.posts.filter((item) => item.author.id === social.me?.id);
    const matched = new Set<string>();
    const local = tab === 'friends' || tab === 'groups' ? [] : userPosts.map((post): Entry => {
      // Önce kimlik bağı (paylaşırken kaydedilir), yoksa içerik benzerliği.
      const linked = remoteLinks[post.id];
      const twin = (linked ? mineRemote.find((item) => item.id === linked) : undefined)
        ?? mineRemote.find((item) => !matched.has(item.id) && !linkedRemote.has(item.id) && sameShare(post, item));
      if (twin) matched.add(twin.id);
      const place = post.placeId ? byId.get(post.placeId) : undefined;
      return twin ? { post: remoteToPost(twin), remote: twin, local: post, place } : { post, local: post, place };
    });
    const shared = remote.posts.filter((item) => !matched.has(item.id)).map((item): Entry => ({ post: remoteToPost(item), remote: item }));
    return [...shared, ...local].sort((a, b) => (b.post.createdAt ?? 0) - (a.post.createdAt ?? 0));
  }, [byId, linkedRemote, remote.posts, remoteLinks, social.me?.id, tab, userPosts]);

  const { active: plus } = usePremium();
  const campaigns = useCampaigns(focused, undefined, 'feed');
  const ads = useMemo(() => plus ? [] : campaigns, [plus, campaigns]);
  const rows = useMemo<FeedRow[]>(() => {
    // Gruplar sekmesinde arama grupların kendisinde yapılır.
    const words = tab === 'groups' ? [] : normalizeSearch(query).split(' ').filter(Boolean);
    const visible = entries.filter(({ post, remote: shared, local }) => {
      if (shared?.story && !local && now - shared.createdAt >= storyDuration) return false;
      // Hikâyeler gönderiler arasında durmaz: şeritte, sonra Öne çıkanlar'da (30 Aralık 2026'ya dek Paylaşımlarım'da gönderi gibi görünüyordu).
      if (post.isStory && tab !== 'saved') return false;
      if (tab === 'mine' && !local && shared?.author.id !== social.me?.id) return false;
      if (tab === 'friends' && shared?.author.id === social.me?.id) return false;
      if (tab === 'saved' && !(shared || !post.placeId ? savedPosts.has(post.id) : saved.has(post.placeId))) return false;
      const text = words.length ? feedSearchText(post) : '';
      return words.every((word) => text.includes(word));
    });
    const items: FeedRow[] = visible.map((entry) => ({ key: entry.post.id, entry }));
    if (tab === 'all' && !words.length) {
      let added = 0;
      for (let at = AD_FIRST; at <= items.length && added < ads.length; at += AD_EVERY + 1) { items.splice(at, 0, { key: ads[added].id, ad: ads[added] }); added++; }
    }
    return items;
  }, [ads, entries, now, query, saved, savedPosts, social.me?.id, tab]);

  const goTop = useCallback(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); chromeTrack.current?.(undefined); }, []);
  const openPlace = useCallback((place: Place, focusIn3D = false) => {
    navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now(), focusIn3D });
  }, [navigation]);
  const directions = useCallback((directionsTo: DirectionsTarget) => { setGroup(undefined); navigation.navigate('Harita', { directionsTo }); }, [navigation]);
  const closePanel = useCallback(() => {
    actionAfterDismiss.current = undefined;
    setPanel(undefined);
  }, []);
  const startGroup = useCallback(() => { if (!plusOnly(true, 'groups')) setCreating(true); }, []);
  const openGroup = useCallback((target: { id: string } | Group) => {
    Keyboard.dismiss();
    haptics.selection();
    setGroup({ id: target.id, initial: 'members' in target ? target : undefined });
  }, []);

  // Bildirime dokununca (beğeni / yorum): gönderi sunucudan alınır ve yorumlarıyla açılır.
  const route = useRoute<RouteProp<RootTabParamList, 'Akış'>>();
  const openPostRequest = route.params?.openPost;
  const handledPostRequest = useRef(0);
  const sheetOpen = Boolean(panel || composer || viewer || highlighting || inboxOpen || group || creating);
  useEffect(() => {
    if (!focused || !online || sheetOpen || !openPostRequest || handledPostRequest.current === openPostRequest.request) return undefined;
    const controller = new AbortController();
    function finish() {
      if (controller.signal.aborted || !openPostRequest) return false;
      handledPostRequest.current = openPostRequest.request;
      navigation.setParams({ openPost: undefined });
      return true;
    }
    api<{ post: RemotePost }>('/v1/posts/' + encodeURIComponent(openPostRequest.id), { signal: controller.signal })
      .then(({ post }) => {
        if (!finish()) return;
        Keyboard.dismiss();
        if (!post.story) { setPanel({ kind: 'remoteComments', post }); return; }
        // Hikâye bildirimi izleyicide açılır; şerit henüz gelmediyse yalnız o hikâye.
        const at = stories.findIndex((person) => person.stories.some(({ id }) => id === post.id));
        const people = at < 0 ? peopleFromPosts([post], social.me?.id, Date.now()) : stories;
        if (people.length) setViewer({ people, start: Math.max(0, at), from: post.id });
        else Alert.alert(t('Hikâyenin süresi dolmuş'), t('Hikâyeler 24 saat görünür.'));
      })
      .catch((problem: unknown) => {
        if (finish()) Alert.alert(t('Gönderi açılamadı'), problem instanceof Error ? tx(problem.message) : t('Daha sonra tekrar dene.'));
      });
    return () => controller.abort();
  }, [focused, navigation, online, openPostRequest, sheetOpen, social.me?.id, stories]);
  // Profil › Paylaşımlar'daki "Yeni paylaşım" ve "Hikâye".
  const composeRequest = route.params?.compose;
  useEffect(() => {
    if (!focused || sheetOpen || !composeRequest) return;
    navigation.setParams({ compose: undefined });
    setComposer(composeRequest.mode);
  }, [composeRequest, focused, navigation, sheetOpen]);
  // Grup bildirimine dokununca (istek, onay, yeni buluşma): Gruplar sekmesi ve grubun sayfası.
  const openGroupRequest = route.params?.openGroup;
  useEffect(() => {
    if (!focused || !online || sheetOpen || !openGroupRequest) return;
    navigation.setParams({ openGroup: undefined });
    setTab('groups');
    openGroup(openGroupRequest);
  }, [focused, navigation, online, openGroup, openGroupRequest, sheetOpen]);
  // Mesaj bildirimine dokununca: Mesajlar açılır, o arkadaşla sohbet sağdan kayar.
  const openChatParam = route.params?.openChat;
  useEffect(() => {
    if (!focused || !openChatParam) return;
    navigation.setParams({ openChat: undefined });
    Keyboard.dismiss();
    setChatRequest(openChatParam);
    setInboxOpen(true);
  }, [focused, navigation, openChatParam]);
  // Profil linki (/u/<kullanıcı adı>) uygulamada açılınca: kişi sunucudan alınır, profil sayfası açılır.
  const openProfileRequest = route.params?.openProfile;
  const handledProfileRequest = useRef(0);
  useEffect(() => {
    if (!focused || !online || sheetOpen || !openProfileRequest || handledProfileRequest.current === openProfileRequest.request) return undefined;
    const controller = new AbortController();
    function finish() {
      if (controller.signal.aborted || !openProfileRequest) return false;
      handledProfileRequest.current = openProfileRequest.request;
      navigation.setParams({ openProfile: undefined });
      return true;
    }
    const key = 'id' in openProfileRequest ? openProfileRequest.id : '@' + openProfileRequest.handle.replace(/^@/, '');
    api<{ user: SocialPerson }>('/v1/users/' + encodeURIComponent(key), { signal: controller.signal })
      .then(({ user }) => {
        if (!finish()) return;
        Keyboard.dismiss();
        if (user.id === social.me?.id) navigation.navigate('Profil');
        else setPanel({ kind: 'person', person: user });
      })
      .catch((problem: unknown) => {
        if (finish()) Alert.alert(t('Profil açılamadı'), problem instanceof Error ? tx(problem.message) : t('Daha sonra tekrar dene.'));
      });
    return () => controller.abort();
  }, [focused, navigation, online, openProfileRequest, sheetOpen, social.me?.id]);
  const openStory = useCallback((start: number) => setViewer({ people: stories, start }), [stories]);

  function runAfterPanel(action: () => void) {
    if (Platform.OS === 'ios') actionAfterDismiss.current = action;
    setPanel(undefined);
    if (Platform.OS !== 'ios') action();
  }

  function afterPanelDismiss() {
    const next = actionAfterDismiss.current;
    actionAfterDismiss.current = undefined;
    next?.();
  }

  const selectTab = useCallback((next: Tab) => {
    haptics.selection();
    Keyboard.dismiss();
    setTabBarMinimized(false);
    if (next === 'questions') { setSearching(false); setQuery(''); }
    if (next === 'saved') setSavedScope(`saved:${savedPostIds.filter((id) => id.startsWith('remote-')).slice(-48).map((id) => id.slice(7)).join(',')}`);
    setTab(next);
    goTop();
  }, [goTop, savedPostIds]);

  function toggleSearch() {
    haptics.selection();
    if (tab === 'questions') setTab('all');
    if (searching) setQuery('');
    else goTop();
    setSearching(!searching);
  }

  const { patch: patchRemote, toggleLike: toggleRemoteLike, load: loadRemote, publish: publishRemote } = remote;
  const openPeople = useCallback(() => { haptics.selection(); setPanel({ kind: 'people' }); }, []);
  const openPerson = useCallback((person: SocialPerson) => setPanel({ kind: 'person', person }), []);
  const showPlace = useCallback((place: Place) => setPanel({ kind: 'place', place }), []);
  const localTwin = useCallback((shared: RemotePost) => entries.find((entry) => entry.remote?.id === shared.id), [entries]);
  const openRemote = useCallback((post: RemotePost) => setPanel({ kind: 'remoteComments', post, place: localTwin(post)?.place }), [localTwin]);
  const openRemotePhoto = useCallback((post: RemotePost) => { if (post.photo) setPanel({ kind: 'photo', photo: { source: { uri: post.photo }, label: post.title ?? undefined } }); }, []);
  const remoteMenu = useRemoteMenu(remote);
  /** Gönderiyi hikâyeye taşır: kendininki ya da herkese açık olan. Başkasınınkinde sahibinin adı fotoğrafın altına yazılır. */
  const toStory = useCallback((shared: RemotePost) => {
    const own = shared.author.id === social.me?.id, width = 1080;
    if (!shared.photo) return;
    haptics.light();
    setStoryPhoto({ uri: shared.photo, width, height: Math.round(width / (shared.aspect || 1)), credit: own ? undefined : '@' + shared.author.handle,
      place: shared.point ? { name: shared.location || shared.title || t('Konum'), latitude: shared.point.latitude, longitude: shared.point.longitude } : undefined });
    setComposer('story');
  }, [social.me?.id]);
  const openRemoteMenu = useCallback((shared: RemotePost) => {
    const { place, local } = localTwin(shared) ?? {}, point = shared.point;
    const shareable = shared.photo && !shared.group && (shared.visibility === 'public' || shared.author.id === social.me?.id);
    remoteMenu(shared, { onRemoved: () => { if (local) removeFeedPost(local.id); }, extra: [
      ...(shareable ? [{ text: t('Hikâyene ekle'), onPress: () => toStory(shared) }] : []),
      ...(place ? [{ text: t('Haritada göster'), onPress: () => openPlace(place) }] : []),
      ...(!place && point ? [{ text: t('Yol tarifi al'), onPress: () => directions({ name: shared.title || shared.location || t('{name} konumu', { name: shared.author.name }), ...point }) }] : []),
    ] });
  }, [directions, localTwin, openPlace, remoteMenu, removeFeedPost, social.me?.id, toStory]);
  const remoteCard = useRemoteCard({ toggleLike: toggleRemoteLike, now, onComments: openRemote, onMenu: openRemoteMenu, onPhoto: openRemotePhoto, onPerson: openPerson, onGroup: openGroup, onPlace: showPlace });

  const renderRow = useCallback(({ item }: { item: FeedRow }) => {
    if ('ad' in item) return <FeedAd ad={item.ad} />;
    const { post, place, remote: shared } = item.entry;
    if (shared) return remoteCard(shared, place);
    // Yalnız bu cihazda duran paylaşım (topluluğa bağlı değilken yazılan).
    const photo = localPhoto(item.entry), isLiked = liked.has(post.id);
    return <FeedCard author={profileName || t('Gezgin')} plus={social.me?.plus} avatar={profilePhotoUri} location={post.location || undefined} time={ageLabel(post.createdAt, now)}
      note={social.enabled ? t('Yalnız sende') : undefined} title={post.title} body={post.text} photo={photo} photoAspectRatio={post.photoAspectRatio}
      liked={isLiked} likeCount={isLiked ? 1 : 0} commentCount={commentsByPost.get(post.id)?.length} saved={post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id)}
      onLike={() => { haptics.light(); toggleLike(post.id); }} onSave={() => { haptics.light(); if (post.placeId) toggleSaved(post.placeId); else toggleSavedPost(post.id); }}
      onShare={() => { void sharePost(post, place); }} onComment={() => setPanel({ kind: 'comments', post })}
      onMore={() => Alert.alert(post.title || t('Gönderi seçenekleri'), undefined, [
        ...(place ? [{ text: t('Haritada göster'), onPress: () => openPlace(place) }] : []),
        { text: t('Paylaşımı sil'), style: 'destructive', onPress: () => Alert.alert(t('Paylaşım silinsin mi?'), t('Paylaşım ve ekli fotoğraf cihazdan kaldırılır.'), [
          { text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: () => { removeFeedPost(post.id); haptics.success(); } }]) },
        { text: t('Vazgeç'), style: 'cancel' }])}
      onPlace={place ? () => { haptics.light(); showPlace(place); } : undefined} onPhoto={photo ? () => setPanel({ kind: 'photo', photo }) : undefined} />;
  }, [commentsByPost, liked, now, openPlace, profileName, profilePhotoUri, remoteCard, removeFeedPost, saved, savedPosts, showPlace, social.enabled, social.me?.plus, toggleLike, toggleSaved, toggleSavedPost]);

  // Akış ilk dolduğunda kartlar sırayla yükselir; sonradan kaydırılıp gelenler düz çizilir.
  const rowsBorn = useRef(0);
  if (rows.length && !rowsBorn.current) rowsBorn.current = Date.now();
  const enterRow = useCallback(({ item, index }: { item: FeedRow; index: number }) => <EnterRow index={index} since={rowsBorn.current}>
    <View style={styles.row}>{renderRow({ item })}</View>
  </EnterRow>, [renderRow]);

  const remoteError = social.enabled && (social.status === 'error' || (online && remote.error && !remote.posts.length));
  const incoming = social.incoming.length;
  const retryFeed = useCallback(() => {
    haptics.selection();
    if (social.status === 'error') social.connect();
    else void loadRemote('reset');
  }, [loadRemote, social.connect, social.status]);
  const header = useMemo(() => <View style={styles.listHeader}>
    {searching && tab !== 'groups' && query.trim().length >= 2 ? <PeopleSearchResults query={query} /> : null}
    {tab === 'groups' ? <GroupsPanel mine={groups.mine} groups={groups.groups} failed={groups.failed || social.status === 'error'} load={groups.load} query={searching ? query : ''} onOpen={openGroup} onCreate={startGroup} />
      : searching || tab === 'saved' ? null : <>
        <ComposeBar name={profileName || social.me?.name || ''} avatar={profilePhotoUri ?? social.me?.avatar} text={t('Bugün nereyi gezdin?')} onPress={() => setComposer('post')} />
        {tab === 'mine' ? null : <StoryRail name={profileName || social.me?.name || ''} avatar={profilePhotoUri ?? social.me?.avatar} people={stories} onAdd={() => setComposer('story')} onOpen={openStory} />}
        {tab === 'friends' || incoming ? <Pressable accessibilityRole="button" onPress={openPeople} style={({ pressed }) => [styles.friends, pressed && styles.pressed]}>
          <View style={styles.friendsIcon}><Ionicons name={incoming ? 'person-add' : 'people'} size={20} color="#FFFFFF" /></View>
          <Text style={styles.friendsText}>{incoming ? tn('{n} arkadaşlık isteği bekliyor', incoming) : t('Arkadaş ara ve yönet')}</Text>
          <Ionicons name="chevron-forward" size={18} color={travel.muted} />
        </Pressable> : null}
      </>}
    {tab === 'groups' && rows.length ? <Text accessibilityRole="header" style={styles.section}>{t('Gruplarından')}</Text> : null}
    {remoteError && tab !== 'groups' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Topluluk akışı yüklenemedi, tekrar dene')}
      onPress={retryFeed} style={({ pressed }) => [styles.offline, pressed && styles.pressed]}>
      <Ionicons name="cloud-offline-outline" size={18} color={travel.pine} />
      <Text style={styles.offlineText}>{t('Topluluk paylaşımları yüklenemedi · Tekrar dene')}</Text>
    </Pressable> : null}
  </View>, [groups.failed, groups.groups, groups.load, groups.mine, incoming, openGroup, openPeople, openStory, profileName, profilePhotoUri, query, remoteError, retryFeed, rows.length, searching,
    social.me?.avatar, social.me?.name, social.status, stories, tab]);
  const empty = useMemo(() => tab === 'groups' ? undefined : remote.loading && online
    ? <ActivityIndicator accessibilityLabel={t('Paylaşımlar yükleniyor')} color={travel.pine} style={styles.loadingFeed} />
    : remoteError ? undefined : <FeedEmpty tab={tab} searching={query.trim().length > 0} onCompose={() => setComposer('post')} onPeople={openPeople} />,
  [online, openPeople, query, remote.loading, remoteError, tab]);
  const footer = useMemo(() => {
    if (!online || !remote.more) return undefined;
    if (remote.loading && rows.length) return <ActivityIndicator accessibilityLabel={t('Daha fazla paylaşım yükleniyor')} color={travel.pine} style={styles.loadingMore} />;
    if (remote.failedMode === 'more') return <View style={styles.loadingMore}>
      <TravelButton title={t('Daha fazla paylaşımı tekrar yükle')} icon="refresh-outline" secondary onPress={() => { void loadRemote('more'); }} />
    </View>;
    return undefined;
  }, [loadRemote, online, remote.failedMode, remote.loading, remote.more, rows.length]);
  const loadGroups = groups.load, loadStories = storyLine.load;
  const refresh = useMemo(() => online ? <RefreshControl refreshing={remote.refreshing} tintColor={travel.pine}
    onRefresh={() => { void loadRemote('refresh'); void loadStories(); void social.refreshFriends(); if (tab === 'groups') void loadGroups(); }} /> : undefined, [loadGroups, loadRemote, loadStories, online, remote.refreshing, social, tab]);

  /** Hikâyenin konumu yalnız paylaşılana yazılır; haritaya kendi yerin olarak eklenmez. */
  function submitStory(story: NewStory) {
    submitDiscovery({ name: '', region: story.place?.name ?? '', description: '', kind: 'Keşif adayı', photoUri: storePhoto(story.photoUri), photoAspectRatio: story.aspect, isStory: true }, story);
  }
  /** Yeni paylaşım: her zaman cihaza (Paylaşımlarım, harita yeri); topluluk açıksa seçilen kitleyle sunucuya da. */
  function submitDiscovery(input: NewDiscovery, story?: NewStory) {
    const localId = addDiscovery(input);
    // Eskiden topluluğa bağlı değilken paylaşım sessizce yalnız cihazda kalıyordu (Android'de "paylaştım ama gelmedi").
    if (!online) {
      if (social.enabled) {
        if (social.status === 'error') social.connect();
        Alert.alert(t('Paylaşım yalnız cihazında kaldı'), t('Topluluğa şu an bağlanılamadı. Bağlantı gelince yeniden paylaşabilirsin.'));
      }
      return;
    }
    const point = story ? story.place : input.coordinates ? parsePlaceCoordinates(input.coordinates) : undefined;
    const inGroup = !input.isStory && audience.startsWith('group:') ? audience.slice(6) : undefined;
    void publishRemote({
      title: input.name.trim() || undefined, text: input.description.trim(), location: input.region.trim() || undefined,
      kind: point && !story ? input.kind : undefined, tags: point && !story ? [input.kind] : [], point, photoUri: input.photoUri,
      aspect: input.photoAspectRatio, visibility: (story ? story.friendsOnly : audience === 'friends') ? 'friends' : 'public', story: input.isStory, group: inGroup,
      poll: story?.poll, words: story?.words,
    }).then((post) => {
      setRemoteLinks((current) => ({ ...current, [localId]: post.id }));
      if (post.story) void loadStories();
    }).catch((problem: unknown) => Alert.alert(t('Paylaşım yalnız cihazında kaldı'),
      (problem instanceof Error ? tx(problem.message).replace(/[.。]?$/, currentLanguage() === 'ja' || currentLanguage() === 'zh' ? '。' : '. ') : '') + t('İnternet bağlantını kontrol edip yeniden paylaşabilirsin.')));
  }
  const listContentStyle = useMemo(() => [styles.content, { paddingBottom: Math.max(bottom, 8) + 98 }], [bottom]);
  // Silinmiş ya da ayrıldığın grup seçili kalmasın.
  const audienceGroups = groups.mine ?? [];
  const chosen: Audience = audience.startsWith('group:') && !audienceGroups.some((item) => audience === `group:${item.id}`) ? 'public' : audience;

  const selected = panel?.kind === 'place' ? panel.place : undefined;
  const PlaceDetailSheet = selected
    ? (require('../components/place/PlaceDetailSheet') as typeof import('../components/place/PlaceDetailSheet')).PlaceDetailSheet : undefined;
  const faceName = profileName || social.me?.name || '', faceUri = profilePhotoUri ?? social.me?.avatar;
  const segments = useMemo<GlassTab<Tab>[]>(() => tabs.filter((item) => item.id !== 'saved' && (social.enabled || !item.social)).map(({ id, label }) => id !== 'mine' ? { id, label: t(label) }
    : { id, label: t('Paylaşımların ve kaydettiklerin'), face: (on) => <View style={[styles.face, on && styles.faceOn]}><PersonAvatar name={faceName} avatar={faceUri} size={28} /></View> }), [faceName, faceUri, social.enabled]);
  const StoryEditor = composer === 'story' ? (require('../components/story/StoryEditor') as typeof import('../components/story/StoryEditor')).StoryEditor : undefined;
  const StoryViewer = viewer ? (require('../components/story/StoryViewer') as typeof import('../components/story/StoryViewer')).StoryViewer : undefined;
  const HighlightEditor = highlighting ? (require('../components/story/Highlights') as typeof import('../components/story/Highlights')).HighlightEditor : undefined;
  const { drop: dropStories, load: refreshStories } = storyLine;
  const removeOwnStory = useCallback(async (story: Story) => {
    if (story.local) { removeFeedPost(story.local.id); return; }
    await removeStory(story.id);
    dropStories((item) => item.id === story.id);
    const localId = Object.keys(remoteLinks).find((key) => remoteLinks[key] === story.id);
    if (localId) removeFeedPost(localId);
  }, [dropStories, remoteLinks, removeFeedPost]);
  const afterShare = () => {
    setNow(Date.now());
    setQuery('');
    setSearching(false);
    goTop();
  };
  // Büyük "Akış" başlığı ve sekmeler: telefonda listeyle kayar (iOS 26), aramada ve geniş ekranda üstte sabit.
  const introFixed = split || searching;
  const intro = <View style={[styles.intro, split && { maxWidth: canvas }]}>
    <View style={styles.topRow}>
      <Text accessibilityRole="header" style={[styles.title, fontScale >= 1.65 && styles.titleAlone]}>{t('Akış')}</Text>
      <View style={styles.topActions}>
        <TravelIconButton icon={searching ? 'close' : 'search-outline'} label={t(searching ? 'Aramayı kapat' : 'Akışta ara')} onPress={toggleSearch} animate={focused} />
        <DiscoverNotifications onOpenTrip={openNotificationTrip} badgeColor={accent} />
        <InboxAction onOpen={openInbox} showing={inboxOpen} />
      </View>
    </View>
    {searching ? <View style={styles.searchBar}>
      <MotionGlyph name="Search" trigger={focused} size={21} color={accent} />
      <TextInput accessibilityLabel={t('Akışta ara')} placeholder={tab === 'groups' ? t('Grup, şehir ya da konu ara') : t(social.enabled ? 'Kişi, yer, paylaşım veya etiket ara' : 'Yer, paylaşım veya etiket ara')} placeholderTextColor={travel.faint}
        autoFocus autoCorrect={false} autoCapitalize="none" value={query}
        onChangeText={(value) => { setQuery(value); goTop(); }} returnKeyType="search" style={styles.searchInput} />
      {query ? <TravelIconButton icon="close" label={t('Arama metnini temizle')} onPress={() => { setQuery(''); goTop(); }} /> : null}
    </View> : null}
    <GlassTabs items={segments} value={tab === 'saved' ? 'mine' : tab} onChange={selectTab} style={styles.tabs} />
    {tab === 'mine' || tab === 'saved' ? <View style={styles.ownTabs}><TravelTabs values={ownTabs} value={tab} onChange={selectTab} labels={{ mine: 'Paylaşımlarım', saved: 'Kaydedilenler' }} /></View> : null}
  </View>;
  return <View style={[styles.screen, glow, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
    {!glow && <TravelCanvas/>}
    {focused ? <StatusBar style="dark" /> : null}
    {introFixed ? intro : null}
    {tab === 'questions' ? <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      onScroll={(event) => chromeTrack.current?.(event)} scrollEventThrottle={32}
      contentContainerStyle={[styles.community, { paddingBottom: Math.max(bottom, 8) + 102 }]}>
      {introFixed ? null : <View style={styles.introInList}>{intro}</View>}
      <TravelNotes home={homeCity} openProfile={(handle) => navigation.navigate('Akış', { openProfile: { handle, request: Date.now() } })} />
    </ScrollView> : <View style={{ flex: 1, width: canvas, alignSelf: 'center', flexDirection: 'row' }}>
      {split ? <ScrollView style={{ width: rail, flexGrow: 0 }} keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingLeft: 18, paddingRight: 4, paddingBottom: bottom + 100 }}>
        {header}
      </ScrollView> : null}
      <FlatList style={styles.flex} ref={list} data={rows} keyExtractor={rowKey} renderItem={enterRow}
        initialNumToRender={3} maxToRenderPerBatch={4} windowSize={7} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        onScroll={(event) => chromeTrack.current?.(event)} scrollEventThrottle={32}
        contentContainerStyle={listContentStyle} ListEmptyComponent={empty}
        ListHeaderComponent={split ? undefined : introFixed ? header : <><View style={styles.introInList}>{intro}</View>{header}</>}
        ListFooterComponent={footer} refreshControl={refresh}
        onEndReachedThreshold={0.6} onEndReached={() => {
          if (online && remote.more && !remote.loading && remote.failedMode !== 'more') void loadRemote('more');
        }}
      />
    </View>}
    <TravelScrollChrome trackRef={chromeTrack} title={introFixed ? undefined : t(tabs.find((item) => item.id === tab)!.label)} threshold={44}
      maxWidth={canvas - 36} action={<TravelIconButton icon="search" label={t('Akışta ara')} onPress={toggleSearch} />} />
    <AddDiscoveryModal key={composer === 'story' ? 'closed' : composer ?? 'closed'} appearance="minimal" mode={composer} visible={Boolean(composer) && composer !== 'story'} region={region}
      audience={online ? <AudiencePicker value={chosen} groups={audienceGroups} onChange={setAudience} /> : undefined}
      onClose={() => setComposer(undefined)} onSubmit={(input) => {
        submitDiscovery(input);
        if (tab !== 'mine') setTab('all');
        afterShare();
      }} />
    {StoryEditor ? <StoryEditor initial={storyPhoto} audience={social.enabled} onClose={() => { setComposer(undefined); setStoryPhoto(undefined); }} onShare={(story) => { setComposer(undefined); setStoryPhoto(undefined); submitStory(story); haptics.success(); afterShare(); }} /> : null}
    {panel?.kind === 'comments' ? <FeedCommentsSheet key={panel.post.id} heading={panel.post.title || 'Paylaşım'}
      comments={commentsByPost.get(panel.post.id) ?? noComments} onClose={closePanel}
      onAdd={(text) => addFeedComment(panel.post.id, text)} onRemove={removeFeedComment} /> : null}
    {panel?.kind === 'remoteComments' ? (() => {
      // Detay sayfası akıştaki güncel kopyayı gösterir (beğeni sayısı vb. anında değişsin).
      const detail = remote.posts.find((item) => item.id === panel.post.id) ?? panel.post;
      const own = detail.author.id === social.me?.id;
      const place = panel.place;
      return <RemoteCommentsSheet key={panel.post.id} post={detail} onClose={closePanel} onDismiss={afterPanelDismiss}
        authorName={own ? profileName || undefined : undefined}
        onCountChange={(delta) => patchRemote(panel.post.id, (post) => ({ comments: Math.max(0, post.comments + delta) }))}
        onLike={() => { haptics.light(); void toggleRemoteLike(detail); }}
        onShare={() => { void sharePost(remoteToPost(detail), place, detail); }}
        onAuthorPress={own ? undefined : () => runAfterPanel(() => setPanel({ kind: 'person', person: { ...detail.author, bio: null } }))}
        onOpenPlace={place ? () => { closePanel(); openPlace(place); } : undefined} />;
    })() : null}
    <PeopleSheet visible={panel?.kind === 'people'} onClose={closePanel} />
    <PersonProfileSheet person={panel?.kind === 'person' ? panel.person : null} onClose={closePanel} />
    {FriendInboxSheet ? <FriendInboxSheet visible={inboxOpen} onClose={closeInbox} openChat={chatRequest} /> : null}
    {panel?.kind === 'photo' ? <PhotoViewer photo={panel.photo} onClose={closePanel} /> : null}
    {GroupSheet && group ? <GroupSheet key={group.id} id={group.id} initial={group.initial ?? groups.mine?.find((item) => item.id === group.id)} onClose={() => setGroup(undefined)} onDirections={directions} /> : null}
    {GroupEditor ? <GroupEditor onClose={() => setCreating(false)} onSaved={(created) => {
      setCreating(false);
      Alert.alert(t('{group} kuruldu', { group: groupName(created) }), t('Arkadaşların Gruplar sekmesinde adını arayıp katılabilir.'), [{ text: t('Grubu aç'), onPress: () => openGroup(created) }]);
    }} /> : null}
    {selected && PlaceDetailSheet ? <PlaceDetailSheet place={selected} visible onClose={closePanel} saved={saved.has(selected.id)} planned={planned.has(selected.id)}
      visited={visitedPlaceIds.includes(selected.id)} onSave={() => { registerPlaces([selected]); toggleSaved(selected.id); }}
      onVisited={() => {
        void toggleVisit(selected);
      }} onPlan={() => { registerPlaces([selected]); togglePlanned(selected.id); }}
      onMap={() => { closePanel(); openPlace(selected); }}
      onDirections={() => {
        const point = getPlaceCoordinates(selected);
        if (!point) return;
        closePanel();
        navigation.navigate('Harita', { directionsTo: { name: selected.name, ...point } });
      }} /> : null}
    {StoryViewer && viewer ? <StoryViewer people={viewer.people} start={viewer.start} from={viewer.from} active={active} now={now} onClose={() => { setViewer(undefined); storyLine.flush(); }}
      onSeen={storyLine.markSeen} onPatch={storyLine.patch} onRemove={removeOwnStory} onHighlight={storyLine.supported && online ? setHighlighting : undefined}
      onHide={(author, id) => { dropStories((story, person) => id ? story.id === id : person.author.id === author); remote.hide((post) => id ? post.id === id : post.author.id === author); void refreshStories(); }}
      onPerson={(author) => setPanel({ kind: 'person', person: { ...author, bio: null } })}
      onMap={({ name, ...point }) => openPlace(stopFromLocation({ id: 'story-' + point.latitude + ',' + point.longitude, name, fullName: name, subtitle: '', country: 'Türkiye', point }))} /> : null}
    {HighlightEditor && highlighting ? <HighlightEditor story={highlighting} onClose={() => setHighlighting(undefined)} onSaved={() => setHighlighting(undefined)} /> : null}
  </View>;
}

const emptyArtwork = require('../../assets/experience/orvian-feed-swallow.webp');

function FeedEmpty({ tab, searching, onCompose, onPeople }: { tab: Tab; searching: boolean; onCompose: () => void; onPeople: () => void }) {
  const [title, body, action, icon, press]: [string, string, string?, IconName?, (() => void)?] = searching ? [t('Sonuç bulunamadı'), t('Başka bir yer adı veya etiket dene.')]
    : tab === 'friends' ? [t('Arkadaşlarından paylaşım yok'), t('Arkadaş ekle; herkese ya da arkadaşlara açık paylaşımları burada görünür.'), t('Arkadaş bul'), 'person-add-outline', onPeople]
      : tab === 'saved' ? [t('Henüz paylaşım kaydetmedin'), t('Beğendiğin paylaşımın yer imine dokun, burada dursun.')]
        : tab === 'mine' ? [t('İlk paylaşımını yap'), t('Gezdiğin yerin fotoğrafını ya da kısa bir notu ekle.'), t('Paylaş'), 'add', onCompose]
          : [t('Henüz paylaşım yok'), t('Gezdiğin bir yeri paylaş, akışı sen başlat.'), t('Paylaş'), 'add', onCompose];
  return <View style={styles.empty}>
    <Image source={emptyArtwork} resizeMode="contain" fadeDuration={0} style={styles.emptyArtwork} accessible={false} />
    <Text accessibilityRole="header" style={styles.emptyTitle}>{title}</Text>
    <Text style={styles.emptyBody}>{body}</Text>
    {action && press ? <TravelButton title={action} icon={icon} onPress={press} style={styles.emptyAction} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: '#FAF8F2' },
  // Liste içindeki başlık, listenin kenar boşluğunu geri alır (başlık kendi boşluğunu taşır).
  introInList: { marginHorizontal: -16 },
  intro: { width: '100%', maxWidth: 690, alignSelf: 'center', paddingTop: Platform.OS === 'android' ? 9 : 4 },
  topRow: { minHeight: 52, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, paddingHorizontal: 18 },
  topActions: { flexDirection: 'row', alignItems: 'center', marginStart: 'auto', gap: 8 },
  title: { flexShrink: 1, fontSize: 36, lineHeight: 43, fontWeight: '800', letterSpacing: -1.3, color: ink, includeFontPadding: false },
  titleAlone: { flexBasis: '100%' },
  tabs: { marginTop: 10, marginHorizontal: 14 },
  ownTabs: { marginTop: 10, marginHorizontal: 16 },
  face: { padding: 2, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  faceOn: { borderColor: accent },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: 16, minHeight: 50, borderRadius: 25, marginHorizontal: 16, marginTop: 6,
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  searchInput: { flex: 1, minWidth: 0, paddingEnd: 6, minHeight: 48, fontSize: 16.5, color: ink },
  community: { alignSelf: 'center', width: '100%', maxWidth: 690, paddingHorizontal: 16, gap: 13 },
  content: { width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 16 },
  listHeader: { paddingTop: 14, paddingBottom: 14, gap: 16 },
  row: { paddingBottom: 16 },
  section: { color: ink, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  friends: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 29, backgroundColor: travel.mint },
  friendsIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
  friendsText: { flex: 1, color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 6, paddingHorizontal: 22, paddingTop: 26, paddingBottom: 30 },
  emptyArtwork: { width: 128, height: 112, marginBottom: 6 },
  emptyTitle: { color: ink, fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4, textAlign: 'center' },
  emptyBody: { color: travel.muted, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  emptyAction: { alignSelf: 'center', marginTop: 12, paddingHorizontal: 26 },
  pressed: { opacity: 0.7 },
  offline: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 15, borderRadius: 18, backgroundColor: '#F8EADA' },
  offlineText: { flex: 1, color: travel.ink, fontSize: 14.5, lineHeight: 19, fontWeight: '600' },
  loadingFeed: { paddingVertical: 44 },
  loadingMore: { paddingVertical: 18 },
});
