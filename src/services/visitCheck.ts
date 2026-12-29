import { cityForPlace } from '../data/cityBadges';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import { provincePlateAt } from '../data/provinceLocation';
import type { LocationFix } from './currentLocation';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/*
 * ZİYARET KİLİDİ (29 Aralık 2026, kullanıcı: "bir yerin kilidini açmak için o yere varmış olmak lazım, konum olarak
 * gerçekten o şehirde olman lazım"). "Gittim" yalnız telefon gerçekten oradayken işlenir: yerin çevresinde VE yerin
 * ilinde. Haritadaki nokta geniş yerlerin ortasında durduğu için göl, millî park, dağ gibi yerlerde çevre geniştir.
 * Eskiden işaretlenmiş ziyaretlere dokunulmaz.
 */
const NEAR_M = 500;
/** Navigasyon "vardın" dedi: otopark yerin biraz uzağında olabilir. */
const ARRIVED_M = 1_500;
const WIDE: [RegExp, number][] = [
  [/^(van gölü|tuz gölü)$/, 45_000],
  [/göl|baraj/, 12_000],
  [/mill[iî] park|tabiat parkı|koruma alanı|dağ|vadi|kanyon|yayla|orman|yürüyüş/, 8_000],
  [/ada|plaj|koy|sahil|ören yeri|antik kent|surlar|semt|kayak/, 2_500],
];
const lower = (text: string) => text.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();

/** Yerin "oradayım" sayılan çevresi (metre). Ada göre değil türe göre; adı "Adana Müzesi" olan ada sayılmaz. */
export function visitRadius(place: Pick<Place, 'name' | 'typeLabel' | 'category'>) {
  const type = lower(place.typeLabel ?? '');
  if (WIDE[0][0].test(lower(place.name).trim())) return WIDE[0][1];
  for (const [pattern, meters] of WIDE.slice(1)) if (new RegExp('(^|[^a-zçğıöşü])(' + pattern.source + ')').test(type)) return meters;
  return place.category === 'Doğa' ? 4_000 : NEAR_M;
}

export type VisitCheck = { ok: true } | { ok: false; reason: 'noPoint' | 'mocked' } | { ok: false; reason: 'far' | 'province'; meters: number };

/** Bu konumdan `place` için "gittim" denebilir mi? */
export function checkVisit(place: Place, fix: GeoPoint & { accuracy?: number; mocked?: boolean }, arrived = false): VisitCheck {
  if (fix.mocked) return { ok: false, reason: 'mocked' };
  const point = getPlaceCoordinates(place);
  if (!point) return { ok: false, reason: 'noPoint' };
  const meters = distanceMeters(point, fix);
  const reach = Math.max(visitRadius(place), arrived ? ARRIVED_M : 0) + Math.min(200, Math.max(0, fix.accuracy ?? 0));
  if (meters > reach) return { ok: false, reason: 'far', meters };
  // Kıyıda ve sınırda il bulunamayabilir: o zaman uzaklık yeter. Göl ve dağ iki ile birden yayılabilir.
  const wanted = cityForPlace(place)?.plate;
  const actual = provincePlateAt(fix);
  if (wanted && actual && wanted !== actual && reach < 4_000 && meters > 1_000) return { ok: false, reason: 'province', meters };
  return { ok: true };
}

/** Konum ziyaret için yeterince yeni ve net mi? */
export function isVisitFix(fix: LocationFix | null, maxAge = 60_000): fix is LocationFix {
  return Boolean(fix && Date.now() - fix.at < maxAge && (fix.accuracy === undefined || fix.accuracy <= 200));
}
