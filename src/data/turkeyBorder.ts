import type { GeoPoint } from '../services/geocoding';
import { flatPoints, requireCore } from '../core/native';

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

export function turkeyBorder(): Border {
  if (!border) border = require('./turkeyBorder.json') as Border;
  return border;
}

/*
 * "Türkiye'de mi?" testi Rust çekirdeğinde (core/orvian-core/src/border.rs: halka kenarları enlem şeritlerine dizili,
 * kıyı payı 4 yönde). Sınır ilk kullanımda bir kez yüklenir.
 */
let borderLoaded = false;
function core() {
  const native = requireCore();
  if (!borderLoaded) {
    // [halka sayısı, bbox×4, (nokta sayısı, boylam, enlem, …)×halka] — ffi.rs orvian_border_load.
    const { rings, bbox } = turkeyBorder();
    let size = 5;
    for (const ring of rings) size += 1 + ring.length * 2;
    const data = new Float64Array(size);
    data[0] = rings.length;
    data.set(bbox, 1);
    let at = 5;
    for (const ring of rings) {
      data[at++] = ring.length;
      for (const [x, y] of ring) { data[at++] = x; data[at++] = y; }
    }
    if (native.borderLoad(data) !== rings.length) throw new Error('Orvian çekirdeği: Türkiye sınırı yüklenemedi');
    borderLoaded = true;
  }
  return native;
}

/** Noktalar için tek çağrıda karar (1 içeride, 0 dışarıda). */
export function inTurkeyMany(points: readonly GeoPoint[], marginKm = 1.5): Uint8Array {
  const verdicts = new Uint8Array(points.length);
  if (!points.length) return verdicts;
  const status = core().inTurkeyMany(flatPoints(points), marginKm, verdicts);
  if (status !== 0) throw new Error('Orvian çekirdeği: sınır testi başarısız (' + status + ')');
  return verdicts;
}

/** Haritanın kaydırılabileceği kutu (Türkiye + biraz pay). */
export const TURKEY_BOUNDS = { west: 24.6, south: 34.9, east: 45.9, north: 42.9 };

const single = new Float64Array(2);
const singleOut = new Uint8Array(1);

/** Nokta Türkiye sınırları içinde mi? `marginKm` kadar kıyı/sınır payı (kıyıdaki yerler, sınır kapıları). */
export function isInTurkey(point: GeoPoint, marginKm = 1.5) {
  single[0] = point.latitude;
  single[1] = point.longitude;
  const status = core().inTurkeyMany(single, marginKm, singleOut);
  if (status !== 0) throw new Error('Orvian çekirdeği: sınır testi başarısız (' + status + ')');
  return singleOut[0] === 1;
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
  const samples: GeoPoint[] = [];
  for (let i = 0; i <= 4; i += 1) {
    for (let j = 0; j <= 4; j += 1) samples.push({ latitude: south + ((north - south) * i) / 4, longitude: west + ((east - west) * j) / 4 });
  }
  return inTurkeyMany(samples, 3).includes(1);
}
