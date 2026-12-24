import { clusterAlong, snapAlongRoute } from './along';
import type { GeoPoint } from './geo';
import { roadProfile } from './roads';
import type { CalculatedRoute } from './types';

/*
 * YOLDA DİKKAT (25 Aralık 2026): rota üstündeki hemzemin geçitler ve kasisler (OSM düğümleri) ile toprak yola giriş.
 * Ölçüm: Manisa içinde 4 km'lik rotada 12 geçit düğümü (çok hatlı geçitte ray başına bir düğüm), İstanbul'da 6 kasis.
 * Düğümler yolun kendi üstünde işaretlidir; 10 m'den uzaktaki, yan yolun düğümüdür.
 */
export type HazardKind = 'crossing' | 'bump' | 'unpaved';
/** `length`: toprak yolun uzunluğu (m). */
export type RouteHazard = { key: string; kind: HazardKind; point: GeoPoint; along: number; length?: number };
export type HazardNode = { id: number; latitude: number; longitude: number; tags: Record<string, string> };

const ON_ROAD_M = 10;
const BUMPS = /^(bump|hump|table|cushion|rumble_strip|mini_bumps|yes)$/;
/** Bundan kısa toprak parça (köy içi, bağlantı) söylenmez. */
const MIN_UNPAVED_M = 300;

export function hazardKindOf(tags: Record<string, string>): HazardKind | undefined {
  if (tags.railway === 'level_crossing') return 'crossing';
  return BUMPS.test(tags.traffic_calming ?? '') ? 'bump' : undefined;
}

/** Kaç metre kala gösterilir. */
const SHOW_M: Record<HazardKind, number> = { crossing: 500, unpaved: 800, bump: 150 };
/** Sıradaki dikkat noktası (liste `along` sıralı). Geçide 300 m kalınca, önündeki kasis yerine geçit söylenir. */
export function hazardAhead(hazards: readonly RouteHazard[], along: number): (RouteHazard & { distance: number }) | undefined {
  let next: (RouteHazard & { distance: number }) | undefined;
  for (const item of hazards) {
    const distance = item.along - along;
    if (distance > SHOW_M.unpaved) break;
    if (distance < -8 || distance > SHOW_M[item.kind]) continue;
    if (item.kind === 'crossing' && distance <= 300) return { ...item, distance: Math.max(0, distance) };
    next ??= { ...item, distance: Math.max(0, distance) };
  }
  return next;
}

/**
 * Toprak kesimler (yol ölçüsünden, roads.ts): art arda parçalar birleşir. Kaplaması bilinen 75 gerçek rotada söylenecek
 * 11 kesimin 10'u gerçekten toprak; yanlış olan rotanın başındaydı (sürücü zaten üstünde: ilk 100 m söylenmez).
 */
function unpavedStretches(route: CalculatedRoute): RouteHazard[] {
  const profile = roadProfile(route);
  if (!profile) return [];
  const { meters, unpaved } = profile;
  const out: RouteHazard[] = [];
  let from = -1;
  let last = -1;
  const close = () => {
    if (from >= 0 && meters[from] > 100 && meters[last] - meters[from] >= MIN_UNPAVED_M) {
      out.push({ key: 'unpaved-' + Math.round(meters[from]), kind: 'unpaved', point: route.coordinates[from], along: meters[from], length: meters[last] - meters[from] });
    }
    from = -1;
  };
  for (let index = 1; index < meters.length; index += 1) {
    const length = meters[index] - meters[index - 1];
    if (length > 0 && unpaved[index] - unpaved[index - 1] > length * 0.5) {
      if (from < 0) from = index - 1;
      last = index;
    } else if (from >= 0 && meters[index] - meters[last] > 150) close();
  }
  close();
  return out;
}

export function hazardsAlongRoute(route: CalculatedRoute, nodes: readonly HazardNode[]): RouteHazard[] {
  const out = unpavedStretches(route);
  for (const [kind, gap] of [['crossing', 75], ['bump', 25]] as const) {
    const near = snapAlongRoute(route.coordinates, nodes.filter((node) => hazardKindOf(node.tags) === kind), (node) => node, ON_ROAD_M);
    for (const { item, along } of clusterAlong(near, gap)) {
      out.push({ key: kind + '-' + item.id, kind, point: { latitude: item.latitude, longitude: item.longitude }, along });
    }
  }
  return out.sort((a, b) => a.along - b.along);
}
