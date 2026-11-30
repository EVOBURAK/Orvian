import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const demandApi = 'https://demandapi.booking.com/3.3';
const currencies = new Set(['TRY', 'EUR', 'USD', 'GBP']);
const platforms = new Set(['ios', 'android', 'desktop', 'mobile', 'tablet']);
const oneDay = 86_400_000;

function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(Number(date)) && date.toISOString().slice(0, 10) === value ? Number(date) : NaN;
}

export function validRequest(input, now = Date.now()) {
  if (!input || typeof input !== 'object') return false;
  const { latitude, longitude, checkin, checkout, adults, rooms, currency } = input;
  const first = dateValue(checkin);
  const last = dateValue(checkout);
  const today = Math.floor(now / oneDay) * oneDay;
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    && first >= today - oneDay && last <= today + 500 * oneDay && last - first >= oneDay && last - first <= 90 * oneDay
    && Number.isInteger(adults) && adults >= 1 && adults <= 8 && Number.isInteger(rooms) && rooms >= 1 && rooms <= Math.min(adults, 4)
    && currencies.has(currency);
}

function translation(value) {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  return [value['tr-tr'], value.tr, value['en-gb'], value['en-us'], ...Object.values(value)]
    .find((item) => typeof item === 'string' && item.trim())?.trim() ?? '';
}

function priceFor(item) {
  const total = item.price?.total;
  for (const [field, currency] of [['booker_currency', item.currency?.booker], ['accommodation_currency', item.currency?.accommodation]]) {
    if (Number.isFinite(total?.[field]) && total[field] > 0 && /^[A-Z]{3}$/.test(currency ?? '')) {
      return { total: total[field], currency };
    }
  }
}

export async function lookupStays(stay, config, fetcher = fetch) {
  async function demand(path, body) {
    const response = await fetcher(demandApi + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.token, 'X-Affiliate-Id': config.affiliate, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(7500),
    });
    if (!response.ok) throw new Error('Booking Demand API HTTP ' + response.status);
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error('Booking Demand API yanıt biçimi değişti.');
    return data;
  }

  const found = await demand('/accommodations/search', {
    booker: { country: config.bookerCountry, platform: platforms.has(stay.platform) ? stay.platform : 'mobile' },
    checkin: stay.checkin,
    checkout: stay.checkout,
    coordinates: { latitude: stay.latitude, longitude: stay.longitude, radius: 10 },
    guests: { number_of_adults: stay.adults, number_of_rooms: stay.rooms },
    currency: stay.currency,
    rows: 20,
    sort: { by: 'price', direction: 'ascending' },
  });
  const valid = found.flatMap((item) => {
    const price = priceFor(item);
    return Number.isSafeInteger(item.id) && item.id > 0 && price && /^https:\/\/(?:www\.)?booking\.com\//i.test(item.url ?? '')
      ? [{ id: item.id, url: item.url, ...price }] : [];
  });
  if (!valid.length) return [];
  const details = await demand('/accommodations/details', {
    accommodations: [...new Set(valid.map((item) => item.id))],
    languages: ['tr-tr', 'en-gb'],
  });
  const byId = new Map(details.map((item) => [item.id, item]));
  return valid.flatMap((offer) => {
    const info = byId.get(offer.id);
    const name = translation(info?.name);
    if (!name) return [];
    return [{ ...offer, name, address: translation(info?.location?.address) || undefined }];
  });
}

function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function inputBody(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk.toString('utf8');
    if (data.length > 2048) throw new Error('İstek boyutu aşıldı.');
  }
  return JSON.parse(data);
}

export function createStayRatesServer(config, fetcher = fetch) {
  let active = 0;
  let windowStart = Date.now();
  let count = 0;
  return createServer({ requestTimeout: 20_000 }, async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/stays') return respond(res, 404, { error: 'Konaklama uç noktası bulunamadı.' });
    if (!config.token || !/^\d+$/.test(config.affiliate)) return respond(res, 503, { error: 'Fiyat sağlayıcısı yapılandırılmadı.' });
    if (Date.now() - windowStart >= 60_000) { windowStart = Date.now(); count = 0; }
    if (active >= 4 || count >= 40) return respond(res, 429, { error: 'Biraz sonra tekrar dene.' });
    active++;
    count++;
    try {
      const input = await inputBody(req).catch(() => null);
      if (!validRequest(input)) return respond(res, 400, { error: 'Tarih, konum veya konuk bilgisi geçersiz.' });
      const offers = await lookupStays(input, config, fetcher);
      respond(res, 200, { offers });
    } catch (error) {
      console.error(error instanceof Error ? error.message : 'Fiyat sorgusu başarısız.');
      respond(res, 502, { error: 'Fiyat sağlayıcısı şu anda yanıt vermiyor.' });
    } finally {
      active--;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = {
    token: process.env.BOOKING_DEMAND_TOKEN?.trim() ?? '',
    affiliate: process.env.BOOKING_AFFILIATE_ID?.trim() ?? '',
    bookerCountry: process.env.BOOKING_BOOKER_COUNTRY?.trim().toLowerCase() || 'tr',
  };
  if (!config.token || !/^\d+$/.test(config.affiliate) || !/^[a-z]{2}$/.test(config.bookerCountry)) {
    throw new Error('BOOKING_DEMAND_TOKEN, BOOKING_AFFILIATE_ID ve geçerli bir BOOKING_BOOKER_COUNTRY gerekiyor.');
  }
  const port = Number(process.env.STAY_RATES_PORT || 8787);
  const host = process.env.STAY_RATES_HOST || '127.0.0.1';
  createStayRatesServer(config).listen(port, host, () => console.log('Konaklama ücret servisi ' + host + ':' + port + ' üzerinde hazır.'));
}

