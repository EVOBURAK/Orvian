import type { GeoPoint } from '../services/geocoding';

/*
 * TÜRKİYE SINIRI (1 Aralık 2026). Uygulama şimdilik yalnız Türkiye'de çalışır: harita dışarıyı gri gösterir, yer
 * taraması ve arama sınır dışına çıkmaz. Geometri 81 ilin poligonlarından üretildi (scripts/build-turkey-border.py →
 * turkeyBorder.json: anakara, Trakya ve adalar; 6.525 nokta).
 */
type Ring = Array<[number, number]>;
/**
 * rings: tam kara sınırı (anakara, Trakya, adalar) — "Türkiye'de mi?" testi.
 * mask: haritadaki gri örtünün deliği (kara + ~2 km kıyı payı; Boğaz, Haliç, Marmara içeride). simple: yazı süzgeci.
 */
type Border = { rings: Ring[]; mask: Ring[]; simple: Ring[]; bbox: [number, number, number, number] };

let border: Border | undefined;
let boxes: Array<[number, number, number, number]> | undefined;
// Hız: her halkanın kenarları 0,05°'lik enlem şeritlerine dizilir; ışın testi yalnız noktanın şeridindeki kenarlara bakar
// (anakara halkası 4.442 kenar → şerit başına ~20). 1.500 nokta: 104 ms → ~2 ms (Node).
const BAND = 0.05;
let bands: Array<Map<number, number[]>> | undefined;

export function turkeyBorder(): Border {
  if (!border) {
    border = require('./turkeyBorder.json') as Border;
    boxes = border.rings.map((ring) => {
      let w = 180, s = 90, e = -180, n = -90;
      for (const [x, y] of ring) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
      return [w, s, e, n];
    });
    bands = border.rings.map((ring) => {
      const index = new Map<number, number[]>();
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi === yj) continue;
        for (let band = Math.floor(Math.min(yi, yj) / BAND); band <= Math.floor(Math.max(yi, yj) / BAND); band += 1) {
          const list = index.get(band);
          if (list) list.push(xi, yi, xj, yj); else index.set(band, [xi, yi, xj, yj]);
        }
      }
      return index;
    });
  }
  return border;
}

/** Haritanın kaydırılabileceği kutu (Türkiye + biraz pay). */
export const TURKEY_BOUNDS = { west: 24.6, south: 34.9, east: 45.9, north: 42.9 };

function insideRing(x: number, y: number, ringIndex: number) {
  const edges = bands![ringIndex].get(Math.floor(y / BAND));
  if (!edges) return false;
  let inside = false;
  for (let k = 0; k < edges.length; k += 4) {
    const xi = edges[k], yi = edges[k + 1], xj = edges[k + 2], yj = edges[k + 3];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Aynı yerler her taramada yeniden sorulur: ~100 m'lik hücre başına sonuç saklanır.
const verdicts = new Map<string, boolean>();

/** Nokta Türkiye sınırları içinde mi? `marginKm` kadar kıyı/sınır payı (kıyıdaki yerler, sınır kapıları). */
export function isInTurkey(point: GeoPoint, marginKm = 1.5) {
  const cacheKey = point.latitude.toFixed(3) + ',' + point.longitude.toFixed(3) + ':' + marginKm;
  const known = verdicts.get(cacheKey);
  if (known !== undefined) return known;
  const verdict = classify(point, marginKm);
  if (verdicts.size > 20_000) verdicts.clear();
  verdicts.set(cacheKey, verdict);
  return verdict;
}

function classify(point: GeoPoint, marginKm: number): boolean {
  const { latitude: y, longitude: x } = point;
  const [w, s, e, n] = turkeyBorder().bbox;
  if (x < w - 0.1 || x > e + 0.1 || y < s - 0.1 || y > n + 0.1) return false;
  const rings = border!.rings;
  for (let index = 0; index < rings.length; index += 1) {
    const box = boxes![index];
    if (x < box[0] - 0.05 || x > box[2] + 0.05 || y < box[1] - 0.05 || y > box[3] + 0.05) continue;
    if (insideRing(x, y, index)) return true;
  }
  if (marginKm <= 0) return false;
  // Pay: kıyıya/sınıra çok yakın noktalar (iskele, kale, sınır kapısı) dışarıda sayılmasın.
  const dLat = marginKm / 111;
  const dLon = marginKm / (111 * Math.cos((y * Math.PI) / 180));
  return [[dLat, 0], [-dLat, 0], [0, dLon], [0, -dLon]].some(([a, b]) => classify({ latitude: y + a, longitude: x + b }, 0));
}

/** Görünen/taranan alan Türkiye'ye değiyor mu? (Değmiyorsa hiçbir ağ isteği yapılmaz.) */
export function areaTouchesTurkey(area: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }) {
  const [w, s, e, n] = turkeyBorder().bbox;
  const west = area.longitude - area.longitudeDelta / 2;
  const east = area.longitude + area.longitudeDelta / 2;
  const south = area.latitude - area.latitudeDelta / 2;
  const north = area.latitude + area.latitudeDelta / 2;
  if (east < w || west > e || north < s || south > n) return false;
  // Kutu kesişiyor: 5×5 örnek noktadan biri içerideyse ya da alan Türkiye'yi kapsayacak kadar büyükse.
  if (area.latitudeDelta > 3 || area.longitudeDelta > 4) return true;
  for (let i = 0; i <= 4; i += 1) {
    for (let j = 0; j <= 4; j += 1) {
      if (isInTurkey({ latitude: south + ((north - south) * i) / 4, longitude: west + ((east - west) * j) / 4 }, 3)) return true;
    }
  }
  return false;
}
