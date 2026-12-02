import { useCallback, useSyncExternalStore } from 'react';
import { getUserPlacePhotos, subscribeToUserPlacePhotos } from '../services/placePhotoCollection';

export function useUserPlacePhotos(placeId: string) {
  const subscribe = useCallback((listener: () => void) => subscribeToUserPlacePhotos(placeId, listener), [placeId]);
  const getSnapshot = useCallback(() => getUserPlacePhotos(placeId), [placeId]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
