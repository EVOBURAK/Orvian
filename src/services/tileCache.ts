import AsyncStorage from '@react-native-async-storage/async-storage';

/*
 * Harita verisi için kalıcı KARO (tile) önbelleği.
 *
 * Neden: eskiden ekrandaki alanın 1,6 katı (en fazla ~400 km) tek bir dev sorguyla isteniyordu. Bu sorgular
 *  - büyük alanlarda sunucunun süre sınırına takılıyor ("Query timed out"),
 *  - harita kaydırıldıkça yarıda iptal ediliyordu. İptal yalnızca telefonda olur: sunucu sorguyu çalıştırmaya
 *    devam eder ve IP başına sınırlı olan sorgu "yuvalarını" doldurur. Sonraki istekler 429 / zaman aşımı alır
 *    → "Çevre taranıyor" takılır, yer gelmez, bağlantı "kopar".
 * Şimdi:
 *  - Dünya sabit karolara bölünür (ör. 0,2°). Her karo küçük ve hızlı bir sorgudur; sonucu cihaza yazılır.
 *  - Başlamış bir karo isteği ASLA iptal edilmez (sunucuda yarım iş bırakılmaz); bitince önbelleğe girer.
 *  - Henüz başlamamış ve artık kimsenin beklemediği karolar sıradan düşer (harita başka yere kaydıysa).
 *  - Ekrana en yakın karo önce yüklenir; sonuçlar karo karo, geldikçe verilir.
 *  - Eskimiş karo önce anında gösterilir, sonra arka planda sessizce yenilenir. Hata veren karo bir süre dinlenir.
 */

export type TileArea = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
export type TileBox = { south: number; west: number; north: number; east: number };

type Stored<T> = { savedAt: number; items: T[] };
type Waiter<T> = { resolve: (items: T[]) => void; reject: (error: unknown) => void };
type Pending<T> = { key: string; box: TileBox; priority: number; background: boolean; waiters: Set<Waiter<T>> };
const memoryTilesPerLayer = 48;
const writeBatchDelay = 160;
const layerCaches = new Set<{ flush: () => Promise<void>; trimMemory: () => void }>();

export async function flushTileWrites() {
  await Promise.all(Array.from(layerCaches, (layer) => layer.flush()));
}

export function trimTileMemory() {
  for (const layer of layerCaches) layer.trimMemory();
}

export type TileLayerOptions<T> = {
  /** Depolama ad alanı; biçim değişince sürümü artır (ör. "osm-detail-v1"). */
  id: string;
  /** Karo kenarı (derece). */
  tileSize: number;
  /** Bu yaştan sonra karo gösterilir ama arka planda yenilenir. */
  ttlMs: number;
  /** Bu yaştan sonra karo hiç kullanılmaz. */
  maxAgeMs: number;
  /** Cihazda saklanacak en fazla karo (en eski kullanılan silinir). */
  maxStored: number;
  /** Aynı anda en fazla kaç karo isteği. */
  concurrency: number;
  /** Hata veren karo bu süre yeniden denenmez. */
  retryMs?: number;
  fetchTile: (box: TileBox) => Promise<T[]>;
};

export type TileLoadResult<T> = { items: T[]; tiles: number; failed: number; fromNetwork: number };

export class AbortedError extends Error {
  constructor() { super('İstek iptal edildi.'); }
}

