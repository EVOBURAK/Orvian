import AsyncStorage from '@react-native-async-storage/async-storage';

/*
 * MİSAFİR KAYDI (27 Aralık 2026): üye olmadan kullanımda geziler, kayıtlı yerler ve ziyaretler hesapsız bir kayıtta durur.
 * Misafir hesap açar ya da giriş yaparsa kayıt o hesaba geçer; hesapta zaten veri varsa listeler birleştirilir, hiçbir
 * gezi silinmez. Ayrı dosya: AuthContext de cloudBackup da DiscoveryContext'i içeri almadan kullanır.
 */
export const DISCOVERY_KEY = 'roamly.discovery.v1';
export const GUEST_DATA_ID = 'misafir';
const recordKey = (id: string) => DISCOVERY_KEY + ':' + id;

const listFields = ['trips', 'savedPlaceIds', 'plannedPlaceIds', 'savedRouteIds', 'userPlaces', 'savedUserRoutes', 'visitedPlaceIds', 'userPosts',
  'travelPoints', 'catalogPlaces', 'savedPostIds', 'likedPostIds', 'recentSearches'] as const;
type DiscoveryRecord = Record<string, any>;

/** `base` kaydına `extra`'da olup onda olmayanları ekler. Aynı kimlikte `base` kalır. */
export function mergeDiscovery(base: DiscoveryRecord, extra: DiscoveryRecord): DiscoveryRecord {
  const merged: DiscoveryRecord = { ...base };
  const id = (value: any) => value?.id ?? JSON.stringify(value);
  for (const field of listFields) {
    const added = extra[field];
    if (!Array.isArray(added) || !added.length) continue;
    const items: any[] = Array.isArray(base[field]) ? base[field] : [];
    const known = new Set(items.map(id));
    merged[field] = [...items, ...added.filter((value) => !known.has(id(value)))];
  }
  // Ziyaret tarihleri: iki kayıttaki de kalır, aynı yerde `base`.
  if (extra.travelMemory?.visits) {
    merged.travelMemory = { ...extra.travelMemory, ...base.travelMemory, visits: { ...extra.travelMemory.visits, ...base.travelMemory?.visits } };
  }
  return merged;
}

/** Bir kaydı diğerine ekler ve kaynağı siler. */
async function moveRecord(from: string, to: string) {
  const source = await AsyncStorage.getItem(recordKey(from));
  if (!source) return;
  const own = await AsyncStorage.getItem(recordKey(to));
  await AsyncStorage.setItem(recordKey(to), own ? JSON.stringify(mergeDiscovery(JSON.parse(own), JSON.parse(source))) : source);
  await AsyncStorage.removeItem(recordKey(from));
}

/** Misafir kaydını hesaba taşır; taşınan kayıt silinir (sonraki misafir boş başlar). */
export const adoptGuestData = (accountId: string) => moveRecord(GUEST_DATA_ID, accountId);
/** Hesabı kapanan kişinin gezileri üye olmadan kullanımda kalır (yaş adımı). */
export const keepAsGuestData = (accountId: string) => moveRecord(accountId, GUEST_DATA_ID);
