import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { popularityOf } from '../data/popularity';
import type { ProfileInterest } from '../data/profileInterests';
import { lowerTr } from '../data/turkishCase';
import { twoOptOpen } from '../core';
import { isModernCity, isPaperCity, isPlainName } from './coordinateRefine';
import { planStopNameKey, visitMinutes } from './dayPlanner';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { routeThemes, themeLabels } from './travelMemory';
import type { RouteTheme, TravelMemory } from './travelMemory';

/*
 * SANA ÖZEL ROTALAR (20 Aralık 2026). Eskiden bu bölüm herkese aynı üç hazır karttı (Bodrum, Bafa, Sardes).
 *  1) HAFIZA (travelMemory.ts): gittiğin yerler (tarihiyle), Zaman Çizelgesi noktaların, açtığın ve "bana göre değil"
 *     dediğin rotalar. Gidilen yer bir daha önerilmez; başka kaynaktaki kaydı da (ad ya da konumdan) tanınır.
 *  2) ZEVK PROFİLİ (`buildTaste`): her iz tema puanı bırakır. Gitmek > kaydetmek > planlamak > açmak; yeni ziyaret
 *     eskisinden ağır basar. Ayrıca bilinen / saklı yer tercihi, alıştığın yol uzunluğu, araç / yaya alışkanlığın.
 *  3) ROTALAR (`buildPersonalRoutes`): adaylar gömülü veri setinden; her rota bir gerekçeden doğar (kaydettiklerin,
 *     sevdiğin tema, hiç gitmediğin il, değişiklik) ve o gerekçe kartta yazar. Duraklar birbirine yakın toplanır,
 *     sırası Rust 2-opt ile kısaltılır.
 * Ağ yok, hesap cihazda. Mesafeler kuş uçuşundan TAHMİN ("≈"); gerçek yol rota haritada açılınca hesaplanır.
 * Geçmiş yoksa bunu saklamaz: "çevrenin en bilinenleri" der.
 */

/* ── Tema ── */
const patterns: ReadonlyArray<[RouteTheme, RegExp]> = [
  ['museum', /müze/],
  ['faith', /kilise|manastır|sinagog|ayazma|katedral|bazilika/],
  ['ancient', /antik|ören yeri|nekropol|kaya mezar|höyük|tümülüs|harabe|tapınak|arkeolojik|su kemeri/],
  ['castle', /kale|hisar|tahkimat|(^| )sur|şehir kapısı|^kule$/],
  ['water', /şelale|mağara|kanyon|kaplıca|travert/],
  ['coast', /plaj|^ada$|lagün|sahil|koy$|deniz feneri/],
  ['view', /seyir|manzara/],
  ['nature', /milli park|tabiat|doğa|göl|vadi|yayla|dağ|orman/],
];
const themeCache = new WeakMap<Place, RouteTheme | null>();

/** Yerin teması; konaklama ve yeme içme rota teması değildir. */
export function routeThemeOf(place: Place): RouteTheme | undefined {
  const cached = themeCache.get(place);
  if (cached !== undefined) return cached ?? undefined;
  let found: RouteTheme | undefined;
  if (place.category !== 'Konaklama' && place.category !== 'Lezzet') {
    // Önce tür: "Çeşme Kalesi" adından değil türünden tanınır. Türü olmayan seçki yerinde ada bakılır.
    const label = lowerTr(place.typeLabel || place.name);
    found = patterns.find(([, pattern]) => pattern.test(label))?.[0]
      ?? (place.category === 'Tarih' || place.category === 'Mimari miras' ? 'heritage' : place.category === 'Manzara' ? 'view' : 'nature');
  }
  themeCache.set(place, found ?? null);
  return found;
}

/* ── Zevk profili ── */
export type TasteSignals = {
  visited: readonly Place[];
  saved: readonly Place[];
  planned: readonly Place[];
  trips: readonly Place[];
  interests: readonly ProfileInterest[];
  memory: TravelMemory;
  /** Yer kaydı bulunamasa da gidilmiş sayılacak kimlikler. */
  visitedIds: readonly string[];
  /** Zaman Çizelgesi'nden: orada bulundun ama hangi yer olduğu işaretli değil. */
  travelPoints: readonly GeoPoint[];
  /** Uğradığın iller (ziyaretler + Zaman Çizelgesi). */
  provinces: ReadonlySet<string>;
  drives: ReadonlyArray<{ mode: string; meters: number }>;
  now: number;
};

