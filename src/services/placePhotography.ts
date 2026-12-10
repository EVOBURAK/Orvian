import type { PlacePhoto } from '../data/placePhotos';
import { getPlaceCoordinates, type Place } from '../data/places';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeSearch } from '../data/searchCatalog';
import { requestJson } from './request';
import { apiBase } from './social/api';

type WikiPage = { title: string; pageimage?: string; coordinates?: { lat: number; lon: number }[]; imageinfo?: WikiImage[] };
type WikiImage = { url?: string; thumburl?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value: string }> };
type CommonsImageClaim = { rank?: string; mainsnak?: { datavalue?: { value?: string } } };
type WikidataImageResponse = { claims?: { P18?: CommonsImageClaim[] } };
type WikiResponse = { query?: { pages?: WikiPage[] } };
const commons = 'https://commons.wikimedia.org';
const headers = { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (travel discovery)' };
const cache = new Map<string, { expires: number; photo?: PlacePhoto }>();
const pending = new Map<string, Promise<PlacePhoto | undefined>>();
const queue: Array<() => void> = [];
let active = 0;

function runNext() {
  while (active < 4 && queue.length) {
    active += 1;
    // En son istenen önce: kaydırınca ekrandaki kartlar, çoktan geçilenlerden önce gelir.
    queue.pop()?.();
  }
}

/*
 * KALICI ÖNBELLEK (8 Aralık 2026): çözülen fotoğraflar eskiden yalnız bellekteydi; uygulama her açılışta aynı yerler
 * için Wikimedia'ya yeniden 2–5 istek atıyordu. Artık cihazda 30 gün saklanır (en çok 1500 yer), açılışta tek okuma.
 */
const storageKey = 'orvian.place-photos.v1';
type StoredPhoto = { u: string; a: string; l: string; lu: string; p: string; s?: string } | null;
let storedLoad: Promise<void> | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
function loadStored() {
  storedLoad ??= AsyncStorage.getItem(storageKey).then((raw) => {
    if (!raw) return;
    const saved = JSON.parse(raw) as Record<string, [number, StoredPhoto]>;
    const now = Date.now();
    for (const [key, [expires, item]] of Object.entries(saved)) {
      if (expires < now || cache.has(key)) continue;
      cache.set(key, { expires, photo: item ? { source: { uri: item.u }, author: item.a, license: item.l, licenseUrl: item.lu, attributionUrl: item.p, subject: item.s } : undefined });
    }
  }).catch(() => undefined);
  return storedLoad;
}
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    const now = Date.now();
    const entries = [...cache.entries()].filter(([, value]) => value.expires > now).slice(-1500);
    const out: Record<string, [number, StoredPhoto]> = {};
    for (const [key, { expires, photo }] of entries) {
      const uri = photo && typeof photo.source === 'object' && photo.source && 'uri' in photo.source ? photo.source.uri : undefined;
      out[key] = [expires, photo && uri ? { u: uri, a: photo.author, l: photo.license, lu: photo.licenseUrl, p: photo.attributionUrl, s: photo.subject } : null];
    }
    void AsyncStorage.setItem(storageKey, JSON.stringify(out)).catch(() => undefined);
  }, 2_500);
}
function remember(key: string, photo: PlacePhoto | undefined, days: number) {
  if (cache.size >= 2000) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { photo, expires: Date.now() + days * 86_400_000 });
  scheduleSave();
}

/*
 * SUNUCUDAN TOPLU ÇÖZÜM: 30 ms içinde istenen yerler (en çok 30) tek istekte Orvian sunucusuna gider; sunucu Wikimedia'nın
 * toplu uçlarını kullanır, sonucu herkes için 30 gün saklar ve kullanıcıların o yere yüklediği fotoğrafları da bilir.
 * Sunucu yoksa ya da cevap vermezse eski yol (cihazdan Wikimedia) kullanılır.
 */
type BatchItem = { place: Place; key: string; resolve: (photo: PlacePhoto | undefined) => void };
let batch: BatchItem[] = [];
let batchTimer: ReturnType<typeof setTimeout> | undefined;
let serverDownUntil = 0;
type ServerPhoto = { url: string; author: string; license: string; licenseUrl?: string; page?: string; user?: boolean } | null;

