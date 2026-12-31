import type { CalculatedRoute } from '../routing/types';
import type { GeoPoint } from './geocoding';
import { requestJson } from './request';

/*
 * YOLCULUK ÖZETİ (15 Aralık 2026): rota panelindeki "Yolculuk planı" kartının hesapları.
 *  1) Zaman profili: rotanın her noktasına kaç saniyede varılır. Adımların kendi süreleriyle (eskiden yol üstü
 *     şehirlerin saati toplam süre × mesafe oranıydı: otoyolda geç, şehir içinde erken çıkıyordu).
 *  2) Yükseklik profili (Open-Meteo elevation, 90 m DEM, ≤100 nokta): toplam tırmanış, en yüksek nokta.
 *  3) Yakıt/enerji: her adımın ortalama hızına göre tüketim çarpanı (şehir içi dur-kalk, 80–95 km/sa en verimli,
 *     120+ hava direnci) + tırmanışın fazladan enerjisi. Araç bilgisi Ayarlar › Rota ve navigasyon › Aracım.
 *  4) Yol boyunca hava: örnek noktalara VARILACAK SAATTEKİ tahmin (Open-Meteo saatlik, tek istekte çok nokta);
 *     kar/buzlanma, sis, sağanak, fırtına, kuvvetli rüzgâr uyarıları.
 *  5) Mola planı: ~2 saatte bir (KGM önerisi), o saate en yakın büyük yerleşimde 15 dk.
 * Bu dosya React'e bağlı değil (Node'da denenebilir).
 */

export type FuelKind = 'benzin' | 'dizel' | 'lpg' | 'hibrit' | 'elektrik';
/** Litre fiyatı (₺): günün bülteninden (services/fuelPrices). */
export type FuelPrices = { benzin?: number; dizel?: number; lpg?: number };
/** `lpg`: LPG'li araç iki depoludur, benzinle çalışır ve ısınınca gaza geçer. */
export type Vehicle = {
  fuel: FuelKind;
  /** L/100 km (elektrikte kWh/100 km), karma kullanım değeri. LPG'li araçta gazla. */
  consumption: number;
  /** LPG'li aracın benzinle tüketimi; girilmediyse gazın 1,25'te biri. */
  petrol?: number;
  /** Kişinin girdiği ya da son ödediği birim fiyat (₺/L, ₺/kWh). `ownPrice` değilse yakıtta günün fiyatı önce gelir. */
  price?: number;
  ownPrice?: boolean;
};
export const defaultVehicle: Vehicle = { fuel: 'benzin', consumption: 7 };
export const fuelUnits: Record<FuelKind, string> = { benzin: 'L', dizel: 'L', lpg: 'L', hibrit: 'L', elektrik: 'kWh' };

const R = 6_371_000;
function haversine(a: GeoPoint, b: GeoPoint) {
  const dLat = (b.latitude - a.latitude) * Math.PI / 180;
  const dLon = (b.longitude - a.longitude) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * Math.PI / 180) * Math.cos(b.latitude * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rota çizgisi boyunca birikimli mesafe (çizgiye göre; adım mesafeleriyle ölçeklenir). */
export function cumulativeLine(coordinates: GeoPoint[]) {
  const out = new Float64Array(coordinates.length);
  for (let i = 1; i < coordinates.length; i += 1) out[i] = out[i - 1] + haversine(coordinates[i - 1], coordinates[i]);
  return out;
}

export function pointAtAlong(coordinates: GeoPoint[], cumulative: Float64Array, along: number): GeoPoint {
  if (!coordinates.length) return { latitude: 0, longitude: 0 };
  if (along <= 0) return coordinates[0];
  const last = coordinates.length - 1;
  if (along >= cumulative[last]) return coordinates[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cumulative[mid] <= along) lo = mid; else hi = mid; }
  const span = cumulative[hi] - cumulative[lo] || 1;
  const t = (along - cumulative[lo]) / span;
  return {
    latitude: coordinates[lo].latitude + (coordinates[hi].latitude - coordinates[lo].latitude) * t,
    longitude: coordinates[lo].longitude + (coordinates[hi].longitude - coordinates[lo].longitude) * t,
  };
}