/** Sinyal iptal edilince beklemeyi bırakır (alttaki iş sürer). */
function abortable<R>(task: Promise<R>, signal?: AbortSignal): Promise<R> {
  if (!signal) return task;
  if (signal.aborted) return Promise.reject(new AbortedError());
  return new Promise<R>((resolve, reject) => {
    const onAbort = () => reject(new AbortedError());
    signal.addEventListener('abort', onAbort, { once: true });
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export function tileBoxString(box: TileBox) {
  return [box.south, box.west, box.north, box.east].map((value) => value.toFixed(4)).join(',');
}

export function createTileLayer<T>(options: TileLayerOptions<T>) {
  const memory = new Map<string, Stored<T>>();
  const reads = new Map<string, Promise<Stored<T> | undefined>>();
  const queuedReads = new Map<string, (entry: Stored<T> | undefined) => void>();
  const inflight = new Map<string, Promise<T[]>>();
  const failedUntil = new Map<string, number>();
  const queue = new Map<string, Pending<T>>();
  const dirty = new Map<string, Stored<T>>();
  const pendingWrites = new Map<string, Stored<T>>();
  let active = 0;
  let index: string[] | null = null;
  let writes: Promise<void> = Promise.resolve();
  let writeTimer: ReturnType<typeof setTimeout> | undefined;
  const storageKey = (key: string) => 'roamly.tile.' + options.id + ':' + key;
  const indexKey = 'roamly.tile.' + options.id + '.index';

  function boxOf(x: number, y: number): TileBox {
    const size = options.tileSize;
    return { south: y * size, west: x * size, north: (y + 1) * size, east: (x + 1) * size };
  }

  /** Alanı kapsayan karolar, alan merkezine yakından uzağa. */
  function tilesFor(area: TileArea, maxTiles: number) {
    const size = options.tileSize;
    const south = Math.max(-85, area.latitude - area.latitudeDelta / 2);
    const north = Math.min(85, area.latitude + area.latitudeDelta / 2);
    const west = area.longitude - area.longitudeDelta / 2;
    const east = area.longitude + area.longitudeDelta / 2;
    const cos = Math.cos((area.latitude * Math.PI) / 180);
    const tiles: Array<{ key: string; box: TileBox; distance: number }> = [];
    for (let y = Math.floor(south / size); y <= Math.floor((north - 1e-9) / size); y += 1) {
      for (let x = Math.floor(west / size); x <= Math.floor((east - 1e-9) / size); x += 1) {
        const box = boxOf(x, y);
        const distance = Math.hypot((box.south + box.north) / 2 - area.latitude, ((box.west + box.east) / 2 - area.longitude) * cos);
        tiles.push({ key: x + '_' + y, box, distance });
      }
    }
    return tiles.sort((a, b) => a.distance - b.distance).slice(0, maxTiles);
  }

  function parseStored(raw: string | null | undefined): Stored<T> | undefined {
    if (!raw) return undefined;
    try {
      const parsed = JSON.parse(raw) as Partial<Stored<T>>;
      if (typeof parsed.savedAt !== 'number' || !Array.isArray(parsed.items) || Date.now() - parsed.savedAt > options.maxAgeMs) return undefined;
      return { savedAt: parsed.savedAt, items: parsed.items };
    } catch {
      return undefined;
    }
  }

  async function readBatch() {
    const batch = [...queuedReads.entries()];
    queuedReads.clear();
    const rows = new Map(await AsyncStorage.multiGet(batch.map(([key]) => storageKey(key))).catch(() => []));
    for (const [key, resolve] of batch) {
      const entry = memory.get(key) ?? pendingWrites.get(key) ?? parseStored(rows.get(storageKey(key)));
      if (entry) remember(key, entry);
      reads.delete(key);
      resolve(entry);
    }
  }

  async function readStored(key: string): Promise<Stored<T> | undefined> {
    const hit = memory.get(key) ?? pendingWrites.get(key);
    if (hit) {
      if (Date.now() - hit.savedAt > options.maxAgeMs) { memory.delete(key); return undefined; }
      remember(key, hit);
      return hit;
    }
    const pending = reads.get(key);
    if (pending) return pending;
    const schedule = queuedReads.size === 0;
    const task = new Promise<Stored<T> | undefined>((resolve) => queuedReads.set(key, resolve));
    reads.set(key, task);
    if (schedule) void Promise.resolve().then(readBatch);
    return task;
  }

  function remember(key: string, entry: Stored<T>) {
    memory.delete(key);
    memory.set(key, entry);
    // Disk kotası daha büyük, bellekte yalnızca gezilen son alan tutulur.
    while (memory.size > Math.min(options.maxStored, memoryTilesPerLayer)) {
      const oldest = memory.keys().next().value;
      if (oldest === undefined) break;
      memory.delete(oldest);
    }
  }

  function persist(key: string, entry: Stored<T>) {
    remember(key, entry);
    dirty.delete(key);
    dirty.set(key, entry);
    pendingWrites.set(key, entry);
    writeTimer ??= setTimeout(() => { void flushWrites(); }, writeBatchDelay);
  }

  function flushWrites() {
    clearTimeout(writeTimer);
    writeTimer = undefined;
    if (!dirty.size) return writes;
    const batch = new Map(dirty);
    dirty.clear();
    writes = writes.then(async () => {
      if (!index) {
        const raw = await AsyncStorage.getItem(indexKey).catch(() => null);
        try {
          const stored: unknown = raw ? JSON.parse(raw) : [];
          index = Array.isArray(stored) ? [...new Set(stored.filter((item): item is string => typeof item === 'string'))] : [];
        } catch { index = []; }
      }
      const next = [...Array.from(batch.keys()).reverse(), ...index.filter((key) => !batch.has(key))].slice(0, options.maxStored);
      const kept = new Set(next);
      const removed = index.filter((key) => !kept.has(key));
      const values: [string, string][] = [[indexKey, JSON.stringify(next)]];
      for (const [key, entry] of batch) {
        if (kept.has(key)) values.push([storageKey(key), JSON.stringify(entry)]);
      }
      await AsyncStorage.multiSet(values);
      index = next;
      if (removed.length) await AsyncStorage.multiRemove(removed.map(storageKey));
    }).catch(() => { index = null; }).finally(() => {
      for (const [key, entry] of batch) if (pendingWrites.get(key) === entry) pendingWrites.delete(key);
    });
    return writes;
  }
  layerCaches.add({ flush: flushWrites, trimMemory: () => memory.clear() });

  function pump() {
    while (active < options.concurrency) {
      let best: Pending<T> | undefined;
      let bestRank = Infinity;
      for (const pending of queue.values()) {
        // Bekleyeni kalmayan (harita başka yere gitti) ve arka plan yenilemesi olmayan karo sıradan düşer.
        if (!pending.waiters.size && !pending.background) { queue.delete(pending.key); continue; }
        const rank = (pending.waiters.size ? 0 : 1e6) + pending.priority;
        if (rank < bestRank) { best = pending; bestRank = rank; }
      }
      if (!best) return;
      queue.delete(best.key);
      start(best);
    }
  }

  function start(pending: Pending<T>) {
    active += 1;
    const task = options.fetchTile(pending.box).then((items) => {
      persist(pending.key, { savedAt: Date.now(), items });
      failedUntil.delete(pending.key);
      return items;
    });
    inflight.set(pending.key, task);
    task.then(
      (items) => pending.waiters.forEach((waiter) => waiter.resolve(items)),
      (error: unknown) => {
        failedUntil.set(pending.key, Date.now() + (options.retryMs ?? 30_000));
        pending.waiters.forEach((waiter) => waiter.reject(error));
      },
    ).finally(() => {
      inflight.delete(pending.key);
      active -= 1;
      pump();
    });
  }

  function request(key: string, box: TileBox, priority: number, signal?: AbortSignal): Promise<T[]> {
    const running = inflight.get(key);
    if (running) return abortable(running, signal);
    let pending = queue.get(key);
    if (!pending) {
      pending = { key, box, priority, background: false, waiters: new Set() };
      queue.set(key, pending);
    } else {
      pending.priority = Math.min(pending.priority, priority);
    }
    const target = pending;
    return new Promise<T[]>((resolve, reject) => {
      const onAbort = () => {
        target.waiters.delete(waiter);
        reject(new AbortedError());
      };
      const waiter: Waiter<T> = {
        resolve: (items) => { signal?.removeEventListener('abort', onAbort); resolve(items); },
        reject: (error) => { signal?.removeEventListener('abort', onAbort); reject(error); },
      };
      target.waiters.add(waiter);
      if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
      pump();
    });
  }

  function refreshInBackground(key: string, box: TileBox) {
    if (inflight.has(key) || queue.has(key) || (failedUntil.get(key) ?? 0) > Date.now()) return;
    queue.set(key, { key, box, priority: 0, background: true, waiters: new Set() });
    pump();
  }

  /**
   * Alanı kapsayan karoları getirir. `onTile` her karo geldiğinde (önbellekten ya da ağdan) çağrılır.
   * Sinyal iptal edilirse bekleme biter (AbortedError) ama başlamış karo istekleri sürer ve önbelleğe yazılır.
   * Karoların tamamı başarısız olursa hata fırlatır; bir kısmı başarısızsa `failed` ile bildirir.
   */
  async function load(area: TileArea, params: { signal?: AbortSignal; maxTiles?: number; onTile?: (items: T[]) => void } = {}): Promise<TileLoadResult<T>> {
    const { signal, onTile } = params;
    if (signal?.aborted) throw new AbortedError();
    const now = Date.now();
    for (const [key, until] of failedUntil) if (until <= now) failedUntil.delete(key);
    const tiles = tilesFor(area, params.maxTiles ?? 25);
    const collected: T[] = [];
    let failed = 0;
    let fromNetwork = 0;
    let lastError: unknown;
    await abortable(Promise.all(tiles.map(async (tile, order) => {
      const stored = await readStored(tile.key);
      if (signal?.aborted) return;
      if (stored) {
        collected.push(...stored.items);
        onTile?.(stored.items);
        if (Date.now() - stored.savedAt > options.ttlMs) refreshInBackground(tile.key, tile.box);
        return;
      }
      if ((failedUntil.get(tile.key) ?? 0) > Date.now()) { failed += 1; return; }
      try {
        const items = await request(tile.key, tile.box, order, signal);
        fromNetwork += 1;
        collected.push(...items);
        if (!signal?.aborted) onTile?.(items);
      } catch (error) {
        if (error instanceof AbortedError) return;
        failed += 1;
        lastError = error;
      }
    })), signal);
    if (signal?.aborted) throw new AbortedError();
    if (tiles.length && failed === tiles.length) throw lastError instanceof Error ? lastError : new Error('Veri yüklenemedi.');
    return { items: collected, tiles: tiles.length, failed, fromNetwork };
  }

  /** Test ve tanılama için. */
  function stats() {
    return { memory: memory.size, inflight: inflight.size, queued: queue.size, active };
  }

  return { load, tilesFor, stats };
}
