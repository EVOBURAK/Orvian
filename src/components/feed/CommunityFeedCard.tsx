import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { profileInitials } from '../../context/DiscoveryContext';
import type { PlacePhoto } from '../../data/placePhotos';
import type { IconName } from '../../icons';
import { PhotoCredit } from '../PhotoCredit';
import { travel } from '../TravelUI';
import { useReduceMotion } from '../motion';

export type CommunityFeedPhoto = {
  source: ImageSourcePropType;
  label?: string;
  title?: string;
  credit?: PlacePhoto;
};

export type CommunityFeedCardProps = {
  author: string;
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
  onLike: () => void;
  onSave: () => void;
  onShare: () => void;
  onComment?: () => void;
  onToggleFollow?: () => void;
  onMore?: () => void;
  onOpenPlace?: () => void;
  onPhotoPress?: (index: number) => void;
};

const DOUBLE_TAP_MS = 270;
const numberFormat = new Intl.NumberFormat('tr-TR');
const noPhotos: readonly CommunityFeedPhoto[] = [];
const noTags: readonly string[] = [];

export const CommunityFeedCard = memo(function CommunityFeedCard({
  author, initials, avatar, location, time, title, body, tags = noTags, photos = noPhotos, photoAspectRatio, collage = true,
  liked, saved, likeCount, commentCount, followed, onLike, onSave, onShare, onComment, onToggleFollow, onMore, onOpenPlace, onPhotoPress,
}: CommunityFeedCardProps) {
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [failedAvatar, setFailedAvatar] = useState<ImageSourcePropType>();
  const reduceMotion = useReduceMotion();
  const burst = useRef(new Animated.Value(0)).current;
  const latestOpenPhoto = useRef(onPhotoPress);
  latestOpenPhoto.current = onPhotoPress;
  const pendingPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previousTap = useRef<{ index: number; time: number } | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(pendingPress.current);
    burst.stopAnimation();
  }, [burst]);
  const credits = [...new Map(photos.flatMap((photo) => photo.credit ? [[photo.credit.attributionUrl, photo.credit] as const] : [])).values()];
  const ratio = photoAspectRatio && photoAspectRatio > 0 ? Math.min(2.35, Math.max(1.12, photoAspectRatio)) : 1.92;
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
      <View style={styles.avatar}>
        {avatar && avatar !== failedAvatar ? <Image source={avatar} style={styles.avatarImage} resizeMode="cover"
          accessible={false} onError={() => setFailedAvatar(avatar)} />
          : <Text style={styles.initials}>{initials || profileInitials(author) || '?'}</Text>}
      </View>
      <View style={styles.authorCopy}>
        <Text style={styles.author} numberOfLines={2}>{author}</Text>
        {location || time ? <View style={styles.byline}>
          {location ? <Ionicons name="location-outline" size={12} color={travel.pine} /> : null}
          <Text style={styles.bylineText} numberOfLines={1}>{[location, time].filter(Boolean).join(' · ')}</Text>
        </View> : null}
      </View>
      {onToggleFollow ? <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(followed) }}
        accessibilityLabel={author + (followed ? ' takibini bırak' : ' takip et')} onPress={onToggleFollow}
        style={({ pressed }) => [styles.followTarget, pressed && styles.pressed]}>
        <View style={[styles.followPill, followed && styles.following]}>
          <Text style={[styles.followLabel, followed && styles.followingLabel]}>{followed ? 'Takiptesin' : 'Takip et'}</Text>
          {followed ? <Ionicons name="checkmark" size={13} color={travel.ink} /> : null}
        </View>
      </Pressable> : null}
      {onMore ? <CardAction icon="ellipsis-horizontal" accessibilityLabel="Gönderi seçenekleri" onPress={onMore} /> : null}
    </View>

    {photos.length ? <View style={[styles.media, { aspectRatio: showCollage ? 2.16 : ratio }]}>
      <View style={styles.mainPhoto}>{tile(0)}</View>
      {showCollage ? <View style={styles.sidePhotos}>{tile(1)}{photos.length > 2 ? tile(2) : null}</View> : null}
      <Animated.View pointerEvents="none" style={[styles.burst, {
        opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }],
      }]}>
        <Ionicons name="heart" size={68} color={travel.inverse} />
      </Animated.View>
    </View> : null}

    {title || body ? <View style={styles.copy}>
      {title ? onOpenPlace ? <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint="Yer detayını açar"
        hitSlop={{ top: 10, bottom: 9, left: 1, right: 1 }} onPress={onOpenPlace}>
        <Text style={styles.title}>{title}</Text>
      </Pressable> : <Text accessibilityRole="header" style={styles.title}>{title}</Text> : null}
      {body ? <Text style={styles.body}>{body}</Text> : null}
    </View> : null}

    {tags.length > 0 || credits.length > 0 ? <View style={styles.metadata}>
      {tags.length ? <View style={styles.tags}>
        {tags.map((tag, index) => <Text key={tag + index} style={styles.tag}>#{tag.toLocaleLowerCase('tr-TR').replace(/[\s#]+/g, '')}</Text>)}
      </View> : null}
      {credits.length ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: creditsOpen }}
        onPress={() => setCreditsOpen((open) => !open)} style={({ pressed }) => [styles.creditButton, pressed && styles.pressed]}>
        <Text style={styles.creditLabel}>Fotoğraf kaynakları</Text>
        <Ionicons name={creditsOpen ? 'chevron-up' : 'chevron-down'} size={12} color={travel.muted} />
      </Pressable> : null}
    </View> : null}
    {creditsOpen ? <View style={styles.credits}>{credits.map((credit) => <PhotoCredit key={credit.attributionUrl} photo={credit} showSubject />)}</View> : null}

    <View style={styles.actions}>
      <CardAction icon={liked ? 'heart' : 'heart-outline'} count={likeCount} selected={liked}
        accessibilityLabel={liked ? 'Beğeniyi kaldır' : 'Beğen'} onPress={onLike} />
      {onComment ? <CardAction icon="chatbubble-outline" count={commentCount} accessibilityLabel="Yorumlar" onPress={onComment} /> : null}
      <CardAction icon="arrow-redo-outline" accessibilityLabel="Paylaş" onPress={onShare} />
      <View style={styles.spacer} />
      <CardAction icon={saved ? 'bookmark' : 'bookmark-outline'} selected={saved} accessibilityLabel={saved ? 'Kayıttan çıkar' : 'Kaydet'} onPress={onSave} />
    </View>
  </View>;
});

