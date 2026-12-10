import type { NavModel, NavProgress } from '../routing';
import { bearingBetween, distanceMeters, type GeoPoint } from '../routing/geo';

export type Vector3 = Readonly<{ x: number; y: number; z: number }>;

function normalizeHeading(angle: number) {
  return ((angle % 360) + 360) % 360;
}

/** Pozitif fark saat yönünde, negatif fark saat yönünün tersindedir. */
export function headingDifference(target: number, current: number): number {
  return normalizeHeading(target - current + 180) - 180;
}

/** Arka kameranın optik ekseni cihazda -Z. Yukarı vektörü g, manyetik alan aynı cihaz eksenlerinde ölçülür. */
export function cameraHeading(up: Vector3, magnetic: Vector3, declination = 0): number | undefined {
  const upLength = Math.hypot(up.x, up.y, up.z);
  const magneticLength = Math.hypot(magnetic.x, magnetic.y, magnetic.z);
  if (!Number.isFinite(upLength) || upLength < 0.75 || upLength > 1.25
    || !Number.isFinite(magneticLength) || magneticLength < 1e-6 || !Number.isFinite(declination)) return undefined;

  const upX = up.x / upLength;
  const upY = up.y / upLength;
  const upZ = up.z / upLength;
  // Kamera yukarıya veya yere bakarken yatay yön güvenilir değildir.
  if (Math.hypot(upX, upY) < 0.25) return undefined;

  const magX = magnetic.x / magneticLength;
  const magY = magnetic.y / magneticLength;
  const magZ = magnetic.z / magneticLength;
  const vertical = magX * upX + magY * upY + magZ * upZ;
  const northX = magX - vertical * upX;
  const northY = magY - vertical * upY;
  const northZ = magZ - vertical * upZ;
  if (Math.hypot(northX, northY, northZ) < 0.18) return undefined;

  const eastZ = northX * upY - northY * upX;
  return normalizeHeading(Math.atan2(-eastZ, -northZ) * 180 / Math.PI + declination);
}

/** Kavşağa birkaç metre kalana dek ok, sonraki manevranın ötesindeki yolu kesmez. */
export function walkingRouteBearing(model: NavModel | null, progress: NavProgress): number {
  if (!model || model.coords.length < 2) return progress.bearing;

  const lookahead = progress.next && progress.toManeuver >= 3 ? Math.min(20, progress.toManeuver) : 20;
  const targetDistance = Math.min(model.total, progress.along + lookahead);
  if (!Number.isFinite(targetDistance) || targetDistance - progress.along < 1) return progress.bearing;

  let from = 0;
  let to = model.coords.length - 1;
  while (from + 1 < to) {
    const middle = Math.floor((from + to) / 2);
    if (model.cumulative[middle] < targetDistance) from = middle;
    else to = middle;
  }

  const a = model.coords[from];
  const b = model.coords[to];
  const segmentLength = model.cumulative[to] - model.cumulative[from];
  const fraction = segmentLength > 0 ? (targetDistance - model.cumulative[from]) / segmentLength : 1;
  const target = {
    latitude: a.latitude + (b.latitude - a.latitude) * fraction,
    longitude: headingDifference(a.longitude + headingDifference(b.longitude, a.longitude) * fraction, 0),
  };
  return distanceMeters(progress.snapped, target) >= 1 ? bearingBetween(progress.snapped, target) : progress.bearing;
}


/** Rotada başlangıçtan `distance` metre ilerideki nokta. */
export function pointAlong(model: NavModel, distance: number) {
  const last = model.coords.length - 1;
  if (last < 1) return model.coords[0];
  const target = Math.max(0, Math.min(model.total, distance));
  let from = 0;
  let to = last;
  while (from + 1 < to) {
    const middle = Math.floor((from + to) / 2);
    if (model.cumulative[middle] < target) from = middle;
    else to = middle;
  }
  const a = model.coords[from];
  const b = model.coords[to];
  const length = model.cumulative[to] - model.cumulative[from];
  const t = length > 0 ? Math.max(0, Math.min(1, (target - model.cumulative[from]) / length)) : 1;
  return { latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t };
}

/** Arka kameranın ufka göre açısı (yere bakınca eksi) ve ekranın yana yatması (derece, saat yönü artı). */
export function cameraTilt(up: Vector3): { elevation: number; roll: number } | undefined {
  const length = Math.hypot(up.x, up.y, up.z);
  if (!Number.isFinite(length) || length < 0.5) return undefined;
  const elevation = Math.asin(Math.max(-1, Math.min(1, -up.z / length))) * 180 / Math.PI;
  const roll = Math.atan2(up.x, up.y) * 180 / Math.PI;
  return { elevation, roll };
}

export type ArPose = { heading: number; elevation: number };
export type ScreenPoint = { x: number; y: number; z: number };
/** Doğu/kuzey/yukarı metre (kullanıcının ayağı = 0,0,0). */
export type LocalPoint = { e: number; n: number; u: number };

/** Telefon göz hizasında değil göğüs hizasında tutulur. */
export const AR_EYE_HEIGHT = 1.35;
/** Arka geniş açı kameranın dikey görüş açısı (ekranı dolduran önizlemede, dikey tutuş). */
const VERTICAL_FOV = 64 * Math.PI / 180;
const NEAR = 0.6;

export function toLocal(origin: GeoPoint, point: GeoPoint, up = 0): LocalPoint {
  return {
    e: (point.longitude - origin.longitude) * 111_320 * Math.cos(origin.latitude * Math.PI / 180),
    n: (point.latitude - origin.latitude) * 110_540,
    u: up,
  };
}

/** Basit iğne deliği kamera: yerel noktayı (telefon dikken) ekran pikseline çevirir; kameranın arkasındaysa undefined. */
export function arProjector(pose: ArPose, width: number, height: number) {
  const yaw = pose.heading * Math.PI / 180;
  const pitch = pose.elevation * Math.PI / 180;
  const forward = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const right = [Math.cos(yaw), -Math.sin(yaw), 0];
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const focal = (height / 2) / Math.tan(VERTICAL_FOV / 2);
  return {
    focal,
    project(point: LocalPoint): ScreenPoint | undefined {
      const z0 = point.u - AR_EYE_HEIGHT;
      const z = point.e * forward[0] + point.n * forward[1] + z0 * forward[2];
      if (!(z > NEAR)) return undefined;
      const x = point.e * right[0] + point.n * right[1] + z0 * right[2];
      const y = point.e * up[0] + point.n * up[1] + z0 * up[2];
      return { x: width / 2 + focal * x / z, y: height / 2 - focal * y / z, z };
    },
  };
}
