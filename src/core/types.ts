/*
 * Orvian çekirdeğinin (Rust, core/orvian-core) JS'e açılan yüzü. Telefonda Expo yerel modülü (modules/orvian-core:
 * Android JNI, iOS Swift), Node testlerinde node:ffi (scripts/lib/orvian-core-node.mjs) aynı işlevleri verir.
 * Diziler typed array olarak KOPYASIZ geçer; çıkış dizilerini JS ayırır. Negatif dönüş: hata/yüklü değil.
 * Bu dosya hiçbir şey içe aktarmaz (Node'da da yüklenir).
 */
export type NativeCore = {
  abiVersion(): number;
  borderLoad(data: Float64Array): number;
  inTurkeyMany(points: Float64Array, marginKm: number, out: Uint8Array): number;
  simplify(points: Float64Array, tolerance: number, out: Uint32Array): number;
  snapAlong(route: Float64Array, items: Float64Array, nearM: number, out: Float64Array): number;
  decodePolyline6(shape: string, out: Float64Array): number;
  routeLoad(points: Float64Array): number;
  routeFree(id: number): void;
  locate(id: number, io: Float64Array): number;
  stopOrder(cost: Float64Array, n: number, middle: Uint32Array, finish: number, out: Uint32Array): number;
  placesLoad(rows: Float64Array): number;
  placesQuery(latitude: number, longitude: number, latitudeDelta: number, longitudeDelta: number, out: Uint32Array): number;
  // ABI 3 (9 Aralık 2026): il sınırları, yol üstü şehirler, harita işaretleri, gün planı sırası.
  provincesLoad(data: Float64Array): number;
  provincePlates(points: Float64Array, out: Uint32Array): number;
  insideProvince(plate: number, points: Float64Array, out: Uint8Array): number;
  townsLoad(cities: Float64Array): number;
  townsAlong(route: Float64Array, minPopulation: number, limit: number, out: Float64Array): number;
  pickSpread(points: Float64Array, priority: Float64Array, idRank: Uint32Array, latitudeDelta: number, limit: number, out: Uint32Array): number;
  declutter(view: Float64Array, points: Float64Array, modes: Uint8Array, out: Uint8Array): number;
  stickyPins(view: Float64Array, points: Float64Array, priority: Float64Array, previous: Uint32Array, target: Uint32Array, out: Uint32Array): number;
  clusters(view: Float64Array, points: Float64Array, outClusters: Float64Array, outMembers: Uint32Array): number;
  twoOptOpen(cost: Float64Array, n: number, order: Uint32Array, minGain: number, maxPasses: number): number;
  // ABI 4 (10 Aralık 2026): yer adları ve kaynak birleştirme. Ad listeleri tek dizgi, adlar '\u001F' ile ayrılmış.
  mergeTwins(primaryNames: string, primaryPoints: Float64Array, secondaryNames: string, secondaryPoints: Float64Array, out: Int32Array): number;
  collapseTwins(names: string, points: Float64Array, trusted: Uint8Array, qids: Uint32Array, out: Uint8Array): number;
  nameTokens(name: string): string;
};

/** core/orvian-core/src/ffi.rs ABI_VERSION ile aynı olmalı; değilse eski/yeni ikili karışmıştır. */
export const ABI_VERSION = 4;