function describe(place: Place) {
  const point = getPlaceCoordinates(place);
  const wiki = place.sourceUrl?.match(/^https:\/\/([a-z-]{2,12})\.wikipedia\.org\/wiki\/([^?#]+)$/i);
  return {
    key: placePhotoKey(place), id: place.id, name: place.name, file: fileFromCommonsUrl(place.imageUrl),
    wikidata: place.details?.wikidata ?? place.id.match(/^wd-(Q\d+)$/)?.[1] ?? place.sourceUrl?.match(/^https:\/\/www\.wikidata\.org\/wiki\/(Q\d+)$/)?.[1],
    wiki: wiki ? wiki[1] + ':' + decodeURIComponent(wiki[2]) : undefined, type: place.typeLabel ?? place.category,
    lat: point?.latitude, lon: point?.longitude,
  };
}

async function flushBatch() {
  batchTimer = undefined;
  const items = batch.splice(0, 30);
  if (batch.length) batchTimer = setTimeout(() => { void flushBatch(); }, 0);
  if (!items.length) return;
  try {
    const body = await requestJson<{ photos?: Record<string, ServerPhoto> }>(apiBase + '/v1/photos', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ places: items.map(({ place }) => describe(place)) }),
    }, 12_000);
    const photos = body.photos ?? {};
    for (const item of items) {
      const found = photos[item.key];
      const photo = found ? { source: { uri: found.url }, author: found.author, license: found.license, subject: item.place.name,
        licenseUrl: found.licenseUrl ?? found.page ?? found.url, attributionUrl: found.page ?? found.url } : undefined;
      remember(item.key, photo, photo ? 30 : 2);
      item.resolve(photo);
    }
  } catch {
    // Sunucu düştü: bu ve sonraki 2 dk'lık istekler cihazdan çözülür.
    serverDownUntil = Date.now() + 120_000;
    for (const item of items) void resolveLocally(item.place, item.key).then(item.resolve);
  }
}

function resolveLocally(place: Place, key: string): Promise<PlacePhoto | undefined> {
  return new Promise<PlacePhoto | undefined>((resolve) => {
    queue.push(() => {
      void resolvePhoto(place).then((photo) => {
        remember(key, photo, photo ? 30 : 1);
        resolve(photo);
      }).catch(() => {
        cache.set(key, { expires: Date.now() + 60_000 });
        resolve(undefined);
      }).finally(() => {
        active -= 1;
        runNext();
      });
    });
    // Çok hızlı kaydırmada eski istekler düşer (ama önbelleğe "yok" diye yazılmaz, sonra yeniden istenebilir).
    while (queue.length > 40) queue.shift();
    runNext();
  });
}

function mediaWiki(origin: string, params: Record<string, string>) {
  const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...params });
  return requestJson<WikiResponse>(origin + '/w/api.php?' + query.toString(), { headers }, 4_500)
    .then((body) => body.query?.pages ?? []).catch(() => []);
}

function readableText(value: string | undefined) {
  return value?.replace(/<[^>]*>/g, '').replace(/&(?:nbsp|amp|quot|#39);/g, (entity) =>
    ({ '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#39;': "'" })[entity] ?? '').replace(/\s+/g, ' ').trim();
}

function creditedPhoto(page: WikiPage, subject: string): PlacePhoto | undefined {
  const image = page.imageinfo?.[0];
  const metadata = image?.extmetadata;
  const license = readableText(metadata?.LicenseShortName?.value);
  const licenseUrl = metadata?.LicenseUrl?.value;
  const author = readableText(metadata?.Artist?.value) || readableText(metadata?.Credit?.value);
  const uri = image?.thumburl ?? image?.url;
  const sourcePage = image?.descriptionurl;
  if (!license || !/^(CC BY(?:-SA)?(?:\s|$)|CC0|Public domain)/i.test(license) ||
      !uri || !/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(uri) || !/^image\/(?:jpeg|png|webp)$/i.test(image?.mime ?? '') ||
      !sourcePage || !/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/i.test(sourcePage)) return undefined;
  if (!author && /^CC BY/i.test(license)) return undefined;
  return {
    source: { uri }, author: author ?? 'Wikimedia Commons', subject, license,
    licenseUrl: licenseUrl?.startsWith('https://creativecommons.org/') ? licenseUrl : sourcePage,
    attributionUrl: sourcePage,
  };
}

function fileFromCommonsUrl(raw?: string) {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return undefined;
    if (url.hostname === 'commons.wikimedia.org') {
      const title = url.pathname.match(/^\/wiki\/(?:Special:FilePath\/|File:)(.+)$/i)?.[1];
      return title ? decodeURIComponent(title) : undefined;
    }
    if (url.hostname === 'upload.wikimedia.org' || url.hostname === 'thumb.wikimedia.org') {
      const parts = url.pathname.split('/');
      const commonsIndex = parts.indexOf('commons');
      if (commonsIndex < 0) return undefined;
      const position = parts[commonsIndex + 1] === 'thumb' ? commonsIndex + 4 : commonsIndex + 3;
      return parts[position] ? decodeURIComponent(parts[position]) : undefined;
    }
  } catch { return undefined; }
  return undefined;
}

