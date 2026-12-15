import type { GeoPoint } from './geocoding';
import type { NavModel, NavProgress } from '../routing';
import { simplifyIndexes } from '../core';

/**
 * Haritaya çizilecek rota çizgisini sadeleştirir (Douglas–Peucker). OSRM "tam" geometri verir: Manisa–İstanbul
 * gibi bir rotada on binlerce nokta. Aynı çizgi kenar + renk + geçilen kısım olarak birkaç kez çizildiğinden harita
 * ağırlaşır. Ekranda fark edilmeyecek sapma payıyla (kısa rotada ~3 m, uzunda ~25 m) birkaç yüz noktaya indirilir.
 * Navigasyon hesapları her zaman TAM geometriyle yapılır; bu yalnızca çizim içindir.
 * Dönen `indexes`, tutulan noktaların özgün sıradaki yerleridir (geçilen/kalan ayrımı için).
 */
export type DisplayLine = { points: GeoPoint[]; indexes: number[] };

const overviews = new WeakMap<GeoPoint[], DisplayLine>();
const fitCoordinates = new WeakMap<GeoPoint[], GeoPoint[]>();

/** Alternatifler eklenirken değişmeyen rotaların çizim geometrisini yeniden hesaplama. */
export function routeOverview(points: GeoPoint[]): DisplayLine {
  const existing = overviews.get(points);
  if (existing) return existing;
  const line = simplifyForDisplay(points);
  overviews.set(points, line);
  return line;
}

/** Harita sığdırması çizginin tamamıyla aynı kutuyu kullanır. Tarih çizgisini aşan rotayı koru. */
export function routeFitCoordinates(points: GeoPoint[]): GeoPoint[] {
  if (points.length <= 2) return points;
  const cached = fitCoordinates.get(points);
  if (cached) return cached;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const point of points) {
    south = Math.min(south, point.latitude);
    west = Math.min(west, point.longitude);
    north = Math.max(north, point.latitude);
    east = Math.max(east, point.longitude);
  }
  const fit = east - west > 180 ? points : [{ latitude: south, longitude: west }, { latitude: north, longitude: east }];
  fitCoordinates.set(points, fit);
  return fit;
}

/**
 * `toleranceMeters` verilmezse rota uzunluğuna göre seçilir (60 km → 3 m, 500 km → 25 m); navigasyonun yakın görünümü
 * için 3 m ver. Hesap Rust çekirdeğinde (core/orvian-core/src/simplify.rs).
 */
export function simplifyForDisplay(points: GeoPoint[], toleranceMeters?: number): DisplayLine {
  if (points.length <= 200) return { points, indexes: points.map((_, index) => index) };
  const indexes = simplifyIndexes(points, toleranceMeters);
  return { points: indexes.map((index) => points[index]), indexes };
}

/** Navigasyonda: geçilen ve kalan kısım (sadeleştirilmiş çizgiden), ayrım noktası araç konumu. */
export function splitDisplayLine(line: DisplayLine, segment: number, at?: GeoPoint) {
  let low = 0;
  let high = line.indexes.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (line.indexes[middle] <= segment) low = middle + 1;
    else high = middle;
  }
  const travelled = line.points.slice(0, low);
  const remaining = line.points.slice(low);
  if (at) {
    travelled.push(at);
    remaining.unshift(at);
  }
  return { travelled, remaining };
}

/** İşaret her konumu izler. Çizginin ayrımı, anlamlı mesafe kat edilince yeniden gönderilir. */
export function shouldUpdateDisplayProgress(previous: NavProgress, next: NavProgress, walking: boolean) {
  return next.arrived !== previous.arrived || (next.offset < 40) !== (previous.offset < 40)
    || (next.segment === 0) !== (previous.segment === 0)
    || Math.abs(next.along - previous.along) >= (walking ? 2 : 6);
}

