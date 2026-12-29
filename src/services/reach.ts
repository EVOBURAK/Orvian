import { catalogPlace, catalogRow, catalogTop, prepareMapCatalog } from '../data/turkeyPlaces';
import { lowerTr } from '../data/turkishCase';
import { bearingBetween, driveTable, TABLE_MAX_TARGETS } from '../routing';
import type { GeoPoint } from './geocoding';
import { routeThemeOf } from './personalRoutes';
import { destinationSpots, spotArea, type Spot } from './placeNames';
import type { RouteTheme } from './travelMemory';

/*
 * KAÇ SAATLİK YOL? (27 Aralık 2026): bulunduğun ya da seçtiğin yerden 30 dk – 3 saatte araçla varılabilen yerler.
 * Mesafe değil süre: 60 km ötedeki yayla 1,5 saat, 120 km ötedeki antik kent otoyolda 1 saat 15 dk olabilir.
 *  - `scanReach` başlangıç başına BİR kez çalışır: bütün süre ve temalara yetecek ~250 nokta seçer, hepsinin yol süresini tek istekte
 *    alır (rota sunucusu 10 sn'de bir tablo veriyor). Süre ya da tema değişince `reachRings` yalnız süzer, ağa gitmez.
 *  - Adaylar ağsız: bilinen belde, köy, koy ve yaylalar + gömülü 16 bin yerin en tanınmışları. 4 km içindekiler tek noktada toplanır.
 *  - Seçim uzaklık kuşağı × tema: yakındaki büyük şehrin yüzlerce yapısı uzaktaki yerleri listeden düşürmez.
 */
export const REACH_LIMITS = [30, 60, 120, 180] as const;
export type ReachLimit = (typeof REACH_LIMITS)[number];
export const reachThemes = ['all', 'town', 'coast', 'nature', 'history', 'museum'] as const;
export type ReachTheme = (typeof reachThemes)[number];
type Theme = Exclude<ReachTheme, 'all'>;
export type ReachItem = {
  key: string; name: string; /** "Selçuk, İzmir" */ area: string; /** "Köy", "Antik kent" */ type: string; theme: Theme;
  point: GeoPoint; seconds: number; meters: number;
  /** Kuzeyden saat yönünde derece: radar çizimi. */
  bearing: number;
  /** Bilinirlik puanı: radarda adı yazılacak yerler. */
  value: number;
  /** Katalog satırı ya da ad dizinindeki yer: haritada açılacak kayıt buradan kurulur. */
  row?: number; spot?: Spot;
};
/** Süre dilimi: `from`–`to` dakika. */
export type ReachRing = { from: number; to: number; items: ReachItem[] };
type Candidate = { theme: Theme; seaside: boolean; value: number; point: GeoPoint; row?: number; spot?: Spot; /** Bilinen yerin katalogdaki kaydı: fotoğrafı, kartı ve "gittim" işareti oradan gelir. */ twin?: number };
type Cell = { point: GeoPoint; crow: number; items: Candidate[]; island: boolean };
export type ReachScan = { start: GeoPoint; cells: Array<Cell & { seconds: number; meters: number }>; roads: boolean };

const THEME_OF: Record<RouteTheme, Theme> = { ancient: 'history', castle: 'history', heritage: 'history', faith: 'history', museum: 'museum',
  nature: 'nature', water: 'nature', view: 'nature', coast: 'coast' };
const EDGES: Record<ReachLimit, readonly number[]> = { 30: [0, 15, 30], 60: [0, 30, 60], 120: [0, 60, 120], 180: [0, 60, 120, 180] };
/** Uzaklık kuşakları (km, kuş uçuşu). Üç saatte en çok ~230 km (İstanbul – İzmir 73 km/sa). */
const BANDS = [0, 12, 28, 55, 95, 150, 232];
const PER_BAND = 9;
const PER_RING = 8;

