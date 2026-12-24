import { clusterAlong, hazardKindOf, hazardsAlongRoute, learnCameras } from '../routing';
import type { CalculatedRoute, FoundCamera, HazardNode, RouteHazard } from '../routing';
import { snapAlong } from '../core';
import { parseMaxspeed } from './roadLimits';
import type { GeoPoint } from './geocoding';
import { walkCorridor } from './corridor';
import type { OverpassElement } from './osmPlaces';

/*
 * TRAFİK IŞIKLARI (1 Aralık 2026): seyir halinde "ileride ışıklar var".
 * Kaynak OSM `highway=traffic_signals` (Overpass, rota koridoru 12 km'lik parçalar; önce bulunduğun yerden ileriye).
 * Sorgu seyrek çizgiyle 120 m çevrede yapılır, sonra yalnız gerçek rota çizgisinin ÜSTÜNDEKİLER (3 m) kalır.
 * 8 Aralık 2026 ölçümü: rota geometrisi OSM düğümlerinden geçtiği için (OSRM ve Valhalla) bizim yolumuzdaki ışıklar
 * çizgiye < 1 m; yan sokağın, kavşağa giren öbür yolun ve bölünmüş yolun karşı şeridinin ışıkları 3–18 m. Eski 18 m
 * eşiği Ankara Kızılay → Çankaya'da 2 gerçek ışığa karşı 4, İstanbul Taksim → Beşiktaş'ta 6'ya karşı 9 ışık gösteriyordu.
 * Rota üstündeki yönlü ışıklar (traffic_signals:direction) ölçülen rotalarda hep bizim yönümüzdeydi (tek yönlü yollar). Aynı kavşaktaki birden çok ışık (her yaklaşım yönüne bir tane) 75 m içinde tek sayılır (İzmir ölçümü: büyük kavşakta 3 ışık 115 m içinde).
 */
/*
 * 8 Aralık 2026 (kullanıcı: "yolda trafik ışıklarını göstermiyor"), ölçüm: Manisa şehir içi 4,4 km rotanın 40 m
 * çevresinde 11 ışık vardı, 3 m eşiği yalnız 1'ini bırakıyordu. Işıkların yolun neresine işaretlendiği (bağlı oldukları
 * yolun rotaya açısı) ölçüldü (Manisa, İzmir, Ankara, Bursa):
 *  - ≤ 10 m: kavşağa giren yan yolun ışığı (77–90°; kavşak sinyalize, bizim yönde de ışık var) ya da bizim yolun kendisi.
 *  - 10–30 m: çoğu bölünmüş yolun KARŞI şeridindeki ışık (rotaya paralel) ya da sağa dönüş cebinin ışığı.
 * Bu yüzden iki eşik: ses ve hız kümesindeki "Işık · 250 m" için ≤ 10 m (`onRoute`); haritada ise geçtiğin kavşaklardaki
 * bütün ışıklar (≤ 25 m) görünsün (Google Haritalar gibi), aynı noktadaki kopyalar 15 m içinde tek.
 * 25 Aralık 2026: aynı istek rota çevresindeki hız kameralarını (gömülü sete eklenir: routing/cameras.learnCameras),
 * hemzemin geçitleri ve kasisleri de getirir (`onExtras`); ayrı istek yok.
 * İstek başarısız olursa (Overpass) 10 / 25 / 60 sn sonra yeniden denenir: eskiden bir kez düşünce o yolculukta hiç ışık gelmiyordu.
 */
export type TrafficSignal = { key: string; point: GeoPoint; along: number; onRoute: boolean };

const ON_ROUTE_M = 10;
const ON_MAP_M = 25;
const RETRY_MS = [10_000, 25_000, 60_000];

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

/** `cameras`: gömülü sette olmayan kamera ya da eksik hız sınırı bulundu (rotanın kameraları yeniden okunmalı). */
export type RouteExtras = { hazards: RouteHazard[]; cameras: boolean };

export async function trafficSignalsAlongRoute(route: CalculatedRoute, signal: AbortSignal, onUpdate: (signals: TrafficSignal[]) => void,
  fromAlong = 0, onExtras?: (extras: RouteExtras) => void) {
  const coords = route.coordinates;
  const seen = new Map<number, GeoPoint>();
  const nodes = new Map<number, HazardNode>();
  let last = '';
  onExtras?.({ hazards: hazardsAlongRoute(route, []), cameras: false });
  const receive = (elements: OverpassElement[]) => {
    const cameras: FoundCamera[] = [];
    const known = nodes.size;
    for (const element of elements) {
      if (element.type !== 'node' || typeof element.lat !== 'number' || typeof element.lon !== 'number') continue;
      const tags = element.tags ?? {};
      const point = { latitude: element.lat, longitude: element.lon };
      // Yaya ışığı da trafiği durdurur; ama yalnız bisiklet geçidi ışığını sayma.
      if (tags.highway === 'traffic_signals' && tags.traffic_signals !== 'cyclist') seen.set(element.id, point);
      if (tags.highway === 'speed_camera') {
        const direction = Number(tags.direction);
        cameras.push({ point, maxspeed: parseMaxspeed(tags.maxspeed), direction: tags.direction && Number.isFinite(direction) ? ((direction % 360) + 360) % 360 : undefined });
      }
      if (hazardKindOf(tags)) nodes.set(element.id, { id: element.id, ...point, tags });
    }
    const learned = learnCameras(cameras);
    if (learned || nodes.size > known) onExtras?.({ hazards: hazardsAlongRoute(route, [...nodes.values()]), cameras: learned });
    const near = snapAlong(coords, [...seen], ([, point]) => point, ON_MAP_M);
    // Ses/hız kümesi: rotadaki ışıklar, aynı kavşaktakiler (75 m) tek.
    const counted = new Set(clusterAlong(near.filter((item) => item.offset <= ON_ROUTE_M), 75).map(({ item: [id] }) => id));
    const list: TrafficSignal[] = [];
    for (const { item: [id, point], along } of near) {
      const onRoute = counted.has(id);
      // Haritada aynı noktadaki kopyalar (15 m) tek işaret.
      if (!onRoute && list.some((other) => Math.abs(other.along - along) < 15 && Math.abs(other.point.latitude - point.latitude) < 0.00015
        && Math.abs(other.point.longitude - point.longitude) < 0.0002)) continue;
      list.push({ key: 'sig-' + id, point, along, onRoute });
    }
    const signature = list.map((item) => item.key + (item.onRoute ? '!' : '')).join(',');
    if (signature !== last) { last = signature; onUpdate(list); }
  };
  for (let attempt = 0; ; attempt += 1) {
    try {
      const missing = await walkCorridor(coords, 'signals', signal, receive, { fromAlong });
      if (!missing || attempt >= RETRY_MS.length) return;
    } catch (error) {
      if (signal.aborted || attempt >= RETRY_MS.length) throw error;
    }
    await sleep(RETRY_MS[attempt], signal);
    if (signal.aborted) return;
  }
}
