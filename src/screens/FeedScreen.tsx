import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useScrollToTop } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { DiscoverNotifications } from '../components/DiscoverNotifications';
import { CommunityFeedCard } from '../components/feed/CommunityFeedCard';
import type { CommunityFeedPhoto } from '../components/feed/CommunityFeedCard';
import { FeedCommentsSheet, FeedComposeOptions, FeedGallerySheet, FeedPostOptions } from '../components/feed/FeedSheets';
import type { FeedComposerMode, FeedPostAction } from '../components/feed/FeedSheets';
import { FeedStoryRail, FeedStoryViewer } from '../components/feed/FeedStoryRail';
import type { FeedStory } from '../components/feed/FeedStoryRail';
import { useVisitCelebration } from '../components/PassportStamp';
import { PlaceDetailSheet } from '../components/place/PlaceDetailSheet';
import { TravelBackdrop, TravelButton, TravelIconButton, TravelMaterial, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import type { FeedComment } from '../context/DiscoveryContext';
import { editorialFeedPosts, feedStoryHighlights } from '../data/feedEditorial';
import type { FeedEditorialCategory, FeedEditorialPost } from '../data/feedEditorial';
import { placePhotos } from '../data/placePhotos';
import { getPlaceCoordinates, places } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import { routeExamples } from '../data/routes';
import type { RouteExample } from '../data/routes';
import { normalizeSearch } from '../data/searchCatalog';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { shortDate } from '../services/dates';
import { haptics } from '../services/haptics';

type Filter = FeedEditorialCategory | 'all' | 'following' | 'mine' | 'saved';
const filters: ReadonlyArray<{ id: Filter; label: string; icon: IconName }> = [
  { id: 'all', label: 'Tümü', icon: 'compass-outline' },
  { id: 'discovery', label: 'Keşif', icon: 'trail-sign-outline' },
  { id: 'route', label: 'Rota', icon: 'git-network-outline' },
  { id: 'tips', label: 'İpuçları', icon: 'bulb-outline' },
  { id: 'experience', label: 'Deneyim', icon: 'book-outline' },
  { id: 'following', label: 'Takip', icon: 'people-outline' },
  { id: 'mine', label: 'Notlarım', icon: 'journal-outline' },
  { id: 'saved', label: 'Kaydedilenler', icon: 'bookmark-outline' },
];

type Entry = { post: FeedPost; editorial?: FeedEditorialPost; category: FeedEditorialCategory; place?: Place };
type FeedRow = { key: string; entry: Entry } | { key: string; route: RouteExample };
type Panel = { kind: 'compose' } | { kind: 'options'; actions: FeedPostAction[] } | { kind: 'comments'; post: FeedPost } | { kind: 'place'; place: Place } |
  { kind: 'gallery'; post: FeedPost; photos: readonly CommunityFeedPhoto[]; initial: number };

const hour = 60 * 60 * 1000;
const storyDuration = 24 * hour;
const noComments: readonly FeedComment[] = [];
const noActions: readonly FeedPostAction[] = [];
const rowKey = ({ key }: FeedRow) => key;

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

export function FeedScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const focused = useIsFocused();
  const { bottom, top } = useSafeAreaInsets();
  const list = useRef<FlatList<FeedRow>>(null);
  useScrollToTop(list);
  const celebrateVisit = useVisitCelebration();

  const {
    region, userPlaces, catalogPlaces, userPosts, profileName, profilePhotoUri, savedPlaceIds, savedPostIds, plannedPlaceIds,
    likedPostIds, followedFeedChannelIds, feedComments, addDiscovery, removeFeedPost, toggleLike, toggleSaved, toggleSavedPost,
    togglePlanned, toggleFeedChannel, addFeedComment, removeFeedComment, requestRoutePlan, visitedPlaceIds, toggleVisited,
  } = useDiscovery();
  const [filter, setFilter] = useState<Filter>('all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(Date.now);
  const [panel, setPanel] = useState<Panel>();
  const [composer, setComposer] = useState<FeedComposerMode>();
  const [viewer, setViewer] = useState<{ stories: readonly FeedStory[]; start: number }>();
  const actionAfterDismiss = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!focused) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [focused]);

  const byId = useMemo(() => new Map([...places, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])), [catalogPlaces, userPlaces]);
  const saved = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const savedPosts = useMemo(() => new Set(savedPostIds), [savedPostIds]);
  const followed = useMemo(() => new Set(followedFeedChannelIds), [followedFeedChannelIds]);
  const planned = useMemo(() => new Set(plannedPlaceIds), [plannedPlaceIds]);
  const liked = useMemo(() => new Set(likedPostIds), [likedPostIds]);
  const commentsByPost = useMemo(() => {
    const grouped = new Map<string, FeedComment[]>();
    for (const comment of feedComments) {
      const group = grouped.get(comment.postId);
      if (group) group.push(comment);
      else grouped.set(comment.postId, [comment]);
    }
    return grouped;
  }, [feedComments]);

  const stories = useMemo<FeedStory[]>(() => {
    const active = userPosts.flatMap((post): FeedStory[] => {
      if (!post.isStory || !post.photoUri || !post.createdAt || now - post.createdAt >= storyDuration) return [];
      const place = post.placeId ? byId.get(post.placeId) : undefined;
      return [{ id: post.id, label: 'Hikâyen', title: post.title || profileName, source: { uri: post.photoUri },
        description: post.text, location: post.location, place, post }];
    });
    const editorial = feedStoryHighlights.flatMap(({ placeId, label, photo }): FeedStory[] => {
      const place = byId.get(placeId);
      return place ? [{ id: placeId, label, title: place.name, source: photo.source, credit: photo, place,
        location: [place.district, place.region === place.district ? '' : place.region].filter(Boolean).join(' · '),
        description: place.description }] : [];
    });
    return [...active, ...editorial];
  }, [byId, now, profileName, userPosts]);

  const entries = useMemo<Entry[]>(() => [
    ...userPosts.map((post): Entry => ({ post, category: 'experience', place: post.placeId ? byId.get(post.placeId) : undefined })),
    ...editorialFeedPosts.map((post): Entry => ({ post, editorial: post, category: post.category, place: post.placeId ? byId.get(post.placeId) : undefined })),
  ], [byId, userPosts]);

  const rows = useMemo<FeedRow[]>(() => {
    const words = normalizeSearch(query).split(' ').filter(Boolean);
    const visible = entries.filter(({ post, category, editorial }) => {
      const kept = post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id);
      if (post.isStory && filter !== 'mine' && filter !== 'saved') return false;
      if (filter === 'mine' && editorial) return false;
      if (filter === 'saved' && !kept) return false;
      if (filter === 'following' && (!editorial || !followed.has(editorial.channelId))) return false;
      if (filter !== 'all' && filter !== 'mine' && filter !== 'saved' && filter !== 'following' && filter !== category) return false;
      if (!words.length) return true;
      const text = normalizeSearch([post.title, post.text, post.location, post.author, ...post.tags].filter(Boolean).join(' '));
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
  }, [entries, filter, followed, query, saved, savedPosts]);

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

  function confirmDelete(post: FeedPost) {
    Alert.alert('Paylaşım silinsin mi?', 'Paylaşım ve ekli fotoğraf cihazdan kaldırılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => { removeFeedPost(post.id); haptics.success(); } },
    ]);
  }

  async function sharePost(post: FeedPost, place?: Place) {
    const point = place && getPlaceCoordinates(place);
    const link = point ? 'https://maps.apple.com/?ll=' + point.latitude + ',' + point.longitude : undefined;
    const message = [post.title, post.text, post.location, link].filter(Boolean).join('\n\n');
    try {
      await Share.share({ message: message || (post.photoUri ? 'Veroya’da bir keşif fotoğrafı' : 'Veroya'), url: post.photoUri });
    } catch {
      Alert.alert('Paylaşım açılamadı', 'Lütfen tekrar dene.');
    }
  }

  function showMenu({ post, place, editorial }: Entry, photos: readonly CommunityFeedPhoto[]) {
    const actions: FeedPostAction[] = [];
    const routeId = post.routeId;
    if (place) {
      actions.push({ label: 'Mekân ayrıntıları', icon: 'location-outline', run: () => setPanel({ kind: 'place', place }) });
      actions.push({ label: 'Haritada göster', icon: 'map-outline', run: () => openPlace(place) });
    }
    if (routeId) actions.push({ label: 'Rotayı aç', icon: 'navigate-outline', run: () => openRoute(routeId) });
    if (place) actions.push({
      label: planned.has(place.id) ? 'Duraklardan çıkar' : 'Duraklara ekle',
      icon: planned.has(place.id) ? 'remove-circle-outline' : 'add-circle-outline',
      run: () => { haptics.selection(); togglePlanned(place.id); },
    });
    if (photos.length) actions.push({ label: 'Fotoğrafları gör', icon: 'images-outline', run: () => setPanel({ kind: 'gallery', post, photos, initial: 0 }) });
    if (!editorial) actions.push({ label: 'Paylaşımı sil', icon: 'trash-outline', run: () => confirmDelete(post), destructive: true });
    setPanel({ kind: 'options', actions });
  }

  function renderRow({ item }: { item: FeedRow }) {
    if ('route' in item) return <RouteRow route={item.route} onOpen={openRoute} />;
    const entry = item.entry;
    const { post, place, editorial } = entry;
    const photos = entryMedia(entry);
    const count = commentsByPost.get(post.id)?.length ?? 0;
    const isLiked = liked.has(post.id);
    return <CommunityFeedCard
      author={editorial ? post.author : profileName} initials={editorial ? post.initials : undefined}
      avatar={editorial ? (photos[1]?.source ?? photos[0]?.source) : profilePhotoUri ? { uri: profilePhotoUri } : undefined}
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
  }

  const selected = panel?.kind === 'place' ? panel.place : undefined;
  return <View style={[styles.screen, { paddingTop: top }]}>
    <TravelBackdrop topColor="#EEE8FC" />
    {focused ? <StatusBar style="dark" /> : null}
    <View style={styles.intro}>
      <View style={styles.topRow}>
        <View style={styles.titleColumn}>
          <Text accessibilityRole="header" style={styles.title}>Akış</Text>
          <Text style={styles.lead}>Gezginlerin paylaşımları, rotaları ve keşifleri</Text>
        </View>
        <View style={styles.topActions}>
          <TravelIconButton icon={searching ? 'close' : 'search-outline'} label={searching ? 'Aramayı kapat' : 'Akışta ara'} floating onPress={toggleSearch} />
          <DiscoverNotifications onOpenTrip={(openTripId) => navigation.navigate('Geziler', { openTripId })} />
        </View>
      </View>
      {searching ? <View style={styles.searchBar}>
        <TravelMaterial radius={24} />
        <Ionicons name="search-outline" size={20} color={travel.pine} />
        <TextInput accessibilityLabel="Akışta ara" placeholder="Yer, paylaşım veya etiket ara" placeholderTextColor={travel.faint}
          autoFocus value={query} onChangeText={(value) => { setQuery(value); goTop(); }} returnKeyType="search" style={styles.searchInput} />
        {query ? <TravelIconButton icon="close" label="Arama metnini temizle" onPress={() => { setQuery(''); goTop(); }} /> : null}
      </View> : null}
    </View>
    <FlatList ref={list} data={rows} keyExtractor={rowKey} renderItem={renderRow}
      initialNumToRender={3} maxToRenderPerBatch={4} windowSize={7} showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 8) + 98 }]}
      ListHeaderComponent={<View style={styles.listHeader}>
        {!searching ? <FeedStoryRail stories={stories} onAdd={openComposerOptions} onOpen={openStory} /> : null}
        <FeedFilters selected={filter} onSelect={chooseFilter} />
      </View>}
      ListEmptyComponent={<FeedEmpty filter={filter} query={query} onCompose={openComposerOptions} reset={() => chooseFilter('all')} />}
      ItemSeparatorComponent={FeedSeparator}
    />
    <FeedComposeOptions visible={panel?.kind === 'compose'} onClose={closePanel} onChoose={(mode) => runAfterPanel(() => setComposer(mode))}
      onDismiss={afterOptionsDismiss} />
    <FeedPostOptions visible={panel?.kind === 'options'} actions={panel?.kind === 'options' ? panel.actions : noActions}
      onClose={closePanel} onChoose={(action) => runAfterPanel(action.run)} onDismiss={afterOptionsDismiss} />
    <AddDiscoveryModal key={composer ?? 'closed'} appearance="minimal" mode={composer} visible={Boolean(composer)} region={region}
      onClose={() => setComposer(undefined)} onSubmit={(input) => {
        addDiscovery(input);
        setNow(Date.now());
        setFilter('all');
        setQuery('');
        setSearching(false);
        goTop();
      }} />
    {panel?.kind === 'comments' ? <FeedCommentsSheet key={panel.post.id} heading={panel.post.title || 'Paylaşım'}
      comments={commentsByPost.get(panel.post.id) ?? noComments} onClose={closePanel}
      onAdd={(text) => addFeedComment(panel.post.id, text)} onRemove={removeFeedComment} /> : null}
    {panel?.kind === 'gallery' ? <FeedGallerySheet key={panel.post.id} heading={panel.post.title || 'Fotoğraflar'} photos={panel.photos}
      initial={panel.initial} onClose={closePanel} /> : null}
    {selected ? <PlaceDetailSheet place={selected} visible onClose={closePanel} saved={saved.has(selected.id)} planned={planned.has(selected.id)}
      visited={visitedPlaceIds.includes(selected.id)} onSave={() => toggleSaved(selected.id)}
      onVisited={() => {
        if (!visitedPlaceIds.includes(selected.id)) celebrateVisit(selected);
        toggleVisited(selected.id);
      }} onPlan={() => togglePlanned(selected.id)}
      onMap={() => { closePanel(); openPlace(selected); }} onShow3D={() => { closePanel(); openPlace(selected, true); }}
      onDirections={() => {
        const point = getPlaceCoordinates(selected);
        if (!point) return;
        closePanel();
        navigation.navigate('Harita', { directionsTo: { name: selected.name, ...point } });
      }} /> : null}
    {viewer ? <FeedStoryViewer stories={viewer.stories} start={viewer.start}
      isSaved={(story) => story.post ? (story.post.placeId ? saved.has(story.post.placeId) : savedPosts.has(story.post.id))
        : Boolean(story.place && saved.has(story.place.id))}
      onClose={() => setViewer(undefined)} onSave={(story) => {
        if (story.post) savePost(story.post);
        else if (story.place) { haptics.light(); toggleSaved(story.place.id); }
      }} onMap={(place) => { setViewer(undefined); openPlace(place); }} /> : null}
  </View>;
}

