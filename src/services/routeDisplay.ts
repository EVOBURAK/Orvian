import type { GeoPoint } from './geocoding';

/**
 * Haritaya çizilecek rota çizgisini sadeleştirir (Douglas–Peucker). OSRM "tam" geometri verir: Manisa–İstanbul
 * gibi bir rotada on binlerce nokta. Aynı çizgi kenar + renk + geçilen kısım olarak birkaç kez çizildiğinden harita
 * ağırlaşır. Ekranda fark edilmeyecek sapma payıyla (kısa rotada ~3 m, uzunda ~25 m) birkaç yüz noktaya indirilir.
 * Navigasyon hesapları her zaman TAM geometriyle yapılır; bu yalnızca çizim içindir.
 * Dönen `indexes`, tutulan noktaların özgün sıradaki yerleridir (geçilen/kalan ayrımı için).
 */
export type DisplayLine = { points: GeoPoint[]; indexes: number[] };

function lengthMeters(points: GeoPoint[]) {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    const dLat = (b.latitude - a.latitude) * 111_320;
    const dLon = (b.longitude - a.longitude) * 111_320 * Math.cos((a.latitude * Math.PI) / 180);
    total += Math.sqrt(dLat * dLat + dLon * dLon);
  }
  return total;
}

/** `toleranceMeters` verilmezse rota uzunluğuna göre seçilir (genel görünüm); navigasyonun yakın görünümü için 3 m ver. */
export function simplifyForDisplay(points: GeoPoint[], toleranceMeters?: number): DisplayLine {
  if (points.length <= 200) return { points, indexes: points.map((_, index) => index) };
  const tolerance = toleranceMeters ?? Math.min(25, Math.max(3, lengthMeters(points) / 20_000)); // 60 km → 3 m, 500 km → 25 m
  const cosine = Math.cos((points[0].latitude * Math.PI) / 180);
  const x = (point: GeoPoint) => point.longitude * 111_320 * cosine;
  const y = (point: GeoPoint) => point.latitude * 111_320;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  // Özyineleme yerine yığın: çok uzun rotada yığın taşmasın.
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  const limit = tolerance * tolerance;
  while (stack.length) {
    const [first, last] = stack.pop()!;
    const ax = x(points[first]); const ay = y(points[first]);
    const bx = x(points[last]); const by = y(points[last]);
    const dx = bx - ax; const dy = by - ay;
    const length = dx * dx + dy * dy;
    let worst = -1; let worstIndex = -1;
    for (let index = first + 1; index < last; index += 1) {
      const px = x(points[index]); const py = y(points[index]);
      let t = length ? ((px - ax) * dx + (py - ay) * dy) / length : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = ax + t * dx - px; const ey = ay + t * dy - py;
      const distance = ex * ex + ey * ey;
      if (distance > worst) { worst = distance; worstIndex = index; }
    }
    if (worst > limit && worstIndex > 0) {
      keep[worstIndex] = 1;
      stack.push([first, worstIndex], [worstIndex, last]);
    }
  }
  const indexes: number[] = [];
  for (let index = 0; index < points.length; index += 1) if (keep[index]) indexes.push(index);
  return { points: indexes.map((index) => points[index]), indexes };
}

/** Navigasyonda: geçilen ve kalan kısım (sadeleştirilmiş çizgiden), ayrım noktası araç konumu. */
export function splitDisplayLine(line: DisplayLine, segment: number, at?: GeoPoint) {
  let cut = 0;
  while (cut < line.indexes.length && line.indexes[cut] <= segment) cut += 1;
  const before = line.points.slice(0, cut);
  const after = line.points.slice(cut);
  return {
    travelled: at ? [...before, at] : before,
    remaining: at ? [at, ...after] : after,
  };
}
