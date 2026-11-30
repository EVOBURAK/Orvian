import type { GeoPoint } from './geocoding';

export const HOUR_MS = 60 * 60 * 1_000;

export type DrivingAdvisoryKey = 'break-1' | 'break-2' | 'break-3' | 'break-later' | 'night';
export type DrivingAdvisory = { id: string; cue: DrivingAdvisoryKey; title: string; message: string };

export const drivingMessages: Record<DrivingAdvisoryKey, string> = {
  'break-1': 'İlk saatiniz doldu. Uygun bir tesiste mola verebilirsiniz.',
  'break-2': 'İki saat oldu. Güvenli bir tesiste dinlenmek için mola verin.',
  'break-3': 'Üç saat oldu. Güvenli bir yerde durup dinlenin.',
  'break-later': 'Mola zamanı. Uygun bir dinlenme tesisinde durun.',
  night: 'Gece sürüşü. Görüşe göre hızınızı ayarlayın ve takip mesafenizi artırın.',
};

export function breakAdvisory(elapsedMs: number): DrivingAdvisory | null {
  const hour = Math.floor(elapsedMs / HOUR_MS);
  if (hour < 1 || !Number.isFinite(hour)) return null;
  const cue: DrivingAdvisoryKey = hour === 1 ? 'break-1' : hour === 2 ? 'break-2' : hour === 3 ? 'break-3' : 'break-later';
  return { id: 'break-' + hour, cue, title: hour + '. saat · Mola', message: drivingMessages[cue] };
}

export const nightAdvisory: DrivingAdvisory = {
  id: 'night', cue: 'night', title: 'Gece sürüşü', message: 'Görüşe göre hızınızı ayarlayın ve takip mesafenizi artırın.',
};

/** Approximate civil day/night at the route position without requesting another location service. */
export function isNightDriving(at: Date, point?: GeoPoint) {
  if (!point) return at.getHours() >= 21 || at.getHours() < 6;
  const day = (Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) - Date.UTC(at.getUTCFullYear(), 0, 0)) / (24 * HOUR_MS);
  const cycle = 2 * Math.PI * (day - 81) / 365;
  const solarDeclination = 0.409 * Math.sin(cycle);
  const equationOfTime = 9.87 * Math.sin(2 * cycle) - 7.53 * Math.cos(cycle) - 1.5 * Math.sin(cycle);
  const solarMinutes = at.getUTCHours() * 60 + at.getUTCMinutes() + 4 * point.longitude + equationOfTime;
  const hourAngle = (solarMinutes / 4 - 180) * Math.PI / 180;
  const latitude = point.latitude * Math.PI / 180;
  const sineAltitude = Math.sin(latitude) * Math.sin(solarDeclination) + Math.cos(latitude) * Math.cos(solarDeclination) * Math.cos(hourAngle);
  return sineAltitude < Math.sin(-0.833 * Math.PI / 180);
}

