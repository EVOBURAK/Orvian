import type { GeoPoint } from './geocoding';
import { requestJson } from './request';

export type WeatherKind = 'sunny' | 'cloudy' | 'rainy' | 'stormy' | 'snowy' | 'foggy';

export type WeatherSnapshot = {
  kind: WeatherKind;
  label: string;
  temperature: number;
  apparentTemperature?: number;
  windKmh?: number;
  isDay: boolean;
};

export type DailyForecast = {
  date: string;
  kind: WeatherKind;
  label: string;
  max: number;
  min: number;
  rainChance?: number;
};

export type WeatherReport = {
  current?: WeatherSnapshot;
  days: DailyForecast[];
  forecastStart?: string;
  updatedAt: number;
};

type ForecastResponse = {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    wind_speed_10m?: number;
    is_day?: number;
    weather_code?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
    precipitation_probability_max?: Array<number | null>;
  };
};

const cache = new Map<string, WeatherReport>();
const refreshAfter = 15 * 60 * 1000;
const keepFor = 6 * 60 * 60 * 1000;
const rainyCodes = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]);
const snowyCodes = new Set([71, 73, 75, 77, 85, 86]);

function keyFor(point: GeoPoint) {
  return point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2);
}

function rounded(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : undefined;
}

function conditionFor(code: number | null | undefined, isDay: boolean): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: 'sunny', label: isDay ? 'Güneşli' : 'Açık gece' };
  if (code === 1 || code === 2) return { kind: 'cloudy', label: 'Parçalı bulutlu' };
  if (code === 45 || code === 48) return { kind: 'foggy', label: 'Sisli' };
  if (code !== null && code !== undefined) {
    if (rainyCodes.has(code)) return { kind: 'rainy', label: 'Yağmurlu' };
    if (snowyCodes.has(code)) return { kind: 'snowy', label: 'Karlı' };
    if (code === 95 || code === 96 || code === 99) return { kind: 'stormy', label: 'Gök gürültülü' };
  }
  return { kind: 'cloudy', label: code === 3 ? 'Kapalı' : 'Hava durumu' };
}

export function getCachedWeather(point: GeoPoint) {
  const report = cache.get(keyFor(point));
  return report && Date.now() - report.updatedAt <= keepFor ? report : undefined;
}

export async function getWeatherReport(point: GeoPoint, signal?: AbortSignal, force = false): Promise<WeatherReport> {
  const cached = getCachedWeather(point);
  if (!force && cached && Date.now() - cached.updatedAt <= refreshAfter) return cached;

  const query = new URLSearchParams({
    latitude: String(point.latitude),
    longitude: String(point.longitude),
    current: 'temperature_2m,apparent_temperature,wind_speed_10m,is_day,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    forecast_days: '7',
    timezone: 'auto',
  });
  const response = await requestJson<ForecastResponse>('https://api.open-meteo.com/v1/forecast?' + query.toString(), { signal }, 8_000);
  const temperature = rounded(response.current?.temperature_2m);
  const isDay = response.current?.is_day !== 0;
  const current = temperature === undefined ? undefined : {
    ...conditionFor(response.current?.weather_code, isDay),
    temperature,
    isDay,
    apparentTemperature: rounded(response.current?.apparent_temperature),
    windKmh: rounded(response.current?.wind_speed_10m),
  };
  const days = (response.daily?.time ?? []).flatMap((date, index) => {
    const max = rounded(response.daily?.temperature_2m_max?.[index]);
    const min = rounded(response.daily?.temperature_2m_min?.[index]);
    if (max === undefined || min === undefined || min > max || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    const percent = rounded(response.daily?.precipitation_probability_max?.[index]);
    return [{
      date, min, max,
      ...conditionFor(response.daily?.weather_code?.[index], true),
      rainChance: percent !== undefined && percent >= 0 && percent <= 100 ? percent : undefined,
    }];
  });
  if (!current && !days.length) throw new Error('Hava durumu verisi alınamadı.');

  const report = { current, days, forecastStart: response.daily?.time?.[0], updatedAt: Date.now() };
  const key = keyFor(point);
  cache.delete(key);
  cache.set(key, report);
  if (cache.size > 24) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return report;
}

