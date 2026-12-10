import type { GeoPoint } from './geo';

/**
 * Hesap çekirdekleri (9 Aralık 2026'dan beri YALNIZ Rust, core/orvian-core). Rota modülü bağımsız kalır (dışarıdan içe
 * aktarmaz): uygulama açılışta Rust çekirdeğini buraya verir (src/core/routingKernels.ts), Node testleri de aynısını
 * node:ffi ile verir (scripts/lib/orvian-core-node.mjs). JS yedeği YOK: çekirdek verilmeden çağrılırsa hata fırlatır.
 */
export type LocateKernel = (
  coords: GeoPoint[], point: GeoPoint, hint: number,
  context: { previousAlong?: number; heading?: number; speed?: number; seconds?: number },
) => { segment: number; t: number; distance: number; point: GeoPoint };

export type RoutingKernels = {
  /** engine.locate'in arama kısmı (oturtma); ilerleme hesabı JS'de kalır. */
  locate: LocateKernel;
  /** matrix.bestStopOrder: n×n maliyet (satır = nereden). Dönüş: ara indeksler, gidilecek sırayla. */
  stopOrder: (cost: Float64Array, n: number, middle: number[], finish?: number) => number[];
  /** geo.decodePolyline6. Bozuk çizgide hata fırlatır. */
  decodePolyline6: (shape: string) => GeoPoint[];
  /** along.snapAlongRoute: rotaya `nearM`'den yakın noktalar `[öğe sırası, along, offset, parça]`, along sırasıyla. */
  snapAlong: (coords: GeoPoint[], points: GeoPoint[], nearM: number) => Array<[index: number, along: number, offset: number, segment: number]>;
};

let installed: RoutingKernels | undefined;

export function setRoutingKernels(next: RoutingKernels) {
  installed = next;
}

/** Yüklü çekirdek; yoksa açıklayıcı hata (Expo Go / Rust'sız eski derleme). */
export function kernels(): RoutingKernels {
  if (!installed) throw new Error('Orvian çekirdeği (Rust) yüklü değil: bu derlemede hesap çekirdeği yok.');
  return installed;
}
