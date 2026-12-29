import { requestJson } from './request';
import { searchCatalog } from '../data/searchCatalog';
import { isInTurkey } from '../data/turkeyBorder';
import { distanceMeters } from './mapGeometry';

export type GeoPoint = { latitude: number; longitude: number };
export type LocationResult = {
  id: string;
  name: string;
  subtitle: string;
  fullName: string;
  point: GeoPoint;
  country: string;
  /** Sonuç türüne göre simge (işletme, sokak, mahalle…). */
  icon?: string;
  /** Tür ("Müze", "Lokanta") ve bulunduğu yer ("Kaleiçi · Antalya"); `subtitle` ikisinin birleşimidir. */
  label?: string;
  area?: string;
};

type NominatimResult = {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  address?: Record<string, string>;
};

const endpoint = process.env.EXPO_PUBLIC_GEOCODER_URL || 'https://nominatim.openstreetmap.org/search';
/** Aynı sunucunun ters araması (koordinattan adres). */
export const reverseEndpoint = endpoint.replace(/\/search\/?$/, '/reverse');
const searchCache = new Map<string, LocationResult[]>();
const cacheLimit = 64;
let lastSearchAt = 0;
let searchQueue: Promise<void> = Promise.resolve();

function waitForSearchSlot(signal?: AbortSignal) {
  const next = searchQueue.then(async () => {
    if (signal?.aborted) return;
    const wait = Math.max(0, 1_000 - (Date.now() - lastSearchAt));
    if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
    if (!signal?.aborted) lastSearchAt = Date.now();
  });
  searchQueue = next.catch(() => undefined);
  return next;
}

export async function searchGlobalLocations(query: string, signal?: AbortSignal): Promise<LocationResult[]> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) return [];
  const cacheKey = cleanQuery.normalize('NFC').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  await waitForSearchSlot(signal);
  if (signal?.aborted) throw new Error('Arama iptal edildi.');
  const url = endpoint + '?format=jsonv2&addressdetails=1&limit=6&countrycodes=tr&accept-language=tr,en&q=' + encodeURIComponent(cleanQuery);
  const records = await requestJson<NominatimResult[]>(url, {
    signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' },
  }, 7_000);
  const results = records.map((record) => {
    const address = record.address ?? {};
    const name = record.name || address.city || address.town || address.village || address.county || record.display_name.split(',')[0];
    const rest = record.display_name.split(',').slice(1).map((part) => part.trim()).filter(Boolean);
    return {
      id: String(record.place_id),
      name,
      subtitle: rest.slice(0, 3).join(', '),
      fullName: record.display_name,
      point: { latitude: Number(record.lat), longitude: Number(record.lon) },
      country: address.country || '',
    };
  }).filter((item) => Number.isFinite(item.point.latitude) && Number.isFinite(item.point.longitude));
  searchCache.set(cacheKey, results);
  if (searchCache.size > cacheLimit) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  return results;
}

/* ───────────── Yazarken adres / işletme araması (Photon, OpenStreetMap) ─────────────
 * Photon yazarken öneri için tasarlanmıştır: hızlı, anahtarsız, kota yok (adil kullanım). Dükkân, lokanta, mahalle,
 * sokak, kapı numarası ve köyleri bulur; `near` verilirse yakındaki sonuçlar öne çıkar.
 * Nominatim (saniyede 1 istek, yavaş) yalnızca Photon cevap vermezse yedek olarak kullanılır.
 */
type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number; osm_type?: string; osm_key?: string; osm_value?: string; type?: string;
    name?: string; housenumber?: string; street?: string; postcode?: string; district?: string; locality?: string;
    city?: string; county?: string; state?: string; country?: string; countrycode?: string;
  };
};

const photonEndpoint = process.env.EXPO_PUBLIC_PHOTON_URL || 'https://photon.komoot.io/api/';
const liveCache = new Map<string, LocationResult[]>();

const valueLabels: Record<string, string> = {
  restaurant: 'Lokanta', cafe: 'Kafe', fast_food: 'Hızlı yemek', bar: 'Bar', pub: 'Bar', fuel: 'Akaryakıt', pharmacy: 'Eczane',
  hospital: 'Hastane', clinic: 'Klinik', school: 'Okul', university: 'Üniversite', bank: 'Banka', atm: 'ATM', parking: 'Otopark',
  place_of_worship: 'İbadethane', marketplace: 'Pazar yeri', supermarket: 'Market', convenience: 'Bakkal', mall: 'AVM', bakery: 'Fırın',
  hotel: 'Otel', guest_house: 'Pansiyon', hostel: 'Hostel', museum: 'Müze', attraction: 'Gezilecek yer', viewpoint: 'Seyir noktası',
  park: 'Park', bus_station: 'Otogar', station: 'İstasyon', aerodrome: 'Havalimanı', ferry_terminal: 'İskele',
  neighbourhood: 'Mahalle', suburb: 'Semt', quarter: 'Mahalle', village: 'Köy', town: 'İlçe', city: 'Şehir', hamlet: 'Mezra',
  castle: 'Kale', fort: 'Kale', archaeological_site: 'Ören yeri', monument: 'Anıt', memorial: 'Anıt', ruins: 'Harabe', palace: 'Saray',
  mosque: 'Cami', church: 'Kilise', temple: 'Tapınak', beach: 'Plaj', peak: 'Dağ', gallery: 'Sanat galerisi', theatre: 'Tiyatro',
  zoo: 'Hayvanat bahçesi', aquarium: 'Akvaryum', theme_park: 'Lunapark',
};

