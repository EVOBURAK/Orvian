import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { ActionSheetIOS, Alert, Animated, Easing, FlatList, Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { useReduceMotion } from '../components/motion';
import { TravelBackdrop, TravelButton, TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import { PhotoCredit } from '../components/PhotoCredit';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { placePhotos } from '../data/placePhotos';
import type { PlacePhoto } from '../data/placePhotos';
import { feedPosts, getPlaceCoordinates, places } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import { routeExamples } from '../data/routes';
import type { RouteExample } from '../data/routes';
import type { RootTabParamList } from '../navigation/types';
import { shortDate } from '../services/dates';
import { haptics } from '../services/haptics';

type Tab = 'forYou' | 'routes' | 'mine' | 'saved';
const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'forYou', label: 'Senin için' },
  { id: 'routes', label: 'Rotalar' },
  { id: 'mine', label: 'Notlarım' },
  { id: 'saved', label: 'Kaydedilenler' },
];

type Entry = { post: FeedPost; mine: boolean };
type Item =
  | { kind: 'post'; key: string; entry: Entry }
  | { kind: 'routes'; key: string }
  | { kind: 'route'; key: string; route: RouteExample }
  | { kind: 'spots'; key: string }
  | { kind: 'prompt'; key: string }
  | { kind: 'empty'; key: string; tab: Tab };

type IconName = ComponentProps<typeof Ionicons>['name'];

