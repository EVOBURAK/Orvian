import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'react-native';
import type { Place } from '../data/places';
import { popularityOf } from '../data/popularity';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import { openStreetMapTileCount, prefetchOpenStreetMapArea } from './osmPlaces';
import { flushTileWrites } from './tileCache';
import { prefetchWikidataArea, wikidataTileCount } from './wikidataPlaces';

/*
 * Bölgeyi çevrimdışına indirme. Apple/Google harita ALTLIĞI indirilemez (sağlayıcı izin vermiyor); indirilen,
 * haritanın üstündeki her şeydir:
 *  - OpenStreetMap ayrıntı karoları (0,2°): tarihî yerler, müzeler, seyir noktaları — cihazda 45 güne kadar.
 *  - Wikidata karoları (0,5°): ören yerleri, kaleler, fotoğraf bağlantıları — 90 güne kadar.
 *  - Yer fotoğrafları (en çok 120): görüntü önbelleğine alınır. Cihaz yer açmak için silebilir.
 * Gömülü Türkiye veri seti zaten internetsiz çalışır; bu indirme onun üstüne OSM'nin ayrıntısını ve fotoğrafları ekler.
 */

export type OfflineArea = { id: string; name: string; area: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }; at: number; places: number; photos: number };
export type OfflineProgress = { phase: 'places' | 'photos' | 'done'; done: number; total: number };

const STORAGE_KEY = 'roamly.offline-areas.v1';
/** İndirilebilecek en büyük alan (derece). Daha büyüğü yüzlerce karo eder; kullanıcıdan yakınlaşması istenir. */
export const MAX_OFFLINE_SPAN = 1.2;
const MAX_PHOTOS = 120;

export async function listOfflineAreas(): Promise<OfflineArea[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as OfflineArea[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function remember(entry: OfflineArea) {
  const list = (await listOfflineAreas()).filter((item) => item.id !== entry.id);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([entry, ...list].slice(0, 20))).catch(() => undefined);
}

export async function forgetOfflineArea(id: string) {
  const list = (await listOfflineAreas()).filter((item) => item.id !== id);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list)).catch(() => undefined);
}

/** Alanın indirilmesi kaç karo sürer (ilerleme çubuğu için). */
export function offlineTileCount(area: OfflineArea['area']) {
  return openStreetMapTileCount(area) + wikidataTileCount(area);
}

export async function downloadArea(name: string, area: OfflineArea['area'], options: { signal?: AbortSignal; onProgress?: (progress: OfflineProgress) => void } = {}) {
  const { signal, onProgress } = options;
  const span = Math.max(area.latitudeDelta, area.longitudeDelta);
  if (span > MAX_OFFLINE_SPAN) throw new Error('Bölge çok büyük: indirmek için biraz yakınlaş.');
  const tiles = offlineTileCount(area);
  let done = 0;
  const tick = () => { done += 1; onProgress?.({ phase: 'places', done: Math.min(done, tiles), total: tiles }); };
  onProgress?.({ phase: 'places', done: 0, total: tiles });

  // 1) Yer karoları (iki kaynak paralel; biri düşerse diğeri yine iner).
  const [osm, wiki] = await Promise.allSettled([
    prefetchOpenStreetMapArea(area, { signal, onTile: tick }),
    prefetchWikidataArea(area, { signal, onTile: tick }),
  ]);
  if (signal?.aborted) throw new Error('İndirme durduruldu.');
  if (osm.status === 'rejected' && wiki.status === 'rejected') throw new Error('Yer kaynaklarına ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.');

  // 2) Fotoğraflar: önce en çok gidilen yerler.
  const places: Place[] = [
    ...(wiki.status === 'fulfilled' ? wiki.value.places : []),
    ...offlinePlacesIn(area, name, 800),
    ...(osm.status === 'fulfilled' ? osm.value.places : []),
  ];
  const seen = new Set<string>();
  const urls = places
    .sort((a, b) => popularityOf(b) - popularityOf(a))
    .flatMap((place) => (place.imageUrl && !seen.has(place.imageUrl) ? (seen.add(place.imageUrl), [place.imageUrl]) : []))
    .slice(0, MAX_PHOTOS);
  let photos = 0;
  let next = 0;
  onProgress?.({ phase: 'photos', done: 0, total: urls.length });
  const worker = async () => {
    while (next < urls.length && !signal?.aborted) {
      const url = urls[next];
      next += 1;
      if (await Image.prefetch(url).catch(() => false)) photos += 1;
      onProgress?.({ phase: 'photos', done: next, total: urls.length });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  await flushTileWrites();
  if (signal?.aborted) throw new Error('İndirme durduruldu.');

  const entry: OfflineArea = {
    id: area.latitude.toFixed(2) + ',' + area.longitude.toFixed(2) + ',' + span.toFixed(2),
    name, area, at: Date.now(), places: new Set(places.map((place) => place.id)).size, photos,
  };
  await remember(entry);
  onProgress?.({ phase: 'done', done: 1, total: 1 });
  return entry;
}
