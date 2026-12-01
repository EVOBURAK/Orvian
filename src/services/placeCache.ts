import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Place } from '../data/places';

/**
 * Bölge taramalarının cihazdaki önbelleği: aynı bölgeye dönünce liste anında açılır,
 * arka planda sessizce güncellenir. En son 10 bölge, 7 gün saklanır.
 * Google içeriği şartlar gereği saklanmaz.
 */
// v2: v1 kayıtları OpenStreetMap nokta kayıtları koordinatsız gelirken (eksik/yanlış konumlu) doldurulmuştu.
const PREFIX = 'roamly.nearby.v2:';
const INDEX_KEY = 'roamly.nearby.index.v2';
const MAX_ENTRIES = 24;
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const memory = new Map<string, { savedAt: number; places: Place[] }>();
const clearListeners = new Set<() => void>();

export function onPlaceCacheCleared(listener: () => void) {
  clearListeners.add(listener);
  return () => { clearListeners.delete(listener); };
}

export function areaKey(region: string, point: { latitude: number; longitude: number }, delta: number) {
  return region + '@' + point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2) + '/' + delta.toFixed(2);
}

function storable(places: Place[]) {
  return places.filter((place) => !place.id.startsWith('g-')).map((place) => place.details?.rating || place.details?.photoCredit
    ? { ...place, details: { ...place.details, rating: undefined, photoCredit: undefined } } : place);
}

export async function loadCachedPlaces(key: string): Promise<{ places: Place[]; ageMs: number } | null> {
  const hit = memory.get(key);
  if (hit) return { places: hit.places, ageMs: Date.now() - hit.savedAt };
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; places?: Place[] };
    if (typeof parsed.savedAt !== 'number' || !Array.isArray(parsed.places) || Date.now() - parsed.savedAt > MAX_AGE) return null;
    memory.set(key, { savedAt: parsed.savedAt, places: parsed.places });
    return { places: parsed.places, ageMs: Date.now() - parsed.savedAt };
  } catch {
    return null;
  }
}

export async function saveCachedPlaces(key: string, places: Place[]) {
  const entry = { savedAt: Date.now(), places: storable(places) };
  memory.set(key, entry);
  try {
    const rawIndex = await AsyncStorage.getItem(INDEX_KEY);
    const index = (rawIndex ? JSON.parse(rawIndex) as string[] : []).filter((item) => item !== key);
    index.unshift(key);
    const removed = index.splice(MAX_ENTRIES);
    await AsyncStorage.multiSet([[PREFIX + key, JSON.stringify(entry)], [INDEX_KEY, JSON.stringify(index)]]);
    if (removed.length) await AsyncStorage.multiRemove(removed.map((item) => PREFIX + item));
  } catch {
    // Önbellek yazılamazsa uygulama normal çalışmaya devam eder.
  }
}

export async function clearPlaceCache() {
  memory.clear();
  clearListeners.forEach((listener) => listener());
  try {
    const rawIndex = await AsyncStorage.getItem(INDEX_KEY);
    const index = rawIndex ? JSON.parse(rawIndex) as string[] : [];
    await AsyncStorage.multiRemove([INDEX_KEY, ...index.map((item) => PREFIX + item)]);
  } catch {
    // yok say
  }
}

/**
 * Harita taramalarının ("harita@…") bölge kayıtlarını siler (1 Aralık 2026). Harita bu önbelleği artık kullanmıyor:
 * yerler gömülü Türkiye setinden anında, OSM/Wikidata sonuçları karo önbelleğinden gelir. Bu kayıtlar 24 bölgeye kadar
 * birikip her biri 1.500 yer içerebiliyordu; açılışta hepsi JSON olarak çözülünce telefonda 4–6 sn donma ölçüldü.
 */
export async function pruneMapRegionCache() {
  try {
    const rawIndex = await AsyncStorage.getItem(INDEX_KEY);
    const index = rawIndex ? JSON.parse(rawIndex) as string[] : [];
    const stale = index.filter((item) => item.startsWith('harita@'));
    if (!stale.length) return 0;
    stale.forEach((item) => memory.delete(item));
    await AsyncStorage.multiSet([[INDEX_KEY, JSON.stringify(index.filter((item) => !item.startsWith('harita@')))]]);
    await AsyncStorage.multiRemove(stale.map((item) => PREFIX + item));
    return stale.length;
  } catch {
    return 0;
  }
}

export async function allCachedPlaces({ freshOnly = false }: { freshOnly?: boolean } = {}): Promise<Place[]> {
  try {
    const rawIndex = await AsyncStorage.getItem(INDEX_KEY);
    const index = rawIndex ? JSON.parse(rawIndex) as string[] : [];
    const rows = await AsyncStorage.multiGet(index.map((item) => PREFIX + item));
    const out: Place[] = [];
    for (const [, raw] of rows) {
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as { savedAt?: number; places?: Place[] };
        if (freshOnly && (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > MAX_AGE)) continue;
        if (Array.isArray(parsed.places)) out.push(...parsed.places);
      } catch { /* bozuk kayıt atlanır */ }
    }
    return out;
  } catch {
    return [];
  }
}
