import { speedCameraRows } from './data/speedCameras';
import { angleBetween, bearingBetween, distanceMeters, projectOnSegment } from './geo';
import type { SpeedCamera } from './session';
import type { CalculatedRoute } from './types';

/*
 * Rota üstündeki hız kameraları — gömülü Türkiye seti (OSM, 796 kamera; scripts/build-speed-cameras.mjs). İnternetsiz.
 * Kamera rotaya 45 m'den yakın olmalı; yönü kayıtlıysa rotanın o noktadaki yönüne 70°'den yakın olmalı (karşı şeridi
 * denetleyen kamera için uyarı verilmez).
 *
 * Hız (1 Aralık 2026 ölçümü): eskiden her aday kamera için rotanın tamamı taranıyordu (locate); Manisa → Ankara
 * (563 km, 4.183 nokta) Node'da 29 ms, telefonda ~200 ms — navigasyon başlarken ve her yeniden rotada JS donması.
 * Şimdi rota parçaları 0,01°'lik ızgaraya dizilir, her kamera yalnız kendi ve komşu hücrelerindeki parçalara bakar.
 */

const CELL = 0.01;
const NEAR_M = 45;

export function speedCameraCount() { return speedCameraRows.length; }

export function camerasAlongRoute(route: CalculatedRoute): SpeedCamera[] {
  const coords = route.coordinates;
  if (coords.length < 2) return [];
  // Parça ızgarası (bir parça kapladığı her hücreye yazılır) + rota boyunca birikimli mesafe.
  const cells = new Map<string, number[]>();
  const cumulative = new Float64Array(coords.length);
  for (let i = 0; i < coords.length - 1; i += 1) {
    const a = coords[i];
    const b = coords[i + 1];
    cumulative[i + 1] = cumulative[i] + distanceMeters(a, b);
    for (let y = Math.floor(Math.min(a.latitude, b.latitude) / CELL); y <= Math.floor(Math.max(a.latitude, b.latitude) / CELL); y += 1) {
      for (let x = Math.floor(Math.min(a.longitude, b.longitude) / CELL); x <= Math.floor(Math.max(a.longitude, b.longitude) / CELL); x += 1) {
        const key = y + ':' + x;
        const list = cells.get(key);
        if (list) list.push(i); else cells.set(key, [i]);
      }
    }
  }
  const found: Array<SpeedCamera & { along: number }> = [];
  speedCameraRows.forEach(([lat, lon, maxspeed, direction], position) => {
    const point = { latitude: lat / 1e5, longitude: lon / 1e5 };
    const y = Math.floor(point.latitude / CELL);
    const x = Math.floor(point.longitude / CELL);
    let best: { segment: number; distance: number; t: number } | undefined;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        for (const segment of cells.get((y + dy) + ':' + (x + dx)) ?? []) {
          const projected = projectOnSegment(point, coords[segment], coords[segment + 1]);
          if (projected.distance <= NEAR_M && (!best || projected.distance < best.distance)) best = { segment, distance: projected.distance, t: projected.t };
        }
      }
    }
    if (!best) return;
    if (direction >= 0 && angleBetween(direction, bearingBetween(coords[best.segment], coords[best.segment + 1])) > 70) return;
    const along = cumulative[best.segment] + (cumulative[best.segment + 1] - cumulative[best.segment]) * best.t;
    found.push({ point, maxspeed: maxspeed || undefined, id: 'cam-' + position, along });
  });
  return found.sort((a, b) => a.along - b.along).map(({ along: _along, ...camera }) => camera);
}