function PhotoTile({ photo, location, remaining, position, opensPhoto, onPress, onAccessibleOpen }: {
  photo: CommunityFeedPhoto; location?: string; remaining: number; position?: string; opensPhoto: boolean;
  onPress: () => void; onAccessibleOpen?: () => void;
}) {
  const [failed, setFailed] = useState<ImageSourcePropType>();
  const label = photo.label ?? photo.title ?? location ?? 'Gönderi fotoğrafı';
  return <Pressable accessible={opensPhoto} accessibilityRole={opensPhoto ? 'button' : undefined}
    accessibilityLabel={opensPhoto ? label + ', fotoğrafı aç' : undefined} onAccessibilityTap={onAccessibleOpen}
    onPress={onPress} style={styles.tile}>
    {failed !== photo.source ? <Image source={photo.source} style={styles.fullImage} resizeMode="cover"
      accessible={!opensPhoto} accessibilityLabel={label} onError={() => setFailed(photo.source)} />
      : <Ionicons name="image-outline" size={23} color={travel.faint} />}
    {location ? <View pointerEvents="none" style={styles.photoLocation}>
      <Ionicons name="location" size={12} color={travel.inverse} />
      <Text style={styles.photoLocationText} numberOfLines={1}>{location}</Text>
    </View> : null}
    {remaining ? <View pointerEvents="none" style={styles.remaining}>
      <Text style={styles.remainingText}>+{remaining}</Text>
    </View> : null}
    {position ? <Text style={styles.position}>{position}</Text> : null}
  </Pressable>;
}

