import type { PlacePhoto } from '../data/placePhotos';
import { getPlaceCoordinates, type Place } from '../data/places';
import { normalizeSearch } from '../data/searchCatalog';
import { requestJson } from './request';

type WikiPage = { title: string; pageimage?: string; coordinates?: { lat: number; lon: number }[]; imageinfo?: WikiImage[] };
type WikiImage = { url?: string; thumburl?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value: string }> };
type CommonsImageClaim = { rank?: string; mainsnak?: { datavalue?: { value?: string } } };
type WikidataImageResponse = { claims?: { P18?: CommonsImageClaim[] } };
type WikiResponse = { query?: { pages?: WikiPage[] } };
const commons = 'https://commons.wikimedia.org';
const headers = { Accept: 'application/json', 'User-Agent': 'Veyora/1.0 (travel discovery)' };
const cache = new Map<string, { expires: number; photo?: PlacePhoto }>();
const pending = new Map<string, Promise<PlacePhoto | undefined>>();
const queue: Array<() => void> = [];
let active = 0;

function runNext() {
  while (active < 2 && queue.length) {
    active += 1;
    queue.shift()?.();
  }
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

export function getPlacePhoto(place: Place): Promise<PlacePhoto | undefined> {
  const key = placePhotoKey(place);
  const stored = cache.get(key);
  if (stored && stored.expires > Date.now()) return Promise.resolve(stored.photo);
  const request = pending.get(key);
  if (request) return request;
  // A fast scroll can mount several windows of rows. Bound the queued lookups.
  if (queue.length >= 18) return Promise.resolve(undefined);
  const task = new Promise<PlacePhoto | undefined>((resolve) => {
    queue.push(() => {
      void resolvePhoto(place).then((photo) => {
        if (cache.size >= 300) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) cache.delete(oldest);
        }
        cache.set(key, { photo, expires: Date.now() + (photo ? 24 * 60 * 60_000 : 30 * 60_000) });
        resolve(photo);
      }).catch(() => {
        cache.set(key, { expires: Date.now() + 60_000 });
        resolve(undefined);
      }).finally(() => {
        pending.delete(key);
        active -= 1;
        runNext();
      });
    });
  });
  pending.set(key, task);
  runNext();
  return task;
}

