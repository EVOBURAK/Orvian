import AsyncStorage from '@react-native-async-storage/async-storage';
import { deletePhoto, relinkPhotoUris, storePhoto } from './localPhotos';

export type UserPlacePhoto = { uri: string; addedAt: number };
type PhotoCollection = Record<string, UserPlacePhoto[]>;

const storageKey = 'roamly.placePhotos.v1';
const noPhotos: readonly UserPlacePhoto[] = [];
const listeners = new Map<string, Set<() => void>>();
let collection: PhotoCollection = {};
let initialRead: Promise<void> | undefined;
let writes: Promise<void> = Promise.resolve();

function loadCollection() {
  initialRead ??= AsyncStorage.getItem(storageKey).then((raw) => {
    if (!raw) return;
    let saved: unknown;
    try {
      saved = JSON.parse(relinkPhotoUris(raw));
    } catch {
      return;
    }
    if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return;
    collection = Object.fromEntries(Object.entries(saved).flatMap(([placeId, photos]) => {
      if (!Array.isArray(photos)) return [];
      const valid = photos.filter((item): item is UserPlacePhoto => item && typeof item.uri === 'string' && Number.isFinite(item.addedAt));
      return valid.length ? [[placeId, valid]] : [];
    }));
    for (const placeId of listeners.keys()) notify(placeId);
  }).catch((error) => { initialRead = undefined; throw error; });
  return initialRead;
}

function notify(placeId: string) {
  listeners.get(placeId)?.forEach((listener) => listener());
}

function write(operation: () => Promise<void>) {
  const result = writes.then(async () => {
    await loadCollection();
    await operation();
  });
  writes = result.catch(() => undefined);
  return result;
}

async function save(next: PhotoCollection) {
  await AsyncStorage.setItem(storageKey, JSON.stringify(next));
  collection = next;
}

export function getUserPlacePhotos(placeId: string): readonly UserPlacePhoto[] {
  return Object.hasOwn(collection, placeId) ? collection[placeId] : noPhotos;
}

export function subscribeToUserPlacePhotos(placeId: string, listener: () => void) {
  const group = listeners.get(placeId) ?? new Set<() => void>();
  group.add(listener);
  listeners.set(placeId, group);
  void loadCollection().catch(() => undefined);
  return () => {
    group.delete(listener);
    if (!group.size) listeners.delete(placeId);
  };
}

export function addUserPlacePhoto(placeId: string, source: string) {
  return write(async () => {
    const uri = storePhoto(source);
    try {
      await save({ ...collection, [placeId]: [{ uri, addedAt: Date.now() }, ...getUserPlacePhotos(placeId)] });
    } catch (error) {
      deletePhoto(uri);
      throw error;
    }
    notify(placeId);
  });
}

export function removeUserPlacePhoto(placeId: string, uri: string) {
  return write(async () => {
    const photos = getUserPlacePhotos(placeId);
    if (!photos.some((photo) => photo.uri === uri)) return;
    const next = { ...collection };
    const remaining = photos.filter((photo) => photo.uri !== uri);
    if (remaining.length) next[placeId] = remaining;
    else delete next[placeId];
    await save(next);
    deletePhoto(uri);
    notify(placeId);
  });
}

export function removeUserPlaceGallery(placeId: string) {
  return write(async () => {
    const photos = getUserPlacePhotos(placeId);
    if (!photos.length) return;
    const next = { ...collection };
    delete next[placeId];
    await save(next);
    for (const photo of photos) deletePhoto(photo.uri);
    notify(placeId);
  });
}

export function clearUserPlacePhotos() {
  return write(async () => {
    const old = collection;
    await AsyncStorage.removeItem(storageKey);
    collection = {};
    for (const [placeId, photos] of Object.entries(old)) {
      for (const photo of photos) deletePhoto(photo.uri);
      notify(placeId);
    }
  });
}
