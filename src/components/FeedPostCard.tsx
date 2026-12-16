import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Image, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { ImageSourcePropType } from 'react-native';
import { profileInitials } from '../context/DiscoveryContext';
import { placePhotos } from '../data/placePhotos';
import type { PlacePhoto } from '../data/placePhotos';
import { getPlaceCoordinates } from '../data/places';
import type { FeedPost, Place } from '../data/places';
import type { IconName } from '../icons';
import { shortDate } from '../services/dates';
import { brand, cardShadow, colors, radius, spacing, type } from '../theme';
import { PhotoCredit } from './PhotoCredit';
import { ui } from './ScreenKit';

import { t, tx } from '../i18n';
export type FeedPhotoPreview = { title: string; source: ImageSourcePropType; credit?: PlacePhoto };

type Props = {
  post: FeedPost;
  place?: Place;
  mine: boolean;
  featured: boolean;
  author: string;
  avatarUri?: string;
  accent: string;
  liked: boolean;
  saved: boolean;
  planned: boolean;
  onLike: () => void;
  onSave: () => void;
  onPlan?: () => void;
  onMap?: () => void;
  onRoute?: () => void;
  onDelete?: () => void;
  onPreview: (photo: FeedPhotoPreview) => void;
};

export function FeedPostCard({ post, place, mine, featured, author, avatarUri, accent, liked, saved, planned,
  onLike, onSave, onPlan, onMap, onRoute, onDelete, onPreview }: Props) {
  const [failedPhoto, setFailedPhoto] = useState<unknown>();
  const title = post.title || place?.name || (!mine ? post.location : '');
  const location = title === post.location && place?.region !== post.location ? place?.region : post.location;
  const shownLocation = location === title ? undefined : location;
  const photoTitle = title || 'Keşif fotoğrafı';
  const credit = !post.photoUri && post.placeId ? placePhotos[post.placeId] : undefined;
  const photoKey = post.photoUri ?? credit?.source;
  const photo = photoKey !== failedPhoto ? post.photoUri ? { uri: post.photoUri } : credit?.source : undefined;
  const date = typeof post.createdAt === 'number' ? new Date(post.createdAt) : undefined;
  const byline = mine ? date && Number.isFinite(date.getTime()) ? shortDate(date) : 'Kendi notun' : 'Örnek keşif';
  const photoRatio = post.photoAspectRatio && post.photoAspectRatio > 0
    ? Math.min(1.85, Math.max(1.05, post.photoAspectRatio)) : featured ? 1.38 : 1.62;

  async function share() {
    const point = place && getPlaceCoordinates(place);
    const link = point ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point.latitude + ',' + point.longitude) : undefined;
    try {
      if (post.photoUri && !title && !post.text && await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(post.photoUri, { dialogTitle: 'Keşif fotoğrafını paylaş' });
        return;
      }
      await Share.share({ message: [title, post.text, shownLocation, link].filter(Boolean).join('\n\n') || 'Orvian keşif notu' });
    } catch {
      Alert.alert(t('Paylaşım açılamadı'), t('Tekrar deneyebilirsin.'));
    }
  }

  function options() {
    const actions = [
      ...(onRoute && onMap ? [{ text: 'Haritada gör', onPress: onMap }] : []),
      ...(onDelete ? [{ text: 'Notu sil', onPress: onDelete, style: 'destructive' as const }] : []),
    ];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ title: photoTitle, options: [...actions.map((item) => item.text), 'Vazgeç'],
        cancelButtonIndex: actions.length, destructiveButtonIndex: onDelete ? actions.length - 1 : undefined }, (index) => actions[index]?.onPress());
    } else {
      Alert.alert(photoTitle, undefined, [...actions, { text: 'Vazgeç', style: 'cancel' }], { cancelable: true });
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.byline}>
        <AuthorAvatar uri={avatarUri} initials={mine ? profileInitials(author) : post.initials} tint={post.color} accent={accent} />
        <View style={ui.flex}>
          <Text style={styles.author} numberOfLines={1}>{tx(author)}</Text>
          <Text style={styles.meta}>{tx(byline)}</Text>
        </View>
        {post.routeId ? <View style={styles.routeLabel}>
          <Ionicons name="navigate-outline" size={13} color={brand.goldInk} /><Text style={styles.routeText}>{t('Rota')}</Text>
        </View> : null}
        {onDelete || (onRoute && onMap) ? <CardAction icon="ellipsis-horizontal" label={t('Not seçenekleri')} onPress={options} /> : null}
      </View>

      {photo ? <Pressable accessibilityRole="button" accessibilityLabel={photoTitle + ', fotoğrafı aç'}
        style={[styles.photo, { aspectRatio: photoRatio }]} onPress={() => onPreview({ title: photoTitle, source: photo, credit })}>
        <Image source={photo} style={styles.fill} resizeMode="cover" fadeDuration={100} accessible={false} onError={() => setFailedPhoto(photoKey)} />
      </Pressable> : null}

      {title || shownLocation || post.text || (photo && credit) ? <View style={styles.copy}>
        {title ? <Text accessibilityRole="header" style={[styles.title, featured && styles.featureTitle]}>{tx(title)}</Text> : null}
        {shownLocation ? <View style={styles.location}>
          <Ionicons name="location-outline" size={15} color={brand.goldInk} />
          <Text style={styles.locationText}>{tx(shownLocation)}</Text>
        </View> : null}
        {post.text ? <Text style={styles.note}>{tx(post.text)}</Text> : null}
        {credit && photo ? <PhotoCredit photo={credit} /> : null}
      </View> : null}

      <View style={styles.footer}>
        <View style={styles.group}>
          <CardAction icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Beğeniyi kaldır' : 'Beğen'}
            selected={liked} color={liked ? '#A33C44' : undefined} onPress={onLike} />
          <CardAction icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kaydı kaldır' : 'Kaydet'} selected={saved} onPress={onSave} />
          <CardAction icon="share-outline" label={t('Notu paylaş')} onPress={() => { void share(); }} />
        </View>
        {onPlan || onRoute || onMap ? <View style={styles.group}>
          {onPlan ? <CardAction icon={planned ? 'checkmark-circle' : 'add-circle-outline'} label={planned ? 'Rota durağını kaldır' : 'Rotaya durak ekle'}
            selected={planned} onPress={onPlan} /> : null}
          {onRoute || onMap ? <Pressable accessibilityRole="button" onPress={onRoute ?? onMap}
            style={({ pressed }) => [styles.mapAction, pressed && ui.pressed]}>
            <Ionicons name={onRoute ? 'navigate-outline' : 'map-outline'} size={16} color={brand.navy} />
            <Text style={styles.actionText}>{onRoute ? 'Rotayı aç' : 'Haritada'}</Text>
          </Pressable> : null}
        </View> : null}
      </View>
    </View>
  );
}

