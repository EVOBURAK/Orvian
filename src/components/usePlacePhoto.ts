import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { getBundledNearbyPhoto } from '../data/placeGalleryPhotos';
import type { PlacePhoto } from '../data/placePhotos';
import type { Place } from '../data/places';
import { getPlacePhoto, peekPlacePhoto, placePhotoKey } from '../services/placePhotography';
import { useUserPlacePhotos } from './useUserPlacePhotos';

/*
 * Wikimedia, Android'in varsayılan görsel istemcisini (okhttp) 403 ile geri çevirir; kurallarının istediği gibi uygulama
 * kendini tanıtınca verir. Kaynak nesnesi adres başına bir kez kurulur: her çizimde yenisi görseli yeniden yükletirdi.
 */
const wikimediaHeaders = { 'User-Agent': 'Orvian/1.0 (https://orvian-api.burakhusta.workers.dev; travel app)' };
const identified = new Map<string, ImageSourcePropType>();
function loadable(source: ImageSourcePropType): ImageSourcePropType {
  if (Platform.OS !== 'android' || typeof source !== 'object' || Array.isArray(source)) return source;
  const uri = 'uri' in source ? source.uri : undefined;
  if (!uri || !/^https:\/\/[a-z.]+\.wikimedia\.org\//i.test(uri)) return source;
  const known = identified.get(uri);
  if (known) return known;
  const next = { uri, headers: wikimediaHeaders };
  if (identified.size >= 1_000) identified.clear();
  identified.set(uri, next);
  return next;
}

/** Küçük antik yerlerin Vikipedi görseli çoğu kez boş bir Türkiye konum haritasıdır: fotoğraf sayılmaz. */
function isLocatorMap(source: ImageSourcePropType) {
  return typeof source === 'object' && !Array.isArray(source) && 'uri' in source && /(?:location|locator|relief)[_ -]?(?:location[_ -]?)?map/i.test(source.uri ?? '');
}

export function usePlacePhoto(place: Place, enabled = true): { source?: ImageSourcePropType; credit?: PlacePhoto } {
  const localPhoto = useUserPlacePhotos(place.id)[0];
  const key = placePhotoKey(place);
  const bundled = getBundledNearbyPhoto(place);
  const [found, setFound] = useState<{ key: string; photo: PlacePhoto }>();
  // Önbellekte olan fotoğraf ilk çizimde gelir (kart önce boş, sonra fotoğraflı sıçramaz).
  const photo = bundled ?? (found?.key === key ? found.photo : peekPlacePhoto(place));
  useEffect(() => {
    if (!enabled || localPhoto || bundled || place.photoUri || place.id.startsWith('g-') || peekPlacePhoto(place)) return;
    let current = true;
    void getPlacePhoto(place).then((result) => {
      if (current && result) setFound({ key, photo: result });
    });
    return () => { current = false; };
    // The key tracks the place identity and source references.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, bundled, key, place.photoUri, localPhoto]);
  if (localPhoto) return { source: { uri: localPhoto.uri } };
  if (place.photoUri) return { source: { uri: place.photoUri } };
  if (photo && !isLocatorMap(photo.source)) return { source: loadable(photo.source), credit: photo };
  if (place.imageUrl && !/^https:\/\/(?:commons|upload|thumb)\.wikimedia\.org\//i.test(place.imageUrl)) {
    return { source: { uri: place.imageUrl } };
  }
  return {};
}

