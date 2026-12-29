import { provinces } from '../data/provinces';
import { catalogPlace, catalogRow, catalogTop, prepareMapCatalog } from '../data/turkeyPlaces';
import { driveTable } from '../routing';
import type { GeoPoint } from './geocoding';
import { destinationSpots, sameSpot, townSpots, type Spot } from './placeNames';

/*
 * ORTADA BULUŞALIM (27 Aralık 2026): farklı şehirlerden yola çıkan 2–5 kişi için gerçek yol süresine göre buluşma noktası.
 *  1) ADAYLAR ağsız bulunur: kişilerin arasındaki il, ilçe, bilinen belde, göl ve yaylalar; aynı şehirdeki kişiler için semtler.
 *     Ön eleme kuş uçuşu mesafe ve yerin çekiciliğiyle yapılır (gezilecek yerler, bilinen gezi yeri, il merkezi).
 *  2) SÜRE tek istekle gelir (routing/table.ts): her kişiden her adaya araçla süre.
 *  3) SEÇİM: önce en uzun yolu kısa tutar, sonra farkı azaltır (biri 1, öbürü 5 saat gitmesin); eşitlikte gezilecek yeri çok olan öne geçer.
 * Süreler trafiksizdir. Rota sunucusuna yalnız noktalar gider, ad gitmez.
 */
export const MEET_MAX_PEOPLE = 5;
export type MeetLeg = { seconds: number; meters: number };
/** `best` öneri · `fair` farkı en az · `short` toplam yolu en az · `sights` gezilecek yeri en çok. */
export type MeetBadge = 'best' | 'fair' | 'short' | 'sights';
export type MeetOption = {
  spot: Spot;
  /** Kişilerin sırasıyla yol süresi ve mesafesi. */
  legs: MeetLeg[];
  longest: number;
  gap: number;
  /** Çevredeki en bilinen yerler (katalog satırları). */
  sights: number[];
  badge?: MeetBadge;
};
export type MeetResult = { options: MeetOption[]; roads: boolean };

/** Çekicilik puanının tavanı; yarım saate kadar fazla yola değer. */
const MAX_PULL = 26;
type Flat = { x: number; y: number };
type Candidate = Flat & { spot: Spot; far: number; score: number; pull: number; sights: number[] };

/** Küçük alanda düzlem yaklaşımı (km): binlerce uzaklık hesabı trigonometrisiz yapılır. */
function plane(points: readonly GeoPoint[]) {
  const latitude = points.reduce((sum, point) => sum + point.latitude, 0) / points.length;
  const east = 111.32 * Math.cos(latitude * Math.PI / 180);
  return (point: GeoPoint): Flat => ({ x: point.longitude * east, y: point.latitude * 111.32 });
}
const away = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.y - b.y);

/** İki ayrı yer yoksa ortası da yoktur. */
export const canMeet = (people: readonly Spot[]) => people.length >= 2 && people.slice(1).some((spot) => !sameSpot(spot, people[0]));

