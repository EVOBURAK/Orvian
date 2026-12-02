import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { ActionSheetIOS, Alert, Animated, Easing, FlatList, Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { Glass } from '../components/Glass';
import { EmptyGlass, GlassButton, GlassCapsule, GlassChips, GlassIconButton, LargeTitle, PhotoCard, SectionTitle, glass } from '../components/glass/GlassKit';
import { Rise, SpringPressable } from '../components/motion';
import { ScrollChrome } from '../components/ScreenKit';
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
import { colors } from '../theme';

/*
 * AKIŞ — sıfırdan, Apple Liquid Glass diliyle (2 Aralık 2026). Görünüm GlassKit üzerine baştan yazıldı; gönderiler,
 * hikâyeler, rotalar, saklı köşeler, not ekleme, beğen/kaydet/rota/harita/paylaş/sil aynen çalışır.
 *  - Büyük başlık + tarih/paylaşım sayısı + belirgin cam "+"; hikâyeler Apple Fotoğraflar "anılar" gibi dikey kartlar.
 *  - Gönderi: kenardan kenara 4:5 fotoğraf; üstte cam yazar kapsülü ve cam "…", altta cam şeritte yer ve başlık; altında
 *    cam eylem düğmeleri (beğen · harita · rota · paylaş · kaydet), metin ve etiketler. Çift dokunuş beğenir.
 *  - Rotalar: degrade kart + noktalı güzergâh + cam şerit; saklı köşeler: fotoğraf kartı mozaiği.
 *  - Hikâye izleyicisi: cam yer kapsülü, cam açıklama şeridi, belirgin cam "Haritada gör".
 * PERFORMANS: FlatList + memo gönderi + sabit geri çağrılar (önceki ölçümlü düzen korunur).
 */

type Tab = 'forYou' | 'routes' | 'mine' | 'saved';
const tabs: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'forYou', label: 'Senin için', icon: 'sparkles-outline' },
  { id: 'routes', label: 'Rotalar', icon: 'navigate-outline' },
  { id: 'mine', label: 'Notlarım', icon: 'create-outline' },
  { id: 'saved', label: 'Kaydedilenler', icon: 'bookmark-outline' },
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
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<Item>>(null);
  useScrollToTop(list);
  const {
    region, userPlaces, catalogPlaces, userPosts, savedPlaceIds, savedPostIds, toggleSaved, toggleSavedPost,
    plannedPlaceIds, togglePlanned, addDiscovery, removeFeedPost, profileName, profilePhotoUri, profileAccent,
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

  // iOS 26 üst kenarı: kaydırınca "Akış" yüzen cam kapsülde belirir (yanında belirgin cam "+").
  const track = useRef<(y: number) => void>(undefined);
  const chromeAction = useMemo(() => <GlassIconButton icon="add" label="Yeni not" prominent onPress={compose} />, [compose]);
  const onScroll = useCallback((event: { nativeEvent: { contentOffset: { y: number } } }) => track.current?.(event.nativeEvent.contentOffset.y), []);

  const header = useMemo(() => <FeedHeader stories={stories} tab={tab} profileName={profileName} profilePhotoUri={profilePhotoUri} profileAccent={profileAccent}
    postCount={entries.length} onCompose={compose} onStory={setStory} onTab={selectTab} />, [stories, tab, profileName, profilePhotoUri, profileAccent, entries.length, compose, selectTab]);

  const renderItem = useCallback(({ item }: { item: Item }) => <Rise>{renderRow(item)}</Rise>, // eslint-disable-line react-hooks/exhaustive-deps
    [byId, profileName, profilePhotoUri, profileAccent, liked, saved, savedPosts, planned, like, save, plan, openPlace, openRoute, confirmRemove, spots, compose, width]);
  function renderRow(item: Item) {
    switch (item.kind) {
      case 'post': {
        const { post, mine } = item.entry;
        const place = post.placeId ? byId.get(post.placeId) : undefined;
        return <PostItem post={post} place={place} mine={mine}
          author={mine ? profileName : post.author} avatarUri={mine ? profilePhotoUri : undefined} accent={mine ? profileAccent : post.color}
          liked={liked.has(post.id)} saved={post.placeId ? saved.has(post.placeId) : savedPosts.has(post.id)}
          planned={Boolean(post.placeId && planned.has(post.placeId))}
          onLike={like} onSave={save} onPlan={plan} onMap={openPlace} onRoute={openRoute} onDelete={confirmRemove} />;
      }
      case 'routes': return <RoutesStrip onOpen={openRoute} />;
      case 'route': return <RouteCard route={item.route} width={width - glass.gutter * 2} onOpen={() => openRoute(item.route.id)} />;
      case 'spots': return <SpotsGrid spots={spots} width={width - glass.gutter * 2} saved={saved} onOpen={openPlace} />;
      case 'prompt': return <PromptCard onCompose={compose} />;
      case 'empty': return item.tab === 'mine'
        ? <EmptyGlass icon="images-outline" title="Henüz notun yok" body="Gittiğin bir yerin fotoğrafını ya da kısa bir notunu ekle."
          action={<GlassButton title="İlk notunu ekle" icon="add" onPress={compose} style={styles.stretch} />} />
        : <EmptyGlass icon="bookmark-outline" title="Kaydettiğin bir şey yok" body="Gönderilerdeki yer işaretine dokunarak kaydet; burada toplanır." />;
    }
  }

  return <View style={styles.screen}>
    <FlatList ref={list} data={items} keyExtractor={keyOf} ListHeaderComponent={header}
      onScroll={onScroll} scrollEventThrottle={16}
      contentContainerStyle={[styles.list, { paddingTop: top, paddingBottom: Math.max(bottom, 8) + 100 }]}
      showsVerticalScrollIndicator={false} initialNumToRender={4} maxToRenderPerBatch={4} windowSize={7}
      renderItem={renderItem} />
    <ScrollChrome trackRef={track} title="Akış" threshold={70} action={chromeAction} />

    <AddDiscoveryModal visible={composing} region={region} onClose={() => setComposing(false)} onSubmit={(entry) => {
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

/* ───────────── Başlık: büyük başlık, hikâye kartları, sekmeler ───────────── */

const FeedHeader = memo(function FeedHeader({ stories, tab, profileName, profilePhotoUri, profileAccent, postCount, onCompose, onStory, onTab }: {
  stories: Array<{ place: Place; photo: PlacePhoto }>; tab: Tab; profileName: string; profilePhotoUri?: string; profileAccent: string; postCount: number;
  onCompose: () => void; onStory: (index: number) => void; onTab: (tab: Tab) => void;
}) {
  const today = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
  return <View style={styles.header}>
    <LargeTitle eyebrow={today + ' · ' + postCount + ' paylaşım'} title="Akış" trailing={<GlassIconButton icon="add" label="Yeni not" prominent onPress={onCompose} />} />

    {/* Hikâyeler: Apple Fotoğraflar "anılar" gibi dikey kartlar; ilki "Senin" (not ekle). */}
    {stories.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.stories}>
      <SpringPressable accessibilityRole="button" accessibilityLabel="Hikâye ekle" scaleTo={0.95} onPress={() => { haptics.selection(); onCompose(); }} style={styles.storyCard}>
        <View style={[StyleSheet.absoluteFill, styles.mine, { backgroundColor: profileAccent }]}>
          {profilePhotoUri ? <Image source={{ uri: profilePhotoUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Text style={styles.mineInitials}>{profileInitials(profileName)}</Text>}
        </View>
        <Glass clear dark pointerEvents="none" style={styles.storyPlus}><View style={styles.center}><Ionicons name="add" size={18} color={colors.onDark} /></View></Glass>
        <Text style={styles.storyName} numberOfLines={1}>Senin</Text>
      </SpringPressable>
      {stories.map(({ place, photo }, index) => <SpringPressable key={place.id} accessibilityRole="button" accessibilityLabel={place.name + ' hikâyesi'} scaleTo={0.95}
        onPress={() => { haptics.selection(); onStory(index); }} style={styles.storyCard}>
        <Image source={photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <LinearGradient pointerEvents="none" colors={['#00000000', '#00000099']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
        <Text style={styles.storyName} numberOfLines={2}>{shortName(place.name)}</Text>
      </SpringPressable>)}
    </ScrollView> : null}

    <GlassChips items={tabs} value={tab} onChange={onTab} />
  </View>;
});

/* ───────────── Gönderi ───────────── */

const PostItem = memo(function PostItem({ post, place, mine, author, avatarUri, accent, liked, saved, planned, onLike, onSave, onPlan, onMap, onRoute, onDelete }: {
  post: FeedPost; place?: Place; mine: boolean; author: string; avatarUri?: string; accent: string; liked: boolean; saved: boolean; planned: boolean;
  onLike: (post: FeedPost) => void; onSave: (post: FeedPost) => void; onPlan: (placeId: string) => void; onMap: (place: Place) => void;
  onRoute: (routeId: string) => void; onDelete: (post: FeedPost) => void;
}) {
  const point = place && getPlaceCoordinates(place);
  const placeId = post.placeId;
  const routeId = post.routeId;
  return <PostCard post={post} place={place} mine={mine} author={author} avatarUri={avatarUri} accent={accent} liked={liked} saved={saved} planned={planned}
    onLike={() => onLike(post)} onSave={() => onSave(post)}
    onPlan={point && placeId ? () => onPlan(placeId) : undefined}
    onMap={point && place ? () => onMap(place) : undefined}
    onRoute={routeId ? () => onRoute(routeId) : undefined}
    onDelete={mine ? () => onDelete(post) : undefined} />;
});

/**
 * Gönderi kartı: kenardan kenara fotoğraf (28 pt köşe); üstte cam yazar kapsülü + cam "…", altta cam şeritte başlık ve
 * yer; kartın altında cam eylem sırası (beğen · harita · rota · paylaş · kaydet) ve metin. Çift dokunuş: beğen.
 * Fotoğrafsız not: büyük alıntı kartı.
 */
function PostCard({ post, place, mine, author, avatarUri, accent, liked, saved, planned, onLike, onSave, onPlan, onMap, onRoute, onDelete }: {
  post: FeedPost; place?: Place; mine: boolean; author: string; avatarUri?: string; accent: string;
  liked: boolean; saved: boolean; planned: boolean;
  onLike: () => void; onSave: () => void; onPlan?: () => void; onMap?: () => void; onRoute?: () => void; onDelete?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const credit: PlacePhoto | undefined = !post.photoUri && post.placeId ? placePhotos[post.placeId] : undefined;
  const source: ImageSourcePropType | undefined = failed ? undefined : post.photoUri ? { uri: post.photoUri } : credit?.source;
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
    if (!onDelete) { void share(); return; }
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: ['Paylaş', 'Notu sil', 'Vazgeç'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
        (index) => { if (index === 0) void share(); if (index === 1) onDelete(); });
    } else {
      Alert.alert(title, undefined, [{ text: 'Paylaş', onPress: () => { void share(); } }, { text: 'Notu sil', style: 'destructive', onPress: onDelete }, { text: 'Vazgeç', style: 'cancel' }]);
    }
  }

  const authorChip = <View style={styles.authorRow}>
    {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatar} />
      : <View style={[styles.avatar, { backgroundColor: mine ? accent : colors.greenDark }]}><Text style={styles.avatarText}>{post.initials || profileInitials(author)}</Text></View>}
    <View style={styles.flexShrink}>
      <Text style={[styles.author, source ? styles.onDark : null]} numberOfLines={1}>{author}</Text>
      <Text style={[styles.when, source ? styles.onDarkMuted : null]} numberOfLines={1}>{when}</Text>
    </View>
  </View>;

  return <View style={styles.post}>
    {source ? <Pressable accessible={false} onPress={tapPhoto} style={styles.photoCard}>
      <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} accessibilityLabel={title} />
      <LinearGradient pointerEvents="none" colors={['#00000040', '#00000000', '#00000000', '#00000040']} locations={[0, 0.25, 0.65, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.photoTop}>
        <Glass clear dark pointerEvents="none" style={styles.authorGlass}>{authorChip}</Glass>
        <GlassIconButton icon="ellipsis-horizontal" label="Daha fazla" size={36} color={colors.onDark} onPress={more} />
      </View>
      <Animated.View pointerEvents="none" style={[styles.burst, { opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
        <Ionicons name="heart" size={100} color="#FFFFFF" />
      </Animated.View>
      <Glass clear dark pointerEvents="none" style={styles.photoCaption}>
        {location ? <Text style={styles.captionMeta} numberOfLines={1}>{location.toLocaleUpperCase('tr-TR')}</Text> : null}
        <Text style={styles.captionTitle} numberOfLines={2}>{title}</Text>
      </Glass>
    </Pressable> : <View style={[styles.quote, { backgroundColor: post.color || colors.paleAmber }]}>
      <View style={styles.quoteTop}>
        <Glass style={styles.authorGlass}>{authorChip}</Glass>
        <GlassIconButton icon="ellipsis-horizontal" label="Daha fazla" size={36} onPress={more} />
      </View>
      <Ionicons name="chatbox-ellipses" size={26} color={colors.greenDark} />
      <Text style={styles.quoteTitle}>{title}</Text>
      {location ? <Text style={styles.quoteMeta}>{location}</Text> : null}
    </View>}

    <View style={styles.actions}>
      <ActionGlass icon={liked ? 'heart' : 'heart-outline'} color={liked ? '#E0245E' : colors.ink} label={liked ? 'Beğenmekten vazgeç' : 'Beğen'} onPress={onLike} />
      {onMap ? <ActionGlass icon="map-outline" label="Haritada gör" onPress={onMap} /> : null}
      {onPlan ? <ActionGlass icon={planned ? 'git-commit' : 'git-branch-outline'} color={planned ? colors.green : colors.ink} label={planned ? 'Rotadan çıkar' : 'Rotaya ekle'} onPress={onPlan} /> : null}
      <ActionGlass icon="paper-plane-outline" label="Paylaş" onPress={() => { void share(); }} />
      <View style={styles.flex} />
      <ActionGlass icon={saved ? 'bookmark' : 'bookmark-outline'} color={saved ? colors.green : colors.ink} label={saved ? 'Kayıttan çıkar' : 'Kaydet'} onPress={onSave} />
    </View>
    {post.text ? <Text style={styles.postText}>{post.text}</Text> : null}
    {post.tags.length ? <View style={styles.tags}>{post.tags.map((tag) => <Text key={tag} style={styles.tag}>#{tag.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}</Text>)}</View> : null}
    {onRoute ? <GlassCapsule icon="navigate" text="Bu rotayı haritada aç" prominent onPress={onRoute} style={styles.routeLink} /> : null}
    {credit && source ? <PhotoCredit photo={credit} /> : null}
  </View>;
}

function ActionGlass({ icon, label, onPress, color = colors.ink }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return <Glass interactive style={styles.action}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={styles.center}>
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  </Glass>;
}

/* ───────────── Rotalar ───────────── */

function RoutesStrip({ onOpen }: { onOpen: (id: string) => void }) {
  return <View style={styles.block}>
    <SectionTitle title="Haftanın rotaları" subtitle="Hazır güzergâhlar, tek dokunuşla haritada" />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={272} decelerationRate="fast" style={styles.bleed} contentContainerStyle={styles.routeRow}>
      {routeExamples.map((route) => <RouteCard key={route.id} route={route} width={260} onOpen={() => onOpen(route.id)} />)}
    </ScrollView>
  </View>;
}

/** Rota kartı: rota renginde degrade, noktalı güzergâh; altta cam şeritte ad ve km · süre · durak. */
function RouteCard({ route, width, onOpen }: { route: RouteExample; width: number; onOpen: () => void }) {
  const variant = route.tollFree;
  return <SpringPressable accessibilityRole="button" accessibilityLabel={route.title + ', ' + variant.distance + ', ' + variant.duration} scaleTo={0.97}
    onPress={() => { haptics.light(); onOpen(); }} style={[styles.routeCard, { width }]}>
    <LinearGradient colors={[route.color, shade(route.color)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    <View style={styles.routeTop}>
      <Glass clear dark pointerEvents="none" style={styles.routeLabel}><Text style={styles.routeLabelText}>{route.featuredLabel}</Text></Glass>
    </View>
    <View style={styles.routeLine}>
      {variant.via.slice(0, 6).map((stop, index, list) => <View key={stop + index} style={styles.routeStopWrap}>
        <View style={[styles.routeDot, (index === 0 || index === list.length - 1) && styles.routeDotEnd]} />
        {index < list.length - 1 ? <View style={styles.routeDash} /> : null}
      </View>)}
    </View>
    <Glass clear dark pointerEvents="none" style={styles.routeCaption}>
      <Text style={styles.captionMeta} numberOfLines={1}>{(route.origin + ' → ' + route.destination).toLocaleUpperCase('tr-TR')}</Text>
      <Text style={styles.routeTitle} numberOfLines={2}>{route.title}</Text>
      <Text style={styles.routeStats}>{variant.distance} · {variant.duration} · {variant.via.length} durak</Text>
    </Glass>
  </SpringPressable>;
}

/* ───────────── Saklı köşeler ───────────── */

function SpotsGrid({ spots, width, saved, onOpen }: { spots: Array<{ place: Place; photo: PlacePhoto }>; width: number; saved: Set<string>; onOpen: (place: Place) => void }) {
  const [first, ...rest] = spots;
  if (!first) return null;
  const half = Math.floor((width - 10) / 2);
  return <View style={styles.block}>
    <SectionTitle title="Saklı köşeler" subtitle="Kalabalıktan uzak, fotoğrafı bol yerler" />
    <View style={styles.spots}>
      <PhotoCard place={first.place} width={half} height={half * 2 + 10} saved={saved.has(first.place.id)} onOpen={onOpen} />
      <View style={styles.spotColumn}>{rest.slice(0, 2).map((spot) => <PhotoCard key={spot.place.id} place={spot.place} width={half} height={half}
        saved={saved.has(spot.place.id)} onOpen={onOpen} />)}</View>
    </View>
    <Text style={styles.credit}>Fotoğraflar: Wikimedia Commons katkıcıları</Text>
  </View>;
}

/* ───────────── Not ekleme ───────────── */

function PromptCard({ onCompose }: { onCompose: () => void }) {
  return <Glass style={styles.prompt}>
    <View style={styles.promptIcon}><Ionicons name="camera" size={24} color={colors.onDark} /></View>
    <Text style={styles.promptTitle}>Senin keşfin ne?</Text>
    <Text style={styles.promptText}>Bir fotoğraf, kısa bir not ya da gittiğin bir yer. Akışında ve pasaportunda saklanır.</Text>
    <GlassButton title="Not ekle" icon="add" onPress={onCompose} style={styles.stretch} />
  </Glass>;
}

/* ───────────── Hikâye izleyicisi ───────────── */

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
    <View style={styles.storyScreen}>
      <Image source={photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <LinearGradient pointerEvents="none" colors={['#000000A6', '#00000000', '#00000000', '#000000B3']} locations={[0, 0.22, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.storyTouch}>
        <Pressable accessibilityRole="button" accessibilityLabel="Önceki" style={{ width: width * 0.35 }}
          onPress={previous} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
        <Pressable accessibilityRole="button" accessibilityLabel="Sonraki" style={styles.flex}
          onPress={next} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
      </View>

      <View pointerEvents="box-none" style={[styles.storyTop, { paddingTop: insets.top + 8 }]}>
        <View style={styles.storyBars}>{bars.map((_, barIndex) => {
          const absolute = from + barIndex;
          return <View key={absolute} style={styles.storyBar}>
            {absolute < index ? <View style={[styles.storyBarFill, { width: '100%' }]} />
              : absolute === index ? <Animated.View style={[styles.storyBarFill, { width: '100%', transformOrigin: 'left', transform: [{ scaleX: progress }] }]} /> : null}
          </View>;
        })}</View>
        <View style={styles.storyHeader}>
          <Glass clear dark pointerEvents="none" style={styles.storyPlaceGlass}><Text style={styles.storyPlace} numberOfLines={1}>{place.district || place.region}</Text></Glass>
          <GlassIconButton icon="close" label="Kapat" size={40} color={colors.onDark} onPress={onClose} />
        </View>
      </View>

      <View pointerEvents="box-none" style={[styles.storyBottom, { paddingBottom: insets.bottom + 16 }]}>
        <Glass clear dark pointerEvents="none" style={styles.storyCaption}>
          <Text style={styles.captionMeta}>{(place.typeLabel ?? place.category).toLocaleUpperCase('tr-TR')}</Text>
          <Text style={styles.storyTitle}>{place.name}</Text>
          {place.description ? <Text style={styles.storyText} numberOfLines={3}>{place.description}</Text> : null}
        </Glass>
        <View style={styles.storyActions}>
          <GlassButton title="Haritada gör" icon="map" onPress={() => onMap(place)} style={styles.flex} />
          <GlassIconButton icon={saved.has(place.id) ? 'bookmark' : 'bookmark-outline'} label={saved.has(place.id) ? 'Kayıttan çıkar' : 'Kaydet'} size={52}
            color={colors.onDark} onPress={() => onSave(place)} />
        </View>
        <PhotoCredit photo={photo} onDark />
      </View>
    </View>
  </Modal>;
}

/* ───────────── Yardımcılar ───────────── */

function shortName(name: string) {
  const words = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return words.length > 2 ? words.slice(0, 2).join(' ') : words.join(' ');
}

function shade(hex: string) {
  const match = /^#([0-9a-f]{6})/i.exec(hex);
  if (!match) return colors.greenDark;
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) * 0.55).toString(16).padStart(2, '0');
  return '#' + channel(16) + channel(8) + channel(0);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: glass.gutter },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stretch: { alignSelf: 'stretch', marginTop: 6 },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: colors.onDarkMuted },
  bleed: { marginHorizontal: -glass.gutter, flexGrow: 0 },
  header: { gap: 16, marginBottom: 18 },
  stories: { gap: 10, paddingHorizontal: glass.gutter },
  storyCard: { width: 92, height: 132, borderRadius: 20, overflow: 'hidden', justifyContent: 'flex-end', padding: 9, backgroundColor: colors.paperDeep },
  mine: { alignItems: 'center', justifyContent: 'center' },
  mineInitials: { fontSize: 28, fontWeight: '800', color: colors.onDark },
  storyPlus: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15 },
  storyName: { fontSize: 13, lineHeight: 16, fontWeight: '700', color: colors.onDark },

  post: { marginBottom: 28, gap: 10 },
  photoCard: { aspectRatio: 4 / 5, borderRadius: glass.card, overflow: 'hidden', justifyContent: 'space-between', backgroundColor: colors.paperDeep },
  photoTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, gap: 8 },
  authorGlass: { flexShrink: 1, borderRadius: 22, paddingVertical: 5, paddingLeft: 5, paddingRight: 14 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 12, fontWeight: '800', color: colors.onDark },
  author: { fontSize: 14, fontWeight: '700', color: colors.ink },
  when: { fontSize: 12, fontWeight: '500', color: colors.muted },
  burst: { position: 'absolute', alignSelf: 'center', top: '38%' },
  photoCaption: { margin: 10, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12, gap: 2 },
  captionMeta: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: '#FFFFFFD9' },
  captionTitle: { fontSize: 22, lineHeight: 26, fontWeight: '800', letterSpacing: -0.5, color: colors.onDark },
  quote: { borderRadius: glass.card, padding: 16, gap: 10, minHeight: 200 },
  quoteTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  quoteTitle: { fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5, color: colors.ink },
  quoteMeta: { fontSize: 14, fontWeight: '600', color: colors.muted },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: { width: 44, height: 44, borderRadius: 22 },
  postText: { fontSize: 16, lineHeight: 23, color: colors.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { fontSize: 15, fontWeight: '600', color: colors.green },
  routeLink: { alignSelf: 'flex-start' },

  block: { marginBottom: 28 },
  routeRow: { gap: 12, paddingHorizontal: glass.gutter },
  routeCard: { height: 250, borderRadius: glass.tile, overflow: 'hidden', justifyContent: 'space-between' },
  routeTop: { flexDirection: 'row', padding: 10 },
  routeLabel: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  routeLabelText: { fontSize: 12, fontWeight: '700', color: colors.onDark },
  routeLine: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
  routeStopWrap: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  routeDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FFFFFFB3' },
  routeDotEnd: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.onDark },
  routeDash: { flex: 1, height: 2, marginHorizontal: 4, backgroundColor: '#FFFFFF73' },
  routeCaption: { margin: 8, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  routeTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.onDark, letterSpacing: -0.3 },
  routeStats: { fontSize: 13, fontWeight: '600', color: '#FFFFFFE6' },
  spots: { flexDirection: 'row', gap: 10 },
  spotColumn: { gap: 10 },
  credit: { fontSize: 12, color: colors.muted, marginTop: 8 },

  prompt: { borderRadius: glass.card, padding: 20, gap: 8, alignItems: 'center', marginBottom: 12 },
  promptIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green },
  promptTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5, color: colors.ink },
  promptText: { fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center' },

  storyScreen: { flex: 1, backgroundColor: '#000' },
  storyTouch: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
  storyTop: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 12, gap: 10 },
  storyBars: { flexDirection: 'row', gap: 4 },
  storyBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#FFFFFF4D', overflow: 'hidden' },
  storyBarFill: { height: 3, backgroundColor: colors.onDark },
  storyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  storyPlaceGlass: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, maxWidth: '70%' },
  storyPlace: { fontSize: 14, fontWeight: '700', color: colors.onDark },
  storyBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, gap: 10 },
  storyCaption: { borderRadius: 22, padding: 16, gap: 4 },
  storyTitle: { fontSize: 28, lineHeight: 32, fontWeight: '800', color: colors.onDark, letterSpacing: -0.7 },
  storyText: { fontSize: 15, lineHeight: 21, color: '#FFFFFFE6' },
  storyActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