export function FeedScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const { bottom, top } = useSafeAreaInsets();
  const list = useRef<FlatList<Item>>(null);
  useScrollToTop(list);
  const {
    region, userPlaces, catalogPlaces, userPosts, savedPlaceIds, savedPostIds, toggleSaved, toggleSavedPost,
    plannedPlaceIds, togglePlanned, addDiscovery, removeFeedPost, profileName, profilePhotoUri,
    likedPostIds, toggleLike, requestRoutePlan,
  } = useDiscovery();
  const [tab, setTab] = useState<Tab>('forYou');
  const [composing, setComposing] = useState(false);
  const [story, setStory] = useState<number>();

  const byId = useMemo(() => new Map([...places, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])), [catalogPlaces, userPlaces]);
  const saved = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  const savedPosts = useMemo(() => new Set(savedPostIds), [savedPostIds]);
  const liked = useMemo(() => new Set(likedPostIds), [likedPostIds]);
  const planned = useMemo(() => new Set(plannedPlaceIds), [plannedPlaceIds]);

  // Hikâyeler: uygulamayla gelen fotoğrafı olan yerler (önce Türkiye).
  const stories = useMemo(() => Object.entries(placePhotos).flatMap(([id, photo]) => {
    const place = byId.get(id);
    return place && photo ? [{ place, photo }] : [];
  }).sort((a, b) => Number(b.place.country === 'Türkiye') - Number(a.place.country === 'Türkiye')), [byId]);
  // Saklı köşeler: gönderilerde geçmeyen, fotoğraflı Türkiye yerleri.
  const spots = useMemo(() => {
    const inPosts = new Set(feedPosts.map((post) => post.placeId));
    return stories.filter(({ place }) => !inPosts.has(place.id) && place.country === 'Türkiye').slice(0, 4);
  }, [stories]);

  const entries: Entry[] = useMemo(() => [
    ...userPosts.map((post) => ({ post, mine: true })),
    ...feedPosts.map((post) => ({ post, mine: false })),
  ], [userPosts]);

  const items: Item[] = useMemo(() => {
    const post = (entry: Entry): Item => ({ kind: 'post', key: 'p-' + entry.post.id, entry });
    if (tab === 'routes') {
      const routed = entries.filter(({ post }) => post.routeId).map(post);
      return [...routeExamples.map((route): Item => ({ kind: 'route', key: 'r-' + route.id, route })), ...routed];
    }
    if (tab === 'mine') {
      const mine = entries.filter((entry) => entry.mine).map(post);
      return mine.length ? [...mine, { kind: 'prompt', key: 'prompt' }] : [{ kind: 'empty', key: 'empty', tab }];
    }
    if (tab === 'saved') {
      const kept = entries.filter(({ post }) => (post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id))).map(post);
      return kept.length ? kept : [{ kind: 'empty', key: 'empty', tab }];
    }
    // Senin için: gönderiler, araya rota şeridi ve saklı köşeler.
    const out: Item[] = [];
    entries.forEach((entry, index) => {
      out.push(post(entry));
      if (index === 1) out.push({ kind: 'routes', key: 'routes' });
      if (index === 3 && spots.length >= 2) out.push({ kind: 'spots', key: 'spots' });
    });
    if (entries.length <= 1) out.push({ kind: 'routes', key: 'routes' });
    if (entries.length <= 3 && spots.length >= 2) out.push({ kind: 'spots', key: 'spots' });
    out.push({ kind: 'prompt', key: 'prompt' });
    return out;
  }, [entries, saved, savedPosts, spots.length, tab]);

  const tabRef = useRef(tab);
  tabRef.current = tab;
  const selectTab = useCallback((next: Tab) => {
    if (next === tabRef.current) return;
    haptics.selection();
    setTab(next);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);
  const compose = useCallback(() => { haptics.selection(); setComposing(true); }, []);
  const openPlace = useCallback((place: Place) => navigation.navigate('Harita', { focusPlace: place, focusRequest: Date.now() }), [navigation]);
  const openRoute = useCallback((id: string) => { haptics.selection(); requestRoutePlan(id); navigation.navigate('Harita'); }, [navigation, requestRoutePlan]);
  const like = useCallback((post: FeedPost) => { haptics.light(); toggleLike(post.id); }, [toggleLike]);
  const save = useCallback((post: FeedPost) => {
    haptics.light();
    if (post.placeId) toggleSaved(post.placeId); else toggleSavedPost(post.id);
  }, [toggleSaved, toggleSavedPost]);
  const plan = useCallback((placeId: string) => { haptics.selection(); togglePlanned(placeId); }, [togglePlanned]);
  const confirmRemove = useCallback((post: FeedPost) => {
    Alert.alert('Not silinsin mi?', 'Not ve ekli fotoğraf bu cihazdan kaldırılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => { removeFeedPost(post.id); haptics.success(); } },
    ]);
  }, [removeFeedPost]);

  const header = useMemo(() => <FeedHeader stories={stories} tab={tab}
    onStory={setStory} onTab={selectTab} />, [stories, tab, selectTab]);

  const renderItem = useCallback(({ item }: { item: Item }) => renderRow(item), // eslint-disable-line react-hooks/exhaustive-deps
    [byId, profileName, profilePhotoUri, liked, saved, savedPosts, planned, like, save, plan, openPlace, openRoute, confirmRemove, spots, compose]);
  function renderRow(item: Item) {
    switch (item.kind) {
      case 'post': {
        const { post, mine } = item.entry;
        const place = post.placeId ? byId.get(post.placeId) : undefined;
        return <PostItem post={post} place={place} mine={mine}
          author={mine ? profileName : post.author} avatarUri={mine ? profilePhotoUri : undefined}
          liked={liked.has(post.id)} saved={post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id)}
          planned={Boolean(post.placeId && planned.has(post.placeId))}
          onLike={like} onSave={save} onPlan={plan} onMap={openPlace} onRoute={openRoute} onDelete={confirmRemove} />;
      }
      case 'routes': return <RoutesStrip onOpen={openRoute} />;
      case 'route': return <RouteCard route={item.route} onOpen={() => openRoute(item.route.id)} />;
      case 'spots': return <SpotsGrid spots={spots} onOpen={openPlace} />;
      case 'prompt': return <PromptCard onCompose={compose} />;
      case 'empty': return <FeedEmpty mine={item.tab === 'mine'} onCompose={compose} />;
    }
  }

  return <View style={[styles.screen, { paddingTop: top }]}>
    <TravelBackdrop />
    <View style={styles.toolbar}>
      <View style={styles.toolbarContent}>
        <TravelMaterial radius={30} floating />
        <Text style={styles.title} accessibilityRole="header">Akış</Text>
        <ComposeButton onPress={compose} />
      </View>
    </View>
    <FlatList ref={list} data={items} keyExtractor={keyOf} ListHeaderComponent={header}
      style={styles.list} contentContainerStyle={{ paddingBottom: Math.max(bottom, 8) + 100 }}
      showsVerticalScrollIndicator={false} initialNumToRender={4} maxToRenderPerBatch={4} windowSize={7}
      renderItem={renderItem} />

    <AddDiscoveryModal appearance="minimal" visible={composing} region={region} onClose={() => setComposing(false)} onSubmit={(entry) => {
      addDiscovery(entry);
      setTab('mine');
      list.current?.scrollToOffset({ offset: 0, animated: false });
    }} />
    {story !== undefined && stories[story] ? <StoryViewer stories={stories} start={story} saved={saved}
      onClose={() => setStory(undefined)} onSave={(place) => { haptics.light(); toggleSaved(place.id); }}
      onMap={(place) => { setStory(undefined); openPlace(place); }} /> : null}
  </View>;
}

