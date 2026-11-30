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
    signal.addEventListener('abort', onAbort);
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export function tileBoxString(box: TileBox) {
  return [box.south, box.west, box.north, box.east].map((value) => value.toFixed(4)).join(',');
}

export function createTileLayer<T>(options: TileLayerOptions<T>) {
  const memory = new Map<string, Stored<T>>();
  const inflight = new Map<string, Promise<T[]>>();
  const failedUntil = new Map<string, number>();
  const queue = new Map<string, Pending<T>>();
  let active = 0;
  let index: string[] | null = null;
  let writes: Promise<unknown> = Promise.resolve();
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

  async function readStored(key: string): Promise<Stored<T> | undefined> {
    const hit = memory.get(key);
    if (hit) return Date.now() - hit.savedAt > options.maxAgeMs ? undefined : hit;
    try {
      const raw = await AsyncStorage.getItem(storageKey(key));
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as Partial<Stored<T>>;
      if (typeof parsed.savedAt !== 'number' || !Array.isArray(parsed.items) || Date.now() - parsed.savedAt > options.maxAgeMs) return undefined;
      const entry = { savedAt: parsed.savedAt, items: parsed.items };
      remember(key, entry);
      return entry;
    } catch {
      return undefined;
    }
  }

  function remember(key: string, entry: Stored<T>) {
    memory.delete(key);
    memory.set(key, entry);
    // Bellekte de sınırsız büyümesin.
    while (memory.size > options.maxStored) {
      const oldest = memory.keys().next().value;
      if (oldest === undefined) break;
      memory.delete(oldest);
    }
  }

  function persist(key: string, entry: Stored<T>) {
    remember(key, entry);
    writes = writes.then(async () => {
      if (!index) {
        const raw = await AsyncStorage.getItem(indexKey).catch(() => null);
        index = raw ? (JSON.parse(raw) as string[]).filter((item) => typeof item === 'string') : [];
      }
      index = [key, ...index.filter((item) => item !== key)];
      const removed = index.splice(options.maxStored);
      await AsyncStorage.multiSet([[storageKey(key), JSON.stringify(entry)], [indexKey, JSON.stringify(index)]]);
      if (removed.length) await AsyncStorage.multiRemove(removed.map(storageKey));
    }).catch(() => undefined);
  }

  function pump() {
    while (active < options.concurrency) {
      let best: Pending<T> | undefined;
      for (const pending of Array.from(queue.values())) {
        // Bekleyeni kalmayan (harita başka yere gitti) ve arka plan yenilemesi olmayan karo sıradan düşer.
        if (!pending.waiters.size && !pending.background) { queue.delete(pending.key); continue; }
        const rank = (pending.waiters.size ? 0 : 1e6) + pending.priority;
        const bestRank = best ? (best.waiters.size ? 0 : 1e6) + best.priority : Infinity;
        if (rank < bestRank) best = pending;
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
      const waiter: Waiter<T> = { resolve, reject };
      target.waiters.add(waiter);
      if (signal) {
        const onAbort = () => {
          // Başlamamışsa sıradan çık; başlamışsa sorgu sürer ve sonucu önbelleğe girer.
          target.waiters.delete(waiter);
          reject(new AbortedError());
        };
        if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort);
      }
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
