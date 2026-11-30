import { useEffect, useRef, useState } from 'react';
import { overpassQuery } from './osmPlaces';
import type { OverpassElement } from './osmPlaces';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/*
 * Hız sınırı (OpenStreetMap `maxspeed`): sürüş sırasında üzerinde bulunulan yolun hız sınırını bulur.
 * Bulunduğun noktanın 30 m çevresindeki yollar sorgulanır; gidiş yönüne en uygun ve en yakın yol seçilir.
 * Etiket yoksa tahmin yapılmaz: yanlış bir sınır göstermektense hiç göstermemek daha güvenli.
 */

const zoneDefaults: Record<string, number> = { urban: 50, rural: 90, trunk: 110, motorway: 120, living_street: 20, walk: 7 };

export function parseMaxspeed(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = raw.trim().toLowerCase();
  const number = value.match(/^(\d{1,3})(?:\s*(mph|knots))?$/);
  if (number) {
    const speed = Number(number[1]);
    if (!speed) return undefined;
    return number[2] === 'mph' ? Math.round(speed * 1.609) : number[2] === 'knots' ? Math.round(speed * 1.852) : speed;
  }
  const zone = value.match(/^[a-z]{2}:([a-z_]+)$/);
  if (zone) return zoneDefaults[zone[1]];
  if (value === 'walk') return zoneDefaults.walk;
  return undefined; // none, signals, variable…
}

function bearing(a: GeoPoint, b: GeoPoint) {
  const toRad = Math.PI / 180;
  const y = Math.sin((b.longitude - a.longitude) * toRad) * Math.cos(b.latitude * toRad);
  const x = Math.cos(a.latitude * toRad) * Math.sin(b.latitude * toRad)
    - Math.sin(a.latitude * toRad) * Math.cos(b.latitude * toRad) * Math.cos((b.longitude - a.longitude) * toRad);
  return (Math.atan2(y, x) / toRad + 360) % 360;
}

/** Noktanın yol parçasına uzaklığı (m) ve o parçanın yönü. */
function nearestSegment(point: GeoPoint, line: GeoPoint[]) {
  let best = { gap: Infinity, heading: 0 };
  const cos = Math.cos(point.latitude * Math.PI / 180);
  for (let index = 1; index < line.length; index += 1) {
    const a = line[index - 1];
    const b = line[index];
    const ax = (a.longitude - point.longitude) * cos;
    const ay = a.latitude - point.latitude;
    const bx = (b.longitude - point.longitude) * cos;
    const by = b.latitude - point.latitude;
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
    const gap = Math.hypot(ax + t * dx, ay + t * dy) * 111_320;
    if (gap < best.gap) best = { gap, heading: bearing(a, b) };
  }
  return best;
}

export function pickSpeedLimit(elements: OverpassElement[], point: GeoPoint, heading?: number, road?: string) {
  let best: { score: number; limit: number } | undefined;
  for (const element of elements) {
    const tags = element.tags ?? {};
    const line = (element.geometry ?? []).flatMap((node) => (node ? [{ latitude: node.lat, longitude: node.lon }] : []));
    if (line.length < 2) continue;
    const segment = nearestSegment(point, line);
    if (segment.gap > 35) continue;
    let forward = true;
    let aligned = 0;
    if (typeof heading === 'number' && heading >= 0) {
      const delta = Math.abs(((heading - segment.heading + 540) % 360) - 180);
      forward = delta <= 90;
      const off = forward ? delta : 180 - delta;
      if (off > 50) continue; // kesişen yol (köprü altı, kavşak kolu)
      aligned = off / 50;
      if (!forward && tags.oneway === 'yes') continue;
    }
    const limit = parseMaxspeed((forward ? tags['maxspeed:forward'] : tags['maxspeed:backward']) ?? tags.maxspeed);
    if (!limit) continue;
    const named = road && tags.name && road.toLocaleLowerCase('tr-TR').includes(tags.name.toLocaleLowerCase('tr-TR')) ? -12 : 0;
    const score = segment.gap + aligned * 15 + named;
    if (!best || score < best.score) best = { score, limit };
  }
  return best?.limit;
}

/** Sürüşte üzerinde bulunulan yolun hız sınırı (km/sa). Her ~300 m'de ya da yol adı değişince yenilenir. */
export function useSpeedLimit(enabled: boolean, point: GeoPoint | undefined, heading: number | undefined, road: string | undefined) {
  const [limit, setLimit] = useState<number | undefined>(undefined);
  const last = useRef<{ point: GeoPoint; road?: string; at: number } | undefined>(undefined);
  const busy = useRef<AbortController | undefined>(undefined);
  const misses = useRef(0);

  useEffect(() => {
    if (!enabled) { setLimit(undefined); last.current = undefined; misses.current = 0; busy.current?.abort(); return; }
    if (!point || busy.current) return;
    const previous = last.current;
    const moved = previous ? distanceMeters(previous.point, point) : Infinity;
    const roadChanged = Boolean(road && previous && previous.road !== road && moved > 60);
    if (!roadChanged && moved < 300 && Date.now() - (previous?.at ?? 0) < 60_000) return;
    if (previous && Date.now() - previous.at < 8_000) return;
    last.current = { point, road, at: Date.now() };
    const controller = new AbortController();
    busy.current = controller;
    const around = '(around:30,' + point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5) + ')';
    const query = '[out:json][timeout:8];way' + around + '["highway"]["maxspeed"];way' + around + '["highway"]["maxspeed:forward"];out tags geom 12;';
    overpassQuery(query, controller.signal, 8_000, 3_000, { background: true })
      .then((response) => {
        if (controller.signal.aborted) return;
        const found = pickSpeedLimit(response.elements ?? [], point, heading, road);
        if (found) { misses.current = 0; setLimit(found); }
        else {
          // Tek bir boş sonuç sınırı hemen silmez (etiketsiz kısa bir bağlantı yolu olabilir).
          misses.current += 1;
          if (misses.current >= 2) setLimit(undefined);
        }
      })
      .catch(() => undefined)
      .finally(() => { if (busy.current === controller) busy.current = undefined; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, point?.latitude, point?.longitude, road]);

  useEffect(() => () => { busy.current?.abort(); }, []);
  return limit;
}
