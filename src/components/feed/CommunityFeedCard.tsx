import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { HeartOdometer } from './HeartOdometer';
import type { ImageSourcePropType } from 'react-native';
import { profileInitials } from '../../context/DiscoveryContext';
import type { PlacePhoto } from '../../data/placePhotos';
import type { IconName } from '../../icons';
import { PhotoCredit } from '../PhotoCredit';
import { travel } from '../TravelUI';
import { useReduceMotion } from '../motion';

import { t, tx, currentLocale } from '../../i18n';
import { PersonName } from '../PlusBadge';
export type CommunityFeedPhoto = {
  source: ImageSourcePropType;
  label?: string;
  title?: string;
  credit?: PlacePhoto;
};

export type CommunityFeedCardProps = {
  author: string;
  /** Orvian Plus üyesi: adın yanında mavi tik. */
  plus?: boolean;
  initials?: string;
  avatar?: ImageSourcePropType;
  location?: string;
  time?: string;
  title?: string;
  body?: string;
  tags?: readonly string[];
  photos?: readonly CommunityFeedPhoto[];
  photoAspectRatio?: number;
  collage?: boolean;
  liked: boolean;
  saved: boolean;
  likeCount?: number;
  commentCount?: number;
  followed?: boolean;
  /** Takip düğmesinin metni [kapalı, açık]; varsayılan "Takip et" / "Takiptesin" (arkadaşlıkta "Ekle" / "İstek gitti"). */
  followLabels?: readonly [string, string];
  onLike: () => void;
  onSave: () => void;
  onShare: () => void;
  onComment?: () => void;
  onToggleFollow?: () => void;
  onMore?: () => void;
  /** Yazarın adına/fotoğrafına dokununca (ör. kişinin profilini aç). */
  onAuthorPress?: () => void;
  onOpenPlace?: () => void;
  onPhotoPress?: (index: number) => void;
  /** Metne / başlığa dokununca gönderinin detay sayfası. */
  onOpen?: () => void;
};

const DOUBLE_TAP_MS = 270;
const formatCount = (count: number) => count.toLocaleString(currentLocale());
const noPhotos: readonly CommunityFeedPhoto[] = [];
const noTags: readonly string[] = [];
const ink = '#211638';
const muted = '#625B70';
const accent = '#5934B7';

