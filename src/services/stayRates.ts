import { Platform } from 'react-native';
import { addDays, daysFromToday, parseISODate, toISODate } from './dates';
import type { GeoPoint } from './geocoding';
import { requestJson } from './request';

export const stayCurrencies = ['TRY', 'EUR', 'USD', 'GBP'] as const;
export type StayCurrency = typeof stayCurrencies[number];
export type StayDates = { checkin: string; checkout: string };
export type StayRequest = StayDates & { adults: number; rooms: number; currency: StayCurrency };
export type StayOffer = {
  id: number;
  name: string;
  address?: string;
  url: string;
  total: number;
  currency: string;
};

export function defaultStayRequest(): StayRequest {
  const tomorrow = addDays(new Date(), 1);
  return { checkin: toISODate(tomorrow), checkout: toISODate(addDays(tomorrow, 2)), adults: 2, rooms: 1, currency: 'TRY' };
}

const endpoint = process.env.EXPO_PUBLIC_STAY_RATES_URL?.trim();
export const stayRatesEnabled = Boolean(endpoint);

export function nightsFor(dates: StayDates) {
  const start = parseISODate(dates.checkin);
  const end = parseISODate(dates.checkout);
  if (!start || !end) return 0;
  return daysFromToday(end) - daysFromToday(start);
}

export function validStay(stay: StayRequest) {
  const first = parseISODate(stay.checkin);
  const last = parseISODate(stay.checkout);
  const nights = nightsFor(stay);
  return Boolean(first && last && daysFromToday(first) >= 0 && nights >= 1 && nights <= 90
    && last <= addDays(new Date(), 500) && Number.isInteger(stay.adults) && stay.adults >= 1 && stay.adults <= 8
    && Number.isInteger(stay.rooms) && stay.rooms >= 1 && stay.rooms <= Math.min(stay.adults, 4)
    && stayCurrencies.includes(stay.currency));
}

export function bookingSearchUrl(destination: string, stay: StayRequest) {
  const query = new URLSearchParams({
    ss: destination,
    checkin: stay.checkin,
    checkout: stay.checkout,
    group_adults: String(stay.adults),
    no_rooms: String(stay.rooms),
    group_children: '0',
    selected_currency: stay.currency,
  });
  return 'https://www.booking.com/searchresults.tr.html?' + query.toString();
}

function validOffer(value: unknown): value is StayOffer {
  if (!value || typeof value !== 'object') return false;
  const offer = value as Partial<StayOffer>;
  return typeof offer.id === 'number' && Number.isSafeInteger(offer.id) && offer.id > 0
    && typeof offer.name === 'string' && Boolean(offer.name.trim())
    && (offer.address === undefined || typeof offer.address === 'string')
    && typeof offer.url === 'string' && /^https:\/\/(?:www\.)?booking\.com\//i.test(offer.url)
    && typeof offer.total === 'number' && Number.isFinite(offer.total) && offer.total > 0
    && typeof offer.currency === 'string' && /^[A-Z]{3}$/.test(offer.currency);
}

export async function getStayRates(point: GeoPoint, stay: StayRequest, signal: AbortSignal): Promise<StayOffer[]> {
  if (!endpoint || !validStay(stay)) throw new Error('Konaklama araması hazır değil.');
  const response = await requestJson<{ offers?: unknown }>(endpoint, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ ...stay, latitude: point.latitude, longitude: point.longitude, platform: Platform.OS }),
  }, 18_000);
  if (!Array.isArray(response.offers)) throw new Error('Konaklama yanıtı alınamadı.');
  return response.offers.filter(validOffer).slice(0, 20);
}

export function formatStayPrice(amount: number, currency: string) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount);
}
