import { clusterAlong, snapAlongRoute } from '../routing';
import type { GeoPoint } from './geocoding';
import { walkCorridor } from './corridor';

/*
 * TRAFİK IŞIKLARI (1 Aralık 2026): seyir halinde "ileride ışıklar var".
 * Kaynak OSM `highway=traffic_signals` (Overpass, rota koridoru 12 km'lik parçalar; önce bulunduğun yerden ileriye).
 * Sorgu seyrek çizgiyle 120 m çevrede yapılır, sonra gerçek rota çizgisine 18 m'den yakın olanlar kalır (paralel yol ve
 * yan sokak ışıkları atılır). Aynı kavşaktaki birden çok ışık (her yaklaşım yönüne bir tane) 75 m içinde tek sayılır (İzmir ölçümü: büyük kavşakta 3 ışık 115 m içinde).
 */
export type TrafficSignal = { key: string; point: GeoPoint; along: number };

export async function trafficSignalsAlongRoute(coords: GeoPoint[], signal: AbortSignal, onUpdate: (signals: TrafficSignal[]) => void,
  fromAlong = 0) {
  const seen = new Map<number, GeoPoint>();
  let last = '';
  await walkCorridor(coords, 'signals', signal, (elements) => {
    for (const element of elements) {
      if (element.type !== 'node' || typeof element.lat !== 'number' || typeof element.lon !== 'number') continue;
      // Yaya ışığı da trafiği durdurur; ama yalnız bisiklet geçidi ışığını sayma.
      if (element.tags?.traffic_signals === 'cyclist') continue;
      seen.set(element.id, { latitude: element.lat, longitude: element.lon });
    }
    const snapped = clusterAlong(snapAlongRoute(coords, [...seen], ([, point]) => point, 18), 75);
    const list = snapped.map(({ item: [id, point], along }) => ({ key: 'sig-' + id, point, along }));
    const signature = list.map((item) => item.key).join(',');
    if (signature !== last) { last = signature; onUpdate(list); }
  }, { fromAlong });
}
