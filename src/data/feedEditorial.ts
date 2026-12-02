import type { ImageSourcePropType } from 'react-native';
import { placePhotos } from './placePhotos';
import type { PlacePhoto } from './placePhotos';
import type { FeedPost } from './places';

const channels = {
  'veroya-kesif': { author: 'Veroya Keşif', initials: 'VK' },
  'veroya-rotalar': { author: 'Veroya Rotalar', initials: 'VR' },
  'veroya-gezi-notlari': { author: 'Veroya Gezi Notları', initials: 'VG' },
} as const;

export type FeedEditorialCategory = 'discovery' | 'route' | 'tips' | 'experience';
export type FeedEditorialMedia = { source: ImageSourcePropType; label: string; credit?: PlacePhoto };
export type FeedEditorialPost = FeedPost & {
  channelId: keyof typeof channels;
  title: string;
  category: FeedEditorialCategory;
  media: readonly FeedEditorialMedia[];
};

function channelPost(channelId: FeedEditorialPost['channelId'], post: Omit<FeedEditorialPost, 'author' | 'initials' | 'channelId'>): FeedEditorialPost {
  return { ...post, ...channels[channelId], channelId };
}

function placeMedia(placeId: string): FeedEditorialMedia[] {
  const photo = placePhotos[placeId];
  return photo ? [{ source: photo.source, label: photo.subject ?? 'Yer fotoğrafı', credit: photo }] : [];
}

export const editorialFeedPosts: readonly FeedEditorialPost[] = [
  channelPost('veroya-kesif', {
    id: 'feed-capadocia', category: 'discovery', title: 'Kapadokya’da Bir Sabah', location: 'Kapadokya · Nevşehir',
    text: 'Güne peribacalarının arasında başla. Göreme’nin kaya kiliselerini ve Paşabağları’nın patikalarını keşfet.',
    placeId: 'goreme', routeId: 'cappadocia-walk', tags: ['Kapadokya', 'Göreme', 'Gün doğumu'], color: '#EEE4F9',
    media: [
      { source: require('../../assets/experience/veroya-feed-cappadocia.webp'), label: 'Kapadokya’da balonlar · temsili görsel' },
      ...placeMedia('pasabag'),
      ...placeMedia('goreme'),
    ],
  }),
  channelPost('veroya-rotalar', {
    id: 'feed-bafa', category: 'route', title: 'Ege Kıyı Rotası', location: 'İzmir → Bodrum',
    text: 'İzmir’den Bodrum’a uzanan rotada Bafa Gölü kıyısında mola ver. Kapıkırı’daki Herakleia kalıntılarını ve Bodrum Kalesi’ni de rotana ekleyebilirsin.',
    placeId: 'bafa-park', routeId: 'izmir-bodrum', tags: ['Ege', 'Bafa Gölü', 'Bodrum'], color: '#E1EBF2',
    media: [
      { source: require('../../assets/experience/veroya-feed-aegean.webp'), label: 'Ege kıyılarından esinlenen temsili görsel' },
      ...placeMedia('bafa-park'),
    ],
  }),
  channelPost('veroya-gezi-notlari', {
    id: 'feed-spil', category: 'tips', title: 'Spil Dağı’nda gün batımı', location: 'Spil Dağı · Manisa',
    text: 'Gediz Ovası’nın gün batımında renk değiştirmesini izlemek için Spil Dağı’na zaman ayır. Fotoğraf çekeceksen seyir noktasına biraz erken var.',
    placeId: 'spil', tags: ['Manisa', 'Manzara', 'Gün batımı'], color: '#E1EDE8', media: placeMedia('spil'),
  }),
  channelPost('veroya-gezi-notlari', {
    id: 'feed-alps', category: 'experience', title: 'Lauterbrunnen Vadisi’nde yürüyüş', location: 'İsviçre Alpleri',
    text: 'Lauterbrunnen köyünden başlayan vadi yürüyüşünde, yamaçlardan dökülen şelaleler gün boyunca manzaraya eşlik ediyor.',
    placeId: 'lauterbrunnen', routeId: 'alps-view', tags: ['Alpler', 'Yürüyüş', 'Şelale'], color: '#E1E8EF', media: placeMedia('lauterbrunnen'),
  }),
  channelPost('veroya-rotalar', {
    id: 'feed-amalfi', category: 'route', title: 'Amalfi’de kıyıdan meydana', location: 'Amalfi · İtalya',
    text: 'Kıyı yürüyüşünü Amalfi’nin tarihi merkezine bağla. Katedral merdivenleri ve önündeki meydan rotaya kısa bir durak ekliyor.',
    placeId: 'amalfi-cathedral', routeId: 'amalfi-coast', tags: ['Amalfi', 'Mimari', 'Kıyı'], color: '#F1E5DE', media: placeMedia('amalfi-cathedral'),
  }),
];

export const feedStoryHighlights = [
  { placeId: 'bafa-park', label: 'Bafa Gölü' },
  { placeId: 'pasabag', label: 'Kapadokya' },
  { placeId: 'aigai', label: 'Aigai' },
  { placeId: 'bodrum-castle', label: 'Bodrum' },
  { placeId: 'sardes', label: 'Sardes' },
  { placeId: 'spil', label: 'Spil Dağı' },
].flatMap((highlight) => {
  const photo = placePhotos[highlight.placeId];
  return photo ? [{ ...highlight, photo }] : [];
});
