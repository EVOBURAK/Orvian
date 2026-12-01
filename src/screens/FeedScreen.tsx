import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import {
  ActionSheetIOS, Alert, Animated, Easing, FlatList, Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text,
  useWindowDimensions, View,
} from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { AmbientBackdrop } from '../components/Ambient';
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
import { brand, colors, serifBoldFont, spacing } from '../theme';

/**
 * Akış: seyahat dergisi gibi karışık bir keşif akışı.
 *  - Üstte hikâye halkaları (yerel fotoğraflı yerler) → tam ekran, kendiliğinden ilerleyen hikâye izleyicisi.
 *  - "Senin için": fotoğraflı gönderiler (çift dokunuşla beğen), fotoğrafsız notlar için alıntı kartları,
 *    araya "Haftanın rotaları" şeridi ve "Saklı köşeler" mozaiği, sonda "Senin keşfin ne?" kartı.
 *  - Rotalar / Notlarım / Kaydedilenler sekmeleri.
 * Commons fotoğraflarında lisans gereği kaynak gösterilir (PhotoCredit).
 *
 * PERFORMANS (1 Aralık 2026, telefonda ölçülerek): eskiden her güncelleme 32–47 ms idi; kaydırma başlığı eşiği her
 * geçildiğinde ve her bağlam değişiminde listedeki bütün kartlar (satır içi renderItem) yeniden çiziliyordu. Şimdi
 * kaydırma başlığı ayrı bileşende (ScrollChrome), başlık bölümü ve renderItem memo, gönderi kartı memo + sabit
 * geri çağrılar: bir gönderi beğenilince yalnız o kart çizilir. Hikâye çubuğu yerel sürücüyle (JS'i meşgul etmez).
 */
type Tab = 'forYou' | 'routes' | 'mine' | 'saved';
const tabs: Array<{ value: Tab; label: string }> = [
  { value: 'forYou', label: 'Senin için' },
  { value: 'routes', label: 'Rotalar' },
  { value: 'mine', label: 'Notlarım' },
  { value: 'saved', label: 'Kaydedilenler' },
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

  // iOS 26 üst kenarı: kaydırınca içerik saatin altında solar, "Akış" yüzen cam kapsülde belirir (+ yeni not).
  const track = useRef<(y: number) => void>(undefined);
  const chromeAction = useMemo(() => <SpringPressable accessibilityRole="button" accessibilityLabel="Yeni not"
    onPress={compose} style={styles.composeButton}><Ionicons name="add" size={24} color="#FFFFFF" /></SpringPressable>, [compose]);
  const onScroll = useCallback((event: { nativeEvent: { contentOffset: { y: number } } }) => track.current?.(event.nativeEvent.contentOffset.y), []);

  const header = useMemo(() => <FeedHeader stories={stories} tab={tab} profileName={profileName} profilePhotoUri={profilePhotoUri} profileAccent={profileAccent}
    onCompose={compose} onStory={setStory} onTab={selectTab} />, [stories, tab, profileName, profilePhotoUri, profileAccent, compose, selectTab]);

  // Kartlar kaydırdıkça ilk görünüşlerinde hafifçe yaylanarak gelir (Rise: iOS'ta saydamlıksız, cam bozulmaz).
  const renderItem = useCallback(({ item }: { item: Item }) => <Rise>{renderRow(item)}</Rise>, // eslint-disable-line react-hooks/exhaustive-deps
    [byId, profileName, profilePhotoUri, profileAccent, liked, saved, savedPosts, planned, like, save, plan, openPlace, openRoute, confirmRemove, spots, compose]);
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
      case 'route': return <RouteCard route={item.route} wide onOpen={() => openRoute(item.route.id)} />;
      case 'spots': return <SpotsMosaic spots={spots} onOpen={openPlace} />;
      case 'prompt': return <PromptCard onCompose={compose} />;
      case 'empty': return <EmptyState tab={item.tab} onCompose={compose} />;
    }
  }

  return <SafeAreaView style={styles.screen} edges={['left', 'right']}>
    <AmbientBackdrop tone="aurora" />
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
  </SafeAreaView>;
}

const keyOf = (item: Item) => item.key;

