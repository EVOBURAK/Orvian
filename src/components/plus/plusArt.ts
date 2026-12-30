import type { ImageRequireSource } from 'react-native';
import type { MapLookId } from '../map/mapLooks';

/*
 * Orvian Plus sayfasının görselleri. Haritalar uygulamanın kendi haritasından çekildi (İstanbul Boğazı, yedi görünüm).
 * Yeni bir görsel gelince yalnız buradaki satır değişir.
 */
export const plusPhotos = {
  hero: require('../../../assets/experience/orvian-entry-lycian.webp') as ImageRequireSource,
  offline: require('../../../assets/experience/veroya-feed-aegean.webp') as ImageRequireSource,
  cat: require('../../../assets/orvian/cat-hello.webp') as ImageRequireSource,
  groups: [require('../../../assets/groups/kamp-k.webp'), require('../../../assets/groups/yuruyus-k.webp'), require('../../../assets/groups/deniz-k.webp')] as ImageRequireSource[],
};

/** Görünümün harita karesi ve seçme düğmesindeki küçük kesiti. */
export const lookArt: Record<MapLookId, { map: ImageRequireSource; small: ImageRequireSource }> = {
  orvian: { map: require('../../../assets/plus/map-orvian.webp'), small: require('../../../assets/plus/look-orvian.webp') },
  atlas: { map: require('../../../assets/plus/map-atlas.webp'), small: require('../../../assets/plus/look-atlas.webp') },
  yayla: { map: require('../../../assets/plus/map-yayla.webp'), small: require('../../../assets/plus/look-yayla.webp') },
  gunbatimi: { map: require('../../../assets/plus/map-gunbatimi.webp'), small: require('../../../assets/plus/look-gunbatimi.webp') },
  gece: { map: require('../../../assets/plus/map-gece.webp'), small: require('../../../assets/plus/look-gece.webp') },
  buzul: { map: require('../../../assets/plus/map-buzul.webp'), small: require('../../../assets/plus/look-buzul.webp') },
  lavanta: { map: require('../../../assets/plus/map-lavanta.webp'), small: require('../../../assets/plus/look-lavanta.webp') },
};