/** Yer türünün teması; tür başına bir kez hesaplanır (binlerce kayıt için `Place` kurulmaz). */
const typeThemes = new Map<string, Theme | undefined>();
function themeAt(index: number, type: string) {
  if (!typeThemes.has(type)) {
    const place = catalogPlace(index);
    const theme = place && routeThemeOf(place);
    typeThemes.set(type, theme && THEME_OF[theme]);
  }
  return typeThemes.get(type);
}
function spotTheme(spot: Spot): Theme {
  if (/^(Plaj|Koy|Sahil|Ada)$/.test(spot.type ?? '')) return 'coast';
  if (/^(Yayla|Göl|Milli park|Şelale|Vadi|Dağ|Geçit|Termal|Kayak merkezi|Park|Boğaz)$/.test(spot.type ?? '')) return 'nature';
  return /^(Antik kent|Arkeolojik alan|Tarihî)/.test(spot.type ?? '') ? 'history' : 'town';
}
const ANCIENT = /^(Antik kent|Arkeolojik alan|Ören yeri|Harabe)$/;
/** Yan yana iki tarihî yer ancak türleri de aynıysa tek yerdir: Kemeraltı ile Saat Kulesi ayrı, Sardes ile Sardis aynı. */
const sameKind = (a = '', b = '') => a === b || (ANCIENT.test(a) && ANCIENT.test(b));
/** "Yedigöller" – "Yedigöller Millî Parkı". */
const sameName = (a: string, b: string) => { const one = lowerTr(a), two = lowerTr(b); return one.startsWith(two) || two.startsWith(one); };
const fits = (item: Candidate, theme: ReachTheme) => theme === 'all' || item.theme === theme || (theme === 'coast' && item.seaside);

/** Bütün süre ve temalar için adaylar: ağ yok. */
export function reachCells(start: GeoPoint): Cell[] {
  const north = 111.32;
  const east = north * Math.cos(start.latitude * Math.PI / 180);
  const crowTo = (point: GeoPoint) => Math.hypot((point.latitude - start.latitude) * north, (point.longitude - start.longitude) * east);
  const reach = BANDS[BANDS.length - 1];
  const known: Candidate[] = destinationSpots().filter(({ spot }) => crowTo(spot.point) <= reach)
    .map(({ spot, seaside }) => ({ theme: spotTheme(spot), seaside, value: spot.kind === 'ilçe' ? 6.2 : 6.6, point: spot.point, spot }));
  const pool = [...known];
  for (const row of catalogTop({ point: start, meters: reach * 1_000, minLinks: 0 }, 9_000)) {
    const data = catalogRow(row);
    if (!data || data.modern) continue;
    const theme = themeAt(row, data.type);
    if (!theme) continue;
    // Bilinen yerin katalogdaki ikizi (Sardes/Sardis, Abant) yinelenmez; köy ile içindeki kale ayrı yerlerdir.
    const near = known.find((item) => item.theme === theme && Math.abs(item.point.latitude - data.point.latitude) < .013
      && Math.abs(item.point.longitude - data.point.longitude) < .016);
    const twin = near?.spot && (sameKind(near.spot.type, catalogPlace(row)?.typeLabel) || (theme !== 'history' && sameName(near.spot.name, data.name)));
    if (near && twin) near.twin ??= row;
    if (near && (twin || theme !== 'history')) continue;
    // Gezmeye gidilmeyen kayıtlar: sıradan tren istasyonları ve adı kısaltma olanlar.
    if (data.name.length < 3 || (data.links < 14 && /[iİ]stasyon|\bgar[ıi]?\b/i.test(data.name))) continue;
    pool.push({ theme, seaside: false, row, point: data.point, value: Math.log2(1 + data.links) + (data.unesco ? 2 : 0) + (data.photo ? .8 : 0) });
  }
  pool.sort((a, b) => b.value - a.value);
  const cells = new Map<string, Cell>();
  for (const item of pool) {
    const key = Math.round(item.point.latitude / .036) + ':' + Math.round(item.point.longitude / .046);
    const cell = cells.get(key);
    if (cell) { if (cell.items.length < 8) cell.items.push(item); }
    else cells.set(key, { point: item.point, crow: crowTo(item.point), items: [item], island: item.spot?.type === 'Ada' || (item.theme === 'coast' && !item.seaside) });
  }
  const chosen = new Set<Cell>();
  const bands = BANDS.slice(1).map((to, index) => [...cells.values()].filter((cell) => cell.crow >= BANDS[index] && cell.crow < to));
  const best = (cell: Cell, theme: ReachTheme) => cell.items.find((item) => fits(item, theme))?.value ?? -1;
  for (const band of bands) for (const theme of reachThemes) {
    const own = band.filter((cell) => best(cell, theme) >= 0).sort((a, b) => best(b, theme) - best(a, theme));
    for (const cell of own.slice(0, PER_BAND)) chosen.add(cell);
  }
  return [...chosen].slice(0, TABLE_MAX_TARGETS);
}

