import { JourneyLink } from '../features/journey/JourneyLink';
import { MotionGlyph } from '../components/OrvianMotion';
import { windowLayout } from '../components/windowLayout';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useRoute, useScrollToTop } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Keyboard, Platform, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { EnterRow } from '../components/motion';
import { DiscoverNotifications } from '../components/DiscoverNotifications';
import { CommunityFeedCard } from '../components/feed/CommunityFeedCard';
import type { CommunityFeedPhoto } from '../components/feed/CommunityFeedCard';
import { FeedCommentsSheet, FeedComposeOptions, FeedGallerySheet, FeedPostOptions } from '../components/feed/FeedSheets';
import type { FeedComposerMode, FeedPostAction, FeedVisibility } from '../components/feed/FeedSheets';
import { RemoteCommentsSheet } from '../components/feed/RemoteComments';
import { PeopleSearchResults, PeopleSheet } from '../components/social/PeopleSheet';
import { PersonProfileSheet } from '../components/social/PersonProfileSheet';
import { FeedStoryRail, FeedStoryViewer } from '../components/feed/FeedStoryRail';
import type { FeedStory } from '../components/feed/FeedStoryRail';
import { useVisitCelebration } from '../components/PassportStamp';
import { TravelButton, TravelIconButton, travel } from '../components/TravelUI';
import { useKeepMounted } from '../components/useKeepMounted';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import type { FeedComment, NewDiscovery } from '../context/DiscoveryContext';
import { useStored } from '../features/storage';
import { useSocial } from '../context/SocialContext';
import type { FeedEditorialCategory, FeedEditorialPost } from '../data/feedEditorial';
import { placePhotos } from '../data/placePhotos';
import { getPlaceCoordinates, parsePlaceCoordinates, places } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import { routeExamples } from '../data/routes';
import type { RouteExample } from '../data/routes';
import { normalizeSearch } from '../data/searchCatalog';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { shortDate } from '../services/dates';
import { haptics } from '../services/haptics';
import { useAppForeground } from '../services/appForeground';
import { placeLink, postLink, shareLink } from '../services/shareLinks';
import { api, apiToken } from '../services/social/api';
import { listFriendConversations } from '../services/social/messages';
import type { RemotePost, SocialPerson } from '../services/social/api';
import { useRemoteFeed } from '../services/social/useRemoteFeed';

import { t, tx } from '../i18n';
type Filter = FeedEditorialCategory | 'all' | 'friends' | 'following' | 'mine' | 'saved';
const filters: ReadonlyArray<{ id: Filter; label: string; icon: IconName }> = [
  { id: 'all', label: 'Tümü', icon: 'compass-outline' },
  { id: 'friends', label: 'Arkadaşlar', icon: 'people-circle-outline' },
  { id: 'discovery', label: 'Keşif', icon: 'trail-sign-outline' },
  { id: 'route', label: 'Rota', icon: 'git-network-outline' },
  { id: 'experience', label: 'Deneyim', icon: 'book-outline' },
  { id: 'mine', label: 'Notlarım', icon: 'journal-outline' },
  { id: 'saved', label: 'Kaydedilenler', icon: 'bookmark-outline' },
];

/** remote: sunucudaki gönderi (başkalarının ya da senin). local: bu cihazdaki kaydı (sunucudaki kopyasıyla eşleşmişse ikisi de). */
type Entry = { post: FeedPost; editorial?: FeedEditorialPost; category: FeedEditorialCategory; place?: Place; remote?: RemotePost; local?: FeedPost };
type FeedRow = { key: string; entry: Entry } | { key: string; route: RouteExample };
type Panel = { kind: 'compose' } | { kind: 'options'; actions: FeedPostAction[] } | { kind: 'comments'; post: FeedPost } | { kind: 'place'; place: Place } |
  { kind: 'gallery'; post: FeedPost; photos: readonly CommunityFeedPhoto[]; initial: number } | { kind: 'remoteComments'; post: RemotePost; place?: Place } | { kind: 'people' }
  | { kind: 'person'; person: SocialPerson };

const hour = 60 * 60 * 1000;
const storyDuration = 24 * hour;
const noComments: readonly FeedComment[] = [];
const noActions: readonly FeedPostAction[] = [];
const rowKey = ({ key }: FeedRow) => key;
const searchTextByPost = new WeakMap<FeedPost, string>();
const postByRemote = new WeakMap<RemotePost, FeedPost>();
const ink = '#211638';
const muted = '#625B70';
const accent = '#523883';
const warm = '#FADDB8';
const socialArtwork = require('../../assets/experience/orvian-feed-postcard.webp');
const emptyArtwork = require('../../assets/experience/orvian-feed-swallow.webp');

/** Sunucu gönderisini kartın beklediği biçime çevir (aynı nesne için hep aynı sonuç: liste gereksiz yere çizilmez). */
function remoteToPost(item: RemotePost): FeedPost {
  const known = postByRemote.get(item);
  if (known) return known;
  const post: FeedPost = {
    id: 'remote-' + item.id, author: item.author.name, initials: profileInitials(item.author.name), location: item.location ?? '',
    title: item.title ?? undefined, text: item.text, tags: item.tags, color: '#EAF4ED',
    coordinates: item.point ? item.point.latitude.toFixed(5) + ', ' + item.point.longitude.toFixed(5) : undefined,
    photoUri: item.photo ?? undefined, photoAspectRatio: item.aspect ?? undefined, createdAt: item.createdAt, isStory: item.story || undefined,
  };
  postByRemote.set(item, post);
  return post;
}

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

function ageLabel(createdAt: number | undefined, now: number) {
  if (createdAt === undefined || !Number.isFinite(createdAt)) return undefined;
  const age = Math.max(0, now - createdAt);
  if (age < 60_000) return 'Az önce';
  if (age < hour) return Math.floor(age / 60_000) + ' dk önce';
  if (age < storyDuration) return Math.floor(age / hour) + ' saat önce';
  return shortDate(new Date(createdAt));
}

function entryMedia({ post, place, editorial }: Entry): readonly CommunityFeedPhoto[] {
  if (editorial) return editorial.media;
  if (post.photoUri) return [{ source: { uri: post.photoUri }, label: post.title || 'Paylaşım fotoğrafı' }];
  const picture = place && placePhotos[place.id];
  return picture ? [{ source: picture.source, label: picture.subject ?? place.name, credit: picture }] : [];
}