function photonIcon(key?: string, value?: string, type?: string) {
  if (key === 'highway') return 'git-branch-outline';
  if (key === 'place') return value === 'house' ? 'home-outline' : value === 'city' || value === 'town' ? 'business-outline' : 'map-outline';
  if (key === 'shop') return 'bag-handle-outline';
  if (key === 'tourism') return value === 'hotel' || value === 'guest_house' || value === 'hostel' ? 'bed-outline' : 'camera-outline';
  if (key === 'amenity') {
    if (value === 'restaurant' || value === 'fast_food') return 'restaurant-outline';
    if (value === 'cafe') return 'cafe-outline';
    if (value === 'fuel') return 'car-outline';
    if (value === 'pharmacy' || value === 'hospital' || value === 'clinic') return 'medkit-outline';
    return 'storefront-outline';
  }
  if (key === 'aeroway') return 'airplane-outline';
  if (key === 'railway' || key === 'public_transport') return 'train-outline';
  if (key === 'leisure' || key === 'natural') return 'leaf-outline';
  // Photon lokanta ve müzeye de 'house' türü veriyor; ev simgesi yalnız adı olmayan binaya (kapı numarası).
  return type === 'house' && (!key || key === 'building') ? 'home-outline' : 'location-outline';
}

/** İşletme simgeleri: bunlar aralarında yakından uzağa dizilir. */
const businessIcons = new Set(['restaurant-outline', 'cafe-outline', 'storefront-outline', 'bed-outline', 'car-outline', 'medkit-outline']);

/** Photon'un ad verdiği diller. Yurt dışında bu verilmezse adlar o ülkenin alfabesiyle gelir ("Ακρόπολη"). */
export type AddressLanguage = 'en' | 'de' | 'fr';