export type Taste = {
  /** Tema ağırlığı: 1 nötr, >1 seviyor, <1 ilgisiz. */
  weights: Record<RouteTheme, number>;
  /** Kanıtı olan temalar, sevilenden başlayarak. */
  favorites: RouteTheme[];
  /** Temaya örnek gidilmiş / kaydedilmiş yerler (gerekçe metni), yeniden eskiye. */
  visitedBy: Record<RouteTheme, Place[]>;
  savedBy: Record<RouteTheme, Place[]>;
  interestThemes: Set<RouteTheme>;
  /** -1 yalnız ünlü yerler … +1 saklı köşeler. */
  hidden: number;
  /** Alıştığı menzil (km, kuş uçuşu). */
  reachKm: number;
  walking: boolean;
  visitCount: number;
  /** Öğrenecek hiçbir iz yok. */
  cold: boolean;
};

const interestThemes: Record<ProfileInterest, RouteTheme[]> = {
  nature: ['nature', 'water'], history: ['ancient', 'castle', 'heritage'], food: [], coast: ['coast'], camping: ['nature'],
  city: ['museum', 'heritage'], hiking: ['nature', 'water'], photography: ['view', 'coast'],
};
const DAY = 86_400_000;
const perTheme = <T>(make: () => T) => Object.fromEntries(routeThemes.map((theme) => [theme, make()])) as Record<RouteTheme, T>;

/** Yarılanma 200 gün; eski ziyaret unutulmaz, yalnız hafifler. Tarihi bilinmeyen ortada sayılır. */
const recency = (at: number | undefined, now: number) => at === undefined ? 0.7 : 0.4 + 0.6 * 0.5 ** (Math.max(0, now - at) / (200 * DAY));

export function buildTaste(signals: TasteSignals): Taste {
  const { memory, now } = signals;
  const points = perTheme(() => 0);
  const visitedBy = perTheme<Place[]>(() => []);
  const savedBy = perTheme<Place[]>(() => []);
  const visitedIds = new Set(signals.visitedIds);
  let known = 0;
  let offbeat = 0;
  const visited = [...signals.visited].sort((a, b) => (memory.visits[b.id] ?? 0) - (memory.visits[a.id] ?? 0));
  for (const place of visited) {
    const theme = routeThemeOf(place);
    if (!theme) continue;
    points[theme] += 3 * recency(memory.visits[place.id], now);
    visitedBy[theme].push(place);
    if (place.lesserKnown) offbeat += 1; else known += 1;
  }
  const wish = new Map<string, { place: Place; weight: number }>();
  for (const [list, weight] of [[signals.trips, 1.2], [signals.planned, 1.5], [signals.saved, 1.8]] as const) {
    for (const place of list) if (!visitedIds.has(place.id)) wish.set(place.id, { place, weight });
  }
  for (const { place, weight } of wish.values()) {
    const theme = routeThemeOf(place);
    if (!theme) continue;
    points[theme] += weight;
    savedBy[theme].push(place);
    if (place.lesserKnown) offbeat += 0.5; else known += 0.5;
  }
  const chosen = new Set(signals.interests.flatMap((interest) => interestThemes[interest]));
  for (const theme of chosen) points[theme] += 2.5;
  for (const route of memory.opened) {
    for (const theme of route.themes) points[theme] += 0.8 * recency(route.at, now) / route.themes.length;
  }

  // Az kanıtta abartmaz: her temaya aynı küçük ön bilgi eklenir, kanıt arttıkça profil keskinleşir.
  const total = routeThemes.reduce((sum, theme) => sum + points[theme], 0);
  const prior = 1.2;
  const weights = perTheme(() => 1);
  for (const theme of routeThemes) {
    const share = (points[theme] + prior) / (total + prior * routeThemes.length);
    weights[theme] = Math.max(0.45, Math.min(2.6, share * routeThemes.length));
  }
  for (const route of memory.hidden) {
    const strength = 0.3 * recency(route.at, now) / Math.max(1, route.themes.length);
    for (const theme of route.themes) weights[theme] = Math.max(0.3, weights[theme] * (1 - strength));
  }

  // Menzil: gerçekten yaptığın araç yolculuklarının uzunca olanı (üst çeyrek), yoksa günübirlik ~60 km.
  const car = signals.drives.filter((drive) => drive.mode === 'Araç' && drive.meters >= 3_000).map((drive) => drive.meters / 1000).sort((a, b) => a - b);
  const foot = signals.drives.filter((drive) => drive.mode === 'Yaya' || drive.mode === 'Trekking').length;
  const seen = known + offbeat;
  return {
    weights,
    favorites: routeThemes.filter((theme) => points[theme] > 0 && weights[theme] >= 0.9).sort((a, b) => weights[b] - weights[a]),
    visitedBy, savedBy, interestThemes: chosen,
    hidden: seen >= 3 ? (offbeat - known) / seen : 0,
    reachKm: car.length >= 3 ? Math.max(35, Math.min(120, car[Math.floor(car.length * 0.75)] / 1.35)) : 60,
    walking: foot >= 3 && foot >= signals.drives.length * 0.6,
    visitCount: visitedIds.size,
    cold: total === 0,
  };
}

