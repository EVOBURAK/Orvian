import { useEffect, useRef, useState } from 'react';

/**
 * Haritada "alan tarama": görünen alanın biraz genişini bir kez tarar ve hatırlar.
 *  - O alanın içinde kaydırdıkça / yakınlaştırdıkça yeniden taramaz (eskiden her ~500 m'de baştan tarıyordu).
 *  - Süren tarama, harita onun alanı içinde oynatıldıkça iptal edilmez; böylece tarama mutlaka biter.
 *  - Harita taranan alanın dışına çıkınca eski tarama durdurulur, yenisi başlar.
 *  - Hata olursa o alan 20 sn boyunca tekrar denenmez (çevrimdışıyken sonsuz deneme döngüsü olmaz).
 */
export type ScanArea = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
export type ScanStatus = 'idle' | 'loading' | 'error';

type Memory<T = unknown> = { area: ScanArea; until: number; failed: boolean; result?: { value: T } };

export function containsArea(outer: ScanArea, inner: ScanArea) {
  const eps = 1e-6;
  return inner.latitude - inner.latitudeDelta / 2 >= outer.latitude - outer.latitudeDelta / 2 - eps
    && inner.latitude + inner.latitudeDelta / 2 <= outer.latitude + outer.latitudeDelta / 2 + eps
    && inner.longitude - inner.longitudeDelta / 2 >= outer.longitude - outer.longitudeDelta / 2 - eps
    && inner.longitude + inner.longitudeDelta / 2 <= outer.longitude + outer.longitudeDelta / 2 + eps;
}

/** Görünen alanı `factor` kat büyütür; servis sınırını (`maxDelta`) aşmaz. */
export function growArea(view: ScanArea, factor: number, maxDelta: number): ScanArea {
  const span = Math.max(view.latitudeDelta, view.longitudeDelta, 1e-6);
  const f = Math.max(1, Math.min(factor, maxDelta / span));
  return { latitude: view.latitude, longitude: view.longitude, latitudeDelta: view.latitudeDelta * f, longitudeDelta: view.longitudeDelta * f };
}

/** Görünen alanı kapsayan, hâlâ geçerli bir tarama var mı? Çok yakınlaşınca ayrıntı için yeniden taranır. */
export function coveringScan<T>(memory: Memory<T>[], view: ScanArea, now = Date.now()) {
  return memory.find((entry) => entry.until > now && containsArea(entry.area, view) && entry.area.latitudeDelta <= view.latitudeDelta * 8);
}

export function useAreaLoader<T>(options: {
  enabled: boolean;
  /** O anki alan tamamlanabilir, kullanıcı bir kartla etkileşirken yeni tarama başlatılmaz. */
  paused?: boolean;
  viewport: ScanArea;
  /** Taranan alan görünen alanın kaç katı (kenar). */
  grow: number;
  /** Servisin kabul ettiği en büyük enlem genişliği. */
  maxDelta: number;
  load: (area: ScanArea, signal: AbortSignal) => Promise<{ result: T; ttlMs?: number }>;
  onResult: (result: T, area: ScanArea) => void;
  /** Değişince hafıza silinir (ör. katman türü, Google açık/kapalı). */
  resetKey?: string;
  /** Artınca görünen alan yeniden taranır ("yeniden dene"). */
  retryKey?: number;
  /** Tam önbellek sonucu önceki alana dönüldüğünde ekrana tekrar verilir. */
  replayCached?: boolean;
  delayMs?: number;
  /** Tarama en geç bu sürede biter sayılır (bir kaynak hiç cevap vermese bile "taranıyor" takılı kalmaz). */
  deadlineMs?: number;
}): ScanStatus {
  const { enabled, paused, viewport, resetKey, retryKey = 0 } = options;
  const [status, setStatus] = useState<ScanStatus>('idle');
  const [tick, setTick] = useState(0);
  const memory = useRef<Memory<T>[]>([]);
  const delivered = useRef<Memory<T> | null>(null);
  const task = useRef<{ area: ScanArea; controller: AbortController } | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const lastReset = useRef(resetKey);
  const lastRetry = useRef(retryKey);

  useEffect(() => () => { task.current?.controller.abort(); }, []);

  useEffect(() => {
    if (lastReset.current !== resetKey) {
      lastReset.current = resetKey;
      memory.current = [];
      delivered.current = null;
      task.current?.controller.abort();
      task.current = null;
    }
    if (lastRetry.current !== retryKey) {
      lastRetry.current = retryKey;
      memory.current = memory.current.filter((entry) => !containsArea(entry.area, viewport));
    }
    if (!enabled) {
      task.current?.controller.abort();
      task.current = null;
      delivered.current = null;
      setStatus('idle');
      return;
    }
    const now = Date.now();
    memory.current = memory.current.filter((entry) => entry.until > now);
    const covered = coveringScan(memory.current, viewport, now);
    if (covered) {
      if (latest.current.replayCached && covered.result) {
        if (task.current && !containsArea(task.current.area, viewport)) {
          task.current.controller.abort();
          task.current = null;
        }
        if (covered !== delivered.current) {
          latest.current.onResult(covered.result.value, covered.area);
          delivered.current = covered;
        }
      }
      if (!task.current) setStatus(covered.failed ? 'error' : 'idle');
      return;
    }
    if (paused) {
      if (!task.current) setStatus('idle');
      return;
    }
    // Süren tarama bu alanı zaten kapsıyorsa bekle; iptal etme.
    if (task.current && containsArea(task.current.area, viewport)) { setStatus('loading'); return; }
    setStatus('loading');
    const timer = setTimeout(() => {
      task.current?.controller.abort();
      const { grow, maxDelta, load } = latest.current;
      const area = growArea(viewport, grow, maxDelta);
      const controller = new AbortController();
      const mine = { area, controller };
      task.current = mine;
      const remember = (failed: boolean, ttlMs: number, result?: { value: T }) => {
        const entry = { area, until: Date.now() + ttlMs, failed, result };
        memory.current = [entry, ...memory.current].slice(0, latest.current.replayCached ? 12 : 40);
        return entry;
      };
      // Kesin süre sınırı: bir kaynak cevap vermese bile tarama biter. Gelen kısmi sonuçlar zaten haritada;
      // alan 1 dk sonra yeniden denenebilir.
      const deadline = setTimeout(() => {
        if (task.current !== mine) return;
        remember(false, 60_000);
        controller.abort();
        task.current = null;
        setTick((value) => value + 1);
      }, latest.current.deadlineMs ?? 20_000);
      load(area, controller.signal).then(({ result, ttlMs }) => {
        if (controller.signal.aborted) return;
        latest.current.onResult(result, area);
        const cached = latest.current.replayCached ? { value: result } : undefined;
        delivered.current = remember(false, ttlMs ?? 10 * 60 * 1000, cached);
      }, () => {
        if (controller.signal.aborted) return;
        remember(true, 20_000);
      }).finally(() => {
        clearTimeout(deadline);
        if (task.current !== mine) return;
        task.current = null;
        setTick((value) => value + 1);
      });
    }, options.delayMs ?? 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, paused, viewport, tick, resetKey, retryKey]);

  return status;
}
