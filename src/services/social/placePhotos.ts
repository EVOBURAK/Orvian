import { useCallback, useEffect, useState } from 'react';
import type { Place } from '../../data/places';
import { getPlaceCoordinates } from '../../data/places';
import { forgetPlacePhoto } from '../placePhotography';
import { api, apiEnabled, uploadPhoto } from './api';

/*
 * TOPLULUK FOTOĞRAFLARI (8 Aralık 2026): kullanıcı bir yere (ör. Spil Dağı) fotoğraf ekleyip "herkesle paylaş" derse
 * fotoğraf sunucuya yüklenir ve o yerin kimliğine bağlanır. Herkes o yerin ayrıntısında görür; yerin Wikimedia
 * fotoğrafı yoksa kartlarda da bu fotoğraf kullanılır. Kendi fotoğrafını silebilir, başkasınınkini şikâyet edebilirsin.
 */
export type CommunityPhoto = {
  id: string; place: string; url: string; createdAt: number; mine: boolean;
  author: { id: string; name: string; handle: string; avatar: string | null };
};

const cache = new Map<string, { at: number; photos: CommunityPhoto[] }>();
const listeners = new Map<string, Set<() => void>>();
const notify = (placeId: string) => listeners.get(placeId)?.forEach((listener) => listener());

export async function loadCommunityPhotos(placeId: string, force = false) {
  const cached = cache.get(placeId);
  if (!force && cached && Date.now() - cached.at < 5 * 60_000) return cached.photos;
  const result = await api<{ photos: CommunityPhoto[] }>('/v1/places/' + encodeURIComponent(placeId) + '/photos', { auth: true, timeoutMs: 10_000 });
  cache.set(placeId, { at: Date.now(), photos: result.photos });
  notify(placeId);
  return result.photos;
}

export async function shareCommunityPhoto(place: Place, uri: string) {
  const media = await uploadPhoto(uri);
  const point = getPlaceCoordinates(place);
  const result = await api<{ photo: CommunityPhoto }>('/v1/places/' + encodeURIComponent(place.id) + '/photos', {
    method: 'POST', body: { media: media.id, name: place.name, lat: point?.latitude, lon: point?.longitude },
  });
  const current = cache.get(place.id)?.photos ?? [];
  cache.set(place.id, { at: Date.now(), photos: [result.photo, ...current] });
  forgetPlacePhoto(place);
  notify(place.id);
  return result.photo;
}

export async function deleteCommunityPhoto(placeId: string, photoId: string) {
  await api('/v1/place-photos/' + encodeURIComponent(photoId), { method: 'DELETE' });
  const current = cache.get(placeId)?.photos ?? [];
  cache.set(placeId, { at: Date.now(), photos: current.filter((photo) => photo.id !== photoId) });
  notify(placeId);
}

export function useCommunityPhotos(placeId: string, enabled = true) {
  const [photos, setPhotos] = useState<CommunityPhoto[]>(() => cache.get(placeId)?.photos ?? []);
  const sync = useCallback(() => setPhotos(cache.get(placeId)?.photos ?? []), [placeId]);
  useEffect(() => {
    sync();
    const group = listeners.get(placeId) ?? new Set<() => void>();
    group.add(sync);
    listeners.set(placeId, group);
    if (enabled && apiEnabled) void loadCommunityPhotos(placeId).catch(() => undefined);
    return () => { group.delete(sync); if (!group.size) listeners.delete(placeId); };
  }, [enabled, placeId, sync]);
  return photos;
}