export const CommunityFeedCard = memo(function CommunityFeedCard({
  author, plus, initials, avatar, location, time, title, body, tags = noTags, photos = noPhotos, photoAspectRatio, collage = true,
  liked, saved, likeCount, commentCount, followed, followLabels, onLike, onSave, onShare, onComment, onToggleFollow, onMore, onOpenPlace, onPhotoPress,
  onAuthorPress, onOpen,
}: CommunityFeedCardProps) {
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [failedAvatar, setFailedAvatar] = useState<ImageSourcePropType>();
  const reduceMotion = useReduceMotion();
  const [burst] = useState(() => new Animated.Value(0));
  const latestOpenPhoto = useRef(onPhotoPress);
  latestOpenPhoto.current = onPhotoPress;
  const pendingPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previousTap = useRef<{ index: number; time: number } | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(pendingPress.current);
    burst.stopAnimation();
  }, [burst]);
  const credits = useMemo(() => [...new Map(photos.flatMap((photo) => photo.credit
    ? [[photo.credit.attributionUrl, photo.credit] as const] : [])).values()], [photos]);
  const ratio = photoAspectRatio && photoAspectRatio > 0 ? Math.min(1.95, Math.max(.88, photoAspectRatio)) : 1.5;
  const showCollage = collage && photos.length > 1;

  function tapPhoto(index: number) {
    const now = Date.now();
    if (previousTap.current?.index === index && now - previousTap.current.time < DOUBLE_TAP_MS) {
      clearTimeout(pendingPress.current);
      previousTap.current = undefined;
      if (!liked) onLike();
      if (!reduceMotion) {
        burst.setValue(0);
        Animated.sequence([
          Animated.spring(burst, { toValue: 1, useNativeDriver: true, speed: 17, bounciness: 10 }),
          Animated.timing(burst, { toValue: 0, duration: 220, delay: 300, useNativeDriver: true }),
        ]).start();
      }
      return;
    }
    previousTap.current = { index, time: now };
    if (onPhotoPress) {
      clearTimeout(pendingPress.current);
      pendingPress.current = setTimeout(() => latestOpenPhoto.current?.(index), DOUBLE_TAP_MS);
    }
  }

  function tile(index: number) {
    const photo = photos[index];
    return photo ? <PhotoTile photo={photo} location={index === 0 ? location : undefined}
      remaining={onPhotoPress && index === 2 ? Math.max(0, photos.length - 3) : 0} opensPhoto={Boolean(onPhotoPress)}
      position={!showCollage && index === 0 && photos.length > 1 ? '1/' + photos.length : undefined}
      onPress={() => tapPhoto(index)} onAccessibleOpen={onPhotoPress ? () => onPhotoPress(index) : undefined} /> : null;
  }

  return <View style={styles.card}>
    <View style={styles.header}>
      <Pressable accessibilityRole={onAuthorPress ? 'button' : undefined} accessibilityLabel={onAuthorPress ? t('{name} profilini aç', { name: author }) : undefined}
        disabled={!onAuthorPress} onPress={onAuthorPress} style={({ pressed }) => [styles.authorTap, pressed && onAuthorPress && styles.pressed]}>
        <View style={styles.avatar}>
          {avatar && avatar !== failedAvatar ? <Image source={avatar} style={styles.avatarImage} resizeMode="cover"
            accessible={false} onError={() => setFailedAvatar(avatar)} fadeDuration={0} /> : <>
            <LinearGradient pointerEvents="none" colors={['#F9E8DF', '#E9DDF4']} style={StyleSheet.absoluteFill} />
            <Text style={styles.initials}>{initials || profileInitials(author) || '?'}</Text>
          </>}
        </View>
        <View style={styles.authorCopy}>
          <PersonName style={styles.author} name={author} plus={plus} lines={2} />
          {(!photos.length && location) || time ? <View style={styles.byline}>
            {!photos.length && location ? <Ionicons name="location-outline" size={13} color={accent} /> : null}
            <Text style={styles.bylineText} numberOfLines={1}>{[!photos.length && location, time].filter(Boolean).join(' · ')}</Text>
          </View> : null}
        </View>
      </Pressable>
      {onToggleFollow ? <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(followed) }}
        accessibilityLabel={followLabels ? author + ', ' + (followed ? followLabels[1] : followLabels[0]) : followed ? t('{name} takibini bırak', { name: author }) : t('{name} takip et', { name: author })} onPress={onToggleFollow}
        style={({ pressed }) => [styles.followTarget, pressed && styles.pressed]}>
        <View style={[styles.followPill, followed && styles.following]}>
          <Text style={[styles.followLabel, followed && styles.followingLabel]}>{tx(followed ? followLabels?.[1] ?? 'Takiptesin' : followLabels?.[0] ?? 'Takip et')}</Text>
          {followed ? <Ionicons name="checkmark" size={13} color={travel.ink} /> : null}
        </View>
      </Pressable> : null}
      {onMore ? <CardAction icon="ellipsis-horizontal" accessibilityLabel={t('Gönderi seçenekleri')} onPress={onMore} /> : null}
    </View>

    {photos.length ? <View style={[styles.media, { aspectRatio: showCollage ? 1.92 : ratio }]}>
      <View style={styles.mainPhoto}>{tile(0)}</View>
      {showCollage ? <View style={styles.sidePhotos}>{tile(1)}{photos.length > 2 ? tile(2) : null}</View> : null}
      <Animated.View pointerEvents="none" style={[styles.burst, {
        opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }],
      }]}>
        <Ionicons name="heart" size={68} color={travel.inverse} />
      </Animated.View>
    </View> : null}

    {title ? <View style={styles.titleWrap}>
      {onOpenPlace ? <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} accessibilityHint={t('Yer detayını açar')}
        hitSlop={{ top: 6, bottom: 4, left: 2, right: 2 }} onPress={onOpenPlace}>
        <Text style={styles.title}>{title} <Ionicons name="arrow-forward" size={16} color={accent} /></Text>
      </Pressable> : onOpen ? <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} accessibilityHint={t('Paylaşımın detayını açar')} onPress={onOpen}>
        <Text style={styles.title}>{tx(title)}</Text>
      </Pressable> : <Text accessibilityRole="header" style={styles.title}>{tx(title)}</Text>}
    </View> : null}

    {body ? onOpen ? <Pressable accessibilityRole="button" accessibilityHint={t('Paylaşımın detayını açar')} onPress={onOpen}>
      <Text style={styles.body} numberOfLines={6}>{tx(body)}</Text>
    </Pressable> : <Text style={styles.body}>{tx(body)}</Text> : null}

    {tags.length > 0 || credits.length > 0 ? <View style={styles.metadata}>
      {tags.length ? <View style={styles.tags}>
        {tags.map((tag, index) => <Text key={tag + index} style={styles.tag}>#{tag.toLocaleLowerCase('tr-TR').replace(/[\s#]+/g, '')}</Text>)}
      </View> : null}
      {credits.length ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: creditsOpen }}
        onPress={() => setCreditsOpen((open) => !open)} style={({ pressed }) => [styles.creditButton, pressed && styles.pressed]}>
        <Text style={styles.creditLabel}>{t('Fotoğraf kaynakları')}</Text>
        <Ionicons name={creditsOpen ? 'chevron-up' : 'chevron-down'} size={12} color={travel.muted} />
      </Pressable> : null}
    </View> : null}
    {creditsOpen ? <View style={styles.credits}>{credits.map((credit) => <PhotoCredit key={credit.attributionUrl} photo={credit} showSubject />)}</View> : null}

    <View style={styles.actions}>
      <HeartOdometer liked={liked} count={formatCount(likeCount ?? (liked ? 1 : 0))} onPress={onLike} />
      {onComment ? <CardAction icon="chatbubble-outline" count={commentCount} accessibilityLabel={t('Yorumlar')} onPress={onComment} /> : null}
      <CardAction icon="arrow-redo-outline" accessibilityLabel={t('Paylaş')} onPress={onShare} />
      <View style={styles.spacer} />
      <CardAction icon={saved ? 'bookmark' : 'bookmark-outline'} selected={saved} accessibilityLabel={saved ? t('Kayıttan çıkar') : t('Kaydet')} onPress={onSave} />
    </View>
  </View>;
});

