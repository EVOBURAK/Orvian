import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useDiscovery } from '../../../context/DiscoveryContext';
import { getPlaceCoordinates } from '../../../data/places';
import type { Place } from '../../../data/places';
import { lowerTr } from '../../../data/turkishCase';
import { offlinePlacesIn } from '../../../data/turkeyPlaces';
import { t, tArea, tx } from '../../../i18n';
import { haptics } from '../../../services/haptics';
import { api } from '../../../services/social/api';
import type { RemotePost, SocialPerson } from '../../../services/social/api';
import type { SharedPage, SharedSpot } from '../../../services/social/messageText';
import { MediaGlass } from '../../Glass';
import { Pressable } from '../../Pressable';
import { usePlacePhoto } from '../../usePlacePhoto';
import { PersonAvatar } from '../PeopleSheet';
import { chat, parts } from './ChatParts';

/*
 * MESAJDAKİ KARTLAR (29 Aralık 2026): Orvian'da paylaşılan yer, rota, gönderi ve profil linkleri.
 */
const cardWidth = 256;
const knownPlaces = new Map<string, Place | null>();
/** Linkteki ad ve noktaya uyan bilinen yer: kart onun fotoğrafını gösterir ve kaydedebilir. */
function findPlace(spot: SharedSpot, catalog: Place[]) {
  const saved = knownPlaces.get(spot.url);
  if (saved !== undefined) return saved ?? undefined;
  const wanted = lowerTr(spot.name ?? '');
  const { latitude, longitude } = spot.point;
  const same = (place: Place) => {
    if (lowerTr(place.name) !== wanted) return false;
    const point = getPlaceCoordinates(place);
    return Boolean(point) && Math.abs(point!.latitude - latitude) < 0.003 && Math.abs(point!.longitude - longitude) < 0.004;
  };
  const found = wanted ? catalog.find(same) ?? offlinePlacesIn({ latitude, longitude, latitudeDelta: 0.006, longitudeDelta: 0.008 }, '', 60).find(same) : undefined;
  knownPlaces.set(spot.url, found ?? null);
  return found;
}

// Wikimedia, kendini tanıtmayan Android istemcisini geri çevirir (components/usePlacePhoto.ts ile aynı).
const linkImage = (uri: string): ImageSourcePropType => Platform.OS === 'android' ? { uri, headers: { 'User-Agent': 'Orvian/1.0 (travel app)' } } : { uri };
function Art({ source, route }: { source?: ImageSourcePropType; route: boolean }) {
  const [broken, setBroken] = useState(false);
  const shown = source && !broken;
  return <View style={[styles.art, !shown && styles.plainArt]}>
    {shown ? <Image accessible={false} source={source} style={styles.fill} resizeMode="cover" resizeMethod="resize" onError={() => setBroken(true)} />
      : <Ionicons name={route ? 'navigate' : 'location'} size={34} color={chat.accent} />}
  </View>;
}
function PlaceArt({ place, fallback }: { place: Place; fallback?: string }) {
  const { source } = usePlacePhoto(place);
  return <Art key={source ? 'yer' : 'link'} source={source ?? (fallback ? linkImage(fallback) : undefined)} route={false} />;
}