const keyOf = (item: Item) => item.key;

const FeedHeader = memo(function FeedHeader({ stories, tab, onStory, onTab }: {
  stories: Array<{ place: Place; photo: PlacePhoto }>;
  tab: Tab;
  onStory: (index: number) => void;
  onTab: (tab: Tab) => void;
}) {
  return <View style={styles.header}>
    {stories.length ? <TravelPanel style={styles.storySection}>
      <Text accessibilityRole="header" style={styles.sectionHeading}>Yer hikâyeleri</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.storyRail}>
        {stories.map(({ place, photo }, index) => <Pressable key={place.id} accessibilityRole="button"
          accessibilityLabel={place.name + ' hikâyesi'} onPress={() => { haptics.selection(); onStory(index); }}
          style={({ pressed }) => [styles.storyItem, pressed && styles.pressed]}>
          <Image source={photo.source} style={styles.storyThumb} resizeMode="cover" accessible={false} />
          <Text style={styles.storyLabel} numberOfLines={2}>{place.name}</Text>
        </Pressable>)}
      </ScrollView>
    </TravelPanel> : null}

    <View style={styles.filterPanel}>
      <TravelMaterial radius={24} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
        contentContainerStyle={styles.filters}>
        {tabs.map(({ id, label }) => <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: id === tab }} onPress={() => onTab(id)}
          style={({ pressed }) => [styles.filter, id === tab && styles.filterSelected, pressed && styles.pressed]}>
          <Text style={[styles.filterLabel, id === tab && styles.filterLabelSelected]}>{label}</Text>
        </Pressable>)}
      </ScrollView>
    </View>
  </View>;
});

function ComposeButton({ onPress, label = 'Yeni not' }: { onPress: () => void; label?: string }) {
  return <TravelButton title={label} icon="add" onPress={onPress} style={styles.compose} />;
}

const PostItem = memo(function PostItem({ post, place, mine, author, avatarUri, liked, saved, planned, onLike, onSave, onPlan, onMap, onRoute, onDelete }: {
  post: FeedPost; place?: Place; mine: boolean; author: string; avatarUri?: string; liked: boolean; saved: boolean; planned: boolean;
  onLike: (post: FeedPost) => void; onSave: (post: FeedPost) => void; onPlan: (placeId: string) => void; onMap: (place: Place) => void;
  onRoute: (routeId: string) => void; onDelete: (post: FeedPost) => void;
}) {
  const point = place && getPlaceCoordinates(place);
  const placeId = post.placeId;
  const routeId = post.routeId;
  return <PostCard post={post} place={place} mine={mine} author={author} avatarUri={avatarUri} liked={liked} saved={saved} planned={planned}
    onLike={() => onLike(post)} onSave={() => onSave(post)}
    onPlan={point && placeId ? () => onPlan(placeId) : undefined}
    onMap={point && place ? () => onMap(place) : undefined}
    onRoute={routeId ? () => onRoute(routeId) : undefined}
    onDelete={mine ? () => onDelete(post) : undefined} />;
});