export async function scanReach(start: GeoPoint, signal: AbortSignal): Promise<ReachScan> {
  await prepareMapCatalog(signal);
  if (signal.aborted) throw Error('cancelled');
  const cells = reachCells(start);
  if (!cells.length) return { start, cells: [], roads: true };
  const table = await driveTable([start], cells.map((cell) => cell.point), signal);
  return { start, roads: table.roads, cells: cells.flatMap((cell, at) => {
    const seconds = table.seconds[0]?.[at];
    const meters = table.meters[0]?.[at];
    // Yalnız tekneyle gidilen adalar en yakın iskeleye oturur; dağ ve yaylada yol birkaç km uzakta bitebilir.
    if (seconds == null || meters == null || table.snapMeters[at] > (cell.island ? 700 : 4_000)) return [];
    return [{ ...cell, seconds, meters }];
  }) };
}

/** Taramadan seçilen süre ve temaya uyanlar, süre dilimlerine ayrılmış. `hidden`: gidilen yerlerin kimlikleri. */
export function reachRings(scan: ReachScan, minutes: ReachLimit, theme: ReachTheme, hidden: ReadonlySet<string>): ReachRing[] {
  const edges = EDGES[minutes];
  const rings: ReachRing[] = edges.slice(1).map((to, index) => ({ from: edges[index], to, items: [] }));
  const near = scan.cells.filter((cell) => cell.seconds <= minutes * 60).flatMap((cell) => cell.items.filter((item) => fits(item, theme))
    // Aynı noktadaki ikinci ve üçüncü yer geriye düşer: liste tek şehrin yapılarıyla dolmasın.
    .map((item, order) => ({ item, cell, value: item.value - order * 2.4 }))).sort((a, b) => b.value - a.value);
  for (const { item, cell, value } of near) {
    const ring = rings.find((entry) => cell.seconds <= entry.to * 60);
    if (!ring || ring.items.length >= PER_RING) continue;
    const place = item.row === undefined ? undefined : catalogPlace(item.row);
    if (item.row !== undefined && (!place || hidden.has(place.id))) continue;
    const own = item.spot?.row ?? item.twin;
    if (own !== undefined) { const known = catalogPlace(own); if (known && hidden.has(known.id)) continue; }
    ring.items.push({
      key: item.spot?.key ?? place!.id, name: item.spot?.name ?? place!.name, theme: item.theme, point: item.point, row: item.row ?? (item.spot?.row === undefined ? item.twin : undefined), spot: item.spot,
      area: item.spot ? spotArea(item.spot) : [place!.district === place!.region ? '' : place!.district, place!.region].filter(Boolean).join(', '),
      type: item.spot?.type ?? place!.typeLabel ?? place!.category, seconds: cell.seconds, meters: cell.meters, bearing: bearingBetween(scan.start, item.point), value,
    });
  }
  for (const ring of rings) ring.items.sort((a, b) => a.seconds - b.seconds);
  return rings;
}
