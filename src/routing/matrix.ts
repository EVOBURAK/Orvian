import { distanceMeters } from './geo';
import type { GeoPoint } from './geo';
import { serviceDown } from './health';
import { requestJson } from './http';
import { valhallaService } from './providers/endpoint';
import { waitForServiceSlot } from './queue';
import type { RouteMode } from './types';
import { kernels } from './kernels';

/*
 * SÜRE TABLOSU VE DURAK SIRASI (8 Aralık 2026).
 * Çok duraklı rotada duraklar eklendiği sırayla gidiliyordu: Manisa'da önce batıdaki, sonra doğudaki, sonra yine
 * batıdaki yere zikzak. Burada tek istekle bütün noktalar arası gerçek yol süresi alınır, en kısa sıra bulunur.
 * Başlangıç ve varış sabit; 8 durağa kadar bütün sıralar denenir, fazlası 2-opt. Ağ yoksa kuş uçuşu × 1,35.
 * Servis: Valhalla sources_to_targets (Manisa 6 nokta 0,1–0,3 sn). FOSSGIS OSRM "table" yedek: aynı istek
 * 0,2 sn ile 10 sn arasında değişiyordu (kısıtlanıyor; 8 Aralık 2026 ölçümü).
 */
export type TravelMatrix = {
  /** saniye; ulaşılamayan çift null */
  durations: Array<Array<number | null>>;
  /** metre */
  distances: Array<Array<number | null>>;
  /** Her noktanın en yakın yola uzaklığı (m): adada, yolsuz dağda kalan yeri belli eder. */
  snapMeters: number[];
  /** true: gerçek yol ağı; false: kuş uçuşu tahmini */
  roads: boolean;
};

const SPEED_KMH: Record<RouteMode, number> = { Araç: 45, Bisiklet: 15, Yaya: 4.5, Trekking: 3.5 };

/** Kuş uçuşu yedek tablo. */
function estimateMatrix(points: GeoPoint[], mode: RouteMode): TravelMatrix {
  const distances = points.map((a) => points.map((b) => distanceMeters(a, b) * 1.35));
  const speed = SPEED_KMH[mode] / 3.6;
  return { distances, durations: distances.map((row) => row.map((meters) => meters / speed)), snapMeters: points.map(() => 0), roads: false };
}

type ValhallaMatrix = { sources_to_targets?: Array<Array<{ time?: number | null; distance?: number | null; begin_lat?: number; begin_lon?: number }>> };

async function valhallaMatrix(points: GeoPoint[], mode: RouteMode, signal: AbortSignal | undefined, timeoutMs: number) {
  const locations = points.map((point) => ({ lat: point.latitude, lon: point.longitude }));
  const costing = mode === 'Araç' ? 'auto' : mode === 'Bisiklet' ? 'bicycle' : 'pedestrian';
  await waitForServiceSlot('valhalla', signal);
  const body = await requestJson<ValhallaMatrix>(valhallaService('sources_to_targets'), {
    method: 'POST', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' },
    body: JSON.stringify({ sources: locations, targets: locations, costing }),
  }, timeoutMs, 'valhalla');
  const rows = body.sources_to_targets;
  if (!rows || rows.length !== points.length) throw new Error('Süre matrisi alınamadı');
  const snapMeters = rows.map((row, index) => {
    const cell = row[index];
    return cell?.begin_lat === undefined || cell.begin_lon === undefined ? 0 : distanceMeters(points[index], { latitude: cell.begin_lat, longitude: cell.begin_lon });
  });
  return {
    durations: rows.map((row) => row.map((cell) => (cell?.time == null ? null : cell.time))),
    distances: rows.map((row) => row.map((cell) => (cell?.distance == null ? null : cell.distance * 1000))),
    snapMeters,
  };
}

type TableResponse = { code?: string; durations?: Array<Array<number | null>>; distances?: Array<Array<number | null>>; sources?: Array<{ distance?: number }> };

async function osrmMatrix(points: GeoPoint[], mode: RouteMode, signal: AbortSignal | undefined, timeoutMs: number) {
  const profile = mode === 'Araç' ? 'routed-car' : mode === 'Bisiklet' ? 'routed-bike' : 'routed-foot';
  const path = points.map((point) => point.longitude.toFixed(6) + ',' + point.latitude.toFixed(6)).join(';');
  await waitForServiceSlot('osrm', signal);
  const body = await requestJson<TableResponse>('https://routing.openstreetmap.de/' + profile + '/table/v1/driving/' + path + '?annotations=duration,distance',
    { signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' } }, timeoutMs, 'osrm');
  if (body.code !== 'Ok' || !body.durations || !body.distances) throw new Error('Süre tablosu alınamadı');
  return { durations: body.durations, distances: body.distances, snapMeters: (body.sources ?? []).map((item) => item.distance ?? 0) };
}

/** Noktalar arası yol süresi/mesafesi (25 noktaya kadar). Hata olursa kuş uçuşu tahmini döner (fırlatmaz, iptal hariç). */
export async function travelMatrix(points: GeoPoint[], mode: RouteMode, signal?: AbortSignal, timeoutMs = 5_000): Promise<TravelMatrix> {
  if (points.length < 2 || points.length > 25) return estimateMatrix(points, mode);
  for (const load of [valhallaMatrix, osrmMatrix]) {
    if (load === valhallaMatrix && serviceDown('valhalla')) continue;
    try {
      const result = await load(points, mode, signal, timeoutMs);
      // Yürüyüş süresi mesafeden: iki servis de eğimi bilmiyor, sabit ~5 km/sa varsayıyor.
      const durations = mode === 'Yaya' || mode === 'Trekking'
        ? result.distances.map((row) => row.map((meters) => (meters === null ? null : meters / (SPEED_KMH[mode] / 3.6))))
        : result.durations;
      return { ...result, durations, roads: true };
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return estimateMatrix(points, mode);
}

/**
 * En kısa sıra: matristeki 0 başlangıç, `finish` verilirse o indeks sabit son nokta; aradakiler serbest.
 * Dönüş: ara noktaların matris indeksleri, gidilecek sırayla.
 */
export function bestStopOrder(matrix: TravelMatrix, middle: number[], finish?: number): number[] {
  const cost = (from: number, to: number) => matrix.durations[from]?.[to] ?? (matrix.distances[from]?.[to] ?? 1e7) * 10;
  if (middle.length < 2) return [...middle];
  // Arama Rust çekirdeğinde (core/orvian-core/src/order.rs): ≤ 8 durak bütün sıralar, fazlası en yakın komşu + 2-opt.
  const n = Math.max(matrix.durations.length, matrix.distances.length, ...middle.map((index) => index + 1), (finish ?? -1) + 1);
  const flat = new Float64Array(n * n);
  for (let from = 0; from < n; from += 1) for (let to = 0; to < n; to += 1) flat[from * n + to] = cost(from, to);
  return kernels().stopOrder(flat, n, middle, finish);
}

/**
 * Ara durakları gerçek yol süresine göre sırala (başlangıç ve varış sabit). 0–1 durakta ağa gitmez.
 * Sıra değişmediyse aynı dizi döner.
 */
export async function orderStops(start: GeoPoint, stops: GeoPoint[], finish: GeoPoint, mode: RouteMode, signal?: AbortSignal): Promise<GeoPoint[]> {
  if (stops.length < 2 || stops.length > 23) return stops;
  const matrix = await travelMatrix([start, ...stops, finish], mode, signal);
  const order = bestStopOrder(matrix, stops.map((_, index) => index + 1), stops.length + 1);
  return order.every((value, index) => value === index + 1) ? stops : order.map((index) => stops[index - 1]);
}