function PostCard({ post, place, mine, author, avatarUri, liked, saved, planned, onLike, onSave, onPlan, onMap, onRoute, onDelete }: {
  post: FeedPost; place?: Place; mine: boolean; author: string; avatarUri?: string;
  liked: boolean; saved: boolean; planned: boolean;
  onLike: () => void; onSave: () => void; onPlan?: () => void; onMap?: () => void; onRoute?: () => void; onDelete?: () => void;
}) {
  const [failedSource, setFailedSource] = useState<ImageSourcePropType | string>();
  const reduceMotion = useReduceMotion();
  const credit: PlacePhoto | undefined = !post.photoUri && post.placeId ? placePhotos[post.placeId] : undefined;
  const photoKey = post.photoUri ?? credit?.source;
  const source: ImageSourcePropType | undefined = failedSource === photoKey ? undefined : post.photoUri ? { uri: post.photoUri } : credit?.source;
  const ratio = post.photoAspectRatio && post.photoAspectRatio > 0 ? Math.min(1.7, Math.max(1.2, post.photoAspectRatio)) : 1.48;
  const title = post.title || place?.name || post.location;
  const location = post.location && post.location !== title ? post.location : place?.district;
  const date = typeof post.createdAt === 'number' ? new Date(post.createdAt) : undefined;
  const when = mine ? (date && Number.isFinite(date.getTime()) ? shortDate(date) : 'Senin notun') : 'Gezgin önerisi';

  const burst = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);
  function tapPhoto() {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      if (!liked) onLike(); else haptics.light();
      if (reduceMotion) return;
      burst.setValue(0);
      Animated.sequence([
        Animated.spring(burst, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 12 }),
        Animated.timing(burst, { toValue: 0, duration: 260, delay: 380, useNativeDriver: true }),
      ]).start();
    } else lastTap.current = now;
  }

  async function share() {
    const point = place && getPlaceCoordinates(place);
    const link = point ? 'https://maps.apple.com/?ll=' + point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5) + '&q=' + encodeURIComponent(title) : undefined;
    try { await Share.share({ message: [title, post.text, location, link].filter(Boolean).join('\n\n') }); } catch { /* vazgeçildi */ }
  }
  function more() {
    if (!onDelete) return;
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: ['Paylaş', 'Notu sil', 'Vazgeç'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
        (index) => { if (index === 0) void share(); if (index === 1) onDelete(); });
    } else {
      Alert.alert(title, undefined, [{ text: 'Paylaş', onPress: () => { void share(); } }, { text: 'Notu sil', style: 'destructive', onPress: onDelete }, { text: 'Vazgeç', style: 'cancel' }]);
    }
  }

  return <TravelPanel style={styles.post}>
    <View style={styles.postAuthor}>
      {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatar} accessible={false} />
        : <View style={styles.avatar}><Text style={styles.initials}>{post.initials || profileInitials(author) || '?'}</Text></View>}
      <View style={styles.flex}>
        <Text style={styles.author}>{author}</Text>
        <Text style={styles.meta}>{[when, location].filter(Boolean).join(' · ')}</Text>
      </View>
      {onDelete ? <ActionIcon icon="ellipsis-horizontal" label="Not seçenekleri" onPress={more} /> : null}
    </View>

    {source ? <Pressable accessible={false} onPress={tapPhoto} style={[styles.postPhoto, { aspectRatio: ratio }]}>
      <Image source={source} style={styles.image} resizeMode="cover" onError={() => setFailedSource(photoKey)} accessible={false} />
      <Animated.View pointerEvents="none" style={[styles.burst, { opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
        <Ionicons name="heart" size={78} color={travel.inverse} />
      </Animated.View>
    </Pressable> : null}

    {title || post.text || post.tags.length > 0 || onRoute || (credit && source) ? <View style={styles.postCopy}>
      {title ? <Text accessibilityRole="header" style={styles.postTitle}>{title}</Text> : null}
      {post.text ? <Text style={styles.postText}>{post.text}</Text> : null}
      {post.tags.length ? <View style={styles.tags}>{post.tags.map((tag) => (
        <Text key={tag} style={styles.tag}>#{tag.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}</Text>
      ))}</View> : null}
      {onRoute ? <Pressable accessibilityRole="button" onPress={onRoute} style={({ pressed }) => [styles.routeLink, pressed && styles.pressed]}>
        <Ionicons name="navigate-outline" size={16} color={travel.ink} />
        <Text style={styles.routeLinkText}>Rotayı haritada aç</Text>
        <Ionicons name="arrow-forward" size={15} color={travel.ink} />
      </Pressable> : null}
      {credit && source ? <PhotoCredit photo={credit} /> : null}
    </View> : null}

    <View style={styles.actions}>
      <ActionIcon icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Beğeniyi kaldır' : 'Beğen'} selected={liked} onPress={onLike} />
      <ActionIcon icon="share-outline" label="Paylaş" onPress={() => { void share(); }} />
      {onMap ? <ActionIcon icon="map-outline" label="Haritada gör" onPress={onMap} /> : null}
      {onPlan ? <ActionIcon icon={planned ? 'checkmark-circle' : 'add-circle-outline'}
        label={planned ? 'Rotadan çıkar' : 'Rotaya ekle'} selected={planned} onPress={onPlan} /> : null}
      <View style={styles.flex} />
      <ActionIcon icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıttan çıkar' : 'Kaydet'} selected={saved} onPress={onSave} />
    </View>
  </TravelPanel>;
}

function ActionIcon({ icon, label, onPress, selected, inverse }: {
  icon: IconName; label: string; onPress: () => void; selected?: boolean; inverse?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.action, selected && !inverse && styles.actionSelected, pressed && styles.pressed]}>
    {inverse ? <TravelMaterial radius={22} dark /> : null}
    <Ionicons name={icon} size={22} color={inverse ? travel.inverse : travel.ink} />
  </Pressable>;
}

function RoutesStrip({ onOpen }: { onOpen: (id: string) => void }) {
  return <View style={styles.block}>
    <Text accessibilityRole="header" style={styles.sectionHeading}>Önerilen rotalar</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={264} decelerationRate="fast"
      style={styles.bleed} contentContainerStyle={styles.routeRail}>
      {routeExamples.map((route) => <RouteCard key={route.id} route={route} compact onOpen={() => onOpen(route.id)} />)}
    </ScrollView>
  </View>;
}

function RouteCard({ route, compact, onOpen }: { route: RouteExample; compact?: boolean; onOpen: () => void }) {
  const variant = route.tollFree;
  return <Pressable accessibilityRole="button" onPress={onOpen}
    style={({ pressed }) => [styles.routeCard, compact && styles.routeCompact, pressed && styles.pressed]}>
    <TravelMaterial radius={22} />
    <View style={styles.routeTop}>
      <Text style={styles.routePlaces}>{route.origin} → {route.destination}</Text>
      <Ionicons name="arrow-forward" size={17} color={travel.ink} />
    </View>
    <Text style={styles.routeTitle}>{route.title}</Text>
    <Text style={styles.meta}>{variant.distance} · {variant.duration} · {variant.via.length} durak</Text>
  </Pressable>;
}

function SpotsGrid({ spots, onOpen }: { spots: Array<{ place: Place; photo: PlacePhoto }>; onOpen: (place: Place) => void }) {
  if (!spots.length) return null;
  return <View style={styles.block}>
    <Text accessibilityRole="header" style={styles.sectionHeading}>Saklı köşeler</Text>
    <View style={styles.spots}>
      {spots.map(({ place, photo }) => <View key={place.id} style={styles.spot}>
        <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', haritada gör'} onPress={() => onOpen(place)}
          style={({ pressed }) => [styles.spotPress, pressed && styles.pressed]}>
          <View style={styles.spotImage}><Image source={photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} /></View>
          <Text style={styles.spotTitle}>{place.name}</Text>
          {place.district ? <Text style={styles.meta}>{place.district}</Text> : null}
        </Pressable>
        <PhotoCredit photo={photo} />
      </View>)}
    </View>
  </View>;
}