function candidatesFor(people: readonly Spot[]) {
  const flat = plane(people.map((spot) => spot.point));
  const starts = people.map((spot) => flat(spot.point));
  const spread = Math.max(...starts.flatMap((a) => starts.map((b) => away(a, b))));
  const city = spread < 32;
  const middle = { latitude: people.reduce((sum, spot) => sum + spot.point.latitude, 0) / people.length, longitude: people.reduce((sum, spot) => sum + spot.point.longitude, 0) / people.length };
  const reach = Math.max(12, spread * .9);
  const known = catalogTop({ point: middle, meters: reach * 1_000, minLinks: city ? 2 : 3 }, 700)
    .flatMap((index) => { const row = catalogRow(index); return row && !row.modern ? [{ index, row, ...flat(row.point) }] : []; });
  const make = (spot: Spot): Candidate => ({ spot, ...flat(spot.point), far: 0, score: 0, pull: 0, sights: [] });
  const famous = new Set<string>();
  const spots = new Map(townSpots().map((spot) => [spot.key, spot]));
  for (const { spot } of destinationSpots()) if (spot.type !== 'Ada' && spot.type !== 'Dağ') { famous.add(spot.key); spots.set(spot.key, spot); }
  const pool = [...spots.values()].map(make);
  // Semti az bilinen şehirde park, müze, kule gibi buluşmaya uygun yerler de adaydır.
  if (city && pool.filter((item) => starts.every((start) => away(start, item) <= spread + 4)).length < 12) for (const { index, row } of known.slice(0, 60)) {
    if (row.links < 6 || !/müze|park|kule|kale|çarşı|göl|meydan|antik/i.test(catalogPlace(index)?.typeLabel ?? '')) continue;
    pool.push(make({ key: 'yer-' + index, name: row.name.replace(/\s*[(,].*$/, '') || row.name, point: row.point, plate: row.plate,
      province: provinces.find((item) => item.plate === row.plate)?.name ?? '', district: row.district, kind: 'yer', type: catalogPlace(index)?.typeLabel, row: index }));
  }
  for (const item of pool) item.far = Math.max(...starts.map((start) => away(start, item)));
  const closest = Math.min(...pool.map((item) => item.far));
  const around = city ? 1.6 : 13;
  const near = pool.filter((item) => item.far <= closest * 1.45 + (city ? 3 : 12)).sort((a, b) => a.far - b.far).slice(0, 260);
  for (const item of near) {
    const sights = known.filter((place) => Math.abs(place.x - item.x) < around && Math.abs(place.y - item.y) < around && away(place, item) < around);
    item.pull = Math.min(MAX_PULL, sights.slice(0, 6).reduce((sum, place) => sum + Math.log2(1 + place.row.links), 0) * .7
      + (famous.has(item.spot.key) ? 11 : 0) + (item.spot.kind === 'il' ? 12 : 0));
    // Buluşma noktasının kendisi (yer adayı) çevre listesinde yinelenmez.
    item.sights = sights.filter((place) => place.index !== item.spot.row).slice(0, 3).map((place) => place.index);
    const own = starts.map((start) => away(start, item));
    item.score = item.far + .35 * (item.far - Math.min(...own)) + .1 * own.reduce((sum, value) => sum + value, 0) / own.length - item.pull / MAX_PULL * item.far * .3;
  }
  const chosen: Candidate[] = [];
  const apart = city ? 1 : Math.max(6, spread * .03);
  for (const item of near.sort((a, b) => a.score - b.score)) {
    if (chosen.some((other) => away(other, item) < apart)) continue;
    if (chosen.push(item) >= 90) break;
  }
  return { chosen, city, spread };
}

/** En iyi buluşma noktaları, önerilen başta (en çok 4). Ağ yoksa kuş uçuşu tahminiyle (`roads: false`). */
export async function findMeetingPlaces(people: readonly Spot[], signal: AbortSignal): Promise<MeetResult> {
  if (!canMeet(people)) return { options: [], roads: true };
  await prepareMapCatalog(signal);
  if (signal.aborted) throw Error('cancelled');
  const { chosen, city, spread } = candidatesFor(people);
  const table = await driveTable(people.map((spot) => spot.point), chosen.map((item) => item.spot.point), signal);
  const rated = chosen.flatMap((item, index) => {
    const legs: MeetLeg[] = [];
    for (let person = 0; person < people.length; person += 1) {
      const seconds = table.seconds[person]?.[index];
      const meters = table.meters[person]?.[index];
      if (seconds == null || meters == null) return []; // yolu olmayan ada
      legs.push({ seconds, meters });
    }
    if (table.snapMeters[index] > 2_500) return [];
    const times = legs.map((leg) => leg.seconds / 60);
    const longest = Math.max(...times);
    const gap = longest - Math.min(...times);
    const total = times.reduce((sum, value) => sum + value, 0);
    const cost = longest + .4 * gap + .1 * total / times.length - item.pull / MAX_PULL * Math.min(32, longest * .24);
    return [{ item, legs, longest, gap, total, cost }];
  }).sort((a, b) => a.cost - b.cost);
  const picked: typeof rated = [];
  const apart = city ? 1.8 : Math.max(16, spread * .1);
  for (const option of rated) {
    if (picked.some((other) => away(other.item, option.item) < apart) || (picked.length && option.longest > picked[0].longest * 1.4 + 10)) continue;
    // İki kişide "orta" birinin kapısı olamaz: fark, uzun yolun yarısını geçmesin.
    if (people.length === 2 && picked.length && option.gap > Math.max(20, option.longest * .5)) continue;
    if (picked.push(option) >= 4) break;
  }
  const badges = new Map<(typeof rated)[number], MeetBadge>();
  if (picked.length) badges.set(picked[0], 'best');
  const award = (badge: MeetBadge, value: (option: (typeof rated)[number]) => number) => {
    const winner = picked.length > 1 ? [...picked].sort((a, b) => value(a) - value(b))[0] : undefined;
    if (winner && !badges.has(winner)) badges.set(winner, badge);
  };
  award('fair', (option) => option.gap);
  award('short', (option) => option.total);
  award('sights', (option) => -option.item.pull);
  return { roads: table.roads, options: picked.map((option) => ({ spot: option.item.spot, legs: option.legs, longest: option.longest * 60, gap: option.gap * 60, sights: option.item.sights, badge: badges.get(option) })) };
}