/**
 * Zaman profili: rota boyunca mesafe (m) → başlangıçtan saniye. Adım mesafe/süreleri birikimli; toplamları rotanın
 * mesafe/süresine ölçeklenir (servisler küçük farklar verebiliyor). Adım yoksa düz oran.
 */
export function timeProfile(route: Pick<CalculatedRoute, 'distanceMeters' | 'durationSeconds' | 'steps'>) {
  const meters: number[] = [0];
  const seconds: number[] = [0];
  for (const step of route.steps) {
    if (!(step.distanceMeters > 0) || !(step.durationSeconds >= 0)) continue;
    meters.push(meters[meters.length - 1] + step.distanceMeters);
    seconds.push(seconds[seconds.length - 1] + step.durationSeconds);
  }
  const totalM = meters[meters.length - 1];
  const totalS = seconds[seconds.length - 1];
  if (meters.length < 2 || totalM <= 0 || totalS <= 0) return (along: number) => route.distanceMeters > 0 ? route.durationSeconds * Math.max(0, Math.min(1, along / route.distanceMeters)) : 0;
  const scaleM = route.distanceMeters > 0 ? route.distanceMeters / totalM : 1;
  const scaleS = route.durationSeconds > 0 ? route.durationSeconds / totalS : 1;
  for (let i = 0; i < meters.length; i += 1) { meters[i] *= scaleM; seconds[i] *= scaleS; }
  return (along: number) => {
    if (along <= 0) return 0;
    if (along >= meters[meters.length - 1]) return seconds[seconds.length - 1];
    let lo = 0;
    let hi = meters.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (meters[mid] <= along) lo = mid; else hi = mid; }
    const t = (along - meters[lo]) / ((meters[hi] - meters[lo]) || 1);
    return seconds[lo] + (seconds[hi] - seconds[lo]) * t;
  };
}

