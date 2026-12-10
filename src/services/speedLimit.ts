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

/*
 * 8 Aralık 2026 (kullanıcı: "belirli bir yere kadar hız sınırı hiç gösterilmedi"). Ölçüm (rota boyunca 50 m'de bir,
 * bizim yöndeki yolda maxspeed etiketi var mı): Manisa şehir içi %44, İzmir %15, Ankara %29, Bursa %14,
 * Manisa → İzmir %70. Yani şehirde yolun çoğunda etiket yok ve sınır hiç görünmüyordu. Etiket yoksa Türkiye'nin yasal
 * genel sınırı (Karayolları Trafik Yönetmeliği md. 100, otomobil) yol sınıfından tahmin edilir ve `estimated` işaretlenir:
 * otoyol 120, yerleşim yeri 50, şehirlerarası bölünmüş yol 110, şehirlerarası iki yönlü yol 90, yaşam sokağı 20.
 * Yerleşim yeri: looksUrban (yakındaki sokak ve yol yoğunluğu).
 * Bağlantı yolları (rampa) tahmin edilmez (önceki sınır kalır). Tahmini sınırda hız aşım zili çalmaz.
 */
const zoneDefaults: Record<string, number> = { urban: 50, rural: 90, trunk: 110, motorway: 120, living_street: 20, walk: 7 };
const ESTIMATE_CLASSES = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']);
const STREET_CLASSES = new Set(['residential', 'living_street']);

export type SpeedLimitValue = { limit: number; estimated: boolean };

/** `maxspeed:type`, `source:maxspeed`, `zone:maxspeed`, `zone:traffic` (ör. "TR:urban") → yasal sınır. */
function zoneLimit(tags: Record<string, string>) {
  for (const key of ['maxspeed:type', 'source:maxspeed', 'zone:maxspeed', 'zone:traffic']) {
    const zone = tags[key]?.trim().toLowerCase().match(/^[a-z]{2}:([a-z_]+)$/);
    if (zone && zoneDefaults[zone[1]]) return { limit: zoneDefaults[zone[1]], zone: zone[1] };
  }
  return undefined;
}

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

function lineOf(element: OverpassElement) {
  return (element.geometry ?? []).flatMap((node) => (node ? [{ latitude: node.lat, longitude: node.lon }] : []));
}

/**
 * Yerleşim yeri mi? 200 m içinde TR:urban etiketli yol, en az iki konut sokağı ya da (şehir bulvarlarında yan sokaklar
 * çoğu zaman tertiary/secondary) toplam en az altı ayrı yol. Şehirlerarası yolda bu çevrede birkaç yol olur.
 */
function looksUrban(elements: OverpassElement[], point: GeoPoint) {
  let streets = 0;
  let roads = 0;
  for (const element of elements) {
    const tags = element.tags ?? {};
    if (nearestSegment(point, lineOf(element)).gap >= 200) continue;
    if (zoneLimit(tags)?.zone === 'urban') return true;
    if (STREET_CLASSES.has(tags.highway ?? '') && ++streets >= 2) return true;
    if (++roads >= 6) return true;
  }
  return false;
}

/** Etiketsiz yolun yasal genel sınırı (Türkiye, otomobil). */
function estimateLimit(tags: Record<string, string>, urban: () => boolean) {
  const highway = tags.highway ?? '';
  if (!ESTIMATE_CLASSES.has(highway)) return undefined;
  const zone = zoneLimit(tags);
  if (zone) return zone.limit;
  if (highway === 'motorway') return 120;
  if (highway === 'living_street') return 20;
  if (highway === 'residential' || urban()) return 50;
  // Şehirlerarası: tek yönlü (bölünmüş yolun bir şeridi) ya da trunk → 110, iki yönlü → 90.
  return highway === 'trunk' || tags.oneway === 'yes' || tags.dual_carriageway === 'yes' ? 110 : 90;
}

export function pickSpeedLimit(elements: OverpassElement[], point: GeoPoint, heading?: number, road?: string): SpeedLimitValue | undefined {
  let best: { score: number; limit: number; estimated: boolean } | undefined;
  let urbanCache: boolean | undefined;
  const urban = () => (urbanCache ??= looksUrban(elements, point));
  for (const element of elements) {
    const tags = element.tags ?? {};
    const line = lineOf(element);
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
    const tagged = parseMaxspeed((forward ? tags['maxspeed:forward'] : tags['maxspeed:backward']) ?? tags.maxspeed);
    const limit = tagged ?? estimateLimit(tags, urban);
    if (!limit) continue;
    const named = road && tags.name && road.toLocaleLowerCase('tr-TR').includes(tags.name.toLocaleLowerCase('tr-TR')) ? -12 : 0;
    // Aynı yerde etiketli bir yol varsa tahmine tercih edilir (4 m pay).
    const score = segment.gap + aligned * 15 + named + (tagged ? 0 : 4);
    if (!best || score < best.score) best = { score, limit, estimated: !tagged };
  }
  return best ? { limit: best.limit, estimated: best.estimated } : undefined;
}

const roadFilter = '["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]';

