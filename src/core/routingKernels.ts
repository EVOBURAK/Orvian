import type { GeoPoint, RoutingKernels } from '../routing';
import type { NativeCore } from './types';

/*
 * Rota modülünün çekirdekleri (src/routing/kernels.ts) Rust ile. Uygulamada Expo modülü, Node testlerinde node:ffi
 * aynı NativeCore arayüzünü verir; bu dosya ikisinde de çalışır (yalnız tür içe aktarır).
 */
export function flatPoints(points: readonly GeoPoint[]) {
  const flat = new Float64Array(points.length * 2);
  for (let i = 0; i < points.length; i += 1) {
    flat[i * 2] = points[i].latitude;
    flat[i * 2 + 1] = points[i].longitude;
  }
  return flat;
}

function fail(what: string, status: number): never {
  throw new Error('Orvian çekirdeği: ' + what + ' başarısız (' + status + ')');
}

export function routingKernelsFor(native: NativeCore): RoutingKernels {
  const routeIds = new WeakMap<GeoPoint[], number>();
  const io = new Float64Array(7);
  const routeId = (coords: GeoPoint[], reload = false) => {
    let id = reload ? undefined : routeIds.get(coords);
    if (id === undefined) {
      id = native.routeLoad(flatPoints(coords));
      routeIds.set(coords, id);
    }
    return id;
  };
  const finite = (value: number | undefined, fallback: number) => (value === undefined || Number.isNaN(value) ? fallback : value);
  return {
    locate(coords, point, hint, context) {
      const fill = () => {
        io[0] = point.latitude; io[1] = point.longitude; io[2] = Number.isFinite(hint) ? Math.max(0, Math.floor(hint)) : 0;
        io[3] = context.previousAlong ?? NaN; io[4] = context.heading ?? NaN;
        io[5] = finite(context.speed, 0); io[6] = finite(context.seconds, 1);
      };
      fill();
      let status = native.locate(routeId(coords), io);
      // Rust en eski rotaları siler (en çok 8): yeniden yükle, bir kez dene.
      if (status === -1) { fill(); status = native.locate(routeId(coords, true), io); }
      if (status !== 0) fail('konum oturtma', status);
      return { segment: io[0], t: io[1], distance: io[2], point: { latitude: io[3], longitude: io[4] } };
    },
    stopOrder(cost, n, middle, finish) {
      const out = new Uint32Array(middle.length);
      const status = native.stopOrder(cost, n, Uint32Array.from(middle), finish ?? -1, out);
      if (status !== 0) fail('durak sırası', status);
      return Array.from(out);
    },
    decodePolyline6(shape) {
      const out = new Float64Array(shape.length);
      const count = native.decodePolyline6(shape, out);
      if (count < 0) throw new Error('Rota çizgisi okunamadı.');
      const points: GeoPoint[] = new Array(count);
      for (let i = 0; i < count; i += 1) points[i] = { latitude: out[i * 2], longitude: out[i * 2 + 1] };
      return points;
    },
    snapAlong(coords, points, nearM) {
      const out = new Float64Array(points.length * 4);
      const count = native.snapAlong(flatPoints(coords), flatPoints(points), nearM, out);
      if (count < 0) fail('rotaya oturtma', count);
      const found: Array<[number, number, number, number]> = new Array(count);
      for (let i = 0; i < count; i += 1) found[i] = [out[i * 4], out[i * 4 + 1], out[i * 4 + 2], out[i * 4 + 3]];
      return found;
    },
  };
}
