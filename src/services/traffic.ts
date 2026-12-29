import { useEffect, useMemo, useRef, useState } from 'react';
import { useStored } from '../features/storage';
import type { NavModel } from '../routing';
import type { GeoPoint } from './geocoding';
import { routePose } from './routeDisplay';
import { api, apiEnabled } from './social/api';

/*
 * TRAFİK (15 Aralık 2026, kullanıcı: "yol trafik sıkışıklığını da görelim, Google'daki gibi").
 * Google'ın trafik verisi şartlar gereği kullanılamaz, ücretsiz bir kaynak da yok. Orvian kendi verisini toplar:
 * araçla navigasyon sürerken her ~30 sn / 400 m'de bir ANONİM örnek gider: ~220 m'lik ızgara hücresi, 8'li yön dilimi,
 * o aralıktaki ortalama hız ve yolun sınırı. Kimlik, rota, saat dışı konum geçmişi gönderilmez. Sunucu son 20 dakikanın
 * medyanını verir (hız / sınır). Rotanın önündeki 12 km'de en az iki örneği olan yavaş hücreler turuncu/kırmızı çizilir;
 * sürücülerin "Trafik" bildirimleri de kırmızı sayılır. Veri, kullanıcı arttıkça dolar.
 * İZİN (28 Aralık 2026, App Store 5.1.1(ii) ve KVKK açık rıza): anonim de olsa örnek yalnız kullanıcı kabul ederse
 * toplanır. İlk araçlı yolculuğun sonunda bir kez sorulur (ArrivalCard), Ayarlar › Verilerim ve gizlilik'ten değişir.
 */
/** `null`: henüz sorulmadı. */
export const useTrafficShare = () => useStored<boolean | null>('nav.trafficShare', null);

const LAT_STEP = 0.002, LON_STEP = 0.0025;
export const trafficCell = (p: GeoPoint) => Math.floor(p.latitude / LAT_STEP) + '_' + Math.floor(p.longitude / LON_STEP);
export const trafficDir = (bearing: number) => Math.floor((((bearing % 360) + 360) % 360 + 22.5) / 45) % 8;

type Sample = { c: string; d: number; s: number; r: number };
const queue: Sample[] = [];
let flushing = false;
let lastFlush = Date.now();
function flush(force = false) {
  if (!apiEnabled || flushing || !queue.length) return;
  if (!force && queue.length < 6 && Date.now() - lastFlush < 120_000) return;
  flushing = true;
  const batch = queue.splice(0, 40);
  void api('/v1/traffic', { method: 'POST', body: { samples: batch }, auth: false, timeoutMs: 8_000 })
    .catch(() => { if (queue.length < 160) queue.unshift(...batch); })
    .finally(() => { flushing = false; lastFlush = Date.now(); });
}

/** Navigasyonda (araç) anonim hız örneği toplar. Dururken örnek bekler: kırmızı ışık + kalkış tek örnekte ortalanır. */
export function useTrafficReporter(active: boolean, along: number | undefined, point: GeoPoint | undefined, bearing: number | undefined, limit: number | undefined) {
  const mark = useRef<{ along: number; at: number } | undefined>(undefined);
  const [share] = useTrafficShare();
  const on = active && share === true;
  useEffect(() => {
    if (!on || along === undefined || !point || bearing === undefined) { mark.current = undefined; return; }
    const now = Date.now();
    const previous = mark.current;
    if (!previous || along < previous.along - 30) { mark.current = { along, at: now }; return; }
    const seconds = (now - previous.at) / 1000;
    if (seconds < 30 && along - previous.along < 400) return;
    mark.current = { along, at: now };
    // 3 dakikadan uzun bekleme (mola, park) trafik sayılmaz.
    if (seconds > 180) return;
    const kmh = (along - previous.along) / seconds * 3.6;
    if (!Number.isFinite(kmh) || kmh < 0 || kmh > 200) return;
    queue.push({ c: trafficCell(point), d: trafficDir(bearing), s: Math.round(kmh * 10) / 10, r: Math.min(150, Math.max(20, limit ?? 50)) });
    flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, along, point?.latitude, point?.longitude, bearing, limit]);
  // İzin yolda geri alınırsa bekleyen örnekler de gönderilmez.
  useEffect(() => { if (share !== true) queue.length = 0; else if (!active) flush(true); }, [active, share]);
}

export type TrafficSpan = { key: string; level: 1 | 2; from: number; to: number; start: GeoPoint; end: GeoPoint };
const STEP_M = 150, AHEAD_M = 12_000;
/** Rotanın önündeki trafik. `along` 1,5 km ilerleyince ya da 2 dakikada bir yenilenir. */
export function useRouteTraffic(model: NavModel | null | undefined, along: number, jams: readonly number[]) {
  const [cells, setCells] = useState<Map<string, { ratio: number; count: number }>>(new Map());
  const bucket = Math.floor(Math.max(0, along) / 1_500);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 120_000);
    return () => clearInterval(timer);
  }, []);
  const samples = useMemo(() => {
    if (!model) return [];
    const start = bucket * 1_500;
    const list: { along: number; cell: string; dir: number }[] = [];
    for (let at = start; at <= Math.min(model.total, start + AHEAD_M); at += STEP_M) {
      const { point, bearing } = routePose(model, at);
      list.push({ along: at, cell: trafficCell(point), dir: trafficDir(bearing) });
    }
    return list;
  }, [model, bucket]);
  useEffect(() => {
    if (!apiEnabled || !samples.length) return;
    const controller = new AbortController();
    const unique = [...new Set(samples.map((item) => item.cell))].slice(0, 300);
    void api<{ cells: [string, number, number, number][] }>('/v1/traffic?cells=' + unique.join(','), { auth: false, timeoutMs: 8_000, signal: controller.signal })
      .then(({ cells: rows }) => {
        if (controller.signal.aborted) return;
        setCells(new Map(rows.map(([cell, dir, ratio, count]) => [cell + '|' + dir, { ratio, count }])));
      }).catch(() => undefined);
    return () => controller.abort();
  }, [samples, tick]);
  return useMemo<TrafficSpan[]>(() => {
    if (!model || !samples.length) return [];
    const levels = samples.map((item) => {
      if (jams.some((jam) => item.along >= jam - 500 && item.along <= jam + 60)) return 2;
      const found = cells.get(item.cell + '|' + item.dir);
      if (!found || found.count < 2) return 0;
      return found.ratio < 0.3 ? 2 : found.ratio < 0.55 ? 1 : 0;
    });
    const spans: TrafficSpan[] = [];
    let begin = -1;
    for (let i = 0; i <= levels.length; i += 1) {
      const level = levels[i] ?? 0;
      if (begin >= 0 && level !== levels[begin]) {
        const from = Math.max(Math.max(0, along), samples[begin].along - STEP_M / 2);
        const to = Math.min(model.total, samples[i - 1].along + STEP_M / 2);
        if (to - from > 20) spans.push({ key: levels[begin] + ':' + Math.round(from), level: levels[begin] as 1 | 2, from, to, start: routePose(model, from).point, end: routePose(model, to).point });
        begin = -1;
      }
      if (begin < 0 && level > 0) begin = i;
    }
    return spans;
    // `along` yalnız başlangıç kırpması için; her GPS anında yeniden hesaplanmasın diye 100 m'ye yuvarlanır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, samples, cells, jams, Math.round(along / 100)]);
}