/*
 * DÖNÜŞ OKU (15 Aralık 2026, kullanıcı: "dönüş var ya orada okla göstersin"). Sıradaki manevranın 35 m öncesinden
 * ~25 m sonrasına kadar rotanın kendi geometrisi gövde, ucunda yere yatık üçgen ok başı (metre cinsinden; harita
 * döndükçe ve eğildikçe yolla birlikte döner). Yalnız çizim; [boylam, enlem] çiftleri döner.
 */
const ARROW_BEFORE_M = 35;
const ARROW_HEAD_M = 11;
const ARROW_HALF_WIDTH_M = 7.5;
function pointAlong(model: NavModel, along: number): [number, number] {
  const c = model.cumulative;
  let low = 1, high = c.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (c[middle] < along) low = middle + 1; else high = middle;
  }
  const a = model.coords[low - 1], b = model.coords[low];
  const span = c[low] - c[low - 1];
  const u = span > 0 ? Math.min(1, Math.max(0, (along - c[low - 1]) / span)) : 0;
  return [a.longitude + (b.longitude - a.longitude) * u, a.latitude + (b.latitude - a.latitude) * u];
}
/** Rotanın iki mesafe arasındaki parçası (çizim için). */
export function routeSlice(model: NavModel, from: number, to: number): GeoPoint[] {
  const toPoint = ([longitude, latitude]: [number, number]) => ({ latitude, longitude });
  const out = [toPoint(pointAlong(model, from))];
  for (let i = 0; i < model.coords.length; i += 1) {
    const at = model.cumulative[i];
    if (at <= from) continue;
    if (at >= to) break;
    out.push(model.coords[i]);
  }
  out.push(toPoint(pointAlong(model, to)));
  return out;
}
/** Rotada bir mesafedeki nokta ve yön (derece). */
export function routePose(model: NavModel, along: number) {
  const [longitude, latitude] = pointAlong(model, along);
  const [bx, by] = pointAlong(model, Math.min(model.total, along + 15));
  const [ax, ay] = pointAlong(model, Math.max(0, along - 15));
  const bearing = (Math.atan2((bx - ax) * Math.cos(latitude * Math.PI / 180), by - ay) * 180 / Math.PI + 360) % 360;
  return { point: { latitude, longitude }, bearing };
}
export function maneuverArrow(model: NavModel, turnAlong: number, roundabout: boolean) {
  if (model.coords.length < 2) return undefined;
  const start = Math.max(0, turnAlong - ARROW_BEFORE_M);
  const end = Math.min(model.total, turnAlong + (roundabout ? 55 : 24));
  if (end - start < 20) return undefined;
  const shaft: [number, number][] = [pointAlong(model, start)];
  for (let i = 0; i < model.coords.length; i += 1) {
    const at = model.cumulative[i];
    if (at <= start) continue;
    if (at >= end) break;
    shaft.push([model.coords[i].longitude, model.coords[i].latitude]);
  }
  const tipBase = pointAlong(model, end);
  shaft.push(tipBase);
  // Ok başının yönü son ~8 m'den (kavşaktaki tek düğüm sapmasını almaz).
  const [bx, by] = pointAlong(model, Math.max(start, end - 8));
  const mx = 111320 * Math.cos(tipBase[1] * Math.PI / 180), my = 110540;
  const dx = (tipBase[0] - bx) * mx, dy = (tipBase[1] - by) * my;
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return undefined;
  const ux = dx / length, uy = dy / length;
  const at = (east: number, north: number): [number, number] => [tipBase[0] + east / mx, tipBase[1] + north / my];
  const head: [number, number][] = [
    at(-uy * ARROW_HALF_WIDTH_M, ux * ARROW_HALF_WIDTH_M),
    at(ux * ARROW_HEAD_M, uy * ARROW_HEAD_M),
    at(uy * ARROW_HALF_WIDTH_M, -ux * ARROW_HALF_WIDTH_M),
  ];
  return { shaft, head };
}