/** Rota boyunca belli bir saniyeye karşılık gelen mesafe (zaman profilinin tersi, ikili arama). */
export function alongAtTime(profile: (along: number) => number, total: number, seconds: number) {
  let lo = 0;
  let hi = total;
  for (let i = 0; i < 40; i += 1) { const mid = (lo + hi) / 2; if (profile(mid) < seconds) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// ---------- Yükseklik ----------

export type ElevationProfile = { climb: number; descent: number; highest: number; highestAlong: number; lowest: number; samples: number[]; step: number };

/** Yükseklik dizisinden tırmanış/iniş: 5 m'lik gürültü süzgeci (DEM kademeleri tırmanışı şişirmesin). */
export function summarizeElevation(samples: number[], step: number): ElevationProfile {
  let climb = 0;
  let descent = 0;
  let base = samples[0] ?? 0;
  let highest = -Infinity;
  let highestAlong = 0;
  let lowest = Infinity;
  samples.forEach((value, index) => {
    if (value > highest) { highest = value; highestAlong = index * step; }
    if (value < lowest) lowest = value;
    const change = value - base;
    if (change >= 5) { climb += change; base = value; } else if (change <= -5) { descent -= change; base = value; }
  });
  return { climb: Math.round(climb), descent: Math.round(descent), highest: Math.round(highest), highestAlong, lowest: Math.round(lowest), samples, step };
}

const elevationCache = new Map<string, ElevationProfile>();

export async function routeElevation(route: CalculatedRoute, signal?: AbortSignal): Promise<ElevationProfile | undefined> {
  if (route.coordinates.length < 2 || route.distanceMeters < 1_500) return undefined;
  const cached = elevationCache.get(route.id + ':' + route.coordinates.length);
  if (cached) return cached;
  const cumulative = cumulativeLine(route.coordinates);
  const total = cumulative[cumulative.length - 1];
  const count = Math.max(10, Math.min(100, Math.round(total / 400)));
  const step = total / (count - 1);
  const points = Array.from({ length: count }, (_, index) => pointAtAlong(route.coordinates, cumulative, index * step));
  const query = 'latitude=' + points.map((point) => point.latitude.toFixed(5)).join(',') + '&longitude=' + points.map((point) => point.longitude.toFixed(5)).join(',');
  const body = await requestJson<{ elevation?: number[] }>('https://api.open-meteo.com/v1/elevation?' + query, { signal }, 10_000);
  const samples = (body.elevation ?? []).filter((value) => Number.isFinite(value));
  if (samples.length !== count) return undefined;
  // Adım rota uzunluğuna göre (çizgi ile servis mesafesi biraz farklı olabilir).
  const profile = summarizeElevation(samples, route.distanceMeters / (count - 1));
  elevationCache.set(route.id + ':' + route.coordinates.length, profile);
  if (elevationCache.size > 12) elevationCache.delete(elevationCache.keys().next().value!);
  return profile;
}

// ---------- Yakıt / enerji ----------

/** Ortalama hıza göre tüketim çarpanı (karma değere göre). Benzinli/dizel/LPG: U eğrisi; elektrik: şehirde verimli. */
export function speedFactor(kmh: number, fuel: FuelKind) {
  if (fuel === 'elektrik') {
    return kmh < 35 ? 0.82 : kmh < 60 ? 0.85 : kmh < 85 ? 0.95 : kmh < 105 ? 1.08 : kmh < 120 ? 1.22 : 1.38;
  }
  // Hibrit şehirde frenden kazanır, otoyolda benzinliye yaklaşır.
  if (fuel === 'hibrit') return kmh < 35 ? 0.94 : kmh < 75 ? 0.9 : kmh < 95 ? 0.97 : kmh < 110 ? 1.08 : kmh < 125 ? 1.2 : 1.34;
  return kmh < 20 ? 1.45 : kmh < 35 ? 1.25 : kmh < 55 ? 1.05 : kmh < 75 ? 0.92 : kmh < 95 ? 0.87 : kmh < 110 ? 0.95 : kmh < 125 ? 1.06 : 1.18;
}

/**
 * Tırmanışın fazladan yakıtı/enerjisi: m·g·h / (yakıtın enerji yoğunluğu × motor verimi). Karma değer biraz eğimi zaten
 * içerdiği için yarısı eklenir. 1.000 m tırmanış ≈ 0,9 L benzin, 0,6 L dizel, 1,2 L LPG, 1,6 kWh (inişte geri kazanımla).
 */
const climbPerMeter: Record<FuelKind, number> = { benzin: 0.00092, dizel: 0.00063, lpg: 0.00122, hibrit: 0.0006, elektrik: 0.0016 };

/** LPG benzinden hacimce fazla yakılır: aynı yolda yaklaşık 1,25 katı litre. */
export const LPG_RATIO = 1.25;
/** Gaza geçene kadar benzinle gidilen yol (soğuk motor). */
export const LPG_WARM_KM = 2;
export const petrolOf = (vehicle: Pick<Vehicle, 'consumption' | 'petrol'>) => vehicle.petrol ?? Math.round(vehicle.consumption / LPG_RATIO * 10) / 10;

/** Hesapta kullanılan birim fiyat: kişi sabitlediyse onunki, değilse günün fiyatı, o da yoksa son girilen. */
export function unitPrice(vehicle: Pick<Vehicle, 'fuel' | 'price' | 'ownPrice'>, prices?: FuelPrices) {
  const { fuel, price, ownPrice } = vehicle;
  const market = fuel === 'elektrik' ? undefined : prices?.[fuel === 'hibrit' ? 'benzin' : fuel];
  return (ownPrice ? price ?? market : market ?? price) || undefined;
}

export type FuelEstimate = { amount: number; unit: string; cost?: number; climbShare: number; perHundred: number;
  /** LPG'li araç: gaza geçene kadar yakılan benzin (L) ve bütün yol benzinle gidilseydi tutarı. */
  petrol?: number; petrolOnlyCost?: number };

export function estimateFuel(route: Pick<CalculatedRoute, 'distanceMeters' | 'durationSeconds' | 'steps'>, vehicle: Vehicle, climb = 0, prices?: FuelPrices): FuelEstimate {
  if (vehicle.fuel === 'lpg') {
    const gas = burn(route, vehicle, climb), petrol = burn(route, { ...vehicle, fuel: 'benzin', consumption: petrolOf(vehicle) }, climb);
    const km = route.distanceMeters / 1000;
    const cold = km > 0 ? Math.min(1, LPG_WARM_KM / km) : 0;
    const gasPrice = unitPrice(vehicle, prices), petrolPrice = prices?.benzin;
    const amount = gas.amount * (1 - cold), warmUp = petrol.amount * cold;
    return { ...gas, amount, petrol: warmUp, cost: gasPrice && petrolPrice ? amount * gasPrice + warmUp * petrolPrice : gasPrice && gas.amount * gasPrice,
      petrolOnlyCost: gasPrice && petrolPrice ? petrol.amount * petrolPrice : undefined };
  }
  const result = burn(route, vehicle, climb), each = unitPrice(vehicle, prices);
  return { ...result, cost: each && result.amount * each };
}

function burn(route: Pick<CalculatedRoute, 'distanceMeters' | 'durationSeconds' | 'steps'>, vehicle: Vehicle, climb: number): FuelEstimate {
  let weighted = 0;
  let counted = 0;
  for (const step of route.steps) {
    if (!(step.distanceMeters > 0) || !(step.durationSeconds > 0)) continue;
    const kmh = step.distanceMeters / step.durationSeconds * 3.6;
    weighted += step.distanceMeters * speedFactor(kmh, vehicle.fuel);
    counted += step.distanceMeters;
  }
  const km = route.distanceMeters / 1000;
  const factor = counted > 0 ? weighted / counted
    : speedFactor(route.durationSeconds > 0 ? km / (route.durationSeconds / 3600) : 60, vehicle.fuel);
  const base = km * vehicle.consumption / 100 * factor;
  const extra = climb * climbPerMeter[vehicle.fuel];
  const amount = base + extra;
  return {
    amount, unit: fuelUnits[vehicle.fuel],
    climbShare: amount > 0 ? extra / amount : 0,
    perHundred: km > 0 ? amount / km * 100 : 0,
  };
}

// ---------- Mola planı ----------

export type BreakTown = { name: string; province: string; alongMeters: number; population: number; role: 'start' | 'via' | 'end' };
export type BreakStop = { name: string; province?: string; atSeconds: number; alongMeters: number };
export const BREAK_EVERY_S = 2 * 3600;
export const BREAK_LENGTH_S = 15 * 60;

/**
 * Her ~2 saatlik sürüşte bir mola: hedef saatten 40 dk önce ile 10 dk sonrası arasında, nüfusu büyük ve hedefe yakın
 * yerleşim (puan: log nüfus − sapma). Yerleşim yoksa "yol üstünde" (o anki il adı çağıran tarafından). Varışa 30 dk'dan
 * az kalan mola önerilmez. Molalar birbirini kaydırır: bir sonraki hedef, seçilen moladan 2 saat sonrası.
 */
export function planBreaks<T extends BreakTown>(totalSeconds: number, towns: T[], timeAt: (along: number) => number): Array<BreakStop & { town?: T }> {
  if (totalSeconds < BREAK_EVERY_S + 30 * 60) return [];
  const timed = towns.filter((town) => town.role === 'via').map((town) => ({ town, at: timeAt(town.alongMeters) }));
  const out: Array<BreakStop & { town?: T }> = [];
  let last = 0;
  for (let guard = 0; guard < 20; guard += 1) {
    const target = last + BREAK_EVERY_S;
    if (target > totalSeconds - 30 * 60) break;
    let best: { town: T; at: number; score: number } | undefined;
    for (const item of timed) {
      const gap = item.at - target;
      if (gap < -40 * 60 || gap > 10 * 60 || item.at <= last + 60 * 60) continue;
      const score = Math.log10(Math.max(1_000, item.town.population)) - Math.abs(gap) / 900;
      if (!best || score > best.score) best = { ...item, score };
    }
    if (best) out.push({ name: best.town.name, province: best.town.province, atSeconds: best.at, alongMeters: best.town.alongMeters, town: best.town });
    else out.push({ name: '', atSeconds: target, alongMeters: NaN });
    last = best ? best.at : target;
  }
  return out;
}

/**
 * 9 saatten uzun yolda gece konaklaması: sürüşü ikiye bölen (yarı süre ±1,5 sa) en büyük yerleşim.
 * Puan log nüfus − sapma/30 dk: Ankara gibi büyük şehir biraz uzakta da olsa küçük kasabaya tercih edilir.
 */
export function overnightStop<T extends BreakTown>(totalSeconds: number, towns: T[], timeAt: (along: number) => number) {
  if (totalSeconds < 9 * 3600) return undefined;
  const half = totalSeconds / 2;
  let best: { town: T; at: number; score: number } | undefined;
  for (const town of towns) {
    if (town.role !== 'via') continue;
    const at = timeAt(town.alongMeters);
    const gap = Math.abs(at - half);
    if (gap > 90 * 60) continue;
    const score = Math.log10(Math.max(1_000, town.population)) - gap / 1_800;
    if (!best || score > best.score) best = { town, at, score };
  }
  return best ? { town: best.town, atSeconds: best.at } : undefined;
}

// ---------- Yol boyunca hava ----------

export type HazardKind = 'snow' | 'ice' | 'fog' | 'storm' | 'heavyRain' | 'rain' | 'wind';
export type RouteWeatherPoint = {
  along: number;
  point: GeoPoint;
  /** Kalkıştan saniye. */
  atSeconds: number;
  temperature: number;
  code: number;
  precipitation: number;
  gust: number;
  visibility?: number;
  hazards: HazardKind[];
};

export const hazardMeta: Record<HazardKind, { label: string; icon: string; rank: number }> = {
  snow: { label: 'Kar yağışı', icon: 'snow', rank: 0 },
  ice: { label: 'Buzlanma riski', icon: 'thermometer', rank: 1 },
  storm: { label: 'Fırtına', icon: 'thunderstorm', rank: 2 },
  fog: { label: 'Sis', icon: 'cloud', rank: 3 },
  heavyRain: { label: 'Sağanak', icon: 'rainy', rank: 4 },
  wind: { label: 'Kuvvetli rüzgâr', icon: 'flag', rank: 5 },
  rain: { label: 'Yağmur', icon: 'umbrella', rank: 6 },
};

const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING = new Set([56, 57, 66, 67]);
const RAIN = new Set([51, 53, 55, 61, 63, 65, 80, 81, 82]);

export function hazardsFor(code: number, temperature: number, precipitation: number, gust: number, visibility?: number): HazardKind[] {
  const out: HazardKind[] = [];
  if (SNOW.has(code) || (precipitation > 0.1 && temperature <= 0.5)) out.push('snow');
  // Buzlanma: dondurucu yağış ya da ≤1° iken nem (yağış, sis/düşük görüş) veya −1°'nin altı (kuru soğukta da gizli buz).
  if (FREEZING.has(code) || (!SNOW.has(code) && temperature <= 1 && (precipitation > 0 || (visibility !== undefined && visibility < 2_000) || temperature <= -1))) out.push('ice');
  if (code >= 95) out.push('storm');
  if (code === 45 || code === 48 || (visibility !== undefined && visibility < 1_000)) out.push('fog');
  if (code === 65 || code === 82 || precipitation >= 4) out.push('heavyRain');
  else if (RAIN.has(code) || precipitation >= 0.3) { if (!out.includes('snow')) out.push('rain'); }
  if (gust >= 65) out.push('wind');
  return out;
}

type ForecastBody = {
  hourly?: { time?: number[]; temperature_2m?: Array<number | null>; precipitation?: Array<number | null>; weather_code?: Array<number | null>;
    wind_gusts_10m?: Array<number | null>; visibility?: Array<number | null> };
};

/** Saatlik dizide verilen zamana en yakın saat (ikisi arasında kalan ondalık saatte yakın olan). */
export function nearestHour(times: number[], at: number) {
  let best = -1;
  let gap = Infinity;
  for (let i = 0; i < times.length; i += 1) { const value = Math.abs(times[i] - at); if (value < gap) { gap = value; best = i; } }
  return gap <= 5_400 ? best : -1;
}

/** Örnek noktalar: başlangıç, her ~45 km (en çok 9 nokta), varış. */
export function weatherSamples(route: CalculatedRoute) {
  const cumulative = cumulativeLine(route.coordinates);
  const lineTotal = cumulative[cumulative.length - 1] || 1;
  const scale = route.distanceMeters > 0 ? lineTotal / route.distanceMeters : 1;
  const count = Math.max(2, Math.min(9, Math.round(route.distanceMeters / 45_000) + 1));
  return Array.from({ length: count }, (_, index) => {
    const along = route.distanceMeters * index / (count - 1);
    return { along, point: pointAtAlong(route.coordinates, cumulative, along * scale) };
  });
}

/** Rotanın örnek noktalarında saatlik tahmin: bir kez alınır, istenen her kalkış saati için okunur. */
export type RouteForecast = { samples: Array<{ along: number; point: GeoPoint; atSeconds: number }>; hours: Array<ForecastBody['hourly']> };

/** `until`: tahminin yetmesi gereken an (ms). Open-Meteo 16 güne kadar verir, 7 gün yeter. */
export async function routeForecast(route: CalculatedRoute, until: number, signal?: AbortSignal): Promise<RouteForecast> {
  const timeAt = timeProfile(route);
  const samples = weatherSamples(route).map((sample) => ({ ...sample, atSeconds: timeAt(sample.along) }));
  const query = new URLSearchParams({
    latitude: samples.map((item) => item.point.latitude.toFixed(3)).join(','),
    longitude: samples.map((item) => item.point.longitude.toFixed(3)).join(','),
    hourly: 'temperature_2m,precipitation,weather_code,wind_gusts_10m,visibility',
    timeformat: 'unixtime',
    wind_speed_unit: 'kmh',
    forecast_days: String(Math.min(7, Math.max(2, Math.ceil((until - Date.now()) / 86_400_000) + 1))),
  });
  const raw = await requestJson<ForecastBody | ForecastBody[]>('https://api.open-meteo.com/v1/forecast?' + query.toString(), { signal }, 12_000);
  return { samples, hours: (Array.isArray(raw) ? raw : [raw]).map((body) => body.hourly) };
}

/** Verilen kalkışta her örnek noktaya varılacak saatteki hava. */
export function forecastAt({ samples, hours }: RouteForecast, departAt: number): RouteWeatherPoint[] {
  return samples.flatMap(({ along, point, atSeconds }, index) => {
    const hourly = hours[index];
    const hour = hourly?.time ? nearestHour(hourly.time, Math.round(departAt / 1000 + atSeconds)) : -1;
    if (!hourly || hour < 0) return [];
    const temperature = hourly.temperature_2m?.[hour];
    const code = hourly.weather_code?.[hour];
    if (typeof temperature !== 'number' || typeof code !== 'number') return [];
    const precipitation = hourly.precipitation?.[hour] ?? 0;
    const gust = hourly.wind_gusts_10m?.[hour] ?? 0;
    const visibility = hourly.visibility?.[hour] ?? undefined;
    return [{ along, point, atSeconds, temperature, code, precipitation, gust, visibility,
      hazards: hazardsFor(code, temperature, precipitation, gust, visibility) }];
  });
}

export async function routeWeather(route: CalculatedRoute, departAt: number, signal?: AbortSignal): Promise<RouteWeatherPoint[]> {
  if (route.distanceMeters < 15_000) return [];
  return forecastAt(await routeForecast(route, departAt + route.durationSeconds * 1000, signal), departAt);
}

/** Hava kodu → Ionicons adı ve kısa Türkçe ad. */
export function weatherLook(code: number, night: boolean): { icon: string; label: string } {
  if (code === 0) return { icon: night ? 'moon' : 'sunny', label: night ? 'Açık' : 'Güneşli' };
  if (code <= 2) return { icon: night ? 'cloudy-night' : 'partly-sunny', label: 'Parçalı bulutlu' };
  if (code === 3) return { icon: 'cloudy', label: 'Kapalı' };
  if (code === 45 || code === 48) return { icon: 'cloud', label: 'Sisli' };
  if (SNOW.has(code)) return { icon: 'snow', label: 'Karlı' };
  if (FREEZING.has(code)) return { icon: 'snow', label: 'Dondurucu yağmur' };
  if (code >= 95) return { icon: 'thunderstorm', label: 'Gök gürültülü' };
  if (RAIN.has(code)) return { icon: 'rainy', label: code === 51 || code === 53 || code === 55 ? 'Çisenti' : 'Yağmurlu' };
  return { icon: 'cloudy', label: 'Bulutlu' };
}