const imageProps = { prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '640',
  iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl' };
async function fetchFile(file: string, subject: string) {
  const [page] = await mediaWiki(commons, { ...imageProps, redirects: '1', titles: 'File:' + file.replace(/^File:/i, '') });
  return page ? creditedPhoto(page, subject) : undefined;
}

function longNameMatches(candidate: string, name: string) {
  const expected = normalizeSearch(name).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const actual = normalizeSearch(candidate).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  return actual === expected || (expected.length >= 10 && expected.includes(' ') && (' ' + actual + ' ').includes(' ' + expected + ' '));
}

async function findWikidataPhoto(place: Place) {
  const id = place.details?.wikidata ?? place.id.match(/^wd-(Q\d+)$/)?.[1] ?? place.sourceUrl?.match(/^https:\/\/www\.wikidata\.org\/wiki\/(Q\d+)$/)?.[1];
  if (!id || !/^Q\d{1,12}$/.test(id)) return undefined;
  const query = new URLSearchParams({ action: 'wbgetclaims', entity: id, property: 'P18', format: 'json' });
  const result = await requestJson<WikidataImageResponse>('https://www.wikidata.org/w/api.php?' + query.toString(), { headers }, 4_500)
    .catch(() => undefined);
  const claims = result?.claims?.P18 ?? [];
  const claim = claims.find((item) => item.rank === 'preferred') ?? claims.find((item) => item.rank !== 'deprecated');
  const filename = claim?.mainsnak?.datavalue?.value;
  return typeof filename === 'string' ? fetchFile(filename, place.name) : undefined;
}

async function resolvePhoto(place: Place): Promise<PlacePhoto | undefined> {
  const file = fileFromCommonsUrl(place.imageUrl);
  if (file) {
    const photo = await fetchFile(file, place.name);
    if (photo) return photo;
  }

  const identifiedPhoto = await findWikidataPhoto(place);
  if (identifiedPhoto) return identifiedPhoto;

  const wiki = place.sourceUrl?.match(/^https:\/\/([a-z-]{2,12})\.wikipedia\.org\/wiki\/([^?#]+)$/i);
  if (wiki) {
    const [article] = await mediaWiki('https://' + wiki[1] + '.wikipedia.org', {
      prop: 'pageimages', piprop: 'name', pilicense: 'free', redirects: '1', titles: decodeURIComponent(wiki[2]),
    });
    if (article?.pageimage) {
      const photo = await fetchFile(article.pageimage, place.name);
      if (photo) return photo;
    }
  }

  const point = getPlaceCoordinates(place);
  if (!point || place.category === 'Konaklama' || place.id.startsWith('g-')) return undefined;
  const language = place.country === 'Türkiye' || place.locality?.countryCode === 'TR' ? 'tr' : 'en';
  const articles = await mediaWiki('https://' + language + '.wikipedia.org', {
    generator: 'geosearch', ggscoord: point.latitude.toFixed(4) + '|' + point.longitude.toFixed(4), ggsradius: '900',
    ggslimit: '12', ggsnamespace: '0', prop: 'pageimages', piprop: 'name', pilicense: 'free',
  });
  const match = articles.find((page) => page.pageimage && longNameMatches(page.title, place.name));
  if (match?.pageimage) return fetchFile(match.pageimage, place.name);

  const specificName = place.name.replace(/["\\]/g, ' ').trim();
  if (!specificName.includes(' ') || specificName.length < 12) return undefined;
  const nearbyFiles = await mediaWiki(commons, {
    ...imageProps, generator: 'search', gsrnamespace: '6', gsrlimit: '4',
    gsrsearch: 'nearcoord:1km,' + point.latitude.toFixed(4) + ',' + point.longitude.toFixed(4) + ' intitle:"' + specificName + '"',
  });
  for (const item of nearbyFiles) {
    if (!longNameMatches(item.title.replace(/^File:|[.][A-Za-z]+$/gi, ''), place.name)) continue;
    const photo = creditedPhoto(item, place.name);
    if (photo) return photo;
  }
  return undefined;
}

export function placePhotoKey(place: Place) {
  return [place.id, place.name, place.sourceUrl, place.imageUrl, place.details?.wikidata].join('|');
}

/** Önbellekte varsa hemen (eşzamanlı) döner: kart ilk çizimde fotoğrafla gelir, "boş → fotoğraf" sıçraması olmaz. */
export function peekPlacePhoto(place: Place): PlacePhoto | undefined {
  const stored = cache.get(placePhotoKey(place));
  return stored && stored.expires > Date.now() ? stored.photo : undefined;
}

/** Çözümü sürecek yer: kullanıcı yeni fotoğraf yükleyince o yerin önbelleği silinir. */
export function forgetPlacePhoto(place: Place) {
  cache.delete(placePhotoKey(place));
  scheduleSave();
}

export async function getPlacePhoto(place: Place): Promise<PlacePhoto | undefined> {
  const key = placePhotoKey(place);
  await loadStored();
  const stored = cache.get(key);
  if (stored && stored.expires > Date.now()) return stored.photo;
  const request = pending.get(key);
  if (request) return request;
  const task = apiBase && Date.now() > serverDownUntil
    ? new Promise<PlacePhoto | undefined>((resolve) => {
      batch.push({ place, key, resolve });
      if (batch.length >= 30) { if (batchTimer) clearTimeout(batchTimer); void flushBatch(); }
      else batchTimer ??= setTimeout(() => { void flushBatch(); }, 30);
    })
    : resolveLocally(place, key);
  pending.set(key, task);
  void task.finally(() => pending.delete(key));
  return task;
}

void loadStored();