/** Paylaşılan yer ya da rota: fotoğraf, ad, Haritada gör, Yol tarifi, Kaydet. */
export const SpotCard = memo(function SpotCard({ spot, onOpen, onDirections, onMenu }: {
  spot: SharedSpot; onOpen: (url: string) => void; onDirections: (spot: SharedSpot) => void; onMenu?: () => void;
}) {
  const { catalogPlaces, savedPlaceIds, registerPlaces, toggleSaved } = useDiscovery();
  const route = spot.kind === 'route';
  const [place, setPlace] = useState(() => knownPlaces.get(spot.url) ?? undefined);
  // Veri setinde arama satır çizildikten sonra yapılır, kaydırmayı bekletmez.
  useEffect(() => {
    if (place || route) return undefined;
    const timer = setTimeout(() => setPlace(findPlace(spot, catalogPlaces)), 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot.url]);
  const saved = Boolean(place && savedPlaceIds.includes(place.id));
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={(spot.name ?? t('Paylaşılan konum')) + ', ' + (route ? t('Yol tarifi') : t('Haritada gör'))}
      onPress={() => (route ? onDirections(spot) : onOpen(spot.url))} onLongPress={onMenu} delayLongPress={280}>
      {place ? <PlaceArt place={place} fallback={spot.image} /> : <Art source={spot.image ? linkImage(spot.image) : undefined} route={route} />}
      <View style={styles.copy}>
        {route ? <Text style={styles.kind}>{t('Rota')}</Text> : null}
        <Text style={styles.name} numberOfLines={2}>{spot.name ? tx(spot.name) : t('Paylaşılan konum')}</Text>
        {spot.detail ? <Text style={styles.detail} numberOfLines={1}>{tArea(spot.detail)}</Text> : null}
      </View>
    </Pressable>
    {place ? <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Kaydedildi') : t('Kaydet')} accessibilityState={{ selected: saved }} hitSlop={4}
      onPress={() => { registerPlaces([place]); toggleSaved(place.id); if (saved) haptics.selection(); else haptics.success(); }} style={styles.save}>
      {/* Balon belirirken saydamdır; iOS'ta saydam öğenin içinde ilk kez çizilen cam görünmez kalır. */}
      <MediaGlass radius={20} live={false} />
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color="#FFFFFF" />
    </Pressable> : null}
    <View style={styles.actions}>
      {!route ? <CardButton label={t('Haritada gör')} onPress={() => onOpen(spot.url)} /> : null}
      <CardButton label={t('Yol tarifi')} onPress={() => onDirections(spot)} divided={!route} />
    </View>
  </View>;
});
function CardButton({ label, onPress, divided }: { label: string; onPress: () => void; divided?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, divided && styles.divided, pressed && parts.pressed]}>
    <Text style={parts.link} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

type PageContent = { post: RemotePost } | { person: SocialPerson };
const pages = new Map<string, PageContent | null>();
/** Paylaşılan gönderi ya da profil. Göremediğin ya da silinmiş içerik "artık yok" yazar. */
export const PageCard = memo(function PageCard({ page, onOpen, onMenu }: { page: SharedPage; onOpen: (url: string) => void; onMenu?: () => void }) {
  const [content, setContent] = useState(() => pages.get(page.url));
  useEffect(() => {
    if (content !== undefined) return undefined;
    const controller = new AbortController();
    const request = page.kind === 'post' ? api<{ post: RemotePost }>('/v1/posts/' + encodeURIComponent(page.id), { signal: controller.signal })
      : api<{ user: SocialPerson }>('/v1/users/' + encodeURIComponent('@' + page.handle), { signal: controller.signal }).then(({ user }) => ({ person: user }));
    void request.catch(() => null).then((found) => {
      if (controller.signal.aborted) return;
      if (found) pages.set(page.url, found);
      setContent(found);
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.url]);
  const post = content && 'post' in content ? content.post : undefined;
  const person = content && 'person' in content ? content.person : undefined;
  const title = post ? post.title || post.location || t('Gönderi') : person ? person.name : content === null ? t('İçerik artık yok') : page.kind === 'post' ? t('Gönderi') : '@' + page.handle;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={content === null} onPress={() => onOpen(page.url)} onLongPress={onMenu} delayLongPress={280}
    style={({ pressed }) => [styles.card, pressed && parts.pressed]}>
    {post?.photo ? <View style={styles.postArt}><Image accessible={false} source={{ uri: post.photo }} style={styles.fill} resizeMode="cover" resizeMethod="resize" /></View> : null}
    <View style={styles.pageRow}>
      {post || person ? <PersonAvatar name={post?.author.name ?? person!.name} avatar={post ? post.author.avatar : person!.avatar} size={person ? 44 : 30} />
        : <View style={styles.pageIcon}><Ionicons name={page.kind === 'post' ? 'images-outline' : 'person-outline'} size={19} color={chat.accent} /></View>}
      <View style={styles.pageCopy}>
        <Text style={styles.name} numberOfLines={2}>{title}</Text>
        <Text style={styles.detail} numberOfLines={2}>{post ? post.author.name + (post.text ? ' · ' + post.text.replace(/\s+/g, ' ') : '') : person ? '@' + person.handle
          : content === null ? t('Silinmiş ya da gizli olabilir.') : t('Yükleniyor')}</Text>
      </View>
    </View>
  </Pressable>;
});

const styles = StyleSheet.create({
  card: { width: cardWidth, maxWidth: '100%', borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth, borderColor: '#E7DBF2' },
  art: { width: '100%', height: 132, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDE4FB' },
  plainArt: { height: 78 },
  postArt: { width: '100%', height: 150, backgroundColor: '#EDE4FB' },
  fill: { position: 'absolute', top: 0, start: 0, width: '100%', height: '100%' },
  copy: { paddingHorizontal: 12, paddingTop: 9, paddingBottom: 7, gap: 1 },
  kind: { color: chat.accent, fontSize: 12, lineHeight: 16, fontWeight: '800' },
  name: { color: chat.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  detail: { color: chat.muted, fontSize: 13, lineHeight: 18 },
  save: { position: 'absolute', top: 8, end: 8, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E7DBF2' },
  button: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  divided: { borderStartWidth: StyleSheet.hairlineWidth, borderStartColor: '#E7DBF2' },
  pageRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11 },
  pageCopy: { flex: 1, minWidth: 0 },
  pageIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDE4FB' },
});
