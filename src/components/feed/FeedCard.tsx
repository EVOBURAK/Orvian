import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { pin } from '../../appearance/darkColors';
import type { PlacePhoto } from '../../data/placePhotos';
import { currentLocale, t, tArea, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { useReduceMotion } from '../motion';
import { SaveGlyph } from '../JellyIcon';
import { PhotoCredit } from '../PhotoCredit';
import type { AccountMark } from '../../services/social/accounts';
import { PersonName } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { PersonAvatar } from '../social/PeopleSheet';
import { travel } from '../TravelUI';
import { HeartOdometer } from './HeartOdometer';

export type FeedPhoto = { source: ImageSourcePropType; label?: string; credit?: PlacePhoto };
export type FeedCardProps = {
  author: string;
  /** Adın yanındaki hesap rozeti (components/PlusBadge). */
  plus?: boolean;
  /** Onaylı işletme hesabı. */
  biz?: string; mark?: AccountMark;
  avatar?: string | null;
  time?: string;
  /** "Yalnız arkadaşlar" gibi, zamanın yanında duran not. */
  note?: string;
  group?: string;
  location?: string;
  title?: string;
  body?: string;
  photo?: FeedPhoto;
  photoAspectRatio?: number;
  liked: boolean;
  likeCount: number;
  /** Verilmezse yorum düğmesi sayısız durur. */
  commentCount?: number;
  saved: boolean;
  /** Arkadaşlık düğmesi: `done` iken soluk (istek gitti). */
  friend?: { label: string; done: boolean; toggle: () => void };
  onLike: () => void;
  onSave: () => void;
  onShare: () => void;
  onComment: () => void;
  onMore: () => void;
  onAuthor?: () => void;
  onGroup?: () => void;
  onPlace?: () => void;
  onPhoto?: () => void;
};

const DOUBLE_TAP_MS = 270;
const white = pin('#FFFFFF'), soft = pin('#FFFFFFD9');

/**
 * AKIŞ KARTI (30 Aralık 2026). Fotoğraf varsa kartın kendisi fotoğraftır: yazar üstünde, başlık ve yer altında durur.
 * Fotoğrafsız paylaşımda metin büyük yazılır. Fotoğrafa iki kez dokunmak beğenir.
 */
export const FeedCard = memo(function FeedCard({ author, plus, biz, mark, avatar, time, note, group, location, title, body, photo, photoAspectRatio, liked, likeCount, commentCount,
  saved, friend, onLike, onSave, onShare, onComment, onMore, onAuthor, onGroup, onPlace, onPhoto }: FeedCardProps) {
  const [failed, setFailed] = useState<ImageSourcePropType>();
  const reduceMotion = useReduceMotion();
  const [burst] = useState(() => new Animated.Value(0));
  const openPhoto = useRef(onPhoto);
  openPhoto.current = onPhoto;
  const pendingPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastTap = useRef(0);
  useEffect(() => () => { clearTimeout(pendingPress.current); burst.stopAnimation(); }, [burst]);
  // 4:5'ten uzun fotoğraf ekranı doldurmasın, çok geniş olan yazıların altında ezilmesin.
  const ratio = photoAspectRatio && photoAspectRatio > 0 ? Math.min(1.45, Math.max(0.8, photoAspectRatio)) : 1.1;
  const onDark = Boolean(photo);

  function tapPhoto() {
    const now = Date.now();
    clearTimeout(pendingPress.current);
    if (now - lastTap.current >= DOUBLE_TAP_MS) {
      lastTap.current = now;
      pendingPress.current = setTimeout(() => openPhoto.current?.(), DOUBLE_TAP_MS);
      return;
    }
    lastTap.current = 0;
    if (!liked) onLike();
    if (reduceMotion) return;
    burst.setValue(0);
    Animated.sequence([
      Animated.spring(burst, { toValue: 1, useNativeDriver: true, speed: 17, bounciness: 10 }),
      Animated.timing(burst, { toValue: 0, duration: 220, delay: 300, useNativeDriver: true }),
    ]).start();
  }

  const header = <View style={[styles.header, onDark && styles.headerOver]}>
    <Pressable accessibilityRole={onAuthor ? 'button' : undefined} accessibilityLabel={onAuthor ? t('{name} profilini aç', { name: author }) : undefined}
      disabled={!onAuthor} onPress={onAuthor} style={({ pressed }) => pressed && styles.pressed}>
      <View style={[styles.avatar, onDark && styles.avatarOver]}><PersonAvatar name={author} avatar={avatar} size={42} /></View>
    </Pressable>
    <View style={styles.who}>
      <Pressable accessible={false} disabled={!onAuthor} onPress={onAuthor}><PersonName style={[styles.author, onDark && styles.white]} name={author} plus={plus} biz={biz} mark={mark} /></Pressable>
      <View style={styles.byline}>
        {group ? <Pressable accessibilityRole={onGroup ? 'button' : undefined} disabled={!onGroup} hitSlop={{ top: 6, bottom: 10, left: 6, right: 6 }} onPress={onGroup} style={styles.groupTap}>
          <Ionicons name="people" size={14} color={onDark ? white : travel.pine} />
          <Text style={[styles.group, onDark && styles.white]} numberOfLines={1}>{group}</Text>
        </Pressable> : null}
        <Text style={[styles.time, onDark && styles.soft]} numberOfLines={1}>{(group && (time || note) ? '· ' : '') + [time, note].filter(Boolean).join(' · ')}</Text>
      </View>
    </View>
    {friend ? <Pressable accessibilityRole="button" accessibilityState={{ selected: friend.done }} accessibilityLabel={author + ', ' + friend.label} hitSlop={6} onPress={friend.toggle}
      style={({ pressed }) => [styles.friend, onDark && styles.friendOver, pressed && styles.pressed]}>
      <Ionicons name={friend.done ? 'time-outline' : 'person-add'} size={15} color={onDark ? white : travel.pine} />
      <Text style={[styles.friendText, onDark && styles.white]} numberOfLines={1}>{friend.label}</Text>
    </Pressable> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={t('Gönderi seçenekleri')} onPress={onMore} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
      <Ionicons name="ellipsis-horizontal" size={21} color={onDark ? white : travel.muted} />
    </Pressable>
  </View>;
  const place = location ? <Pressable accessibilityRole={onPlace ? 'button' : undefined} disabled={!onPlace} hitSlop={8} onPress={onPlace} style={styles.place}>
    <Ionicons name="location" size={15} color={onDark ? white : travel.pine} />
    <Text style={[styles.placeText, onDark && styles.white]} numberOfLines={1}>{tArea(location)}</Text>
    {onPlace ? <Ionicons name="chevron-forward" size={14} color={onDark ? soft : travel.pine} /> : null}
  </Pressable> : null;

  return <View style={styles.card}>
    {photo ? <View style={[styles.media, { aspectRatio: ratio }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('{name}, fotoğrafı aç', { name: tx(photo.label ?? title ?? t('Gönderi fotoğrafı')) })} onAccessibilityTap={onPhoto}
        onPress={tapPhoto} style={StyleSheet.absoluteFill}>
        {failed !== photo.source ? <Image source={photo.source} style={styles.photo} resizeMode="cover" accessible={false} onError={() => setFailed(photo.source)} fadeDuration={0} />
          : <View style={styles.broken}><Ionicons name="image-outline" size={30} color={soft} /></View>}
      </Pressable>
      <LinearGradient pointerEvents="none" colors={[pin('#081226B3'), pin('#08122600')]} style={styles.scrimTop} />
      {title || location ? <LinearGradient pointerEvents="none" colors={[pin('#08122600'), pin('#081226D1')]} style={styles.scrimBottom} /> : null}
      {header}
      {title || location ? <View pointerEvents="box-none" style={styles.caption}>
        {title ? <Text accessibilityRole="header" style={styles.photoTitle} numberOfLines={3} onPress={onComment}>{tx(title)}</Text> : null}
        {place}
      </View> : null}
      <Animated.View pointerEvents="none" style={[styles.burst, { opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }] }]}>
        <Ionicons name="heart" size={84} color={white} />
      </Animated.View>
    </View> : header}

    {!photo && (title || body) ? <Pressable accessibilityRole="button" accessibilityHint={t('Paylaşımın detayını açar')} onPress={onComment} style={styles.words}>
      {title ? <Text style={styles.title}>{tx(title)}</Text> : null}
      {body ? <Text style={[styles.body, !title && body.length <= 160 && styles.bodyLarge]} numberOfLines={9}>{tx(body)}</Text> : null}
    </Pressable> : null}
    {!photo ? place && <View style={styles.placeRow}>{place}</View> : null}
    {photo && body ? <Pressable accessibilityRole="button" accessibilityHint={t('Paylaşımın detayını açar')} onPress={onComment} style={styles.under}>
      <Text style={styles.body} numberOfLines={3}>{tx(body)}</Text>
    </Pressable> : null}
    {photo?.credit ? <View style={styles.credit}><PhotoCredit photo={photo.credit} short /></View> : null}

    <View style={styles.actions}>
      <HeartOdometer liked={liked} count={likeCount.toLocaleString(currentLocale())} onPress={onLike} />
      <Action icon="chatbubble-outline" count={commentCount} label={t('Yorumlar')} onPress={onComment} />
      <Action icon="arrow-redo-outline" label={t('Paylaş')} onPress={onShare} />
      <View style={styles.grow} />
      <Action icon="bookmark-outline" on={saved} label={saved ? t('Kayıttan çıkar') : t('Kaydet')} onPress={onSave} />
    </View>
  </View>;
});

function Action({ icon, count, on, label, onPress }: { icon: IconName; count?: number; on?: boolean; label: string; onPress: () => void }) {
  const text = count ? count.toLocaleString(currentLocale()) : '';
  return <Pressable accessibilityRole="button" accessibilityLabel={text ? label + ', ' + text : label} accessibilityState={on === undefined ? undefined : { selected: on }} onPress={onPress}
    style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
    {on === undefined ? <Ionicons name={icon} size={23} color={travel.ink} /> : <SaveGlyph saved={on} size={23} color={travel.ink} />}
    {text ? <Text style={styles.count}>{text}</Text> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { width: '100%', borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  pressed: { opacity: 0.66 },
  white: { color: white },
  soft: { color: soft },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: 14, paddingEnd: 8, paddingTop: 12 },
  headerOver: { position: 'absolute', top: 0, start: 0, end: 0 },
  avatar: { borderRadius: 24 },
  avatarOver: { borderWidth: 2, borderColor: white },
  who: { flex: 1, minWidth: 0, gap: 1 },
  author: { color: travel.ink, fontSize: 16.5, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  groupTap: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  group: { flexShrink: 1, color: travel.pine, fontSize: 13.5, lineHeight: 18, fontWeight: '700' },
  time: { flexShrink: 1, color: travel.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '500' },
  friend: { maxWidth: 132, minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 17, backgroundColor: travel.mint },
  friendOver: { backgroundColor: pin('#FFFFFF33'), borderWidth: 1, borderColor: pin('#FFFFFF59') },
  friendText: { flexShrink: 1, color: travel.pine, fontSize: 13.5, fontWeight: '700' },
  more: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  media: { width: '100%', backgroundColor: pin('#22314F') },
  photo: { position: 'absolute', top: 0, start: 0, width: '100%', height: '100%' },
  broken: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrimTop: { position: 'absolute', top: 0, start: 0, end: 0, height: 118 },
  scrimBottom: { position: 'absolute', bottom: 0, start: 0, end: 0, height: '52%' },
  caption: { position: 'absolute', bottom: 0, start: 0, end: 0, paddingHorizontal: 17, paddingBottom: 16, gap: 5 },
  photoTitle: { color: white, fontSize: 25, lineHeight: 30, fontWeight: '800', letterSpacing: -0.6 },
  place: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 5 },
  placeText: { flexShrink: 1, color: travel.pine, fontSize: 14.5, lineHeight: 19, fontWeight: '700' },
  placeRow: { paddingHorizontal: 17, paddingTop: 10 },
  burst: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  words: { paddingHorizontal: 17, paddingTop: 12, gap: 5 },
  title: { color: travel.ink, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  body: { color: travel.ink, fontSize: 16, lineHeight: 23 },
  bodyLarge: { fontSize: 20, lineHeight: 28, fontWeight: '500', letterSpacing: -0.2 },
  under: { paddingHorizontal: 17, paddingTop: 13 },
  credit: { paddingHorizontal: 17, paddingTop: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, paddingTop: 6, paddingBottom: 8 },
  action: { minWidth: 46, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  count: { color: travel.ink, fontSize: 14.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  grow: { flex: 1 },
});