/** Başlık: tarih, hikâye halkaları ve sekmeler. Liste kaydırılırken yeniden çizilmez. */
const FeedHeader = memo(function FeedHeader({ stories, tab, profileName, profilePhotoUri, profileAccent, onCompose, onStory, onTab }: {
  stories: Array<{ place: Place; photo: PlacePhoto }>; tab: Tab; profileName: string; profilePhotoUri?: string; profileAccent: string;
  onCompose: () => void; onStory: (index: number) => void; onTab: (tab: Tab) => void;
}) {
  const today = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
  const compose = onCompose;
  return <View>
    <View style={styles.masthead}>
      <View style={styles.flex}>
        <Text style={styles.kicker}>{today.toLocaleUpperCase('tr-TR')}</Text>
        <Text accessibilityRole="header" style={styles.title}>Akış</Text>
      </View>
      <SpringPressable accessibilityRole="button" accessibilityLabel="Yeni not" onPress={compose} style={styles.composeButton}>
        <Ionicons name="add" size={24} color="#FFFFFF" />
      </SpringPressable>
    </View>

    {stories.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stories}>
      <Pressable accessibilityRole="button" accessibilityLabel="Hikâye ekle" onPress={compose} style={styles.storyItem}>
        <View style={[styles.storyRing, styles.storyRingAdd]}>
          {profilePhotoUri ? <Image source={{ uri: profilePhotoUri }} style={styles.storyImage} />
            : <View style={[styles.storyImage, styles.storyInitials, { backgroundColor: profileAccent }]}>
              <Text style={styles.storyInitialsText}>{profileInitials(profileName)}</Text></View>}
          <View style={styles.storyPlus}><Ionicons name="add" size={14} color="#FFFFFF" /></View>
        </View>
        <Text style={styles.storyLabel} numberOfLines={1}>Senin</Text>
      </Pressable>
      {stories.map(({ place, photo }, index) => <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={place.name + ' hikâyesi'}
        onPress={() => { haptics.selection(); onStory(index); }} style={styles.storyItem}>
        <LinearGradient colors={[colors.coral, '#F4C577', colors.green]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.storyRing}>
          <View style={styles.storyGap}><Image source={photo.source} style={styles.storyImage} /></View>
        </LinearGradient>
        <Text style={styles.storyLabel} numberOfLines={1}>{shortName(place.name)}</Text>
      </Pressable>)}
    </ScrollView> : null}

    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={styles.tabs}>
      {tabs.map(({ value, label }) => {
        const active = value === tab;
        return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onTab(value)}
          style={[styles.tab, active && styles.tabActive]}>
          <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
});

/* ───────────────────────── Gönderi kartı ───────────────────────── */

/** Memo kabuk: sabit geri çağrılardan karta özel olanları kurar; yalnız kendi gönderisi değişince çizilir. */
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

  // Çift dokunuş: beğen + kalp patlaması.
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

  const head = <View style={styles.postHead}>
    {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatar} />
      : <View style={[styles.avatar, { backgroundColor: mine ? accent : brand.navy }]}><Text style={styles.avatarText}>{post.initials || profileInitials(author)}</Text></View>}
    <View style={styles.flex}>
      <Text style={styles.author} numberOfLines={1}>{author}</Text>
      <Text style={styles.meta} numberOfLines={1}>{[when, location].filter(Boolean).join(' · ')}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Daha fazla" hitSlop={10} onPress={more} style={styles.moreButton}>
      <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
    </Pressable>
  </View>;

  const actions = <View style={styles.actions}>
    <ActionIcon icon={liked ? 'heart' : 'heart-outline'} color={liked ? '#E0245E' : colors.ink} label={liked ? 'Beğenmekten vazgeç' : 'Beğen'} onPress={onLike} />
    {onMap ? <ActionIcon icon="map-outline" label="Haritada gör" onPress={onMap} /> : null}
    {onPlan ? <ActionIcon icon={planned ? 'git-commit' : 'git-branch-outline'} color={planned ? colors.green : colors.ink}
      label={planned ? 'Rotadan çıkar' : 'Rotaya ekle'} onPress={onPlan} /> : null}
    <ActionIcon icon="paper-plane-outline" label="Paylaş" onPress={() => { void share(); }} />
    <View style={styles.flex} />
    <ActionIcon icon={saved ? 'bookmark' : 'bookmark-outline'} color={saved ? colors.green : colors.ink} label={saved ? 'Kayıttan çıkar' : 'Kaydet'} onPress={onSave} />
  </View>;

  const footer = <View style={styles.postBody}>
    {source ? <Text style={styles.postTitle}>{title}</Text> : null}
    {post.text ? <Text style={styles.postText}>{post.text}</Text> : null}
    {post.tags.length ? <View style={styles.tags}>{post.tags.map((tag) => <Text key={tag} style={styles.tag}>#{tag.toLocaleLowerCase('tr-TR').replace(/\s+/g, '')}</Text>)}</View> : null}
    {onRoute ? <Pressable accessibilityRole="button" onPress={onRoute} style={styles.routeLink}>
      <Ionicons name="navigate-circle" size={20} color={colors.green} />
      <Text style={styles.routeLinkText}>Bu rotayı haritada aç</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.green} />
    </Pressable> : null}
  </View>;

  return <View style={styles.post}>
    {head}
    {source ? <Pressable accessible={false} onPress={tapPhoto}>
      <View style={styles.photoWrap}>
        <Image source={source} style={styles.photo} resizeMode="cover" onError={() => setFailed(true)} accessibilityLabel={title} />
        <LinearGradient pointerEvents="none" colors={['#00000000', '#00000059']} locations={[0.6, 1]} style={StyleSheet.absoluteFill} />
        <Animated.View pointerEvents="none" style={[styles.burst, { opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Ionicons name="heart" size={96} color="#FFFFFF" />
        </Animated.View>
        {credit ? <View style={styles.photoCredit}><PhotoCredit photo={credit} onDark /></View> : null}
      </View>
    </Pressable> : <View style={[styles.quote, { backgroundColor: post.color || colors.paleAmber }]}>
      <Ionicons name="chatbox-ellipses-outline" size={22} color={brand.navy} />
      <Text style={styles.quoteTitle}>{title}</Text>
    </View>}
    {actions}
    {footer}
  </View>;
}

function ActionIcon({ icon, label, onPress, color = colors.ink }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={styles.actionIcon}>
    <Ionicons name={icon} size={24} color={color} />
  </Pressable>;
}

/* ───────────────────────── Rotalar ───────────────────────── */

function RoutesStrip({ onOpen }: { onOpen: (id: string) => void }) {
  return <View style={styles.section}>
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>Haftanın rotaları</Text>
      <Text style={styles.sectionSub}>Hazır güzergâhlar, tek dokunuşla haritada</Text>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={262} decelerationRate="fast" contentContainerStyle={styles.routeRow}>
      {routeExamples.map((route) => <RouteCard key={route.id} route={route} onOpen={() => onOpen(route.id)} />)}
    </ScrollView>
  </View>;
}

function RouteCard({ route, wide, onOpen }: { route: RouteExample; wide?: boolean; onOpen: () => void }) {
  const variant = route.tollFree;
  const stops = variant.via.length;
  return <SpringPressable accessibilityRole="button" accessibilityLabel={route.title + ', ' + variant.distance} scaleTo={0.98} onPress={onOpen}
    style={[styles.routeCard, wide && styles.routeCardWide]}>
    <LinearGradient colors={[route.color, shade(route.color)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.routeArt}>
      <Text style={styles.routeLabel}>{route.featuredLabel}</Text>
      {/* Duraklar: noktalarla çizilmiş basit güzergâh */}
      <View style={styles.routeLine}>
        {variant.via.slice(0, 6).map((stop, index, list) => <View key={stop + index} style={styles.routeStopWrap}>
          <View style={[styles.routeDot, (index === 0 || index === list.length - 1) && styles.routeDotEnd]} />
          {index < list.length - 1 ? <View style={styles.routeDash} /> : null}
        </View>)}
      </View>
      <Text style={styles.routeEnds} numberOfLines={1}>{route.origin} → {route.destination}</Text>
    </LinearGradient>
    <View style={styles.routeInfo}>
      <Text style={styles.routeTitle} numberOfLines={2}>{route.title}</Text>
      <View style={styles.routeStats}>
        <Stat icon="speedometer-outline" text={variant.distance} />
        <Stat icon="time-outline" text={variant.duration} />
        <Stat icon="location-outline" text={stops + ' durak'} />
      </View>
      {wide ? <Text style={styles.routeDesc} numberOfLines={3}>{route.description}</Text> : null}
    </View>
  </SpringPressable>;
}

function Stat({ icon, text }: { icon: IconName; text: string }) {
  return <View style={styles.stat}><Ionicons name={icon} size={13} color={colors.muted} /><Text style={styles.statText}>{text}</Text></View>;
}

/* ───────────────────────── Saklı köşeler ───────────────────────── */

function SpotsMosaic({ spots, onOpen }: { spots: Array<{ place: Place; photo: PlacePhoto }>; onOpen: (place: Place) => void }) {
  const [first, ...rest] = spots;
  if (!first) return null;
  const tile = (spot: { place: Place; photo: PlacePhoto }, style: object) => <SpringPressable key={spot.place.id} accessibilityRole="button"
    accessibilityLabel={spot.place.name} scaleTo={0.97} onPress={() => onOpen(spot.place)} style={[styles.tile, style]}>
    <Image source={spot.photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" />
    <LinearGradient pointerEvents="none" colors={['#00000000', '#000000B3']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.tileText}>
      <Text style={styles.tileTitle} numberOfLines={2}>{spot.place.name}</Text>
      <Text style={styles.tileSub} numberOfLines={1}>{spot.place.district}</Text>
    </View>
  </SpringPressable>;
  return <View style={styles.section}>
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>Saklı köşeler</Text>
      <Text style={styles.sectionSub}>Kalabalıktan uzak, fotoğrafı bol yerler</Text>
    </View>
    <View style={styles.mosaic}>
      {tile(first, styles.tileTall)}
      <View style={styles.mosaicColumn}>{rest.slice(0, 2).map((spot) => tile(spot, styles.tileShort))}</View>
    </View>
    <Text style={styles.mosaicCredit}>Fotoğraflar: Wikimedia Commons katkıcıları</Text>
  </View>;
}

/* ───────────────────────── Not ekleme ve boş durumlar ───────────────────────── */

function PromptCard({ onCompose }: { onCompose: () => void }) {
  return <View style={styles.prompt}>
    <LinearGradient colors={[brand.navy, '#1D3F80']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    <Ionicons name="camera" size={26} color="#F4C577" />
    <Text style={styles.promptTitle}>Senin keşfin ne?</Text>
    <Text style={styles.promptText}>Bir fotoğraf, kısa bir not ya da gittiğin bir yer. Akışında ve pasaportunda saklanır.</Text>
    <SpringPressable accessibilityRole="button" onPress={onCompose} style={styles.promptButton}>
      <Ionicons name="add" size={18} color={brand.navy} />
      <Text style={styles.promptButtonText}>Not ekle</Text>
    </SpringPressable>
  </View>;
}

function EmptyState({ tab, onCompose }: { tab: Tab; onCompose: () => void }) {
  const mine = tab === 'mine';
  return <View style={styles.empty}>
    <View style={styles.emptyIcon}><Ionicons name={mine ? 'images-outline' : 'bookmark-outline'} size={30} color={colors.green} /></View>
    <Text style={styles.emptyTitle}>{mine ? 'Henüz notun yok' : 'Kaydettiğin bir şey yok'}</Text>
    <Text style={styles.emptyText}>{mine ? 'Gittiğin bir yerin fotoğrafını ya da kısa bir notunu ekle.' : 'Gönderilerdeki yer işaretine dokunarak kaydet; burada toplanır.'}</Text>
    {mine ? <SpringPressable accessibilityRole="button" onPress={onCompose} style={styles.emptyButton}>
      <Ionicons name="add" size={18} color="#FFFFFF" /><Text style={styles.emptyButtonText}>İlk notunu ekle</Text>
    </SpringPressable> : null}
  </View>;
}

/* ───────────────────────── Hikâye izleyicisi ───────────────────────── */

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
    // Yerel sürücü: çubuk 5 sn boyunca JS'i saniyede 60 kez meşgul etmesin (genişlik yerine soldan ölçek).
    const animation = Animated.timing(progress, { toValue: 1, duration: STORY_MS, easing: Easing.linear, useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) next(); });
    return () => animation.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused]);

  if (!current) return null;
  const { place, photo } = current;
  // Çok sayıda hikâyede çubuklar sıkışmasın: yalnızca çevredeki 12 hikâye gösterilir.
  const from = Math.max(0, Math.min(index - 5, stories.length - 12));
  const bars = stories.slice(from, from + 12);

  return <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.storyScreen}>
      <Image source={photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <LinearGradient pointerEvents="none" colors={['#000000A6', '#00000000', '#00000000', '#000000D9']} locations={[0, 0.22, 0.5, 1]} style={StyleSheet.absoluteFill} />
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
          <Text style={styles.storyPlace} numberOfLines={1}>{place.district || place.region}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={12} onPress={onClose}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      <View pointerEvents="box-none" style={[styles.storyBottom, { paddingBottom: insets.bottom + 16 }]}>
        <Text style={styles.storyType}>{(place.typeLabel ?? place.category).toLocaleUpperCase('tr-TR')}</Text>
        <Text style={styles.storyTitle}>{place.name}</Text>
        {place.description ? <Text style={styles.storyText} numberOfLines={3}>{place.description}</Text> : null}
        <View style={styles.storyActions}>
          <SpringPressable accessibilityRole="button" onPress={() => onMap(place)} style={styles.storyPrimary}>
            <Ionicons name="map" size={17} color={brand.navy} /><Text style={styles.storyPrimaryText}>Haritada gör</Text>
          </SpringPressable>
          <SpringPressable accessibilityRole="button" accessibilityLabel={saved.has(place.id) ? 'Kayıttan çıkar' : 'Kaydet'} onPress={() => onSave(place)} style={styles.storyRound}>
            <Ionicons name={saved.has(place.id) ? 'bookmark' : 'bookmark-outline'} size={20} color="#FFFFFF" />
          </SpringPressable>
        </View>
        <PhotoCredit photo={photo} onDark />
      </View>
    </View>
  </Modal>;
}

/* ───────────────────────── Yardımcılar ───────────────────────── */

function shortName(name: string) {
  const words = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return words.length > 2 ? words.slice(0, 2).join(' ') : words.join(' ');
}

function shade(hex: string) {
  const match = /^#([0-9a-f]{6})/i.exec(hex);
  if (!match) return brand.navy;
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) * 0.55).toString(16).padStart(2, '0');
  return '#' + channel(16) + channel(8) + channel(0);
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  screen: { flex: 1, backgroundColor: colors.background },
  list: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  // Başlık
  masthead: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  kicker: { color: colors.coral, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 40, lineHeight: 46, letterSpacing: -1.4 },
  composeButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: brand.navy, alignItems: 'center', justifyContent: 'center', marginBottom: 4,
    shadowColor: brand.navy, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 3 },
  // Hikâyeler
  stories: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 14 },
  storyItem: { width: 70, alignItems: 'center', gap: 5 },
  storyRing: { width: 70, height: 70, borderRadius: 35, padding: 2.5, alignItems: 'center', justifyContent: 'center' },
  storyRingAdd: { borderWidth: 1.5, borderColor: colors.line, borderStyle: 'dashed' },
  storyGap: { width: '100%', height: '100%', borderRadius: 33, padding: 2.5, backgroundColor: colors.background },
  storyImage: { width: '100%', height: '100%', borderRadius: 31 },
  storyInitials: { alignItems: 'center', justifyContent: 'center' },
  storyInitialsText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  storyPlus: { position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.green,
    borderWidth: 2, borderColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  storyLabel: { color: colors.ink, fontSize: 11.5, fontWeight: '600', maxWidth: 70 },
  // Sekmeler
  tabs: { paddingHorizontal: spacing.md, gap: 8, paddingBottom: spacing.sm },
  tab: { minHeight: 38, paddingHorizontal: 16, borderRadius: 19, justifyContent: 'center', backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  tabActive: { backgroundColor: brand.navy, borderColor: brand.navy },
  tabText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
  // Gönderi
  post: { marginTop: spacing.md, marginBottom: spacing.xs },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md, marginBottom: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  author: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 12.5, marginTop: 1 },
  moreButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  photoWrap: { marginHorizontal: spacing.sm, borderRadius: 22, overflow: 'hidden', backgroundColor: colors.paperDeep, aspectRatio: 4 / 5 },
  photo: { width: '100%', height: '100%' },
  photoCredit: { position: 'absolute', left: 12, right: 12, bottom: 8 },
  burst: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  quote: { marginHorizontal: spacing.sm, borderRadius: 22, padding: spacing.lg, minHeight: 170, justifyContent: 'flex-end', gap: spacing.sm },
  quoteTitle: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 26, lineHeight: 31, letterSpacing: -0.4 },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingTop: 6 },
  actionIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  postBody: { paddingHorizontal: spacing.md, gap: 6 },
  postTitle: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 21, lineHeight: 26, letterSpacing: -0.3 },
  postText: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { color: colors.green, fontSize: 13.5, fontWeight: '600' },
  routeLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 12, borderRadius: 20,
    backgroundColor: colors.mint, marginTop: 4 },
  routeLinkText: { color: colors.green, fontSize: 14, fontWeight: '700' },
  // Bölümler
  section: { marginTop: spacing.lg, marginBottom: spacing.xs },
  sectionHead: { paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  sectionTitle: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 24, lineHeight: 29, letterSpacing: -0.5 },
  sectionSub: { color: colors.muted, fontSize: 13.5, marginTop: 2 },
  // Rota kartları
  routeRow: { paddingHorizontal: spacing.md, gap: 12 },
  routeCard: { width: 250, borderRadius: 22, backgroundColor: colors.surface, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  routeCardWide: { width: undefined, marginHorizontal: spacing.md, marginTop: spacing.md },
  routeArt: { height: 128, padding: 14, justifyContent: 'space-between' },
  routeLabel: { color: '#FFFFFFE6', fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  routeLine: { flexDirection: 'row', alignItems: 'center' },
  routeStopWrap: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  routeDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#FFFFFFCC' },
  routeDotEnd: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: '#FFFFFF66' },
  routeDash: { flex: 1, height: 2, marginHorizontal: 3, backgroundColor: '#FFFFFF80' },
  routeEnds: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  routeInfo: { padding: 14, gap: 8 },
  routeTitle: { color: colors.ink, fontSize: 15.5, lineHeight: 20, fontWeight: '700' },
  routeStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  routeDesc: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statText: { color: colors.muted, fontSize: 12.5, fontWeight: '600' },
  // Mozaik
  mosaic: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.md, height: 300 },
  mosaicColumn: { flex: 1, gap: 8 },
  tile: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.paperDeep },
  tileTall: { flex: 1.15 },
  tileShort: { flex: 1 },
  tileText: { position: 'absolute', left: 12, right: 12, bottom: 10 },
  tileTitle: { color: '#FFFFFF', fontSize: 15, lineHeight: 19, fontWeight: '800' },
  tileSub: { color: '#FFFFFFCC', fontSize: 12, marginTop: 2 },
  mosaicCredit: { color: colors.muted, fontSize: 11, paddingHorizontal: spacing.md, marginTop: 6 },
  // Not ekleme kartı
  prompt: { marginHorizontal: spacing.md, marginTop: spacing.lg, borderRadius: 24, overflow: 'hidden', padding: spacing.lg, gap: 8 },
  promptTitle: { color: '#FFFFFF', fontFamily: serifBoldFont, fontSize: 25, lineHeight: 30 },
  promptText: { color: '#FFFFFFCC', fontSize: 14.5, lineHeight: 20 },
  promptButton: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 18,
    borderRadius: 22, backgroundColor: '#FFFFFF', marginTop: 6 },
  promptButtonText: { color: brand.navy, fontSize: 15, fontWeight: '800' },
  // Boş durum
  empty: { alignItems: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, gap: 8 },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 22 },
  emptyText: { color: colors.muted, fontSize: 14.5, lineHeight: 20, textAlign: 'center' },
  emptyButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 46, paddingHorizontal: 20, borderRadius: 23, backgroundColor: brand.navy, marginTop: 8 },
  emptyButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  // Hikâye izleyicisi
  storyScreen: { flex: 1, backgroundColor: '#000000' },
  storyTouch: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  storyTop: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 12, gap: 10 },
  storyBars: { flexDirection: 'row', gap: 3 },
  storyBar: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: '#FFFFFF4D', overflow: 'hidden' },
  storyBarFill: { height: 2.5, backgroundColor: '#FFFFFF' },
  storyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  storyPlace: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', flex: 1 },
  storyBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.lg, gap: 8 },
  storyType: { color: '#F4C577', fontSize: 11.5, fontWeight: '800', letterSpacing: 1.2 },
  storyTitle: { color: '#FFFFFF', fontFamily: serifBoldFont, fontSize: 32, lineHeight: 37, letterSpacing: -0.6 },
  storyText: { color: '#FFFFFFD9', fontSize: 15, lineHeight: 21 },
  storyActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, marginBottom: 4 },
  storyPrimary: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: '#FFFFFF' },
  storyPrimaryText: { color: brand.navy, fontSize: 15.5, fontWeight: '800' },
  storyRound: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: '#FFFFFF99', alignItems: 'center', justifyContent: 'center' },
});
