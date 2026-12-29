import type { Place } from '../data/places';
import { catalogPlace, catalogRow, catalogTop } from '../data/turkeyPlaces';
import { isPlainName } from './coordinateRefine';
import type { GeoPoint } from './geocoding';

/*
 * YOL ÜSTÜNDE DURULACAK YERLER (30 Aralık 2026): Orvian'a "İzmir'den Kaş'a giderken nerede durayım" denince model yoldan
 * 40 km sapan yerler sayabiliyordu. Artık hesaplanan rotanın gerçekten yanından geçtiği bilinen yerler gömülü veri setinden
 * bulunur; hem kartta seçilir hem de modele "yalnız bunlardan öner" diye verilir. Ağ yok.
 */

export type RouteStop = { place: Place; /** Başlangıçtan uzaklık (m). */ along: number; /** Yola kuş uçuşu uzaklık (m). */ off: number };

const NEAR_M = 3_500;
/** Çok bilinen yer (Side, Pamukkale) için biraz daha sapılır. */
const FAMOUS_LINKS = 15;
const FAMOUS_NEAR_M = 8_000;
/** Araçla uğranamayan ya da yolun yanında görünüp uzaktan dolaşılan türler. */
const NOT_A_STOP = /^(?:Ada|Dağ|Koruma alanı|Doğa koruma alanı)$/;
const STEP_M = 1_200;
const MIN_ROUTE_M = 40_000;
const MAX_STOPS = 4;
const DEGREE_M = 111_320;

export function stopsOnRoute(line: readonly GeoPoint[], meters: number, skip: ReadonlySet<string> = new Set()): RouteStop[] {
  if (line.length < 2 || meters < MIN_ROUTE_M) return [];
  // Çizgi ~1,2 km'de bir örneklenir; uzunluk servisin yol uzunluğuna ölçeklenir.
  const samples: Array<{ y: number; x: number; along: number }> = [];
  const squeeze = Math.cos(line[line.length >> 1].latitude * Math.PI / 180) * DEGREE_M;
  let total = 0;
  let kept = -Infinity;
  line.forEach((point, index) => {
    const y = point.latitude * DEGREE_M;
    const x = point.longitude * squeeze;
    if (index) {
      const before = line[index - 1];
      const fromY = before.latitude * DEGREE_M;
      const fromX = before.longitude * squeeze;
      const length = Math.hypot(y - fromY, x - fromX);
      // Düz yolda köşeler kilometrelerce aralıklı olabilir: arası da örneklenir.
      for (let at = kept + STEP_M; at < total + length; at += STEP_M) {
        if (at < total) continue;
        const part = (at - total) / length;
        samples.push({ y: fromY + (y - fromY) * part, x: fromX + (x - fromX) * part, along: at });
        kept = at;
      }
      total += length;
    } else { samples.push({ y, x, along: 0 }); kept = 0; }
  });
  if (!total) return [];
  const edge = Math.min(20_000, meters * 0.12);
  const south = Math.min(...samples.map(({ y }) => y)) - FAMOUS_NEAR_M;
  const north = Math.max(...samples.map(({ y }) => y)) + FAMOUS_NEAR_M;
  const found: Array<RouteStop & { score: number }> = [];
  for (const index of catalogTop({ minLinks: 3 }, 20_000)) {
    const row = catalogRow(index);
    // Fotoğrafı da ünü de olmayan kalıntı (yalnız uzmanların bildiği) uğranacak yer diye önerilmez.
    if (!row || (!row.photo && row.links < 25)) continue;
    const y = row.point.latitude * DEGREE_M;
    if (y < south || y > north) continue;
    const x = row.point.longitude * squeeze;
    let best = (row.links >= FAMOUS_LINKS ? FAMOUS_NEAR_M : NEAR_M) ** 2;
    let at = -1;
    for (const sample of samples) {
      const gap = (sample.y - y) ** 2 + (sample.x - x) ** 2;
      if (gap < best) { best = gap; at = sample.along; }
    }
    if (at < 0) continue;
    const along = at / total * meters;
    if (along < edge || along > meters - edge) continue;
    const place = catalogPlace(index);
    if (!place || skip.has(place.id) || NOT_A_STOP.test(place.typeLabel ?? '') || isPlainName(place)) continue;
    const off = Math.sqrt(best);
    found.push({ place, along, off, score: Math.log2(1 + row.links + (row.unesco ? 40 : 0)) - off / 2_000 });
    if (found.length >= 80) break;
  }
  const gap = Math.max(15_000, meters / 7);
  const chosen: RouteStop[] = [];
  for (const { score: _, ...stop } of found.sort((a, b) => b.score - a.score)) {
    if (chosen.length >= MAX_STOPS) break;
    if (chosen.every((other) => Math.abs(other.along - stop.along) >= gap)) chosen.push(stop);
  }
  return chosen.sort((a, b) => a.along - b.along);
}

/** "Bafa Gölü (göl, Muğla, km 118)": modele giden satır. */
export const stopLine = ({ place, along }: RouteStop) => place.name + ' (' + [place.typeLabel ?? place.category, place.region].filter(Boolean).join(', ')
  + ', km ' + Math.round(along / 1_000) + ')';
