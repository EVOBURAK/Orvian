import { snapAlongRoute } from '../routing';
import type { Snapped } from '../routing/along';
import { inTurkeyMany } from '../data/turkeyBorder';
import type { GeoPoint } from '../services/geocoding';
import { flatPoints, requireCore } from './native';

/*
 * ORVIAN ÇEKİRDEĞİ (9 Aralık 2026): hesap işleri YALNIZ Rust'ta (core/orvian-core), köprü modules/orvian-core.
 * Bu dosya uygulamaya dönük ince sarıcılardır: veriyi typed array'e dizer, sonucu nesnelere çevirir. JS yedeği yok.
 * Diziler KOPYASIZ geçer; tek tek değil TOPLU çağrılır (her köprü geçişinin küçük bir bedeli var).
 */
export { coreAvailable, coreEngine } from './native';

function check(what: string, status: number) {
  if (status < 0) throw new Error('Orvian çekirdeği: ' + what + ' başarısız (' + status + ')');
  return status;
}

/* ── Türkiye sınırı ── */
/** Listeden Türkiye'dekileri süzer (tek çağrı). Konumu olmayanlar `keepMissing` ise kalır. */
export function filterInTurkey<T>(list: readonly T[], pointOf: (item: T) => GeoPoint | null | undefined, marginKm = 1.5, keepMissing = true): T[] {
  if (!list.length) return [];
  const points: GeoPoint[] = [];
  const at = new Int32Array(list.length).fill(-1);
  list.forEach((item, index) => { const point = pointOf(item); if (point) { at[index] = points.length; points.push(point); } });
  const verdicts = inTurkeyMany(points, marginKm);
  return list.filter((_, index) => at[index] < 0 ? keepMissing : verdicts[at[index]] === 1);
}

/* ── Rota çizgisi sadeleştirme ── */
/** Tutulacak nokta sıraları (Douglas–Peucker, 512'lik bölümler). `tolerance` yoksa rota uzunluğundan seçilir. */
export function simplifyIndexes(points: readonly GeoPoint[], toleranceMeters?: number): number[] {
  if (points.length <= 200) return points.map((_, index) => index);
  const out = new Uint32Array(points.length);
  const count = check('rota sadeleştirme', requireCore().simplify(flatPoints(points), toleranceMeters ?? 0, out));
  return Array.from(out.subarray(0, count));
}

/* ── Rotaya oturtma ── */
/** Noktaları rotaya oturtur (along sırasıyla). */
export function snapAlong<T>(coords: GeoPoint[], items: T[], pointOf: (item: T) => GeoPoint, nearM: number): Array<Snapped<T>> {
  return snapAlongRoute(coords, items, pointOf, nearM);
}

/* ── Gömülü yer veri seti (turkeyPlaces) ── */
type DatasetRow = readonly [unknown, unknown, number, number, unknown, number, number, ...unknown[]];
let placesRows: readonly DatasetRow[] | undefined;
let placesOut: Uint32Array | undefined;

/**
 * Alandaki veri seti satırları, gösterilecek sırayla: geniş görünümde önem (`weightOf`: ne kadar gidildiği; UNESCO içinde),
 * yakında merkezden dışa (yaklaşık konumlular ×1,6 geride). Dönen dizi bir sonraki çağrıda yeniden yazılır: hemen tüket.
 */
export function datasetOrder<Row extends DatasetRow>(rows: readonly Row[], area: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }, weightOf: (row: Row) => number): Uint32Array {
  if (!rows.length) return new Uint32Array(0);
  const native = requireCore();
  if (placesRows !== rows) {
    const flat = new Float64Array(rows.length * 4);
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      flat[i * 4] = row[2]; flat[i * 4 + 1] = row[3]; flat[i * 4 + 2] = weightOf(row); flat[i * 4 + 3] = row[6] & ~2;
    }
    if (native.placesLoad(flat) !== rows.length) throw new Error('Orvian çekirdeği: yer veri seti yüklenemedi');
    placesRows = rows;
    placesOut = new Uint32Array(rows.length);
  }
  const count = check('veri seti sıralama', native.placesQuery(area.latitude, area.longitude, area.latitudeDelta, area.longitudeDelta, placesOut!));
  return placesOut!.subarray(0, count);
}

/* ── Yol üstü şehirler ── */
let townsSource: readonly unknown[] | undefined;

/**
 * Rotanın geçtiği yerleşimler. `cities`: `[enlem, boylam, nüfus]` okunabilen katalog (ilk çağrıda bir kez yüklenir).
 * Dönüş: `[katalog sırası, along, offset, rota noktası, rol]`, rota sırasıyla.
 */