export type SpeedCorridor = { key: string; line: GeoPoint[]; elements: OverpassElement[] };

/**
 * ÖNÜNDEKİ 5 KM'NİN HIZ SINIRLARI (2 Aralık 2026): rota boyunca tek bir Overpass sorgusu (her 1 km'de pencere kayar).
 * Sinyal giderse sınır bu bellekten okunur; indirme başarısız olursa eldeki pencere korunur, geride kalan pencere
 * yenisi gelince bellekten silinir.
 */
export function useRouteSpeedLimits(enabled: boolean, slice: { key: string; line: GeoPoint[] } | undefined) {
  const [corridor, setCorridor] = useState<SpeedCorridor | undefined>(undefined);
  // Başarısız indirme yeniden denenir (6 / 15 / 30 sn): eskiden ilk pencere düşerse pencere 1 km kayana kadar sınır yoktu.
  const [retry, setRetry] = useState(0);
  const key = enabled && slice ? slice.key : undefined;
  useEffect(() => { setRetry(0); }, [key]);
  useEffect(() => {
    if (!enabled) { setCorridor(undefined); return undefined; }
    if (!slice) return undefined;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // ~120 m'de bir nokta (en çok 70): Overpass "around" çoklu nokta ile hat çevresini sorar.
    const points: GeoPoint[] = [];
    for (const point of slice.line) if (!points.length || distanceMeters(points[points.length - 1], point) >= 120) points.push(point);
    const step = Math.max(1, Math.ceil(points.length / 70));
    const coords = points.filter((_, index) => index % step === 0 || index === points.length - 1)
      .map((point) => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5)).join(',');
    // Etiketsiz yollar da gelir (sınır yol sınıfından tahmin edilir; yan sokaklar yerleşim yeri ipucu). 5 km ≈ 60–100 KB.
    const query = '[out:json][timeout:25];way(around:35,' + coords + ')' + roadFilter + ';out tags geom;';
    const line = slice.line;
    const sliceKey = slice.key;
    overpassQuery(query, controller.signal, 25_000, 5_000)
      .then((response) => { if (!controller.signal.aborted) setCorridor({ key: sliceKey, line, elements: response.elements ?? [] }); })
      .catch(() => {
        if (controller.signal.aborted || retry >= 3) return;
        timer = setTimeout(() => setRetry((value) => value + 1), [6_000, 15_000, 30_000][retry]);
      });
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, retry]);
  return corridor;
}

/** Sürüşte üzerinde bulunulan yolun hız sınırı (km/sa). Önce önündeki 5 km'nin belleği, yoksa her ~300 m'de canlı sorgu. */
export function useSpeedLimit(enabled: boolean, point: GeoPoint | undefined, heading: number | undefined, road: string | undefined, corridor?: SpeedCorridor) {
  const [limit, setLimitState] = useState<SpeedLimitValue | undefined>(undefined);
  // Aynı değer yeniden yazılınca HUD baştan çizilmesin.
  const setLimit = (value: SpeedLimitValue | undefined) => setLimitState((old) =>
    old?.limit === value?.limit && old?.estimated === value?.estimated ? old : value);
  const last = useRef<{ point: GeoPoint; road?: string; at: number } | undefined>(undefined);
  const busy = useRef<AbortController | undefined>(undefined);
  const misses = useRef(0);

  useEffect(() => {
    if (!enabled) { setLimit(undefined); last.current = undefined; misses.current = 0; busy.current?.abort(); return; }
    if (!point) return;
    // İndirilmiş pencerenin içindeysen ağ beklenmez (sinyal yokken de çalışır).
    if (corridor && corridor.elements.length && nearestSegment(point, corridor.line).gap < 45) {
      const found = pickSpeedLimit(corridor.elements, point, heading, road);
      if (found) { misses.current = 0; setLimit(found); last.current = { point, road, at: Date.now() }; return; }
    }
    if (busy.current) return;
    const previous = last.current;
    const moved = previous ? distanceMeters(previous.point, point) : Infinity;
    const roadChanged = Boolean(road && previous && previous.road !== road && moved > 60);
    if (!roadChanged && moved < 300 && Date.now() - (previous?.at ?? 0) < 60_000) return;
    if (previous && Date.now() - previous.at < 8_000) return;
    last.current = { point, road, at: Date.now() };
    const controller = new AbortController();
    busy.current = controller;
    const around = '(around:60,' + point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5) + ')';
    const query = '[out:json][timeout:8];way' + around + roadFilter + ';out tags geom 40;';
    overpassQuery(query, controller.signal, 8_000, 3_000)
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
      // Ağ hatasında 8 sn sonra yeniden denenebilsin (eskiden 300 m / 60 sn bekleniyordu).
      .catch(() => { if (last.current && !controller.signal.aborted) last.current = { ...last.current, at: Date.now() - 52_000 }; })
      .finally(() => { if (busy.current === controller) busy.current = undefined; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, point?.latitude, point?.longitude, road, corridor]);

  useEffect(() => () => { busy.current?.abort(); }, []);
  return limit;
}
