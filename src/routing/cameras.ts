import { speedCameraRows } from './data/speedCameras';
import { buildNav, locate } from './engine';
import { angleBetween, bearingBetween } from './geo';
import type { SpeedCamera } from './session';
import type { CalculatedRoute } from './types';

/*
 * Rota üstündeki hız kameraları — gömülü Türkiye seti (OSM, 796 kamera; scripts/build-speed-cameras.mjs). İnternetsiz,
 * birkaç milisaniye. Kamera rotaya 45 m'den yakın olmalı; yönü kayıtlıysa rotanın o noktadaki yönüne 70°'den yakın
 * olmalı (karşı şeridi denetleyen kamera için uyarı verilmez).
 */

const CELL = 0.05;
let grid: Map<string, number[]> | null = null;

function index() {
  if (grid) return grid;
  grid = new Map();
  speedCameraRows.forEach((row, position) => {
    const key = Math.floor(row[0] / 1e5 / CELL) + ':' + Math.floor(row[1] / 1e5 / CELL);
    const bucket = grid!.get(key);
    if (bucket) bucket.push(position); else grid!.set(key, [position]);
  });
  return grid;
}

export function speedCameraCount() { return speedCameraRows.length; }

export function camerasAlongRoute(route: CalculatedRoute): SpeedCamera[] {
  if (route.coordinates.length < 2) return [];
  const cells = index();
  // Rotanın geçtiği hücreler + komşuları (45 m hücre sınırını aşabilir).
  const keys = new Set<string>();
  for (const point of route.coordinates) {
    const y = Math.floor(point.latitude / CELL);
    const x = Math.floor(point.longitude / CELL);
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) keys.add((y + dy) + ':' + (x + dx));
  }
  const candidates = [...keys].flatMap((key) => cells.get(key) ?? []);
  if (!candidates.length) return [];
  const model = buildNav(route);
  const found: SpeedCamera[] = [];
  for (const position of candidates) {
    const [lat, lon, maxspeed, direction] = speedCameraRows[position];
    const point = { latitude: lat / 1e5, longitude: lon / 1e5 };
    const at = locate(model, point);
    if (at.offset > 45) continue;
    if (direction >= 0) {
      const a = model.coords[at.segment];
      const b = model.coords[Math.min(model.coords.length - 1, at.segment + 1)];
      if (a && b && angleBetween(direction, bearingBetween(a, b)) > 70) continue;
    }
    found.push({ point, maxspeed: maxspeed || undefined, id: 'cam-' + position });
  }
  return found;
}