/* ── Rotalar ── */
/** Gerekçe: Türkçe şablon (çeviri anahtarı) + değerler. Değerler yer/tema adı; ekranda ayrıca çevrilir. */
export type RouteReason = { text: string; vars?: Record<string, string> };
export type PersonalRoute = {
  id: string;
  kind: 'wishlist' | 'taste' | 'newProvince' | 'change' | 'starter';
  theme: RouteTheme;
  stops: Array<{ place: Place; point: GeoPoint }>;
  /** En bilinen duraklar önce: başlık ve kart fotoğrafı. */
  highlights: Place[];
  cover: Place;
  reason: RouteReason;
  /** Başlangıçtan son durağa, tahmini (km). */
  km: number;
  /** Yol + ziyaret süresi, tahmini. */
  minutes: number;
  walking: boolean;
};

type Candidate = { place: Place; point: GeoPoint; nameKey: string; theme: RouteTheme; score: number; fame: number; km: number; wished: boolean; far: boolean };

const WALK_DETOUR = 1.35;
/**
 * Kuş uçuşundan yola: 12 şehirde 104 gerçek bacakla ölçüldü (OSRM, 20 Aralık 2026). Kısa bacakta yol 1,8 kat, 25–60 km'de 1,3–1,4 kat;
 * hız şehir içinde ~32, şehirlerarası ~60 km/sa.
 */
const driveKm = (crow: number) => crow * 1.33 + Math.min(crow, 12) * 0.45;
const driveMinutes = (km: number) => (km <= 20 ? km / 32 : 20 / 32 + (km - 20) / 75) * 60;
const minorTypes = /çeşme|sebil|mezar|anıt$|kapısı|tarihî bina|su terazisi|şehitlik|höyük|tümülüs|türbe|mescit|^konak$|^yalı$/;

function hash(text: string) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

/** Bilinirlik: yere ne kadar gidildiği (data/popularity), UNESCO; küçük duraklar (çeşme, türbe) rotanın nedeni olmasın. */
function fameOf(place: Place) {
  const visits = popularityOf(place);
  let fame = visits > 0 ? 1.5 + 1.9 * visits / 13.7
    : place.kind === 'Bilinen tarihî yer' && !place.lesserKnown ? 5 : 2.6;
  if (place.details?.unesco) fame += 1.5;
  if (place.imageUrl) fame += 1;
  if (minorTypes.test(lowerTr(place.typeLabel ?? ''))) fame *= 0.45;
  return fame;
}

type Located = { place: Place; point: GeoPoint; nameKey: string };
function locate(places: readonly Place[]): Located[] {
  return places.flatMap((place) => {
    const point = getPlaceCoordinates(place);
    return point ? [{ place, point, nameKey: planStopNameKey(place.name) }] : [];
  });
}