function PromptCard({ onCompose }: { onCompose: () => void }) {
  return <TravelPanel style={styles.prompt}>
    <Text style={styles.promptTitle}>Fotoğraf veya kısa not</Text>
    <ComposeButton onPress={onCompose} label="Not ekle" />
  </TravelPanel>;
}

function FeedEmpty({ mine, onCompose }: { mine: boolean; onCompose: () => void }) {
  return <TravelPanel style={styles.empty}>
    <Ionicons name={mine ? 'create-outline' : 'bookmark-outline'} size={25} color={travel.muted} />
    <Text accessibilityRole="header" style={styles.promptTitle}>{mine ? 'Henüz notun yok' : 'Henüz kayıtlı gönderi yok'}</Text>
    <Text style={styles.emptyText}>{mine ? 'Yolculuğundan bir fotoğraf ya da kısa bir not ekle.' : 'Kaydettiğin gönderiler burada görünür.'}</Text>
    {mine ? <ComposeButton onPress={onCompose} label="İlk notunu ekle" /> : null}
  </TravelPanel>;
}

const STORY_MS = 5200;

function StoryViewer({ stories, start, saved, onClose, onSave, onMap }: {
  stories: Array<{ place: Place; photo: PlacePhoto }>; start: number; saved: Set<string>;
  onClose: () => void; onSave: (place: Place) => void; onMap: (place: Place) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(start);
  const [paused, setPaused] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const current = stories[index];

  const next = () => { if (index + 1 < stories.length) setIndex(index + 1); else onClose(); };
  const previous = () => { if (index > 0) setIndex(index - 1); else progress.setValue(0); };

  useEffect(() => {
    if (paused) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: STORY_MS, easing: Easing.linear, useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) next(); });
    return () => animation.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused]);

  if (!current) return null;
  const { place, photo } = current;
  const from = Math.max(0, Math.min(index - 5, stories.length - 12));
  const bars = stories.slice(from, from + 12);

  return <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <StatusBar style="light" />
    <View style={[styles.storyScreen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 14 }]}>
      <View style={styles.storyBars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {bars.map((_, barIndex) => {
          const absolute = from + barIndex;
          return <View key={absolute} style={styles.storyBar}>
            {absolute < index ? <View style={styles.storyBarFill} />
              : absolute === index ? <Animated.View style={[styles.storyBarFill, { transformOrigin: 'left', transform: [{ scaleX: progress }] }]} /> : null}
          </View>;
        })}
      </View>
      <View style={styles.storyTop}>
        <TravelMaterial radius={25} dark floating />
        <Text style={styles.storyDist} numberOfLines={1}>{place.district || place.region}</Text>
        <ActionIcon icon="close" label="Kapat" inverse onPress={onClose} />
      </View>

      <View style={styles.storyMedia}>
        <Image source={photo.source} style={styles.image} resizeMode="contain" accessible={false} />
        <View style={styles.storyTouch}>
          <Pressable accessibilityRole="button" accessibilityLabel="Önceki" style={{ width: width * 0.35 }}
            onPress={previous} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
          <Pressable accessibilityRole="button" accessibilityLabel="Sonraki" style={styles.flex}
            onPress={next} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
        </View>
      </View>

      <TravelPanel dark style={styles.storyBody}>
        <Text style={styles.storyCategory}>{place.typeLabel ?? place.category}</Text>
        <Text accessibilityRole="header" style={styles.storyTitle} numberOfLines={3}>{place.name}</Text>
        {place.description ? <Text style={styles.storyText} numberOfLines={3}>{place.description}</Text> : null}
        <View style={styles.storyActions}>
          <Pressable accessibilityRole="button" onPress={() => onMap(place)} style={({ pressed }) => [styles.storyLink, pressed && styles.pressed]}>
            <Ionicons name="map-outline" size={18} color={travel.ink} />
            <Text style={styles.storyLinkText}>Haritada gör</Text>
          </Pressable>
          <ActionIcon icon={saved.has(place.id) ? 'bookmark' : 'bookmark-outline'}
            label={saved.has(place.id) ? 'Kayıttan çıkar' : 'Kaydet'} inverse selected={saved.has(place.id)} onPress={() => onSave(place)} />
        </View>
        <PhotoCredit photo={photo} onDark />
      </TravelPanel>
    </View>
  </Modal>;
}