function PhotoTile({ photo, location, remaining, position, opensPhoto, onPress, onAccessibleOpen }: {
  photo: CommunityFeedPhoto; location?: string; remaining: number; position?: string; opensPhoto: boolean;
  onPress: () => void; onAccessibleOpen?: () => void;
}) {
  const [failed, setFailed] = useState<ImageSourcePropType>();
  const label = photo.label ?? photo.title ?? location ?? t('Gönderi fotoğrafı');
  return <Pressable accessible={opensPhoto} accessibilityRole={opensPhoto ? 'button' : undefined}
    accessibilityLabel={opensPhoto ? t('{name}, fotoğrafı aç', { name: tx(label) }) : undefined} onAccessibilityTap={onAccessibleOpen}
    onPress={onPress} style={styles.tile}>
    {failed !== photo.source ? <Image source={photo.source} style={styles.fullImage} resizeMode="cover"
      accessible={!opensPhoto} accessibilityLabel={tx(label)} onError={() => setFailed(photo.source)} fadeDuration={0} />
      : <Ionicons name="image-outline" size={23} color={travel.faint} />}
    {location ? <View pointerEvents="none" style={styles.photoLocation}>
      <Ionicons name="location" size={15} color={travel.inverse} />
      <Text style={styles.photoLocationText} numberOfLines={1}>{tx(location)}</Text>
    </View> : null}
    {remaining ? <View pointerEvents="none" style={styles.remaining}>
      <Text style={styles.remainingText}>+{remaining}</Text>
    </View> : null}
    {position ? <Text style={styles.position}>{tx(position)}</Text> : null}
  </Pressable>;
}

