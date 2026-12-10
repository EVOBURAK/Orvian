import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { getBundledNearbyPhoto } from '../data/placeGalleryPhotos';
import type { PlacePhoto } from '../data/placePhotos';
import type { Place } from '../data/places';
import { getPlacePhoto, peekPlacePhoto, placePhotoKey } from '../services/placePhotography';
import { useUserPlacePhotos } from './useUserPlacePhotos';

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
  if (photo) return { source: photo.source, credit: photo };
  if (place.imageUrl && !/^https:\/\/(?:commons|upload|thumb)\.wikimedia\.org\//i.test(place.imageUrl)) {
    return { source: { uri: place.imageUrl } };
  }
  return {};
}