function FeedFilters({ selected, onSelect }: { selected: Filter; onSelect: (filter: Filter) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
    style={styles.filterRail} contentContainerStyle={styles.filters} accessibilityRole="tablist">
    {filters.map(({ id, label, icon }) => {
      const active = id === selected;
      return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={label}
        onPress={() => onSelect(id)} style={({ pressed }) => [styles.filterTarget, pressed && styles.pressed]}>
        <View style={[styles.filter, active && styles.filterActive]}>
          <Ionicons name={icon} size={15} color={active ? travel.inverse : travel.ink} />
          <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
        </View>
      </Pressable>;
    })}
  </ScrollView>;
}

function FeedEmpty({ filter, query, reset, onCompose }: { filter: Filter; query: string; reset: () => void; onCompose: () => void }) {
  const searching = query.trim().length > 0;
  const title = searching ? 'Sonuç bulunamadı' : filter === 'saved' ? 'Henüz paylaşım kaydetmedin'
    : filter === 'following' ? 'Henüz bir kanalı takip etmiyorsun' : filter === 'mine' ? 'İlk keşif notunu ekle' : 'Burada henüz paylaşım yok';
  return <View style={styles.empty}>
    <TravelMaterial radius={27} />
    <Ionicons name={searching ? 'search-outline' : filter === 'saved' ? 'bookmark-outline' : 'albums-outline'} size={26} color={travel.pine} />
    <Text accessibilityRole="header" style={styles.emptyTitle}>{title}</Text>
    {searching ? <Text style={styles.emptyBody}>Başka bir yer adı veya etiket dene.</Text> :
      <TravelButton title={filter === 'mine' ? 'Paylaş' : 'Tüm paylaşımlara dön'} secondary
        icon={filter === 'mine' ? 'add' : 'compass-outline'} onPress={filter === 'mine' ? onCompose : reset} />}
  </View>;
}

function RouteRow({ route, onOpen }: { route: RouteExample; onOpen: (id: string) => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={route.title + ', haritada aç'} onPress={() => onOpen(route.id)}
    style={({ pressed }) => [styles.routeRow, pressed && styles.pressed]}>
    <TravelMaterial radius={22} />
    <View style={styles.routeIcon}><Ionicons name={route.icon} size={22} color={travel.pine} /></View>
    <View style={styles.titleColumn}>
      <Text style={styles.routeTitle}>{route.title}</Text>
      <Text style={styles.routeDetail}>{route.region + ' · ' + route.tollFree.distance}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={travel.muted} />
  </Pressable>;
}

function FeedSeparator() { return <View style={styles.separator} />; }

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: travel.background },
  intro: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 19, paddingTop: Platform.OS === 'android' ? 16 : 6, gap: 8 },
  topRow: { minHeight: 63, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2 },
  titleColumn: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 32, lineHeight: 37, fontWeight: '900', letterSpacing: -1.15, color: travel.ink },
  lead: { fontSize: 13, lineHeight: 18, color: travel.muted, fontWeight: '500' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 13, minHeight: 48, borderRadius: 24, marginBottom: 4 },
  searchInput: { flex: 1, minWidth: 0, paddingRight: 6, minHeight: 46, fontSize: 16, color: travel.ink },
  content: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 11 },
  listHeader: { paddingTop: 9, paddingBottom: 13, gap: 10 },
  filterRail: { marginHorizontal: -11 },
  filters: { paddingHorizontal: 11, gap: 5, alignItems: 'center' },
  filterTarget: { minHeight: 44, justifyContent: 'center' },
  filter: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 8, paddingVertical: 5, gap: 5, borderRadius: 24, borderCurve: 'continuous',
    backgroundColor: '#FFFFFFD9', borderWidth: 1, borderColor: '#E9E1F6' },
  filterActive: { backgroundColor: travel.pine, borderColor: travel.pine },
  filterText: { color: travel.ink, fontSize: 12, fontWeight: '600' },
  filterTextActive: { color: travel.inverse, fontWeight: '700' },
  separator: { height: 11 },
  empty: { minHeight: 145, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 27, padding: 18 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: travel.ink, textAlign: 'center' },
  emptyBody: { fontSize: 14, color: travel.muted, textAlign: 'center' },
  routeRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, borderRadius: 22 },
  routeIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  routeTitle: { fontSize: 15, fontWeight: '800', color: travel.ink },
  routeDetail: { fontSize: 12, color: travel.muted },
  pressed: { opacity: 0.7 },
});