/** Aynı yerin başka kaydı mı? Geniş alanlar ("Spil Dağı" / "Spil Dağı Milli Parkı") kaynaklar arasında kilometrelerce kayabiliyor. */
function samePlace(a: Located, b: Located) {
  if (a.place.id === b.place.id) return true;
  if (Math.abs(a.point.latitude - b.point.latitude) > 0.1 || Math.abs(a.point.longitude - b.point.longitude) > 0.1) return false;
  const [short, long] = a.nameKey.length < b.nameKey.length ? [a.nameKey, b.nameKey] : [b.nameKey, a.nameKey];
  const named = short.length >= 5 && long.includes(short);
  // Adı uymayan ve 90 m'den uzakta olduğu derece farkından belli olan çiftte uzaklık hesaplanmaz (büyük şehirde çiftlerin çoğu).
  if (!named && (Math.abs(a.point.latitude - b.point.latitude) > 0.001 || Math.abs(a.point.longitude - b.point.longitude) > 0.002)) return false;
  const meters = distanceMeters(a.point, b.point);
  return meters < 90 || (named && meters < (short.length >= 8 ? 9_000 : 2_500));
}

/** Yeni il rotası alışılandan uzağa gidebilir; öbür rotalar menzilde kalır. */
export const FAR_REACH = 1.7;
export type RouteInput = {
  start: GeoPoint;
  /** Başlangıcın ili: "yeni il" önerisi burayı saymaz. */
  startProvince?: string;
  pool: readonly Place[];
  signals: TasteSignals;
  taste: Taste;
  limit?: number;
};

