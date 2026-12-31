import type { GeoPoint } from './geocoding';

/*
 * HARİTADAKİ SÜRE BALONLARININ YERİ (1 Ocak 2027). Seçenek olan yolun balonu öbür yollardan en çok ayrıldığı yere, seçili
 * yolunki uçlardan, duraklardan ve öbür balonlardan en uzak noktaya konur: her balon hangi çizgiyi anlattığını belli eder.
 * Ekrandaki yönünü (sağ üst, sol alt…) harita sayfası seçer (veyoraMapHtml `layoutBalloons`).
 */
const PROBES = 40;
/** Bundan az ayrılan yol ayrı bir seçenek gibi görünmez; balonu öbürünün üstüne binerdi. */
const APART_M = 90;

function flat(point: GeoPoint, latitude: number): [number, number] {
  return [point.longitude * 111_320 * Math.cos(latitude * Math.PI / 180), point.latitude * 110_540];
}
const gap = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Çizginin eşit aralıklı noktaları (uçlar dahil). */
function sample(points: GeoPoint[], count: number): GeoPoint[] {
  const latitude = points[0].latitude;
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + gap(flat(points[i - 1], latitude), flat(points[i], latitude)));
  const total = along[along.length - 1];
  if (!total) return [points[0]];
  let at = 0;
  return Array.from({ length: count }, (_, index) => {
    const want = total * index / (count - 1);
    while (at < along.length - 2 && along[at + 1] < want) at++;
    const share = Math.max(0, Math.min(1, (want - along[at]) / (along[at + 1] - along[at] || 1)));
    return { latitude: points[at].latitude + (points[at + 1].latitude - points[at].latitude) * share,
      longitude: points[at].longitude + (points[at + 1].longitude - points[at].longitude) * share };
  });
}

/** Her yol için balonun bağlanacağı nokta; ayrılmayan yolda boş. `avoid`: başlangıç, varış ve duraklar. */
export function balloonPoints(routes: GeoPoint[][], active: number, avoid: GeoPoint[]): Array<GeoPoint | undefined> {
  const latitude = routes[active]?.[0]?.latitude ?? routes[0]?.[0]?.latitude ?? 39;
  const probes = routes.map((points) => (points.length > 1 ? sample(points, PROBES) : []));
  const flats = probes.map((points) => points.map((point) => flat(point, latitude)));
  const result: Array<GeoPoint | undefined> = routes.map(() => undefined);
  // Seçenek yolda önce ayrılma uzaklığı şart sonra konmuş balonlardan da uzak olan yer yeğlenir.
  const best = (route: number, others: Array<readonly [number, number]>, least: number, crowd: Array<readonly [number, number]> = []) => {
    let found: number | undefined, score = 0;
    for (let i = Math.round(PROBES * 0.12); i < Math.round(PROBES * 0.88); i++) {
      const here = flats[route][i];
      if (!here) continue;
      let near = Infinity;
      for (const other of others) near = Math.min(near, gap(here, other));
      if (near <= least) continue;
      for (const other of crowd) near = Math.min(near, gap(here, other) * 0.6);
      if (near > score) { score = near; found = i; }
    }
    return found === undefined ? undefined : probes[route][found];
  };
  const placed = avoid.map((point) => flat(point, latitude));
  routes.forEach((_, index) => {
    if (index === active) return;
    const point = best(index, flats.flatMap((line, other) => (other === index ? [] : line)), APART_M, placed);
    if (point) { result[index] = point; placed.push(flat(point, latitude)); }
  });
  if (routes[active]) result[active] = best(active, placed, 0);
  return result;
}