function AuthorAvatar({ uri, initials, tint, accent }: { uri?: string; initials: string; tint: string; accent: string }) {
  const [failed, setFailed] = useState<string>();
  return <View accessible={false} style={[styles.avatar, { backgroundColor: tint }]}>
    {uri && failed !== uri ? <Image source={{ uri }} style={styles.fill} onError={() => setFailed(uri)} />
      : <Text style={[styles.initials, { color: accent }]}>{tx(initials)}</Text>}
  </View>;
}

function CardAction({ icon, label, selected, color, onPress }: { icon: IconName; label: string; selected?: boolean; color?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }}
    onPress={onPress} style={({ pressed }) => [styles.iconAction, pressed && ui.pressed]}>
    <Ionicons name={icon} size={21} color={color ?? brand.navy} />
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 600, alignSelf: 'center', backgroundColor: colors.surface, borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, ...cardShadow, shadowOpacity: 0.045, elevation: 1 },
  byline: { paddingLeft: spacing.sm, paddingRight: spacing.xxs, paddingVertical: spacing.xs,
    flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: spacing.xs },
  avatar: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 13, fontWeight: '800' },
  author: { ...type.caption, color: brand.navy, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  routeLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: spacing.xs, paddingHorizontal: 9,
    paddingVertical: 5, borderRadius: radius.pill, backgroundColor: brand.goldWash },
  routeText: { fontSize: 12, fontWeight: '700', color: brand.goldInk },
  photo: { marginHorizontal: spacing.xs, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.paperDeep },
  fill: { width: '100%', height: '100%' },
  copy: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 5 },
  title: { ...type.title, color: brand.navy },
  featureTitle: { fontSize: 26, lineHeight: 30, letterSpacing: -0.4 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locationText: { ...type.caption, flexShrink: 1, color: colors.muted },
  note: { ...type.body, lineHeight: 22, color: colors.ink },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, minHeight: 50, paddingHorizontal: spacing.xs, paddingVertical: 3 },
  group: { flexDirection: 'row', alignItems: 'center' },
  iconAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  mapAction: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: spacing.sm,
    borderRadius: radius.pill, backgroundColor: brand.goldWash },
  actionText: { ...type.caption, fontWeight: '700', color: brand.navy },
});