const gutter = 20;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: travel.mint },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.68 },
  toolbar: { paddingHorizontal: gutter, paddingTop: 4, paddingBottom: 3 },
  toolbarContent: { width: '100%', maxWidth: 680, alignSelf: 'center', flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', gap: 12, minHeight: 70, borderRadius: 30, paddingHorizontal: 14, paddingVertical: 8 },
  title: { flexShrink: 1, color: travel.ink, fontSize: 36, lineHeight: 44, fontWeight: '800', letterSpacing: -1.9 },
  compose: { minHeight: 44, borderRadius: 23, paddingHorizontal: 14 },
  list: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  header: { paddingHorizontal: gutter, paddingTop: 12, gap: 10, paddingBottom: 2 },
  bleed: { marginHorizontal: -gutter, flexGrow: 0 },
  storySection: { padding: 13, borderRadius: 26, gap: 10, overflow: 'hidden' },
  sectionHeading: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.35 },
  storyRail: { paddingHorizontal: gutter, paddingBottom: 2, gap: 10 },
  storyItem: { width: 76, minHeight: 44, gap: 5 },
  storyThumb: { width: 76, height: 73, borderRadius: 17, backgroundColor: travel.subtle },
  storyLabel: { color: travel.muted, fontSize: 12, lineHeight: 15, fontWeight: '600' },
  filterPanel: { borderRadius: 24, overflow: 'hidden' },
  filters: { flexGrow: 1, paddingHorizontal: 4, paddingVertical: 4, gap: 3 },
  filter: { flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 22 },
  filterSelected: { backgroundColor: '#FFFFFFCF' },
  filterLabel: { color: travel.muted, fontSize: 13, fontWeight: '600' },
  filterLabelSelected: { color: travel.ink, fontWeight: '800' },
  post: { marginHorizontal: gutter, marginTop: 12, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 3, borderRadius: 27 },
  postAuthor: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 47, paddingBottom: 10 },
  avatar: { width: 35, height: 35, borderRadius: 18, backgroundColor: '#E3DDED', borderWidth: 1, borderColor: travel.line, alignItems: 'center', justifyContent: 'center' },
  initials: { color: travel.ink, fontSize: 11, fontWeight: '800' },
  author: { fontSize: 14, fontWeight: '800', color: travel.ink },
  meta: { fontSize: 12, lineHeight: 17, color: travel.muted },
  postPhoto: { overflow: 'hidden', borderRadius: 19, backgroundColor: travel.subtle },
  image: { width: '100%', height: '100%' },
  burst: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  postCopy: { paddingTop: 12, gap: 5 },
  postTitle: { color: travel.ink, fontSize: 23, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  postText: { color: travel.ink, fontSize: 14.5, lineHeight: 21 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { color: travel.muted, fontSize: 12, fontWeight: '600' },
  actions: { minHeight: 49, flexDirection: 'row', alignItems: 'center', marginTop: 4, marginHorizontal: -2 },
  action: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  actionSelected: { backgroundColor: '#E3DDED' },
  routeLink: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6 },
  routeLinkText: { color: travel.ink, fontSize: 13, fontWeight: '700' },
  block: { paddingHorizontal: gutter, paddingTop: 18, paddingBottom: 4, gap: 10 },
  routeRail: { paddingHorizontal: gutter, gap: 12 },
  routeCard: { marginHorizontal: gutter, marginTop: 12, minHeight: 107, gap: 7, padding: 14,
    borderRadius: 22, overflow: 'hidden' },
  routeCompact: { width: 252, marginTop: 0, marginHorizontal: 0 },
  routeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  routePlaces: { color: travel.muted, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  routeTitle: { color: travel.ink, fontSize: 16, lineHeight: 22, fontWeight: '800' },
  spots: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 15 },
  spot: { width: '48.5%', gap: 5 },
  spotPress: { minHeight: 44, gap: 4 },
  spotImage: { width: '100%', aspectRatio: 1.28, overflow: 'hidden', borderRadius: 16, backgroundColor: travel.subtle },
  spotTitle: { color: travel.ink, marginTop: 3, fontSize: 15, lineHeight: 19, fontWeight: '800' },
  prompt: { marginHorizontal: gutter, marginVertical: 16, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 8,
    justifyContent: 'space-between', padding: 11, borderRadius: 22 },
  promptTitle: { flexShrink: 1, color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  empty: { marginHorizontal: gutter, marginTop: 14, paddingHorizontal: gutter, paddingVertical: 32, alignItems: 'center', borderRadius: 27, gap: 9 },
  emptyText: { color: travel.muted, fontSize: 13.5, textAlign: 'center', lineHeight: 19, marginBottom: 3 },
  storyScreen: { flex: 1, backgroundColor: travel.ink },
  storyBars: { flexDirection: 'row', gap: 3, marginHorizontal: 13 },
  storyBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#747474', overflow: 'hidden' },
  storyBarFill: { width: '100%', height: 3, backgroundColor: travel.inverse },
  storyTop: { flexDirection: 'row', marginHorizontal: 12, marginTop: 9, paddingHorizontal: 8, borderRadius: 25, minHeight: 48, alignItems: 'center', gap: 8 },
  storyDist: { flex: 1, marginLeft: 7, color: travel.inverse, fontSize: 14, fontWeight: '700' },
  storyMedia: { flex: 1, minHeight: 0, overflow: 'hidden', marginVertical: 10, marginHorizontal: 12, borderRadius: 27, backgroundColor: '#15101E' },
  storyTouch: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  storyBody: { marginHorizontal: 12, padding: 14, borderRadius: 27, gap: 6 },
  storyCategory: { fontSize: 12, color: '#CBCBCB', fontWeight: '600' },
  storyTitle: { fontSize: 28, lineHeight: 33, color: travel.inverse, fontWeight: '800', letterSpacing: -0.65 },
  storyText: { color: '#E0E0E0', fontSize: 14, lineHeight: 20 },
  storyActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  storyLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6, borderRadius: 22, backgroundColor: travel.inverse },
  storyLinkText: { color: travel.ink, fontSize: 13, fontWeight: '800' },
});