async function sharePost(post: FeedPost, place?: Place, remote?: RemotePost) {
  // Herkese açık sunucu gönderisi: kendi sayfası. Konumlu gönderi: yer sayfası. İkisi de yoksa metin.
  const pageLink = remote?.visibility === 'public' ? postLink(remote.id) : undefined;
  const point = (place && getPlaceCoordinates(place)) ?? remote?.point ?? (post.coordinates ? parsePlaceCoordinates(post.coordinates) : undefined);
  const link = pageLink ?? (point ? placeLink({ name: post.title || place?.name || post.location, subtitle: post.location, point,
    image: remote?.photo ?? undefined }) : undefined);
  if (link) { await shareLink(link, { title: post.title || 'Orvian' }); return; }
  const message = [post.title, post.text, post.location].filter(Boolean).join('\n\n');
  try {
    await Share.share({ message: message || (post.photoUri ? 'Orvian’da bir keşif fotoğrafı' : 'Orvian'), url: post.photoUri });
  } catch {
    Alert.alert(t('Paylaşım açılamadı'), t('Lütfen tekrar dene.'));
  }
}

export function FeedScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const focused = useIsFocused();
  const [inboxOpen, setInboxOpen] = useState(false);
  const active = useAppForeground() && focused && !inboxOpen;
  const { bottom, top, left, right } = useSafeAreaInsets();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const { split, canvas, rail } = windowLayout(windowWidth - left - right, fontScale);
  const list = useRef<FlatList<FeedRow>>(null);
  useScrollToTop(list);
  const celebrateVisit = useVisitCelebration();

  const {
    region, userPlaces, catalogPlaces, userPosts, profileName, profilePhotoUri, savedPlaceIds, savedPostIds, plannedPlaceIds,
    likedPostIds, followedFeedChannelIds, feedComments, addDiscovery, removeFeedPost, toggleLike, toggleSaved, toggleSavedPost,
    togglePlanned, toggleFeedChannel, addFeedComment, removeFeedComment, requestRoutePlan, visitedPlaceIds, toggleVisited,
  } = useDiscovery();
  const [filter, setFilter] = useState<Filter>('all');
  // Topluluk akışı: sunucu hazırsa herkesin (ve arkadaşların) paylaşımları; değilse yalnız cihazdakiler + seçkiler.
  const social = useSocial();
  const online = social.status === 'ready';
  const remote = useRemoteFeed(filter === 'friends' ? 'friends' : 'all', online, active);
  const [visibility, setVisibility] = useState<FeedVisibility>('public');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(Date.now);
  const [panel, setPanel] = useState<Panel>();
  const [composer, setComposer] = useState<FeedComposerMode>();
  const [viewer, setViewer] = useState<{ stories: readonly FeedStory[]; start: number }>();
  const keepInbox = useKeepMounted(inboxOpen);
  const FriendInboxSheet = keepInbox
    ? (require('../components/social/FriendChatSheet') as typeof import('../components/social/FriendChatSheet')).FriendInboxSheet : undefined;
  const openInbox = useCallback(() => { Keyboard.dismiss(); haptics.selection(); setInboxOpen(true); }, []);
  const closeInbox = useCallback(() => { setInboxOpen(false); setChatRequest(undefined); setUnreadKey((value) => value + 1); }, []);
  // Okunmamış mesaj sayısı (zarf düğmesindeki rozet): Akış açıkken yarım dakikada bir.
  const [unread, setUnread] = useState(0);
  const [unreadKey, setUnreadKey] = useState(0);
  const [chatRequest, setChatRequest] = useState<{ id: string; request: number }>();
  useEffect(() => {
    const bearer = online ? apiToken() : undefined;
    if (!active || !bearer) return undefined;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      void listFriendConversations({ bearer, signal: controller.signal })
        .then((rows) => { if (!controller.signal.aborted) setUnread(rows.reduce((sum, row) => sum + (row.unread ?? 0), 0)); })
        .catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) timer = setTimeout(load, 30_000); });
    };
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, online, unreadKey]);
  const openNotificationTrip = useCallback((openTripId: string) => navigation.navigate('Geziler', { openTripId }), [navigation]);
  const actionAfterDismiss = useRef<(() => void) | undefined>(undefined);
  const closeViewer = useCallback(() => setViewer(undefined), []);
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

  const referencedPlaces = useMemo(() => new Set([
    ...userPosts.map(({ placeId }) => placeId),
  ]), [userPosts]);
  const byId = useMemo(() => {
    const indexed = new Map<string, Place>();
    for (const source of [places, catalogPlaces, userPlaces]) {
      for (const place of source) if (referencedPlaces.has(place.id)) indexed.set(place.id, place);
    }
    return indexed;
  }, [catalogPlaces, referencedPlaces, userPlaces]);
  const saved = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const savedPosts = useMemo(() => new Set(savedPostIds), [savedPostIds]);
  const followed = useMemo(() => new Set(followedFeedChannelIds), [followedFeedChannelIds]);
  const planned = useMemo(() => new Set(plannedPlaceIds), [plannedPlaceIds]);
  const liked = useMemo(() => new Set(likedPostIds), [likedPostIds]);
  const profileAvatar = useMemo(() => profilePhotoUri ? { uri: profilePhotoUri } : undefined, [profilePhotoUri]);
  const commentsByPost = useMemo(() => {
    const grouped = new Map<string, FeedComment[]>();
    for (const comment of feedComments) {
      const group = grouped.get(comment.postId);
      if (group) group.push(comment);
      else grouped.set(comment.postId, [comment]);
    }
    return grouped;
  }, [feedComments]);

  const storyPosts = useMemo(() => userPosts.filter((post): post is FeedPost & { photoUri: string; createdAt: number } =>
    Boolean(post.isStory && post.photoUri && post.createdAt)), [userPosts]);
  const storyDates = useMemo(() => storyPosts.map(({ createdAt }) => createdAt).sort((a, b) => a - b), [storyPosts]);
  const firstActiveStory = storyDates.find((createdAt) => now - createdAt < storyDuration);
  const stories = useMemo<FeedStory[]>(() => {
    const active = firstActiveStory === undefined ? [] : storyPosts.flatMap((post): FeedStory[] => {
      if (post.createdAt < firstActiveStory) return [];
      const place = post.placeId ? byId.get(post.placeId) : undefined;
      return [{ id: post.id, label: 'Hikâyen', title: post.title || profileName, source: { uri: post.photoUri },
        description: post.text, location: post.location, place, post }];
    });
    // Yüklü sayfalar tutulurken hikâye son kullanım süresini cihaz da kontrol eder.
    const others = remote.posts.flatMap((item): FeedStory[] => item.story && item.photo && now - item.createdAt < storyDuration && item.author.id !== social.me?.id
      ? [{ id: 'remote-' + item.id, label: item.author.name.split(' ')[0], title: item.title || item.author.name, source: { uri: item.photo },
        description: item.text, location: item.location ?? undefined, post: remoteToPost(item) }] : []);
    // Hazır (sistem) hikâyeler kaldırıldı (8 Aralık 2026): şeritte yalnız kullanıcıların kendi yükledikleri.
    return [...active, ...others];
  }, [byId, firstActiveStory, now, profileName, remote.posts, social.me?.id, storyPosts]);

  // Cihaz gönderisi → sunucudaki kopyasının kimliği (paylaşırken kaydedilir; aynı paylaşım iki kez görünmesin).
  const [remoteLinks, setRemoteLinks] = useStored<Record<string, string>>('feed.remoteLinks', {});
  const linkedRemote = useMemo(() => new Set(Object.values(remoteLinks)), [remoteLinks]);
  const entries = useMemo<Entry[]>(() => {
    const mineRemote = remote.posts.filter((item) => item.author.id === social.me?.id);
    const matched = new Set<string>();
    const local = userPosts.map((post): Entry => {
      // Önce kimlik bağı (paylaşırken kaydedilir), yoksa içerik benzerliği.
      const linked = remoteLinks[post.id];
      const twin = (linked ? mineRemote.find((item) => item.id === linked) : undefined)
        ?? mineRemote.find((item) => !matched.has(item.id) && !linkedRemote.has(item.id) && sameShare(post, item));
      if (twin) matched.add(twin.id);
      const place = post.placeId ? byId.get(post.placeId) : undefined;
      return twin ? { post: remoteToPost(twin), remote: twin, local: post, category: 'experience', place }
        : { post, local: post, category: 'experience', place };
    });
    const shared = remote.posts.filter((item) => !matched.has(item.id)).map((item): Entry => ({ post: remoteToPost(item), remote: item,
      category: item.point ? 'discovery' : 'experience' }));
    // En yeni üstte. Hazır (sistem) gönderiler kaldırıldı (8 Aralık 2026): akışta yalnız kullanıcıların paylaşımları.
    return [...shared, ...local].sort((a, b) => (b.post.createdAt ?? 0) - (a.post.createdAt ?? 0));
  }, [byId, linkedRemote, remote.posts, remoteLinks, social.me?.id, userPosts]);

  const rows = useMemo<FeedRow[]>(() => {
    const words = normalizeSearch(query).split(' ').filter(Boolean);
    const visible = entries.filter(({ post, category, editorial, remote: shared, local }) => {
      const kept = post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id);
      if (shared?.story && !local && now - shared.createdAt >= storyDuration) return false;
      if (post.isStory && filter !== 'mine' && filter !== 'saved') return false;
      if (filter === 'mine' && !local && shared?.author.id !== social.me?.id) return false;
      if (filter === 'friends' && (!shared || shared.author.id === social.me?.id)) return false;
      if (filter === 'saved' && !kept) return false;
      if (filter === 'following' && (!editorial || !followed.has(editorial.channelId))) return false;
      if (filter !== 'all' && filter !== 'mine' && filter !== 'saved' && filter !== 'following' && filter !== 'friends' && filter !== category) return false;
      if (!words.length) return true;
      const text = feedSearchText(post);
      return words.every((word) => text.includes(word));
    });
    const items: FeedRow[] = visible.map((entry) => ({ key: entry.post.id, entry }));
    if (filter === 'route') {
      const covered = new Set(visible.map(({ post }) => post.routeId));
      for (const route of routeExamples) {
        if (!covered.has(route.id) && words.every((word) => normalizeSearch(route.title + ' ' + route.region).includes(word))) {
          items.push({ key: route.id, route });
        }
      }
    }
    return items;
  }, [entries, filter, followed, now, query, saved, savedPosts, social.me?.id]);

  const goTop = useCallback(() => list.current?.scrollToOffset({ offset: 0, animated: false }), []);
  const chooseFilter = useCallback((next: Filter) => {
    haptics.selection();
    setFilter(next);
    goTop();
  }, [goTop]);
  const openPlace = useCallback((place: Place, focusIn3D = false) => {
    navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now(), focusIn3D });
  }, [navigation]);
  const openRoute = useCallback((id: string) => { haptics.selection(); requestRoutePlan(id); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const savePost = useCallback((post: FeedPost) => {
    haptics.light();
    if (post.placeId) toggleSaved(post.placeId);
    else toggleSavedPost(post.id);
  }, [toggleSaved, toggleSavedPost]);
  const closePanel = useCallback(() => {
    actionAfterDismiss.current = undefined;
    setPanel(undefined);
  }, []);

  // Bildirime dokununca (beğeni / yorum): gönderi sunucudan alınır ve yorumlarıyla açılır.
  const route = useRoute<RouteProp<RootTabParamList, 'Akış'>>();
  const openPostRequest = route.params?.openPost;
  const handledPostRequest = useRef(0);
  const sheetOpen = Boolean(panel || composer || viewer || inboxOpen);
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
        if (finish()) { Keyboard.dismiss(); setPanel({ kind: 'remoteComments', post }); }
      })
      .catch((problem: unknown) => {
        if (finish()) Alert.alert(t('Gönderi açılamadı'), problem instanceof Error ? problem.message : 'Daha sonra tekrar dene.');
      });
    return () => controller.abort();
  }, [focused, navigation, online, openPostRequest, sheetOpen]);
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
    api<{ user: SocialPerson }>('/v1/users/' + encodeURIComponent('@' + openProfileRequest.handle.replace(/^@/, '')), { signal: controller.signal })
      .then(({ user }) => {
        if (!finish()) return;
        Keyboard.dismiss();
        if (user.id === social.me?.id) navigation.navigate('Profil');
        else setPanel({ kind: 'person', person: user });
      })
      .catch((problem: unknown) => {
        if (finish()) Alert.alert(t('Profil açılamadı'), problem instanceof Error ? problem.message : 'Daha sonra tekrar dene.');
      });
    return () => controller.abort();
  }, [focused, navigation, online, openProfileRequest, sheetOpen, social.me?.id]);
  const openComposerOptions = useCallback(() => {
    haptics.selection();
    setPanel({ kind: 'compose' });
  }, []);
  const openStory = useCallback((start: number) => setViewer({ stories, start }), [stories]);

  function runAfterPanel(action: () => void) {
    if (Platform.OS === 'ios') actionAfterDismiss.current = action;
    setPanel(undefined);
    if (Platform.OS !== 'ios') action();
  }

  function afterOptionsDismiss() {
    const next = actionAfterDismiss.current;
    actionAfterDismiss.current = undefined;
    next?.();
  }

  function toggleSearch() {
    haptics.selection();
    if (searching) setQuery('');
    else goTop();
    setSearching(!searching);
  }

  const { remove: removeRemote, hide: hideRemote, patch: patchRemote, toggleLike: toggleRemoteLike, load: loadRemote, publish: publishRemote } = remote;
  const confirmDelete = useCallback(({ local, remote: shared }: Entry) => {
    Alert.alert(t('Paylaşım silinsin mi?'), shared ? 'Paylaşım herkesten ve bu cihazdan kaldırılır.' : 'Paylaşım ve ekli fotoğraf cihazdan kaldırılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => {
        const finish = () => { if (local) removeFeedPost(local.id); haptics.success(); };
        if (shared) {
          void removeRemote(shared).then(finish).catch(() => Alert.alert(t('Sunucudan silinemedi'), t('İnternet bağlantını kontrol edip tekrar dene.')));
        } else finish();
      } },
    ]);
  }, [removeFeedPost, removeRemote]);

  /** Başkasının gönderisi: şikâyet et (senden hemen gizlenir) ya da kişiyi engelle. */
  const reportPost = useCallback((shared: RemotePost) => {
    const send = (reason: string) => {
      void social.report('post:' + shared.id, reason).then(() => {
        hideRemote((item) => item.id === shared.id);
        Alert.alert(t('Teşekkürler'), t('Paylaşım incelenecek ve senden gizlendi.'));
      }).catch(() => Alert.alert(t('Gönderilemedi'), t('Tekrar dene.')));
    };
    Alert.alert(t('Neden şikâyet ediyorsun?'), undefined, [
      { text: 'Uygunsuz içerik', onPress: () => send('uygunsuz') },
      { text: 'Spam ya da reklam', onPress: () => send('spam') },
      { text: 'Yanlış ya da tehlikeli bilgi', onPress: () => send('yanlış') },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  }, [hideRemote, social]);
  const blockAuthor = useCallback((shared: RemotePost) => {
    Alert.alert(shared.author.name + ' engellensin mi?', 'Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Engelle', style: 'destructive', onPress: () => {
        void social.block(shared.author.id).then(() => { hideRemote((item) => item.author.id === shared.author.id); haptics.success(); })
          .catch(() => Alert.alert(t('Engellenemedi'), t('Tekrar dene.')));
      } },
    ]);
  }, [hideRemote, social]);

  const showMenu = useCallback((entry: Entry, photos: readonly CommunityFeedPhoto[]) => {
    const { post, place, editorial, remote: shared, local } = entry;
    const actions: FeedPostAction[] = [];
    const routeId = post.routeId;
    if (place) {
      actions.push({ label: 'Mekân ayrıntıları', icon: 'location-outline', run: () => setPanel({ kind: 'place', place }) });
      actions.push({ label: 'Haritada göster', icon: 'map-outline', run: () => openPlace(place) });
    } else if (shared?.point) {
      const point = shared.point;
      actions.push({ label: 'Yol tarifi al', icon: 'navigate-outline', run: () => navigation.navigate('Harita', {
        directionsTo: { name: shared.title || shared.location || shared.author.name + ' konumu', ...point } }) });
    }
    if (routeId) actions.push({ label: 'Rotayı aç', icon: 'navigate-outline', run: () => openRoute(routeId) });
    if (place) actions.push({
      label: planned.has(place.id) ? 'Duraklardan çıkar' : 'Duraklara ekle',
      icon: planned.has(place.id) ? 'remove-circle-outline' : 'add-circle-outline',
      run: () => { haptics.selection(); togglePlanned(place.id); },
    });
    if (photos.length) actions.push({ label: 'Fotoğrafları gör', icon: 'images-outline', run: () => setPanel({ kind: 'gallery', post, photos, initial: 0 }) });
    const mine = Boolean(local) || shared?.author.id === social.me?.id;
    if (shared && !mine) {
      actions.push({ label: 'Şikâyet et', icon: 'flag-outline', run: () => reportPost(shared) });
      actions.push({ label: shared.author.name + ' kişisini engelle', icon: 'hand-left-outline', run: () => blockAuthor(shared), destructive: true });
    }
    if (!editorial && mine) actions.push({ label: 'Paylaşımı sil', icon: 'trash-outline', run: () => confirmDelete(entry), destructive: true });
    setPanel({ kind: 'options', actions });
  }, [blockAuthor, confirmDelete, navigation, openPlace, openRoute, planned, reportPost, social.me?.id, togglePlanned]);

  /** Başkasının kartındaki düğme: Ekle → İstek gitti (dokununca geri çek); sana istek attıysa Kabul et; arkadaşsanız düğme yok. */
  const friendButton = useCallback((shared: RemotePost) => {
    const relation = social.relationOf(shared.author.id);
    if (relation === 'friend' || relation === 'self') return undefined;
    const person = { id: shared.author.id, name: shared.author.name, handle: shared.author.handle, avatar: shared.author.avatar, bio: null };
    const action = relation === 'outgoing' ? 'remove' : 'add';
    return {
      followed: relation === 'outgoing',
      labels: (relation === 'incoming' ? ['Kabul et', 'İstek gitti'] : ['Ekle', 'İstek gitti']) as readonly [string, string],
      toggle: () => {
        haptics.selection();
        void social.setFriend(person, action).catch((problem: unknown) =>
          Alert.alert(t('Olmadı'), problem instanceof Error ? problem.message : 'Tekrar dene.'));
      },
    };
  }, [social]);

  const renderRow = useCallback(({ item }: { item: FeedRow }) => {
    if ('route' in item) return <RouteRow route={item.route} onOpen={openRoute} />;
    const entry = item.entry;
    const { post, place, editorial, remote: shared } = entry;
    const photos = entryMedia(entry);
    if (shared) {
      const own = shared.author.id === social.me?.id;
      const friend = own ? undefined : friendButton(shared);
      return <CommunityFeedCard
        author={own ? profileName || shared.author.name : shared.author.name} initials={profileInitials(shared.author.name)}
        avatar={own ? profileAvatar : shared.author.avatar ? { uri: shared.author.avatar } : undefined}
        location={[shared.location, shared.visibility === 'friends' ? 'Arkadaşlar' : ''].filter(Boolean).join(' · ') || undefined}
        time={ageLabel(shared.createdAt, now)}
        title={post.title} body={post.text} tags={post.tags} photos={photos} photoAspectRatio={post.photoAspectRatio} collage
        liked={shared.liked} likeCount={shared.likes || undefined} commentCount={shared.comments || undefined}
        saved={post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id)}
        followed={friend?.followed} followLabels={friend?.labels} onToggleFollow={friend?.toggle}
        onLike={() => { haptics.light(); void toggleRemoteLike(shared); }} onSave={() => savePost(post)}
        onShare={() => { void sharePost(post, place, shared); }} onComment={() => setPanel({ kind: 'remoteComments', post: shared, place })}
        onOpen={() => { haptics.selection(); setPanel({ kind: 'remoteComments', post: shared, place }); }}
        onMore={() => showMenu(entry, photos)}
        onAuthorPress={own ? undefined : () => { haptics.selection(); setPanel({ kind: 'person', person: { ...shared.author, bio: null } }); }}
        onOpenPlace={place ? () => { haptics.light(); setPanel({ kind: 'place', place }); } : undefined}
        onPhotoPress={photos.length ? (initial) => setPanel({ kind: 'gallery', post, photos, initial }) : undefined} />;
    }
    const count = commentsByPost.get(post.id)?.length ?? 0;
    const isLiked = liked.has(post.id);
    return <CommunityFeedCard
      author={editorial ? post.author : profileName} initials={editorial ? post.initials : undefined}
      avatar={editorial ? (photos[1]?.source ?? photos[0]?.source) : profileAvatar}
      location={post.location} time={editorial ? undefined : ageLabel(post.createdAt, now)}
      title={post.title} body={post.text} tags={post.tags} photos={photos} photoAspectRatio={post.photoAspectRatio} collage={entry.category !== 'route'}
      liked={isLiked} likeCount={isLiked ? 1 : undefined} commentCount={count || undefined}
      saved={post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id)}
      followed={editorial ? followed.has(editorial.channelId) : undefined}
      onLike={() => { haptics.light(); toggleLike(post.id); }} onSave={() => savePost(post)}
      onShare={() => { void sharePost(post, place); }} onComment={() => setPanel({ kind: 'comments', post })}
      onToggleFollow={editorial ? () => { haptics.selection(); toggleFeedChannel(editorial.channelId); } : undefined}
      onMore={() => showMenu(entry, photos)}
      onOpenPlace={place ? () => { haptics.light(); setPanel({ kind: 'place', place }); } : undefined}
      onPhotoPress={photos.length ? (initial) => setPanel({ kind: 'gallery', post, photos, initial }) : undefined} />;
  }, [commentsByPost, followed, friendButton, liked, now, openRoute, profileAvatar, profileName, saved, savedPosts, savePost, showMenu,
    social.me?.id, toggleFeedChannel, toggleLike, toggleRemoteLike]);

  // Akış ilk dolduğunda kartlar sırayla yükselir; sonradan kaydırılıp gelenler düz çizilir.
  const rowsBorn = useRef(0);
  if (rows.length && !rowsBorn.current) rowsBorn.current = Date.now();
  const enterRow = useCallback(({ item, index }: { item: FeedRow; index: number }) => <EnterRow index={index} since={rowsBorn.current}>
    {renderRow({ item })}
  </EnterRow>, [renderRow]);

  const openPeople = useCallback(() => { haptics.selection(); setPanel({ kind: 'people' }); }, []);
  const remoteError = social.enabled && (social.status === 'error' || (online && remote.error && !remote.posts.length));
  const incoming = social.incoming.length;
  const showFriends = social.enabled;
  const retryFeed = useCallback(() => {
    haptics.selection();
    if (social.status === 'error') social.connect();
    else void loadRemote('reset');
  }, [loadRemote, social.connect, social.status]);
  // Keep list props stable when a gallery, comments or compose sheet changes independently of the feed.
  const header = useMemo(() => <View style={styles.listHeader}>
    {searching && query.trim().length >= 2 ? <PeopleSearchResults query={query} /> : null}
    {!searching ? <>
      <View style={styles.storiesSection}>
        <View style={styles.sectionHead}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Hikâyeler')}</Text>
          {showFriends ? <FriendsLink incoming={incoming} onPress={openPeople} /> : null}
        </View>
        <FeedStoryRail stories={stories} onAdd={openComposerOptions} onOpen={openStory} />
      </View>
      <FeedShareHero onCompose={openComposerOptions} />
    </> : null}
    <View style={styles.timeline}>
      {!searching ? <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Paylaşımlar')}</Text> : null}
      <JourneyLink start="social" />
      <FeedFilters selected={filter} onSelect={chooseFilter} />
    </View>
    {remoteError ? <Pressable accessibilityRole="button" accessibilityLabel={t('Topluluk akışı yüklenemedi, tekrar dene')}
      onPress={retryFeed}
      style={({ pressed }) => [styles.offline, pressed && styles.pressed]}>
      <Ionicons name="cloud-offline-outline" size={17} color={travel.pine} />
      <Text style={styles.offlineText}>{t('Topluluk paylaşımları yüklenemedi · Tekrar dene')}</Text>
    </Pressable> : null}
  </View>, [chooseFilter, filter, openComposerOptions, openPeople, openStory, query, remoteError, retryFeed, searching, showFriends, incoming, stories]);
  const empty = useMemo(() => remote.loading && online && (filter === 'friends' || filter === 'all')
    ? <ActivityIndicator accessibilityLabel={t('Paylaşımlar yükleniyor')} color={travel.pine} style={styles.loadingFeed} />
    : remoteError && (filter === 'friends' || filter === 'all') ? undefined
    : <FeedEmpty filter={filter} query={query} onCompose={openComposerOptions} reset={() => chooseFilter('all')} onPeople={openPeople} />,
  [chooseFilter, filter, online, openComposerOptions, openPeople, query, remote.loading, remoteError]);
  const footer = useMemo(() => {
    if (!online || !remote.more) return undefined;
    if (remote.loading) return <ActivityIndicator accessibilityLabel={t('Daha fazla paylaşım yükleniyor')} color={travel.pine} style={styles.loadingMore} />;
    if (remote.failedMode === 'more') return <View style={styles.loadingMore}>
      <TravelButton title={t('Daha fazla paylaşımı tekrar yükle')} icon="refresh-outline" secondary onPress={() => { void loadRemote('more'); }} />
    </View>;
    return undefined;
  }, [loadRemote, online, remote.failedMode, remote.loading, remote.more]);
  const refresh = useMemo(() => online ? <RefreshControl refreshing={remote.refreshing} tintColor={travel.pine}
    onRefresh={() => { void loadRemote('refresh'); void social.refreshFriends(); }} /> : undefined, [loadRemote, online, remote.refreshing, social]);

  /** Yeni paylaşım: her zaman cihaza (Notlarım, harita yeri); topluluk açıksa seçilen kitleyle sunucuya da. */
  function submitDiscovery(input: NewDiscovery) {
    const localId = addDiscovery(input);
    // Eskiden topluluğa bağlı değilken paylaşım sessizce yalnız cihazda kalıyordu (Android'de "paylaştım ama gelmedi").
    if (!online) {
      if (social.enabled) {
        if (social.status === 'error') social.connect();
        Alert.alert(t('Paylaşım yalnız cihazında kaldı'), t('Topluluğa şu an bağlanılamadı. Bağlantı gelince yeniden paylaşabilirsin.'));
      }
      return;
    }
    const point = input.coordinates ? parsePlaceCoordinates(input.coordinates) : undefined;
    void publishRemote({
      title: input.name.trim() || undefined, text: input.description.trim(), location: input.region.trim() || undefined,
      kind: point ? input.kind : undefined, tags: point ? [input.kind] : [], point, photoUri: input.photoUri,
      aspect: input.photoAspectRatio, visibility, story: input.isStory,
    }).then((post) => {
      setRemoteLinks((current) => ({ ...current, [localId]: post.id }));
    }).catch((problem: unknown) => Alert.alert(t('Paylaşım yalnız cihazında kaldı'),
      (problem instanceof Error ? problem.message + '. ' : '') + 'İnternet bağlantını kontrol edip yeniden paylaşabilirsin.'));
  }
  const listContentStyle = useMemo(() => [styles.content, { paddingBottom: Math.max(bottom, 8) + 98 }], [bottom]);

  const selected = panel?.kind === 'place' ? panel.place : undefined;
  const PlaceDetailSheet = selected
    ? (require('../components/place/PlaceDetailSheet') as typeof import('../components/place/PlaceDetailSheet')).PlaceDetailSheet : undefined;
  return <View style={[styles.screen, { paddingTop: top, paddingLeft: left, paddingRight: right }]}>
    <LinearGradient pointerEvents="none" colors={['#F4EFFA', '#FAF8F2', '#F8F6FC']}
      start={{ x: 0.98, y: 0 }} end={{ x: 0.2, y: 1 }} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
    {focused ? <StatusBar style="dark" /> : null}
    <View style={[styles.intro, split && { maxWidth: canvas }]}>
      <View style={styles.topRow}>
        <View style={[styles.titleColumn, fontScale >= 1.65 && styles.titleRow]}>
          <Text accessibilityRole="header" style={styles.title}>{t('Akış')}</Text>
        </View>
        <View style={styles.topActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={searching ? 'Aramayı kapat' : 'Akışta ara'} onPress={toggleSearch}
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
            <MotionGlyph name={searching ? 'X' : 'Search'} trigger={focused} size={22} color={ink} />
          </Pressable>
          <DiscoverNotifications onOpenTrip={openNotificationTrip} badgeColor={accent} />
          <FeedInboxButton onPress={openInbox} unread={unread} active={active} />
        </View>
      </View>
      {searching ? <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={21} color={accent} />
        <TextInput accessibilityLabel={t('Akışta ara')} placeholder={social.enabled ? 'Kişi, yer, paylaşım veya etiket ara' : 'Yer, paylaşım veya etiket ara'} placeholderTextColor={travel.faint}
          autoFocus autoCorrect={false} autoCapitalize="none" value={query}
          onChangeText={(value) => { setQuery(value); goTop(); }} returnKeyType="search" style={styles.searchInput} />
        {query ? <TravelIconButton icon="close" label={t('Arama metnini temizle')} onPress={() => { setQuery(''); goTop(); }} /> : null}
      </View> : null}
    </View>
    <View style={{ flex: 1, width: canvas, alignSelf: 'center', flexDirection: 'row' }}>
    {split ? <ScrollView style={{ width: rail, flexGrow: 0 }} keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingLeft: 18, paddingRight: 4, paddingBottom: bottom + 100 }}>
      {header}
    </ScrollView> : null}
    <FlatList style={{ flex: 1 }} ref={list} data={rows} keyExtractor={rowKey} renderItem={enterRow}
      initialNumToRender={3} maxToRenderPerBatch={4} windowSize={7} showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={listContentStyle} ListHeaderComponent={split ? undefined : header} ListEmptyComponent={empty}
      ItemSeparatorComponent={FeedSeparator} ListFooterComponent={footer} refreshControl={refresh}
      onEndReachedThreshold={0.6} onEndReached={() => {
        if (online && remote.more && !remote.loading && remote.failedMode !== 'more') void loadRemote('more');
      }}
    />
    </View>
    <FeedComposeOptions visible={panel?.kind === 'compose'} onClose={closePanel} onChoose={(mode) => runAfterPanel(() => setComposer(mode))}
      onDismiss={afterOptionsDismiss} visibility={online ? visibility : undefined} onVisibility={setVisibility} />
    <FeedPostOptions visible={panel?.kind === 'options'} actions={panel?.kind === 'options' ? panel.actions : noActions}
      onClose={closePanel} onChoose={(action) => runAfterPanel(action.run)} onDismiss={afterOptionsDismiss} />
    <AddDiscoveryModal key={composer ?? 'closed'} appearance="minimal" mode={composer} visible={Boolean(composer)} region={region}
      onClose={() => setComposer(undefined)} onSubmit={(input) => {
        submitDiscovery(input);
        setNow(Date.now());
        setFilter('all');
        setQuery('');
        setSearching(false);
        goTop();
      }} />
    {panel?.kind === 'comments' ? <FeedCommentsSheet key={panel.post.id} heading={panel.post.title || 'Paylaşım'}
      comments={commentsByPost.get(panel.post.id) ?? noComments} onClose={closePanel}
      onAdd={(text) => addFeedComment(panel.post.id, text)} onRemove={removeFeedComment} /> : null}
    {panel?.kind === 'remoteComments' ? (() => {
      // Detay sayfası akıştaki güncel kopyayı gösterir (beğeni sayısı vb. anında değişsin).
      const detail = remote.posts.find((item) => item.id === panel.post.id) ?? panel.post;
      const own = detail.author.id === social.me?.id;
      const place = panel.place;
      return <RemoteCommentsSheet key={panel.post.id} post={detail} onClose={closePanel} onDismiss={afterOptionsDismiss}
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
    {panel?.kind === 'gallery' ? <FeedGallerySheet key={panel.post.id} heading={panel.post.title || 'Fotoğraflar'} photos={panel.photos}
      initial={panel.initial} onClose={closePanel} /> : null}
    {selected && PlaceDetailSheet ? <PlaceDetailSheet place={selected} visible onClose={closePanel} saved={saved.has(selected.id)} planned={planned.has(selected.id)}
      visited={visitedPlaceIds.includes(selected.id)} onSave={() => toggleSaved(selected.id)}
      onVisited={() => {
        if (!visitedPlaceIds.includes(selected.id)) celebrateVisit(selected);
        toggleVisited(selected.id);
      }} onPlan={() => togglePlanned(selected.id)}
      onMap={() => { closePanel(); openPlace(selected); }}
      onDirections={() => {
        const point = getPlaceCoordinates(selected);
        if (!point) return;
        closePanel();
        navigation.navigate('Harita', { directionsTo: { name: selected.name, ...point } });
      }} /> : null}
    {viewer ? <FeedStoryViewer stories={viewer.stories} start={viewer.start} active={active}
      isSaved={(story) => story.post ? (story.post.placeId ? saved.has(story.post.placeId) : savedPosts.has(story.post.id))
        : Boolean(story.place && saved.has(story.place.id))}
      onClose={closeViewer} onSave={(story) => {
        if (story.post) savePost(story.post);
        else if (story.place) { haptics.light(); toggleSaved(story.place.id); }
      }} onMap={(place) => { setViewer(undefined); openPlace(place); }} /> : null}
  </View>;
}

const FeedInboxButton = memo(function FeedInboxButton({ onPress, unread, active }: { onPress: () => void; unread: number; active:boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={'Mesajlar' + (unread ? ', ' + unread + ' okunmamış' : '')} accessibilityHint={t('Özel sohbetlerini açar')}
    onPress={onPress} style={({ pressed }) => [styles.headerButton, styles.inboxButton, pressed && styles.pressed]}>
    <MotionGlyph name="MessageCircle" trigger={active ? unread+1 : 0} repeatMs={unread?5300:0} size={24} color={ink} />
    {unread ? <View style={[styles.requestDot, styles.inboxDot]}><Text style={[styles.requestDotText, styles.inboxDotText]}>{unread > 9 ? '9+' : unread}</Text></View> : null}
  </Pressable>;
});

function FriendsLink({ incoming, onPress }: { incoming: number; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={'Arkadaşlar' + (incoming ? ', ' + incoming + ' yeni istek' : '')}
    onPress={onPress} style={({ pressed }) => [styles.friendsLink, pressed && styles.pressed]}>
    <Ionicons name="people-outline" size={18} color={accent} />
    <Text style={styles.friendsLabel}>{t('Arkadaşlar')}</Text>
    {incoming ? <View style={styles.requestDot}><Text style={styles.requestDotText}>{incoming > 9 ? '9+' : incoming}</Text></View> : null}
  </Pressable>;
}

function FeedShareHero({ onCompose }: { onCompose: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const roomyText = width < 335 || fontScale > 1.25;
  return <View style={styles.shareHero}>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.heroArtwork, roomyText && styles.fadedArt]}>
      <Image source={socialArtwork} resizeMode="contain" style={styles.heroImage} accessible={false} fadeDuration={0} />
    </View>
    <View style={[styles.shareCopy, roomyText && styles.shareCopyWide]}>
      <Text accessibilityRole="header" style={styles.shareTitle}>{t('Yolculuğunu paylaş')}</Text>
      <Text style={styles.shareLead}>{t('Fotoğraf veya keşif notu ekle.')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Paylaş')} onPress={onCompose}
        style={({ pressed }) => [styles.shareAction, pressed && styles.pressed]}>
        <Ionicons name="add" size={18} color="#432A24" />
        <Text style={styles.shareActionText}>{t('Paylaş')}</Text>
      </Pressable>
    </View>
  </View>;
}

function FeedFilters({ selected, onSelect }: { selected: Filter; onSelect: (filter: Filter) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
    style={styles.filterRail} contentContainerStyle={styles.filters} accessibilityRole="tablist">
    {filters.map(({ id, label, icon }) => {
      const active = id === selected;
      return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label}
        onPress={() => onSelect(id)} style={({ pressed }) => [styles.filterTarget, active && styles.selectedTarget, pressed && styles.pressed]}>
        <View style={[styles.filter, active && styles.filterActive]}>
          <Ionicons name={icon} size={16} color={active ? accent : muted} />
          <Text style={[styles.filterText, active && styles.filterTextActive]}>{tx(label)}</Text>
        </View>
      </Pressable>;
    })}
  </ScrollView>;
}

function FeedEmpty({ filter, query, reset, onCompose, onPeople }: { filter: Filter; query: string; reset: () => void; onCompose: () => void; onPeople: () => void }) {
  const searching = query.trim().length > 0;
  if (filter === 'all' && !searching) return <View style={[styles.empty, styles.emptyIllustrated]}>
    <View style={styles.emptyCopy}>
      <Text accessibilityRole="header" style={[styles.emptyTitle, styles.emptyAligned]}>{t('Henüz paylaşım yok')}</Text>
      <Text style={[styles.emptyBody, styles.emptyAligned]}>{t('Paylaşımlar burada görünecek.')}</Text>
    </View>
    <Image source={emptyArtwork} resizeMode="contain" fadeDuration={0} style={styles.emptyArtwork} accessible={false} />
  </View>;
  if (filter === 'friends' && !searching) return <View style={styles.empty}>
    <View style={styles.emptyIcon}><Ionicons name="people-outline" size={25} color={accent} /></View>
    <Text accessibilityRole="header" style={styles.emptyTitle}>{t('Arkadaşlarından paylaşım yok')}</Text>
    <Text style={styles.emptyBody}>{t('Arkadaş ekle; herkese ya da arkadaşlara açık paylaşımları burada görünür.')}</Text>
    <TravelButton title={t('Arkadaş bul')} secondary icon="person-add-outline" onPress={onPeople} />
  </View>;
  const title = searching ? 'Sonuç bulunamadı' : filter === 'saved' ? 'Henüz paylaşım kaydetmedin'
    : filter === 'following' ? 'Henüz bir kanalı takip etmiyorsun' : filter === 'mine' ? 'İlk keşif notunu ekle' : 'Henüz paylaşım yok';
  return <View style={styles.empty}>
    <View style={styles.emptyIcon}>
      <Ionicons name={searching ? 'search-outline' : filter === 'saved' ? 'bookmark-outline' : 'albums-outline'} size={25} color={accent} />
    </View>
    <Text accessibilityRole="header" style={styles.emptyTitle}>{tx(title)}</Text>
    {searching ? <Text style={styles.emptyBody}>{t('Başka bir yer adı veya etiket dene.')}</Text> :
      <TravelButton title={filter === 'mine' ? 'Paylaş' : 'Tüm paylaşımlara dön'} secondary
        icon={filter === 'mine' ? 'add' : 'compass-outline'} onPress={filter === 'mine' ? onCompose : reset} />}
  </View>;
}

function RouteRow({ route, onOpen }: { route: RouteExample; onOpen: (id: string) => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={route.title + ', haritada aç'} onPress={() => onOpen(route.id)}
    style={({ pressed }) => [styles.routeRow, pressed && styles.pressed]}>
    <View style={styles.routeIcon}><Ionicons name={route.icon} size={22} color={accent} /></View>
    <View style={styles.titleColumn}>
      <Text style={styles.routeTitle}>{tx(route.title)}</Text>
      <Text style={styles.routeDetail}>{route.region + ' · ' + route.tollFree.distance}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={travel.muted} />
  </Pressable>;
}

function FeedSeparator() { return <View style={styles.separator} />; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF8F2' },
  intro: { width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 18, paddingTop: Platform.OS === 'android' ? 9 : 4,
    paddingBottom: 5, gap: 8 },
  topRow: { minHeight: 57, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 },
  topActions: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', marginLeft: 'auto', gap: 7 },
  titleColumn: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexBasis: '100%' },
  title: { fontSize: 43, lineHeight: 47, fontWeight: '900', letterSpacing: -2.0, color: ink, includeFontPadding: false },
  headerButton: { width: 46, height: 46, borderRadius: 17, borderCurve: 'continuous', backgroundColor: '#FFFDFC',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#DBCFE6', alignItems: 'center', justifyContent: 'center' },
  inboxButton: { backgroundColor: warm, borderColor: '#F3D2AD' },
  inboxDot: { position: 'absolute', top: -4, right: -4, backgroundColor: '#E5484D' },
  inboxDotText: { color: '#FFFFFF' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 15, minHeight: 48, borderRadius: 18, marginBottom: 4,
    backgroundColor: '#FFFDFC', borderWidth: StyleSheet.hairlineWidth, borderColor: '#DBCFE6' },
  searchInput: { flex: 1, minWidth: 0, paddingRight: 6, minHeight: 46, fontSize: 16, color: ink },
  content: { width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 16 },
  listHeader: { paddingTop: 4, paddingBottom: 8, gap: 14 },
  shareHero: { minHeight: 132, borderRadius: 22, borderCurve: 'continuous', justifyContent: 'center', overflow: 'hidden',
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#EEE7F6', borderWidth: StyleSheet.hairlineWidth, borderColor: '#E1D8EC' },
  shareCopy: { width: '57%', alignItems: 'flex-start', gap: 4 },
  shareCopyWide: { width: '100%' },
  shareTitle: { color: ink, fontSize: 24, lineHeight: 27, fontWeight: '900', letterSpacing: -0.72 },
  shareLead: { color: muted, fontSize: 13.5, lineHeight: 18, fontWeight: '500' },
  shareAction: { minHeight: 44, marginTop: 3, borderRadius: 15, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 5, backgroundColor: warm },
  shareActionText: { color: '#432A24', fontSize: 13.5, fontWeight: '900' },
  heroArtwork: { position: 'absolute', width: '45%', right: 3, top: 3, bottom: 3, overflow: 'hidden' },
  heroImage: { width: '100%', height: '100%' },
  fadedArt: { opacity: 0.17 },
  storiesSection: { gap: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  sectionTitle: { flexShrink: 1, color: ink, fontSize: 21, lineHeight: 26, fontWeight: '900', letterSpacing: -0.55 },
  friendsLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 5, flexShrink: 1 },
  friendsLabel: { flexShrink: 1, color: accent, fontSize: 12.5, fontWeight: '800' },
  timeline: { gap: 1 },
  filterRail: { marginHorizontal: -16 },
  filters: { paddingHorizontal: 16, gap: 9, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#DCD2E6' },
  filterTarget: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderColor: 'transparent' },
  selectedTarget: { borderColor: accent },
  filter: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 8, gap: 5, borderRadius: 9, borderCurve: 'continuous' },
  filterActive: { backgroundColor: '#EAE0F4' },
  filterText: { color: muted, fontSize: 13, fontWeight: '700' },
  filterTextActive: { color: accent, fontWeight: '900' },
  separator: { height: 14 },
  empty: { minHeight: 122, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 20, padding: 15,
    backgroundColor: '#FFFDFC', borderWidth: StyleSheet.hairlineWidth, borderColor: '#DCD2E6' },
  emptyIllustrated: { flexDirection: 'row', gap: 10, paddingLeft: 17, paddingRight: 12 },
  emptyCopy: { flex: 1, minWidth: 0, gap: 4 },
  emptyAligned: { textAlign: 'left' },
  emptyArtwork: { width: 95, height: 85 },
  emptyIcon: { width: 43, height: 43, borderRadius: 14, backgroundColor: '#EEE5F4', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '900', color: ink, textAlign: 'center' },
  emptyBody: { fontSize: 13.5, color: muted, textAlign: 'center' },
  routeRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, borderRadius: 19,
    backgroundColor: '#FFFDFC', borderWidth: StyleSheet.hairlineWidth, borderColor: '#DCD2E6' },
  routeIcon: { width: 43, height: 43, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEE5F4' },
  routeTitle: { fontSize: 15, fontWeight: '800', color: ink },
  routeDetail: { fontSize: 12, color: muted },
  pressed: { opacity: 0.7 },
  offline: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 15,
    backgroundColor: '#F8EADA' },
  offlineText: { flex: 1, color: travel.ink, fontSize: 13, fontWeight: '600' },
  loadingFeed: { paddingVertical: 40 },
  loadingMore: { paddingVertical: 18 },
  requestDot: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: '#FADDB8', alignItems: 'center', justifyContent: 'center' },
  requestDotText: { color: '#432A24', fontSize: 11, fontWeight: '900' },
});
