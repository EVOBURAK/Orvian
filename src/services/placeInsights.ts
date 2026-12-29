import type { Place } from '../data/places';
import type { GeoPoint } from './geocoding';
import { requestJson } from './request';
import { t } from '../i18n';
import { weekdayName } from '../i18n/dates';

export type PlaceSummary = { extract: string; imageUrl?: string; pageUrl: string };
type WikiSummaryResponse = { extract?: string; thumbnail?: { source?: string }; content_urls?: { mobile?: { page?: string } } };

const summaryCache = new Map<string, PlaceSummary | null>();

/** Kaynak bir Wikipedia makalesiyse kısa özetini ve görselini getirir. */
export async function getPlaceSummary(place: Place, signal?: AbortSignal): Promise<PlaceSummary | null> {
  const match = place.sourceUrl ? /^https:\/\/([a-z]{2,3})\.wikipedia\.org\/wiki\/(.+)$/.exec(place.sourceUrl) : null;
  if (!match) return null;
  const cacheKey = match[1] + ':' + match[2];
  if (summaryCache.has(cacheKey)) return summaryCache.get(cacheKey) ?? null;
  const url = 'https://' + match[1] + '.wikipedia.org/api/rest_v1/page/summary/' + match[2];
  const body = await requestJson<WikiSummaryResponse>(url, { signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly/1.0' } }, 10_000);
  const summary = body.extract ? { extract: body.extract, imageUrl: body.thumbnail?.source, pageUrl: body.content_urls?.mobile?.page ?? place.sourceUrl! } : null;
  summaryCache.set(cacheKey, summary);
  return summary;
}

export type SunTimes = { sunrise: string; sunset: string };
type SunResponse = { daily?: { sunrise?: string[]; sunset?: string[] } };
const sunCache = new Map<string, SunTimes>();

/** Yerin bugünkü gün doğumu ve batımı (yerel saat). */
export async function getSunTimes(point: GeoPoint, signal?: AbortSignal): Promise<SunTimes | null> {
  const key = point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2) + ':' + new Date().toDateString();
  const cached = sunCache.get(key);
  if (cached) return cached;
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + point.latitude + '&longitude=' + point.longitude + '&daily=sunrise,sunset&forecast_days=1&timezone=auto';
  const body = await requestJson<SunResponse>(url, { signal }, 8_000);
  const sunrise = body.daily?.sunrise?.[0]?.slice(11, 16);
  const sunset = body.daily?.sunset?.[0]?.slice(11, 16);
  if (!sunrise || !sunset) return null;
  const value = { sunrise, sunset };
  sunCache.set(key, value);
  return value;
}

/** OpenStreetMap açılış saati metnini okunur hale getirir (temel kalıplar). */
export function readableHours(value: string) {
  const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  if (value.trim() === '24/7') return t('Her gün, 24 saat');
  return value.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (day) => day === 'PH' ? t('Resmî tatil') : weekdayName(days.indexOf(day))).replace(/\boff\b/g, t('kapalı')).replace(/;\s*/g, ' · ');
}