/** Testler ve tek seferlik kullanım. Ekran `personalRouteSteps`'i parça parça çalıştırır. */
export function buildPersonalRoutes(input: RouteInput): PersonalRoute[] {
  const steps = personalRouteSteps(input);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** Her `yield` kısa bir iş parçasıdır: telefonda araya dokunuş ve çizim girebilsin. */
export function* personalRouteSteps({ start, startProvince, pool, signals, taste, limit = 6 }: RouteInput): Generator<void, PersonalRoute[]> {
  const { memory, now } = signals;
  const local = new Date(now);
  const winter = local.getMonth() === 11 || local.getMonth() <= 1;
  const day = Math.floor((now - local.getTimezoneOffset() * 60_000) / DAY);
  const reach = taste.walking ? 4 : taste.reachKm;

  /* 1) Adaylar: gidilmemiş, gizlenmemiş, menzilde */
  const been = locate(signals.visited);
  const visitedIds = new Set(signals.visitedIds);
  // Zaman Çizelgesi noktaları ~300 m'lik ızgarada aranır (6.000 nokta × 1.500 aday tek tek ölçülmesin).
  const trail = new Map<string, GeoPoint[]>();
  const cell = (value: number) => Math.floor(value / 0.003);
  for (const point of signals.travelPoints) {
    const key = cell(point.latitude) + ':' + cell(point.longitude);
    const list = trail.get(key);
    if (list) list.push(point); else trail.set(key, [point]);
  }
  const passedBy = (point: GeoPoint) => {
    if (!trail.size) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = trail.get((cell(point.latitude) + dy) + ':' + (cell(point.longitude) + dx));
        if (list?.some((item) => distanceMeters(item, point) < 180)) return true;
      }
    }
    return false;
  };
  const hiddenIds = new Set(memory.hidden.filter((route) => now - route.at < 90 * DAY).flatMap((route) => route.placeIds));
  const openedIds = new Set(memory.opened.filter((route) => now - route.at < 14 * DAY).flatMap((route) => route.placeIds));
  const wished = new Map([...signals.trips, ...signals.planned, ...signals.saved].map((place) => [place.id, place]));
  const candidates: Candidate[] = [];
  const names = new Map<number, Candidate[]>();
  const nameCell = (row: number, column: number) => (row + 900) * 3_700 + column + 1_800;
  const scan = [...wished.values(), ...pool];
  for (let index = 0; index < scan.length; index++) {
    if (index % 16 === 15) yield;
    const place = scan[index];
    if (visitedIds.has(place.id) || hiddenIds.has(place.id)) continue;
    const point = getPlaceCoordinates(place);
    if (!point) continue;
    const isWished = wished.has(place.id);
    const km = distanceMeters(start, point) / 1000;
    // Kaydettiğin yer biraz daha uzaksa da olur.
    if (km > reach * (isWished || !taste.walking ? FAR_REACH : 1)) continue;
    const theme = routeThemeOf(place);
    if (!theme) continue;
    // Adaya araçla varılmaz, dağ kaydı zirveyi gösterir (çoğuna yol çıkmaz); kendin kaydettiysen kalır.
    if (!isWished && (place.typeLabel === 'Ada' || place.typeLabel === 'Dağ')) continue;
    // Bugünkü şehrin merkezine oturan antik kent kaydı şehrin kendisidir, durak değil.
    if ((!isWished && (isPaperCity(place) || isPlainName(place))) || (place.typeLabel === 'Antik kent' && isModernCity(place.id, point))) continue;
    const item: Located = { place, point, nameKey: planStopNameKey(place.name) };
    if (been.some((other) => samePlace(other, item))) continue;
    if (!isWished && passedBy(point)) continue;
    const row = Math.round(point.latitude * 10);
    const column = Math.round(point.longitude * 10);
    let twin = false;
    for (let dy = -1; dy <= 1 && !twin; dy++) {
      for (let dx = -1; dx <= 1 && !twin; dx++) {
        twin = names.get(nameCell(row + dy, column + dx))?.some((other) => samePlace(other, item)) ?? false;
      }
    }
    if (twin) continue;

    const fame = fameOf(place);
    let score = fame * taste.weights[theme];
    // Ünlü yer mi, saklı köşe mi: geçmişine göre.
    score *= place.lesserKnown ? 1 + 0.6 * taste.hidden : 1 - 0.35 * Math.max(0, taste.hidden);
    if (isWished) score = score * 1.5 + 3;
    if (!signals.provinces.has(place.region)) score *= 1.1;
    if (openedIds.has(place.id)) score *= 0.75;
    if (winter && (theme === 'coast' || place.typeLabel === 'Yayla')) score *= 0.5;
    if (/yaklaşık/.test(place.verificationLabel)) score *= 0.6;
    // Her gün hafif değişir; aynı gün içinde sabit.
    score *= 0.88 + 0.24 * (hash(place.id + ':' + day) % 1000) / 1000;
    const candidate: Candidate = { ...item, theme, score, fame, km, wished: isWished, far: !isWished && km > reach };
    candidates.push(candidate);
    const bucket = names.get(nameCell(row, column));
    if (bucket) bucket.push(candidate); else names.set(nameCell(row, column), [candidate]);
  }

  /* 2) Bir çekirdeğin çevresinde rota toplama */
  const used = new Set<string>();
  const maxStops = taste.walking ? 5 : 4;
  const budget = taste.walking ? 240 : 480;
  const roadKm = (crow: number) => taste.walking ? crow * WALK_DETOUR : driveKm(crow);
  const legKm = (a: GeoPoint, b: GeoPoint) => roadKm(distanceMeters(a, b) / 1000);

  function ordered(list: readonly Candidate[]) {
    if (list.length < 2) return [...list];
    const points = [start, ...list.map((item) => item.point)];
    const n = points.length;
    const cost = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cost[i * n + j] = i === j ? 0 : legKm(points[i], points[j]);
    // 2-opt yakından uzağa dizilmiş sırayla başlar.
    const seed = list.map((item, index) => ({ index: index + 1, km: item.km })).sort((a, b) => a.km - b.km).map(({ index }) => index);
    return twoOptOpen(cost, n, seed, 0.01, 50).map((index) => list[index - 1]);
  }
  function measure(list: readonly Candidate[]) {
    let km = 0;
    let road = 0;
    let previous = start;
    for (const item of list) {
      const leg = legKm(previous, item.point);
      km += leg;
      road += taste.walking ? leg / 4.3 * 60 : driveMinutes(leg);
      previous = item.point;
    }
    const minutes = road + list.reduce((sum, item) => sum + visitMinutes(item.place), 0);
    return { km, minutes };
  }

  /** `seedAllowed` çekirdekleri sınırlar; `member` varsa en az iki durak ona uyar, en çok biri dışarıdandır. */
  function* grow(seedAllowed: (item: Candidate) => boolean, member?: (item: Candidate) => boolean, mixed = !member, far = false): Generator<void, Candidate[] | undefined> {
    const free = candidates.filter((item) => (far || !item.far) && !used.has(item.place.id));
    const seeds = free.filter(seedAllowed).sort((a, b) => b.score - a.score).slice(0, 8);
    const fits = (item: Candidate) => !member || member(item);
    let best: { list: Candidate[]; value: number } | undefined;
    for (const seed of seeds) {
      yield;
      // Uzaktaki çekirdek için daha geniş halka: oraya kadar gitmişken.
      const ring = taste.walking ? 1.5 : Math.max(8, Math.min(30, seed.km * 0.45));
      /** `extra`: rotadaki en yakın durağa yol (km). Durak eklendikçe yalnız yeni durağa göre güncellenir. */
      const around: Array<{ item: Candidate; extra: number }> = [];
      for (const item of free) {
        // Enlem farkı tek başına halkayı aşıyorsa uzaklık hesaplanmaz.
        if (item === seed || Math.abs(item.point.latitude - seed.point.latitude) * 111 > ring) continue;
        const crow = distanceMeters(item.point, seed.point) / 1000;
        if (crow <= ring) around.push({ item, extra: roadKm(crow) });
      }
      let list = [seed];
      let total = measure(list);
      while (list.length < maxStops) {
        yield;
        const outsider = list.some((other) => !fits(other));
        // Karışık rotada aynı türden en çok iki durak.
        const full = new Set(mixed ? list.filter((item, index) => list.some((other, at) => at < index && other.theme === item.theme)).map((item) => item.theme) : []);
        // Çok yakın duraklar ucuz, sapma pahalı. En iyi birkaç aday gerçek sırayla denenir.
        const ranked: Array<{ item: Candidate; gain: number }> = [];
        for (const { item, extra } of around) {
          const fit = fits(item);
          if ((!fit && outsider) || full.has(item.theme) || list.includes(item)) continue;
          const gain = item.score * (fit ? 1 : 0.45) / (1 + extra / (taste.walking ? 1 : 12));
          if (gain >= 1.6) ranked.push({ item, gain });
        }
        ranked.sort((a, b) => b.gain - a.gain);
        let grown: Candidate | undefined;
        for (const { item } of ranked.slice(0, 6)) {
          const next = ordered([...list, item]);
          const size = measure(next);
          if (size.minutes > budget) continue;
          list = next;
          total = size;
          grown = item;
          break;
        }
        if (!grown) break;
        if (list.length < maxStops) for (const entry of around) entry.extra = Math.min(entry.extra, legKm(grown.point, entry.item.point));
      }
      if (list.length < 2 || (member && list.filter(fits).length < 2)) continue;
      const value = list.reduce((sum, item) => sum + item.score, 0) / (1 + total.km / (taste.walking ? 12 : 160));
      if (!best || value > best.value) best = { list, value };
    }
    return best?.list;
  }

  const routes: PersonalRoute[] = [];
  function add(kind: PersonalRoute['kind'], theme: RouteTheme | undefined, list: Candidate[] | undefined, reason: (list: Candidate[]) => RouteReason) {
    if (!list || routes.length >= limit) return false;
    for (const item of list) used.add(item.place.id);
    // Temalı rotada başlık da temadan: yabancı durak daha ünlü olsa bile öne geçmesin.
    const rank = (item: Candidate) => item.fame + (theme && item.theme === theme ? 20 : 0) + (item.wished ? 40 : 0);
    const highlights = [...list].sort((a, b) => rank(b) - rank(a)).map((item) => item.place);
    routes.push({
      id: 'sana-' + hash(list.map((item) => item.place.id).sort().join('|')).toString(36),
      kind,
      theme: theme ?? routeThemeOf(highlights[0]) ?? 'heritage',
      stops: list.map(({ place, point }) => ({ place, point })),
      highlights,
      cover: highlights.find((place) => place.photoUri || place.imageUrl) ?? highlights[0],
      reason: reason(list),
      ...measure(list),
      walking: taste.walking,
    });
    return true;
  }

  /* 3) Gerekçeler, güçlüden zayıfa */
  yield;
  // a) Kaydettiğin ama gitmediğin yerler
  add('wishlist', undefined, yield* grow((item) => item.wished), (list): RouteReason => {
    const waiting = list.filter((item) => item.wished).map((item) => item.place.name);
    return waiting.length > 1 ? { text: '{a} ve {b} hâlâ listende', vars: { a: waiting[0], b: waiting[1] } }
      : { text: '{a} hâlâ listende, çevresini de ekledik', vars: { a: waiting[0] } };
  });
  /** Önce tek temalı rota; çevrede yetmiyorsa o temadan bir yerin yanına sevdiği öbür temalardan duraklar. */
  function* themed(theme: RouteTheme): Generator<void, Candidate[] | undefined> {
    const own = yield* grow((item) => item.theme === theme, (item) => item.theme === theme || item.wished);
    if (own || taste.favorites.length < 2 || !taste.favorites.includes(theme)) return own;
    return yield* grow((item) => item.theme === theme, (item) => item.wished || taste.favorites.includes(item.theme));
  }
  /** `turn`: aynı temadan ikinci rotada gerekçe de sıradaki ziyaretlerden. */
  function* tasteRoute(theme: RouteTheme, turn = 0): Generator<void, boolean> { return add('taste', theme, yield* themed(theme), (): RouteReason => {
    const been = taste.visitedBy[theme];
    const [first, second] = been.length > turn * 2 ? been.slice(turn * 2) : been;
    const tema = themeLabels[theme];
    if (first && second) return { text: '{a} ve {b} ziyaretlerine göre: {tema}', vars: { a: first.name, b: second.name, tema } };
    if (first) return { text: '{a} ziyaretine göre: {tema}', vars: { a: first.name, tema } };
    const saved = taste.savedBy[theme][0];
    if (saved) return { text: '{a} kaydına göre: {tema}', vars: { a: saved.name, tema } };
    if (taste.interestThemes.has(theme)) return { text: 'İlgi alanlarına göre: {tema}', vars: { tema } };
    return { text: 'Açtığın rotalara göre: {tema}', vars: { tema } };
  }); }
  const [favorite, ...others] = taste.favorites;
  // b) En sevdiğin tema
  yield;
  if (favorite) yield* tasteRoute(favorite);
  yield;
  // c) Hiç gitmediğin il (nereleri gezdiğini biliyorsak)
  if (!taste.walking && taste.visitCount >= 3) {
    const scores = new Map<string, number[]>();
    for (const item of candidates) {
      const province = item.place.region;
      if (used.has(item.place.id) || signals.provinces.has(province) || province === startProvince) continue;
      const list = scores.get(province);
      if (list) list.push(item.score); else scores.set(province, [item.score]);
    }
    const ranked = [...scores].map(([name, list]) => ({ name, value: list.sort((a, b) => b - a).slice(0, 4).reduce((sum, score) => sum + score, 0) }))
      .sort((a, b) => b.value - a.value).slice(0, 3);
    for (const { name } of ranked) {
      yield;
      const inside = (item: Candidate) => item.place.region === name;
      const list = yield* grow(inside, inside, true, true);
      // O kadar yola değecek en az bir bilinen yer olsun.
      if (!list?.some((item) => inside(item) && item.fame >= 5)) continue;
      if (add('newProvince', undefined, list, () => ({ text: '{il}: haritanda ilk kez', vars: { il: name } }))) break;
    }
  }
  // d) Sıradaki temalar
  for (const theme of others.slice(0, 3)) {
    yield;
    if (routes.length < limit - 1) yield* tasteRoute(theme);
  }
  yield;
  // e) Değişiklik: en az baktığın temalardan iyi bir rota (gizlediğin tema gelmez)
  if (favorite && taste.visitCount >= 3) {
    const rare = routeThemes.filter((theme) => !taste.favorites.includes(theme) && !memory.hidden.some((route) => route.themes.includes(theme)))
      .map((theme) => ({ theme, value: candidates.filter((item) => item.theme === theme && !item.far && !used.has(item.place.id)).map((item) => item.fame)
        .sort((a, b) => b - a).slice(0, 3).reduce((sum, fame) => sum + fame, 0) }))
      .sort((a, b) => b.value - a.value).slice(0, 3);
    for (const { theme } of rare) {
      yield;
      if (add('change', theme, yield* themed(theme), () => ({
        text: 'Hep {tema} olmasın, bu kez {yeni}', vars: { tema: themeLabels[favorite], yeni: themeLabels[theme] },
      }))) break;
    }
  }
  // f) Sevdiğin temadan bir rota daha
  yield;
  if (favorite && routes.length < 4) yield* tasteRoute(favorite, 1);
  // g) Geçmiş azsa çevrenin en bilinenleri (bunu kişisel diye sunmayız)
  while (routes.length < 3) {
    yield;
    if (!add('starter', undefined, yield* grow(() => true), () => ({
      text: taste.cold ? 'Çevrenin en bilinenleri' : 'Çevrende henüz görmediklerin',
    }))) break;
  }
  return routes;
}