/** Adres ve işletme araması. Yalnız Türkiye; `world` verilirse (yurt dışı gezisi) bütün dünya, adlar o dilde. */
export async function searchAddresses(query: string, near?: GeoPoint, signal?: AbortSignal, world?: AddressLanguage): Promise<LocationResult[]> {
  const clean = query.trim();
  if (clean.length < 3) return [];
  const key = (world ?? '') + ':' + clean.toLocaleLowerCase('tr-TR') + '@' + (near ? near.latitude.toFixed(1) + ',' + near.longitude.toFixed(1) : '');
  const cached = liveCache.get(key);
  if (cached) return cached;
  // Yakındaki önde (28 Aralık 2026 ölçümü, Manisa'dan): 0.4 ile "Kebap" önce 296 ve 1276 km uzaktakini, 0.1 ile çevredekileri veriyor.
  // Ayasofya, Anıtkabir, Göreme gibi ünlü adlar 0.1'de de ilk sırada.
  const bias = near ? '&lat=' + near.latitude.toFixed(4) + '&lon=' + near.longitude.toFixed(4) + '&location_bias_scale=0.1' : '';
  // Yalnız Türkiye (bbox: batı,güney,doğu,kuzey); sonuçlar ayrıca sınırla süzülür.
  const scope = world ? '&lang=' + world : '&bbox=25.5,35.7,44.9,42.2';
  const body = await requestJson<{ features?: PhotonFeature[] }>(photonEndpoint + '?limit=12' + scope + '&q=' + encodeURIComponent(clean) + bias, {
    signal, headers: { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (travel app)' },
  }, 6_000);
  const seen = new Set<string>();
  const found = (body.features ?? []).flatMap((feature): LocationResult[] => {
    const p = feature.properties ?? {};
    const [lon, lat] = feature.geometry?.coordinates ?? [];
    if (typeof lat !== 'number' || typeof lon !== 'number') return [];
    if (!world && !isInTurkey({ latitude: lat, longitude: lon })) return [];
    if (p.osm_value === 'outdoor_seating') return []; // lokantanın kendisi zaten listede
    const streetLine = p.street ? p.street + (p.housenumber ? ' No: ' + p.housenumber : '') : '';
    const name = p.name || streetLine || p.district || p.city;
    if (!name) return [];
    const label = valueLabels[p.osm_value ?? ''];
    // Ülke, uygulamanın kendi adıyla: ekranda seçili dile çevrilir. Yurt dışında sokak adı yerel alfabede kaldığından yazılmaz.
    const country = world ? searchCatalog.countries.find(([code]) => code === p.countrycode)?.[1] ?? p.country ?? '' : p.country ?? '';
    const where = (world ? [p.city || p.county || p.state, country]
      : [p.name && streetLine ? streetLine : '', p.district || p.locality, p.city, p.city ? '' : p.county, p.state])
      .filter((part): part is string => Boolean(part) && part !== name);
    const area = Array.from(new Set(where)).slice(0, label ? 3 : 4).join(' · ');
    const subtitle = [label, area].filter(Boolean).join(' · ');
    const id = 'photon-' + (p.osm_type ?? '') + (p.osm_id ?? lat + ',' + lon);
    const dedupe = name + '|' + lat.toFixed(4) + ',' + lon.toFixed(4);
    if (seen.has(dedupe)) return [];
    seen.add(dedupe);
    return [{ id, name, subtitle, fullName: [name, subtitle].filter(Boolean).join(', '), point: { latitude: lat, longitude: lon },
      country, icon: photonIcon(p.osm_key, p.osm_value, p.type), label, area }];
  });
  // Yazılan ad bir işletmeyse ("Migros", "Kebap") yakındaki önce; ünlü yerin ve adresin sırası Photon'unki kalır.
  const shops = near ? found.filter((item) => businessIcons.has(item.icon ?? ''))
    .sort((a, b) => distanceMeters(near, a.point) - distanceMeters(near, b.point)) : [];
  const results = near ? found.map((item) => businessIcons.has(item.icon ?? '') ? shops.shift() ?? item : item) : found;
  liveCache.set(key, results);
  if (liveCache.size > 80) {
    const oldest = liveCache.keys().next().value;
    if (oldest !== undefined) liveCache.delete(oldest);
  }
  return results;
}

/* ───────────── Haritaya basılı tutunca: o noktanın adresi (ters arama) ─────────────
 * Önce Photon (hızlı, kotasız), olmazsa Nominatim (sokak düzeyi). Sonuç: "Atatürk Cd. No: 12" / "Kültür Mah. · Konak · İzmir".
 */
type PhotonReverse = { features?: Array<{ properties?: Record<string, string | number | undefined> }> };
const reverseCache = new Map<string, { title: string; subtitle: string } | null>();

export async function reverseAddress(point: GeoPoint, signal?: AbortSignal): Promise<{ title: string; subtitle: string } | null> {
  const key = point.latitude.toFixed(4) + ',' + point.longitude.toFixed(4);
  if (reverseCache.has(key)) return reverseCache.get(key) ?? null;
  const tidy = (parts: Array<string | number | undefined>, exclude?: string) => Array.from(new Set(parts
    .map((part) => (part === undefined ? '' : String(part)).trim()).filter((part) => part && part !== exclude)));
  let value: { title: string; subtitle: string } | null = null;
  try {
    const url = photonEndpoint.replace(/\/api\/?$/, '/reverse') + '?limit=1&lat=' + point.latitude.toFixed(6) + '&lon=' + point.longitude.toFixed(6);
    const body = await requestJson<PhotonReverse>(url, { signal, headers: { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (travel app)' } }, 5_000);
    const p = body.features?.[0]?.properties;
    if (p) {
      const street = p.street ? p.street + (p.housenumber ? ' No: ' + p.housenumber : '') : '';
      const title = String(p.name || street || p.district || p.locality || p.city || '');
      if (title) value = { title, subtitle: tidy([p.name ? street : '', p.district || p.locality, p.city, p.county, p.state], title).slice(0, 3).join(' · ') };
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  if (!value) {
    try {
      // Nominatim kuralı: saniyede en fazla 1 istek (arama kuyruğunu paylaşır).
      await waitForSearchSlot(signal);
      const body = await requestJson<{ name?: string; address?: Record<string, string> }>(
        reverseEndpoint + '?format=jsonv2&zoom=18&accept-language=tr&lat=' + point.latitude.toFixed(6) + '&lon=' + point.longitude.toFixed(6),
        { signal, headers: { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (travel app)' } }, 7_000);
      const a = body.address ?? {};
      const street = a.road ? a.road + (a.house_number ? ' No: ' + a.house_number : '') : '';
      const title = body.name || street || a.neighbourhood || a.suburb || a.village || a.town || a.city || '';
      if (title) value = { title, subtitle: tidy([body.name ? street : '', a.suburb || a.neighbourhood || a.quarter, a.town || a.city || a.county, a.province || a.state], title).slice(0, 3).join(' · ') };
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  reverseCache.set(key, value);
  return value;
}