export function townsAlong<C>(
  route: readonly GeoPoint[], cities: readonly C[], read: (city: C) => readonly [latitude: number, longitude: number, population: number],
  minPopulation: number, limit: number,
): Array<{ city: number; along: number; offset: number; routePoint: GeoPoint; role: 'start' | 'via' | 'end' }> {
  if (route.length < 2 || !cities.length) return [];
  const native = requireCore();
  if (townsSource !== cities) {
    const flat = new Float64Array(cities.length * 3);
    cities.forEach((city, index) => { const [latitude, longitude, population] = read(city); flat[index * 3] = latitude; flat[index * 3 + 1] = longitude; flat[index * 3 + 2] = population; });
    if (native.townsLoad(flat) !== cities.length) throw new Error('Orvian çekirdeği: şehir kataloğu yüklenemedi');
    townsSource = cities;
  }
  const out = new Float64Array(Math.max(1, limit) * 6);
  const count = check('yol üstü şehirler', native.townsAlong(flatPoints(route), minPopulation, limit, out));
  const roles = ['start', 'via', 'end'] as const;
  return Array.from({ length: count }, (_, i) => ({
    city: out[i * 6], along: out[i * 6 + 1], offset: out[i * 6 + 2],
    routePoint: { latitude: out[i * 6 + 3], longitude: out[i * 6 + 4] }, role: roles[out[i * 6 + 5]] ?? 'via',
  }));
}

/* ── Harita işaretleri ── */
export type MapView = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

function viewData(view: MapView, width: number, height: number, ...extra: number[]) {
  return Float64Array.from([view.latitude, view.longitude, view.latitudeDelta, view.longitudeDelta, width, height, ...extra]);
}

/** Kimliklerin metin sırası (`<` karşılaştırması): ızgara seçiminde eşitlik bozucu. */
function idRanks(ids: readonly string[]) {
  const order = ids.map((_, index) => index).sort((a, b) => (ids[a] < ids[b] ? -1 : ids[a] > ids[b] ? 1 : 0));
  const ranks = new Uint32Array(ids.length);
  order.forEach((index, rank) => { ranks[index] = rank; });
  return ranks;
}

/**
 * Yoğun alanda işaret seçimi (dünyaya sabit ızgara, hücre başına önem sırasıyla). `priority` küçük = önemli.
 * Dönüş: seçilenlerin `points` sıraları.
 */
export function pickSpreadIndexes(points: readonly GeoPoint[], ids: readonly string[], priority: Float64Array, latitudeDelta: number, limit: number): Uint32Array {
  if (points.length <= limit) return Uint32Array.from(points.keys());
  const out = new Uint32Array(limit);
  const count = check('işaret seçimi', requireCore().pickSpread(flatPoints(points), priority, idRanks(ids), latitudeDelta, limit, out));
  return out.subarray(0, count);
}

/** Çakışma ayıklama kipleri: dene · koşulsuz ekle · eklemeden tut. */
export const DECLUTTER = { tryAdd: 0, force: 1, keep: 2 } as const;

/** Ekranda bir öncekine binmeyenler (önce gelen kazanır). `modes` verilmezse hepsi "dene". Dönüş: öğe başına 1/0. */
export function declutterMask(view: MapView, width: number, height: number, boxW: number, boxH: number, points: readonly GeoPoint[], modes?: Uint8Array): Uint8Array {
  const out = new Uint8Array(points.length);
  if (!points.length) return out;
  check('çakışma ayıklama', requireCore().declutter(viewData(view, width, height, boxW, boxH), flatPoints(points), modes ?? new Uint8Array(points.length), out));
  return out;
}

/**
 * Sabit işaretler: ekrandaki eski işaretler korunur, boş yerlere yeni hedefler, daha önemli yer geldiyse en çok 12 değişim.
 * `previous`, `target`: `points` sıraları. Dönüş: gösterilecekler.
 */
export function stickyPinIndexes(view: MapView, width: number, height: number, box: number, limit: number,
  points: readonly GeoPoint[], priority: Float64Array, previous: readonly number[], target: readonly number[]): Uint32Array {
  const out = new Uint32Array(points.length);
  if (!points.length) return out;
  const count = check('sabit işaretler', requireCore().stickyPins(viewData(view, width, height, box, limit), flatPoints(points), priority,
    Uint32Array.from(previous), Uint32Array.from(target), out));
  return out.subarray(0, count);
}

