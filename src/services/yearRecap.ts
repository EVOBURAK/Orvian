import type { DriveEntry } from './driveLog';
import { routeThemeOf } from './personalRoutes';
import { routeThemes, type RouteTheme } from './travelMemory';
import type { TravelPoint } from './timelineImport';
import { heritageSiteOf } from '../data/heritageZones';
import type { FeedPost, Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { provincePlatesOf } from '../data/provinceLocation';
import { provinces } from '../data/provinces';

/*
 * YIL ÖZETİ (27 Aralık 2026): cihazdaki kayıtlardan o yılın hikâyesi. Ağ yok, sunucuya bir şey gitmez.
 * Kaynaklar: "gittim" işaretleri (tarihleri 20 Aralık 2026'dan beri tutuluyor), varılan navigasyonlar (son 200), gezi planları,
 * fotoğraf notları ve içe aktarılan Google Zaman Çizelgesi. Tarihi bilinmeyen işaret uygulamanın ilk yılına (2026) yazılır ama
 * aylara dağıtılmaz: uydurma ay gösterilmez.
 */
const FIRST_YEAR = 2026;

export type RecapSource = {
  visitedPlaceIds: readonly string[];
  /** Yer kimliği → işaretlendiği an. */
  visits: Readonly<Record<string, number>>;
  placeById: (id: string) => Place | undefined;
  travelPoints: readonly TravelPoint[];
  drives: readonly DriveEntry[];
  trips: readonly { startDate: string; days: readonly { placeIds: readonly string[] }[] }[];
  posts: readonly Pick<FeedPost, 'photoUri' | 'createdAt'>[];
};
/** Baskın ilgi yoksa ("bir oradan bir buradan") `mixed`. */
export type RecapPersona = RouteTheme | 'mixed';
export type RecapMoment = { place: Place; at: number };
export type YearRecap = {
  year: number;
  /** O yıl gidilen yerler, bilinirlik sırasıyla (kapak fotoğrafı ilkinden). */
  places: Place[];
  /** Gidilen yer sayısı (kaydı silinmiş yerler dahil). */
  placeCount: number;
  provinces: string[];
  unesco: number;
  road?: { meters: number; seconds: number; drives: number; longest: DriveEntry };
  /** Aylara göre hareket: ziyaret, yolculuk, gezi, fotoğraf. */
  months: number[];
  /** En hareketli ay (0–11); eşitlikte yakın olan. */
  busiest?: number;
  persona?: { kind: RecapPersona; count: number };
  first?: RecapMoment;
  last?: RecapMoment;
  trips: number;
  tripDays: number;
  photos: string[];
};

const yearOf = (at: number) => new Date(at).getFullYear();
const pointAt = (point: TravelPoint) => { const at = point.at ? Date.parse(point.at) : NaN; return Number.isFinite(at) ? at : undefined; };
const visitYear = (at: number | undefined) => at === undefined ? FIRST_YEAR : yearOf(at);

/** Kaydı olan yıllar, yeniden eskiye; içinde bulunulan yıl her zaman listededir. */
export function recapYears(source: RecapSource, now = Date.now()): number[] {
  const years = new Set([yearOf(now)]);
  for (const id of source.visitedPlaceIds) years.add(visitYear(source.visits[id]));
  for (const drive of source.drives) years.add(yearOf(drive.startedAt));
  for (const post of source.posts) if (post.photoUri && post.createdAt) years.add(yearOf(post.createdAt));
  for (const point of source.travelPoints) { const at = pointAt(point); if (at !== undefined) years.add(yearOf(at)); }
  // Henüz başlamamış yılın gezi planı özet değildir.
  for (const trip of source.trips) { const year = Number(trip.startDate.slice(0, 4)); if (year && trip.startDate <= localDay(now)) years.add(year); }
  return [...years].filter((year) => year <= yearOf(now) && year > 1990).sort((a, b) => b - a);
}

function localDay(at: number) {
  const date = new Date(at);
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

export function buildYearRecap(year: number, source: RecapSource, now = Date.now()): YearRecap {
  const months = Array.from({ length: 12 }, () => 0);
  const mark = (at: number, weight = 1) => { months[new Date(at).getMonth()] += weight; };
  const visited = source.visitedPlaceIds.filter((id) => visitYear(source.visits[id]) === year);
  const dated: RecapMoment[] = [];
  const places: Place[] = [];
  for (const id of visited) {
    const place = source.placeById(id);
    const at = source.visits[id];
    if (place) places.push(place);
    if (at === undefined) continue;
    mark(at);
    if (place) dated.push({ place, at });
  }
  dated.sort((a, b) => a.at - b.at);

  const drives = source.drives.filter((drive) => yearOf(drive.startedAt) === year);
  for (const drive of drives) mark(drive.startedAt);
  const photos = source.posts.filter((post) => post.photoUri && post.createdAt && yearOf(post.createdAt) === year);
  for (const post of photos) mark(post.createdAt!);
  const today = localDay(now);
  const trips = source.trips.filter((trip) => trip.startDate.startsWith(year + '-') && trip.startDate <= today);
  for (const trip of trips) months[Number(trip.startDate.slice(5, 7)) - 1] += 1;
  // Zaman Çizelgesi: aynı günün noktaları tek harekettir.
  const days = new Set<string>();
  const been = source.travelPoints.filter((point) => {
    const at = pointAt(point);
    if (at === undefined || yearOf(at) !== year) return false;
    const day = localDay(at);
    if (!days.has(day)) { days.add(day); mark(at, .5); }
    return true;
  });

  const points = [...places.flatMap((place) => { const point = getPlaceCoordinates(place); return point ? [point] : []; }), ...been];
  const plates = new Set(Array.from(provincePlatesOf(points)).filter(Boolean));

  const counts = new Map<RouteTheme, number>();
  for (const place of places) { const theme = routeThemeOf(place); if (theme) counts.set(theme, (counts.get(theme) ?? 0) + 1); }
  const themed = [...counts.values()].reduce((sum, value) => sum + value, 0);
  const top = [...counts].sort((a, b) => b[1] - a[1] || routeThemes.indexOf(a[0]) - routeThemes.indexOf(b[0]))[0];
  // Üçten az yerle kişilik çıkarılmaz; hiçbir ilgi üçte biri bulmuyorsa "her telden".
  const persona = themed < 3 || !top ? undefined : top[1] / themed >= .34 ? { kind: top[0] as RecapPersona, count: top[1] } : { kind: 'mixed' as const, count: counts.size };

  const highest = Math.max(...months);
  const links = (place: Place) => (place.details?.sitelinks ?? 0) + (place.details?.unesco ? 40 : 0);
  return {
    year, placeCount: visited.length, months,
    places: [...places].sort((a, b) => links(b) - links(a)),
    provinces: provinces.filter((item) => plates.has(item.plate)).map((item) => item.name),
    // Aynı alandaki iki yapı (Ayasofya, Topkapı Sarayı) tek Dünya Mirası sayılır.
    unesco: new Set(places.flatMap((place) => heritageSiteOf(place, getPlaceCoordinates(place)) ?? [])).size,
    road: drives.length ? {
      meters: drives.reduce((sum, drive) => sum + drive.meters, 0),
      seconds: drives.reduce((sum, drive) => sum + Math.max(0, drive.endedAt - drive.startedAt) / 1000, 0),
      drives: drives.length,
      longest: drives.reduce((best, drive) => drive.meters > best.meters ? drive : best),
    } : undefined,
    busiest: highest > 0 ? months.lastIndexOf(highest) : undefined,
    persona,
    first: dated.length > 1 ? dated[0] : undefined,
    last: dated[dated.length - 1],
    trips: trips.length,
    tripDays: trips.reduce((sum, trip) => sum + trip.days.length, 0),
    photos: photos.sort((a, b) => b.createdAt! - a.createdAt!).map((post) => post.photoUri!),
  };
}

/** Anlatacak bir şey var mı. */
/** Yalnız yaşanılan ilin konum noktası varsa anlatacak bir gezi yoktur. */
export const hasRecap = (recap: YearRecap) => Boolean(recap.placeCount || recap.road || recap.photos.length || recap.trips || recap.provinces.length > 1);

/** Yolun gözde canlanan karşılığı: kısa yolda maraton (42,2 km), uzunda İstanbul–Ankara (450 km). */
export function roadComparison(meters: number): { kind: 'marathon' | 'ankara'; times: number } | undefined {
  const km = meters / 1000;
  if (km < 60) return undefined;
  return km < 450 ? { kind: 'marathon', times: Math.round(km / 42.2) } : { kind: 'ankara', times: Math.round(km / 450 * 10) / 10 };
}