function CardAction({ icon, count, selected, accessibilityLabel, onPress }: {
  icon: IconName; count?: number; selected?: boolean; accessibilityLabel: string; onPress: () => void;
}) {
  const countText = count === undefined ? undefined : formatCount(count);
  return <Pressable accessibilityRole="button" accessibilityLabel={countText === undefined ? accessibilityLabel : accessibilityLabel + ', ' + countText}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.action, selected && styles.actionSelected, pressed && styles.pressed]}>
    <Ionicons name={icon} size={21} color={selected ? accent : ink} />
    {countText !== undefined ? <Text style={styles.count}>{tx(countText)}</Text> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { width: '100%', borderRadius: 28, borderCurve: 'continuous', paddingTop:12,paddingBottom:6, gap:10,
    backgroundColor: '#FFFDFC', borderWidth: StyleSheet.hairlineWidth, borderColor: '#DCD2E6' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, marginHorizontal: 11 },
  authorTap: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  authorCopy: { flex: 1, minWidth: 0, marginLeft: 2, gap: 2 },
  avatar: { width: 43, height: 43, borderRadius: 22, overflow: 'hidden', backgroundColor: '#EADFF2',
    alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { color: accent, fontSize: 14, fontWeight: '900' },
  author: { color: ink, fontSize: 16, lineHeight: 20, fontWeight: '800' },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bylineText: { flex: 1, minWidth: 0, color: muted, fontSize: 12.5, lineHeight: 16, fontWeight: '600' },
  followTarget: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  followPill: { borderRadius: 12, backgroundColor: '#EEE5F4', borderWidth: 1, borderColor: '#EEE5F4', flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 10, paddingVertical: 6 },
  following: { backgroundColor: '#FFFFFFA6', borderColor: '#E3DCF1' },
  followLabel: { color: accent, fontSize: 11.5, fontWeight: '800' },
  followingLabel: { color: ink },
  media: { flexDirection: 'row', gap: 3, marginHorizontal: 9, alignSelf: 'stretch', overflow: 'hidden', borderRadius: 21, borderCurve: 'continuous' },
  mainPhoto: { flex: 2.6, minWidth: 0, minHeight: 0 },
  sidePhotos: { flex: 1, minWidth: 0, minHeight: 0, gap: 3 },
  tile: { flex: 1, overflow: 'hidden', backgroundColor: '#EEE7FC',
    justifyContent: 'center', alignItems: 'center' },
  fullImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  photoLocation: { position: 'absolute', bottom: 12, left: 12, maxWidth: '90%', paddingVertical: 7, paddingHorizontal: 11, gap: 4,
    borderRadius: 15, backgroundColor: '#161027C0', flexDirection: 'row', alignItems: 'center' },
  photoLocationText: { flexShrink: 1, color: travel.inverse, fontSize: 13, lineHeight: 16, fontWeight: '800' },
  remaining: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', backgroundColor: '#17102483' },
  remainingText: { color: travel.inverse, fontSize: 18, fontWeight: '900' },
  position: { position: 'absolute', top: 7, right: 7, overflow: 'hidden', borderRadius: 11, paddingVertical: 4, paddingHorizontal: 9,
    color: travel.inverse, backgroundColor: '#171024B8', fontSize: 11, fontWeight: '800' },
  burst: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  titleWrap: { paddingHorizontal: 13, paddingVertical: 1 },
  title: { color: ink, fontSize: 21, lineHeight: 26, fontWeight: '900', letterSpacing: -0.42 },
  body: { paddingHorizontal: 13, color: '#342941', fontSize: 15, lineHeight: 22 },
  metadata: { paddingHorizontal: 13, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2, columnGap: 6 },
  tags: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { overflow: 'hidden', color: accent, fontSize: 11, lineHeight: 15, fontWeight: '800',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: '#F0E8F4' },
  creditButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 3, marginLeft: 'auto' },
  creditLabel: { color: muted, fontSize: 11, fontWeight: '700' },
  credits: { marginHorizontal: 10, paddingHorizontal: 5, paddingVertical: 3, borderRadius: 9, backgroundColor: '#F4EEFC' },
  actions: { marginHorizontal: 10, paddingTop: 3, flexDirection: 'row', alignItems: 'center', gap: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2D8E9' },
  action: { minWidth: 44, minHeight: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  actionSelected: { backgroundColor: '#EEE3F2' },
  count: { color: ink, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  spacer: { flex: 1 },
  pressed: { opacity: 0.68 },
});
