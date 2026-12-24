import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/*
 * ÖNÜNDEKİ 5 KM (2 Aralık 2026): sinyal giderse navigasyon kör kalmasın diye rotanın önümüzdeki parçası önceden indirilir.
 *  - Harita karoları (Orvian vektör haritası, z12–z14; daha yakın yakınlaştırmada z14 büyütülür): WebView belleğinde tutulur.
 *  - Hız sınırları (OSM maxspeed): tek bir Overpass sorgusuyla, rota boyunca (services/speedLimit).
 * Her 1 km'de bir pencere ileri kayar; yeni pencerede olmayan (geride kalan) karolar bellekten silinir.
 */
export const AHEAD_METERS = 5_000;
const STEP_METERS = 1_000;

export type Tile = [number, number, number];
export type AheadSlice = { key: string; line: GeoPoint[]; tiles: Tile[] };

/** Rotanın [from, to] metre aralığındaki noktaları (uçlar dahil, uzun düz parçalar 400 m'de bir bölünür). */
export function sliceRoute(coords: GeoPoint[], cumulative: number[], from: number, to: number): GeoPoint[] {
  const out: GeoPoint[] = [];
  let low = 0;
  let high = cumulative.length - 1;
  while (low < high) { const mid = (low + high) >> 1; if (cumulative[mid] < from) low = mid + 1; else high = mid; }
  for (let index = Math.max(0, low - 1); index < coords.length && cumulative[index] <= to + 1; index += 1) {
    const point = coords[index];
    const previous = out[out.length - 1];
    if (previous) {
      const gap = distanceMeters(previous, point);
      for (let k = 1; gap > 400 && k < Math.floor(gap / 400) + 1; k += 1) {
        const t = (k * 400) / gap;
        out.push({ latitude: previous.latitude + (point.latitude - previous.latitude) * t, longitude: previous.longitude + (point.longitude - previous.longitude) * t });
      }
    }
    out.push(point);
  }
  return out;
}

function tileOf(point: GeoPoint, zoom: number): [number, number] {
  const n = 2 ** zoom;
  const lat = (point.latitude * Math.PI) / 180;
  const x = Math.floor(((point.longitude + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n);
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
}

/** Hattın geçtiği karolar ve çevresindeki bir halka (eğik kamerada yolun iki yanı da görünür). */
// z11 de: eğik navigasyon kamerasında ufka doğru uzak kısım düşük yakınlaştırma karolarıyla çizilir (11 Aralık 2026).
export function tilesAlong(line: GeoPoint[], zooms: number[] = [11, 12, 13, 14]): Tile[] {
  const seen = new Set<string>();
  const tiles: Tile[] = [];
  for (const zoom of zooms) {
    for (const point of line) {
      const [x, y] = tileOf(point, zoom);
      for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
        const key = zoom + '/' + (x + dx) + '/' + (y + dy);
        if (seen.has(key)) continue;
        seen.add(key);
        tiles.push([zoom, x + dx, y + dy]);
      }
    }
  }
  return tiles;
}

/**
 * Hız sınırlarının penceresi (25 Aralık 2026): 9 km'lik parça, 4 km'de bir. Eskiden karolarla birlikte her km'de 5 km'lik
 * parça yeniden iniyordu: şehirde km başına ~170 KB. Şimdi istek 4 kat, veri ~2,7 kat az; ilerideki en az 5 km hep bellekte.
 */
const LIMIT_STEP_M = 4_000;
export function limitBucket(along: number) { return Math.floor(Math.max(0, along) / LIMIT_STEP_M); }
export function limitSlice(model: { coords: GeoPoint[]; cumulative: number[]; total: number }, bucket: number, revision: number) {
  const start = bucket * LIMIT_STEP_M;
  const from = Math.max(0, start - 300);
  const to = Math.min(model.total, start + LIMIT_STEP_M + AHEAD_METERS);
  if (model.coords.length < 2 || to <= from) return undefined;
  const line = sliceRoute(model.coords, model.cumulative, from, to);
  return line.length < 2 ? undefined : { key: revision + ':' + bucket, line };
}

/** Pencerenin hangi km'de olduğu (memo anahtarı için). */
export function aheadBucket(along: number) {
  return Math.floor(Math.max(0, along) / STEP_METERS);
}

/** Konumdan itibaren önündeki 5 km (arkada 300 m pay). */
export function aheadSlice(model: { coords: GeoPoint[]; cumulative: number[]; total: number }, bucket: number, revision: number): AheadSlice | undefined {
  if (model.coords.length < 2) return undefined;
  const start = bucket * STEP_METERS;
  const from = Math.max(0, start - 300);
  const to = Math.min(model.total, start + AHEAD_METERS + STEP_METERS);
  if (to <= from) return undefined;
  const line = sliceRoute(model.coords, model.cumulative, from, to);
  if (line.length < 2) return undefined;
  return { key: revision + ':' + bucket, line, tiles: tilesAlong(line) };
}