function CardAction({ icon, count, selected, accessibilityLabel, onPress }: {
  icon: IconName; count?: number; selected?: boolean; accessibilityLabel: string; onPress: () => void;
}) {
  const countText = count === undefined ? undefined : numberFormat.format(count);
  return <Pressable accessibilityRole="button" accessibilityLabel={countText === undefined ? accessibilityLabel : accessibilityLabel + ', ' + countText}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
    <Ionicons name={icon} size={22} color={selected ? travel.pine : travel.ink} />
    {countText !== undefined ? <Text style={styles.count}>{countText}</Text> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { width: '100%', borderRadius: 21, borderCurve: 'continuous', padding: 10, paddingBottom: 5, gap: 7,
    backgroundColor: '#FBF9FF', borderWidth: 1, borderColor: '#FFFFFFEB', boxShadow: '0px 6px 24px #27194314' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  authorCopy: { flex: 1, minWidth: 0, marginLeft: 2, gap: 2 },
  avatar: { width: 37, height: 37, borderRadius: 19, overflow: 'hidden', backgroundColor: travel.mint,
    alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { color: travel.pine, fontSize: 13, fontWeight: '900' },
  author: { color: travel.ink, fontSize: 14, lineHeight: 17, fontWeight: '900' },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bylineText: { flex: 1, minWidth: 0, color: travel.muted, fontSize: 11.5, lineHeight: 15, fontWeight: '500' },
  followTarget: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  followPill: { borderRadius: 18, backgroundColor: '#EEE5FC', borderWidth: 1, borderColor: '#EEE5FC', flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 9, paddingVertical: 6 },
  following: { backgroundColor: '#FFFFFF8C', borderColor: travel.line },
  followLabel: { color: travel.pine, fontSize: 11.5, fontWeight: '800' },
  followingLabel: { color: travel.ink },
  media: { width: '100%', flexDirection: 'row', gap: 4, overflow: 'hidden' },
  mainPhoto: { flex: 2.55, minWidth: 0, minHeight: 0 },
  sidePhotos: { flex: 1, minWidth: 0, minHeight: 0, gap: 4 },
  tile: { flex: 1, overflow: 'hidden', borderRadius: 12, borderCurve: 'continuous', backgroundColor: travel.subtle,
    justifyContent: 'center', alignItems: 'center' },
  fullImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  photoLocation: { position: 'absolute', bottom: 6, left: 6, maxWidth: '92%', paddingVertical: 3, paddingHorizontal: 6, gap: 3,
    borderRadius: 10, backgroundColor: '#15101DA9', flexDirection: 'row', alignItems: 'center' },
  photoLocationText: { flexShrink: 1, color: travel.inverse, fontSize: 10, lineHeight: 13, fontWeight: '800' },
  remaining: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', backgroundColor: '#17102483' },
  remainingText: { color: travel.inverse, fontSize: 18, fontWeight: '900' },
  position: { position: 'absolute', top: 7, right: 7, overflow: 'hidden', borderRadius: 11, paddingVertical: 4, paddingHorizontal: 9,
    color: travel.inverse, backgroundColor: '#171024B8', fontSize: 11, fontWeight: '800' },
  burst: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  copy: { gap: 3, paddingHorizontal: 1 },
  title: { color: travel.ink, fontSize: 16.5, lineHeight: 20, fontWeight: '900', letterSpacing: -0.32 },
  body: { color: travel.ink, fontSize: 13.2, lineHeight: 18 },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2, columnGap: 6 },
  tags: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { overflow: 'hidden', color: travel.pine, fontSize: 10.5, lineHeight: 14, fontWeight: '800',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10, backgroundColor: '#EEE6FA' },
  creditButton: { minHeight: 31, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 2, marginLeft: 'auto' },
  creditLabel: { color: travel.muted, fontSize: 10.5, fontWeight: '600' },
  credits: { paddingHorizontal: 5, paddingVertical: 3, borderRadius: 9, backgroundColor: '#F4EEFC' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  action: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  count: { color: travel.ink, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  spacer: { flex: 1 },
  pressed: { opacity: 0.68 },
});
