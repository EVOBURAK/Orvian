import { Profiler, useRef } from 'react';
import type { ComponentType, ProfilerOnRenderCallback } from 'react';

/*
 * GELİŞTİRME ÖLÇÜMÜ (yalnız __DEV__; yayın sürümünde hiçbir şey yapmaz).
 * "Butonlar geç tepki veriyor" şikâyetinin kaynağını telefonda ölçmek için Metro terminaline yazar:
 *  - [perf] JS donması: JS iş parçacığı 120 ms'den uzun meşgul kaldı (dokunuşlar bu sürede işlenemez).
 *  - [perf] <ekran> çizimi: bir React çizimi 30 ms'yi aştı (neden: mount/update).
 *  - [perf] özet: her 10 sn'de çizim sayısı ve toplam çizim süresi.
 */
const STALL_MS = 120;
const SLOW_RENDER_MS = 30;
let probeStarted = false;

function startStallProbe() {
  if (!__DEV__ || probeStarted) return;
  probeStarted = true;
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const late = now - last - 100;
    last = now;
    if (late > STALL_MS) console.log('[perf] JS donması ' + Math.round(late) + ' ms');
  }, 100);
}

const totals = new Map<string, { count: number; ms: number; since: number }>();

const onRender: ProfilerOnRenderCallback = (id, phase, actualDuration) => {
  const entry = totals.get(id) ?? { count: 0, ms: 0, since: Date.now() };
  entry.count += 1;
  entry.ms += actualDuration;
  totals.set(id, entry);
  if (actualDuration > SLOW_RENDER_MS) console.log('[perf] ' + id + ' çizimi ' + Math.round(actualDuration) + ' ms (' + phase + ')');
  if (Date.now() - entry.since >= 10_000) {
    console.log('[perf] özet ' + id + ': 10 sn\'de ' + entry.count + ' çizim, toplam ' + Math.round(entry.ms) + ' ms');
    totals.set(id, { count: 0, ms: 0, since: Date.now() });
  }
};

/** Ekranı ölçümle sarar (yalnız geliştirmede). */
export function withPerfProbe<P extends object>(Screen: ComponentType<P>, id: string): ComponentType<P> {
  if (!__DEV__) return Screen;
  startStallProbe();
  return function Probed(props: P) {
    return <Profiler id={id} onRender={onRender}><Screen {...props} /></Profiler>;
  };
}

/**
 * "Neden yeniden çizildi?" (yalnız geliştirmede): verilen değerlerden hangilerinin bir önceki çizime göre değiştiğini
 * sayar, 10 sn'de bir Metro'ya en sık değişenleri yazar: [perf] Harita neden: viewport×12, fetched×9, …
 */
export function useRenderReasons(id: string, values: Record<string, unknown>) {
  const state = useRef<{ previous?: Record<string, unknown>; counts: Map<string, number>; renders: number; since: number }>({ counts: new Map(), renders: 0, since: Date.now() });
  if (!__DEV__) return;
  const entry = state.current;
  entry.renders += 1;
  if (entry.previous) {
    let any = false;
    for (const key of Object.keys(values)) {
      if (!Object.is(values[key], entry.previous[key])) { entry.counts.set(key, (entry.counts.get(key) ?? 0) + 1); any = true; }
    }
    if (!any) entry.counts.set('(izlenmeyen durum)', (entry.counts.get('(izlenmeyen durum)') ?? 0) + 1);
  }
  entry.previous = values;
  if (Date.now() - entry.since >= 10_000) {
    const top = [...entry.counts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([key, count]) => key + '×' + count).join(', ');
    console.log('[perf] ' + id + ' kendi çizimi: 10 sn\'de ' + entry.renders + ' · neden: ' + (top || '-'));
    entry.counts = new Map();
    entry.renders = 0;
    entry.since = Date.now();
  }
}