/** Uzaktan bakış kümeleri: `cells × cells` ızgara + ekranda `minPx`'ten yakınların birleşmesi. */
export function clusterIndexes(view: MapView, width: number, height: number, points: readonly GeoPoint[], cells = 6, minPx = 58) {
  if (!points.length) return [];
  const clusters = new Float64Array(points.length * 5);
  const members = new Uint32Array(points.length);
  const count = check('kümeleme', requireCore().clusters(viewData(view, width, height, cells, minPx), flatPoints(points), clusters, members));
  const out: Array<{ id: string; point: GeoPoint; members: Uint32Array }> = [];
  let at = 0;
  for (let i = 0; i < count; i += 1) {
    const size = clusters[i * 5 + 2];
    out.push({ id: clusters[i * 5] + ':' + clusters[i * 5 + 1], point: { latitude: clusters[i * 5 + 3], longitude: clusters[i * 5 + 4] }, members: members.subarray(at, at + size) });
    at += size;
  }
  return out;
}

/* ── Gün planı ── */
/**
 * Açık yol 2-opt: `cost` (n×n, 0 başlangıç) üzerinde `order` (1…n-1 indeksleri) kısaltılır; yeni sıra ancak `minGain`'den
 * fazla kısaysa alınır. Dönüş: yeni sıra.
 */
export function twoOptOpen(cost: Float64Array, n: number, order: readonly number[], minGain = 0.01, maxPasses = 50): number[] {
  if (order.length < 2) return [...order];
  const io = Uint32Array.from(order);
  check('2-opt', requireCore().twoOptOpen(cost, n, io, minGain, maxPasses));
  return Array.from(io);
}

/* ── Yer adları ve kaynak birleştirme (ABI 4, 10 Aralık 2026) ── */
const NAME_SEPARATOR = String.fromCharCode(0x1f);
const LINE_BREAK = String.fromCharCode(0x0a);
/** Ad listesi tek dizgi: adlar 0x1F ile ayrılır. Addaki 0x1F boşluk olur (iki ad katlayıcısı da onu zaten boşluk/atlanan sayar). */
function joinNames(names: readonly string[]) {
  return names.map((name) => (name.includes(NAME_SEPARATOR) ? name.split(NAME_SEPARATOR).join(' ') : name)).join(NAME_SEPARATOR);
}
/** Konumsuz kayıt NaN olarak geçer (ızgaraya girmez). */
function flatOptionalPoints(points: ReadonlyArray<GeoPoint | null | undefined>) {
  const flat = new Float64Array(points.length * 2);
  points.forEach((point, index) => {
    flat[index * 2] = point ? point.latitude : Number.NaN;
    flat[index * 2 + 1] = point ? point.longitude : Number.NaN;
  });
  return flat;
}

/**
 * Kaynak birleştirme: `secondary` kayıtlarının her biri için ikizinin birleşik listedeki sırası, ikizi yoksa -1
 * (sona eklenir, sonraki kayıtlar onunla da eşleşebilir). Ad + 400 m kuralı Rust'ta (twins.rs).
 */
export function mergeTwinIndexes(
  primaryNames: readonly string[], primaryPoints: ReadonlyArray<GeoPoint | null | undefined>,
  secondaryNames: readonly string[], secondaryPoints: ReadonlyArray<GeoPoint | null | undefined>,
): Int32Array {
  const out = new Int32Array(secondaryNames.length);
  if (!secondaryNames.length) return out;
  check('kaynak birleştirme', requireCore().mergeTwins(joinNames(primaryNames), flatOptionalPoints(primaryPoints),
    joinNames(secondaryNames), flatOptionalPoints(secondaryPoints), out));
  return out;
}

/** İkiz ayıklama: kayıt başına 1 = at. `qids`: Wikidata kimliğinin sayı karşılığı (0 = yok). */
export function collapseTwinMask(names: readonly string[], points: ReadonlyArray<GeoPoint | null | undefined>, trusted: Uint8Array, qids: Uint32Array): Uint8Array {
  const out = new Uint8Array(names.length);
  if (!names.length) return out;
  check('ikiz ayıklama', requireCore().collapseTwins(joinNames(names), flatOptionalPoints(points), trusted, qids, out));
  return out;
}

/** Ad kelimeleri: `all` bütün kelimeler, `core` ayırt edici olanlar (Türkçe harfler katlanmış, aksansız). */
export function nameTokens(name: string): { all: string[]; core: string[] } {
  const text = requireCore().nameTokens(name);
  const line = text.indexOf(LINE_BREAK);
  const words = (part: string) => (part ? part.split(' ') : []);
  return line < 0 ? { all: [], core: [] } : { all: words(text.slice(0, line)), core: words(text.slice(line + 1)) };
}
