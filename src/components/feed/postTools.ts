import { Share } from 'react-native';
import { profileInitials } from '../../context/DiscoveryContext';
import { getPlaceCoordinates, parsePlaceCoordinates } from '../../data/places';
import type { FeedPost, Place } from '../../data/places';
import { t } from '../../i18n';
import { Alert } from '../../services/appAlert';
import { placeLink, postLink, shareLink } from '../../services/shareLinks';
import type { RemotePost } from '../../services/social/api';

const postByRemote = new WeakMap<RemotePost, FeedPost>();

/** Sunucu gönderisi, cihaz gönderisi biçiminde (aynı nesne için hep aynı sonuç: liste gereksiz yere çizilmez). */
export function remoteToPost(item: RemotePost): FeedPost {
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

/** Herkese açık sunucu gönderisi kendi sayfasıyla, konumlu gönderi yer sayfasıyla paylaşılır; ikisi de yoksa metniyle. */
export async function sharePost(post: FeedPost, place?: Place, remote?: RemotePost) {
  const pageLink = remote?.visibility === 'public' ? postLink(remote.id) : undefined;
  const point = (place && getPlaceCoordinates(place)) ?? remote?.point ?? (post.coordinates ? parsePlaceCoordinates(post.coordinates) : undefined);
  const link = pageLink ?? (point ? placeLink({ name: post.title || place?.name || post.location, subtitle: post.location, point,
    image: remote?.photo ?? undefined }) : undefined);
  if (link) { await shareLink(link, { title: post.title || 'Orvian' }); return; }
  const message = [post.title, post.text, post.location].filter(Boolean).join('\n\n');
  try {
    await Share.share({ message: message || (post.photoUri ? t('Orvian’da bir keşif fotoğrafı') : 'Orvian'), url: post.photoUri });
  } catch {
    Alert.alert(t('Paylaşım açılamadı'), t('Lütfen tekrar dene.'));
  }
}
