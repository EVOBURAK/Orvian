import { getPlaceCoordinates, type Place } from '../data/places';
import { popularityOf } from '../data/popularity';
import { findProvince, provinces } from '../data/provinces';
import { normalizeSearch } from '../data/searchCatalog';
import { catalogPlace, catalogRow, catalogTop, offlinePlacesForMap } from '../data/turkeyPlaces';
import { planDay, planStopNameKey, refinePlanWithRoads, type DayPlan, type PlanMode, type PlanInterest } from './dayPlanner';
import { inProvince, provinceFor } from './placeScope';
import { locationStatus } from './coordinateRefine';
import { getLastLocation, NEAR_ME } from './currentLocation';
import { searchAddresses } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { catalogLodging, dedupeLodging, getLodging } from './mapLayers';
import { findMentions, nameKey, nearestTown, prepareNames, provinceSpot, sameSpot, unknownNames, type Mention, type Spot } from './placeNames';
import { stopsOnRoute, type RouteStop } from './routeStops';
import { calculateRoutes, formatDuration, recommendedRouteIndex } from './routing';
import { asks, isForeign, questionText, spotFacts, SUMMARY_MAX, todayLine } from './travelFacts';
import { currentLanguage, t } from '../i18n';
import { api } from './social/api';
import type { AssistantTurn } from './assistant';

/*
 * SEYAHAT ASİSTANI
 * Yer artık Keşfet'te seçili ilden değil sorudan gelir (25 Aralık 2026): services/placeNames.ts il, ilçe, köy, koy, antik kent
 * adlarını ekleriyle ve yazım hatalarıyla tanır. Soruda yer yoksa sohbetteki son yer; o da yoksa Türkiye geneli konuşulur.
 * Seçili bölge yalnız yer söylenmeden plan ya da otel istenince kullanılır ve bu ekranda yazar.
 */

export type TravelRequest = {
  kind: 'plan' | 'route' | 'stay'; city: Spot; from: Spot;
  mode: PlanMode; days: number; count: number; hours?: number; interest: PlanInterest;
  /** Bu sohbette bir yer söylendi ya da seçildi; değilse `city` yalnız varsayılan bölgedir. */
  named?: boolean;
  /** Birden çok şehirli gezi ya da bölge turu ("Ege'de 3 gün"): günler bu merkezlere bölünür. */
  tour?: Spot[];
};
type Hotel = { place: Place; meters: number };
export type TravelResult =
  | { kind: 'plan'; days: DayPlan[]; bases: Spot[] }
  /** `stops`: yolun gerçekten yanından geçtiği bilinen yerler (routeStops.ts). */
  | { kind: 'route'; km: number; minutes: number; roads: boolean; stops?: RouteStop[] }
  | { kind: 'stay'; hotels: Hotel[]; offline: boolean };

export type Reading = {
  req: TravelRequest;
  /** Soruda geçen yerler (en çok 3): cevap bunların bilgisine dayanır. */
  topics: Spot[];
  /** Aynı adlı başka yerler: "Edremit" → Van. Ekranda seçenek olur. */
  others: Spot[];
  /** Plan, rota ya da otel hesaplanacak mı; hayırsa yalnız sohbet. */
  calculate: boolean;
  /** Rota istendi ama varış söylenmedi. */
  unclear?: boolean;
};

/** Bulunduğun yer; yalnız Türkiye'de ve konum biliniyorsa. */
export function hereSpot(): Spot | undefined {
  const fix = getLastLocation();
  const city = fix && provinceFor(fix);
  return fix && city ? { key: 'konum', name: t(NEAR_ME), point: { latitude: fix.latitude, longitude: fix.longitude }, plate: city.plate, province: city.name, kind: 'adres' } : undefined;
}

const NUMBER: Record<string, number> = { alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, iki: 2, uc: 3, dort: 4, bes: 5, two: 2, three: 3, four: 4, five: 5, zwei: 2, drei: 3, vier: 4, funf: 5, deux: 2, trois: 3, quatre: 4, cinq: 5,
  dos: 2, tres: 3, cuatro: 4, cinco: 5, due: 2, tre: 3, quattro: 4, cinque: 5 };
const amount = (text: string, unit: string) => {
  const digits = text.match(new RegExp('\\b(\\d+)\\s*(?:' + unit + ')'))?.[1];
  const word = text.match(new RegExp('\\b(' + Object.keys(NUMBER).join('|') + ')\\s+(?:' + unit + ')'))?.[1];
  return digits ? Number(digits) : word ? NUMBER[word] : undefined;
};
/** "Çocuklu", "yormadan" az durak; "dolu dolu" çok durak demektir. */
const pace = (text: string) => /cocuk|bebek|yasli|annem|babam|yormad|yorulmad|yavas|rahat|sakin|dinlen|kids|children|toddler|relaxed|slow|kinder|enfant|ninos|bambini|детьми|spokoj/.test(text) ? 3
  : /dolu dolu|yogun|olabildigince cok|cok yer|packed|as much as/.test(text) ? 6 : undefined;
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

const STAY = /\b(?:otel|hotel|pansiyon|hostel|konakla|nerede kal|nerde kal|kalacak yer|kalinacak yer|bungalov|accommodation|where to stay|unterkunft|hebergement|alloggio|alojamiento)|отел|гостиниц|ホテル|宿泊|酒店|住宿|호텔|숙소|فندق|فنادق|إقامة|أين أقيم|أين أنام/;
const PLAN = /gezi plan|gezi program|rota olustur|rota ciz|rota oner|program(?:i)? (?:hazirla|yap|cikar|oner)|plan(?:i)? (?:yap|hazirla|olustur|cikar)|gezilecek|gorulecek|yapilacak|nereleri gez|nereler gezilir|itinerary|trip plan|things to (?:do|see)|sehenswurdig|reiseplan|itineraire|itinerario|маршрут|достопримеч|旅程|観光|行程|景点|일정|볼거리|برنامج|خطة|جدول رحلة|خطط ل|مسار رحلة|معالم|أماكن سياحية|أماكن للزيارة|ماذا أزور/;
/** "Gezilecek antik kent var mı?": plan istenmiyor, soru soruluyor. Gün, durak ya da "plan/rota" da geçiyorsa plandır. */
const IS_THERE = /\bvar mi(?:dir)?\b|\bis there\b|\bare there\b|\bgibt es\b|\by a t il\b|\best ce qu il y a\b|\bhay\b|\bc e\b|\bci sono\b|есть ли|ありますか|有没有|있나요|있어요|هل يوجد|هل توجد|هل هناك/;
const PLAN_WORD = /plan|program|\brota|itinerary|itineraire|itinerario|маршрут|旅程|行程|일정|برنامج|خطة|مسار/;
const ROUTE = /guzergah|kac km|kac kilometre|mesafe|yol tarifi|nasil gid|nasil gec|nasil ulas|nasil var|ne kadar uzak|yol nasil|yolu nasil|directions|how far|how (?:do i|can i|to) (?:get|go)|wie (?:komme|weit)|comment aller|quelle distance|como (?:llegar|llego|ir)|come (?:arriv|si arriva)|как (?:добраться|доехать)|сколько км|行き方|どうやって行|怎么去|怎么走|어떻게 가|가는 법|كيف (?:أصل|أذهب|نصل|نذهب)|كم (?:كيلومتر|كم|تبعد|يبعد)|المسافة|الطريق إلى/;
/** "İzmir'den Kaş'a giderken nerede durayım": iki yer adıyla birlikte yol sorusudur, durak önerisi kartta gelir. */
const ROADSIDE = /giderken|yol ustu|yol uzerinde|g.d.rk.n|on the way|along the way|road trip|auf dem weg|unterwegs|sur la route|en chemin|de camino|en el camino|lungo la strada|по дороге|по пути|途中|路上|沿途|가는 길|في الطريق/;
const DURATION = /kac saat|kac dakika|ne kadar sur|how long/;
const LINGER = /gezil|gezme|ayir|kalmal|zaman/;
const NEARBY = /\b(?:yakinim|yakinlarda|buralarda|buraya yakin|cevremde|civarimda|bulundugum yer|near me|around me|nearby|close to me|in der nahe|in meiner nahe|pres de moi|autour de moi|cerca de mi|vicino a me)|рядом со мной|поблизости|近くの|この辺|我附近|附近的|내 주변|근처|بالقرب مني|قريب مني|حولي/;

/**
 * Soruyu okur: yer(ler), tür, gün, durak, ilgi ve ulaşım. `mentions` verilmezse yalnız gömülü dizinden bulunur (testler böyle çağırır);
 * uygulamada `readQuestion` internetten bulunan adları da ekler.
 */
export function readTrip(previous: TravelRequest, query: string, options: { here?: Spot; mentions?: Mention[]; result?: TravelResult['kind'] } = {}): Reading {
  const text = questionText(query.replace(/['’ʼ`´]/g, ' '));
  const words = text.split(' ').filter(Boolean);
  const mentions = options.mentions ?? findMentions(query, { plate: previous.named ? previous.city.plate : undefined, point: options.here?.point, foreign: isForeign(query) });
  const { here } = options;

  // "Bodrum'dan daha sakin bir yer": -den burada başlangıç değil karşılaştırmadır.
  const compared = (item: Mention) => /^\s*(?:daha|baska|sonra|less|more)\b/i.test(normalizeSearch(query.slice(item.end)).slice(0, 12));
  const start = mentions.find((item) => item.role === 'from' && !compared(item))
    // Eki ya da yönü anlaşılmayan dilde ilk söylenen yer başlangıçtır.
    ?? (mentions.length === 2 && ROADSIDE.test(text) ? mentions.find((item) => item.role !== 'to') : undefined);
  const ends = mentions.filter((item) => item !== start);
  const target = ends.find((item) => item.role === 'to') ?? ends.at(-1);

  // "2. gün ne yiyelim?" mevcut planla ilgilidir, geziyi iki güne indirmez.
  const dayQuestion = options.result === 'plan' && !mentions.length && !PLAN.test(text)
    && /(?:\b\d+\.\s*g[uü]n|\b(?:ilk|ikinci|üçüncü|son)\s+gün|\bday\s+\d+|\bon the (?:first|second|last) day)/iu.test(query);
  if (dayQuestion) return { req: previous, topics: [], others: [], calculate: false };
  const saidDays = amount(text, 'gun|gece|day|night|tag|jour|dia|giorn|дн|день|дня|日|天|일|أيام|يوم|ليال|ليلة') ?? (/يومين|يومان|ليلتين/.test(text) ? 2 : undefined);
  const planAsked = PLAN.test(text) && !(IS_THERE.test(text) && !PLAN_WORD.test(text));
  const weekend = /hafta sonu|weekend|wochenende|week end|fin de semana|fine settimana|نهاية الأسبوع/.test(text) && planAsked;
  const saidCount = amount(text, 'durak|mekan|yer\\b|stop|place|nokta|etape|tapp|parada|dayanacaq');
  const weather = asks(query).weather && !planAsked;
  const versus = /\bm[iu]\b|\b(?:yoksa|veya|ya da|or|vs|oder|ou)\b/.test(text); // "Kaş mı Kalkan mı" karşılaştırmadır
  const bare = mentions.length === 2 && words.length <= 4 && !saidDays && !versus; // "Manisa İzmir"
  const travelTime = DURATION.test(text) && !LINGER.test(text) && (mentions.length > 1 || mentions.some((item) => item.role === 'to' || item.role === 'from'));

  const wantsStay = STAY.test(text) && !planAsked && !saidCount;
  const wantsRoute = !saidDays && !wantsStay && (ROUTE.test(text) || (mentions.length > 1 && !planAsked && ROADSIDE.test(text)) || travelTime || bare || Boolean(start && target && (target.role === 'to' || words.length <= 6)));
  // Yol süresi, açılış saati ve geziye ayrılan zaman ayrı niyetler.
  const timeBox = /\b(?:yarim gun|half a day|half day)\b/.test(text) ? 4
    : /\b(?:tum gun|tam gun|full day|all day)\b/.test(text) ? 8
    : /\b(?:bir saat|one hour|an hour)\b/.test(text) ? 1
    : amount(text, 'saat|hour|stunde|heure|hora|ore|stunden|час|時間|小时|시간|ساعات');
  const budget = timeBox && !wantsRoute && !wantsStay && !weather && !/acik|kapan|open for|saat sonra|kac saat|yolculuk|suruyor|how long/.test(text)
    && (planAsked || /saatim|saatimiz|saatlik|vaktim|vaktimiz|ayirabil|gezmek|only have|hours? (?:to|in|free)|hours? available/.test(text)
      || (options.result === 'plan' && (words.length <= 5 || /olsun|sigdir|shorten/.test(text)))) ? between(timeBox, 1, 12) : undefined;
  const revisePlan = options.result === 'plan' && !mentions.length && !weather && !wantsStay && !wantsRoute;
  const changeCount = revisePlan && /daha az durak|daha az yer|fewer stops|less stops/.test(text) ? previous.count - 1
    : revisePlan && /daha fazla durak|daha cok yer|bir durak daha|more stops|another stop/.test(text) ? previous.count + 1 : undefined;
  const wantsPlan = !wantsStay && !wantsRoute && !weather && (planAsked || Boolean(saidDays) || Boolean(saidCount) || budget !== undefined || changeCount !== undefined);

  const interest: PlanInterest = /karisik|mixed|her seyden/.test(text) ? 'Karışık' : /muze|museum|musee|museo/.test(text) ? 'Müze' : /tarih|histor|antik|ancient|geschicht/.test(text) ? 'Tarih'
    : /doga|nature|natur\b/.test(text) ? 'Doğa' : /manzara|viewpoint|aussicht/.test(text) ? 'Manzara' : previous.interest;
  const saidMode: PlanMode | undefined = /yaya|yuru|walk|zu fuss|a pied|a pie|a piedi/.test(text) ? 'Yaya' : /arac|araba|otomobil|drive|driving|car\b/.test(text) ? 'Araç' : undefined;

  const nearMe = !mentions.length && NEARBY.test(text) && here ? nearestTown(here.point) ?? here : undefined;
  let named = previous.named || mentions.length > 0 || Boolean(nearMe);
  let city = nearMe ?? target?.spot ?? (wantsRoute || !start ? previous.city : start.spot);
  let from = previous.from;
  let unclear = false;
  if (wantsRoute) {
    // Başlangıç söylenmediyse: "oradan" sohbetteki yer, yoksa bulunduğun yer, o da bilinmiyorsa seçili bölge.
    from = start?.spot ?? (bare ? mentions[0].spot : undefined) ?? (/\b(?:oradan|ordan|from there)\b/.test(text) && previous.named ? previous.city : here ?? previous.from);
    if (!target) {
      // "İzmir'den kaç km?": varış sohbetteki yerdir; sohbette yer yoksa sorulur.
      city = previous.city;
      unclear = !previous.named || sameSpot(from, city);
      if (unclear && start) named = previous.named ?? false;
    }
  }
  const tour = revisePlan && previous.tour && saidDays !== 1 ? previous.tour : wantsPlan && ends.length > 1 && (saidDays ?? 0) !== 1 ? ends.slice(0, 5).map((item) => item.spot).filter((spot) => spot.kind !== 'bölge') : undefined;
  const topics = mentions.slice(0, 3).map((item) => item.spot);

  // "Peki Kaş'ta?": yeni yer, aynı istek.
  const again = !wantsStay && !wantsRoute && !wantsPlan && !weather && options.result && mentions.length === 1 && words.length <= 3;
  const kind = wantsStay ? 'stay' : wantsRoute ? 'route' : wantsPlan ? 'plan' : again ? options.result! : previous.kind;
  const req: TravelRequest = {
    ...previous, kind, city, from, interest, named, tour: tour && tour.length > 1 ? tour : undefined,
    days: between(saidDays ?? (weekend ? 2 : previous.days), 1, 5),
    count: between(saidCount ?? changeCount ?? (wantsPlan || revisePlan ? pace(text) : undefined) ?? previous.count, 1, 8),
    hours: budget ?? (mentions.length && !sameSpot(city, previous.city) ? undefined : previous.hours),
    mode: saidMode ?? previous.mode,
  };
  // Uzun yolda yaya kalması istenmez: "yürüyerek müze gezisi"nden sonra "İzmir'e kaç km" araçla sorulmuştur.
  if (wantsRoute && !saidMode && distanceMeters(from.point, city.point) > 25_000) req.mode = 'Araç';
  // "Peki yürüyerek?" iki ucu da korur, yeni konumdan rota çizmez.
  const changeMode = options.result === 'route' && !mentions.length && saidMode && !weather && !wantsStay && !wantsPlan
    && words.length <= 6 && !/neden|nerede|yemek|ucret|park|where|why/.test(text);
  if (changeMode) { req.kind = 'route'; req.from = previous.from; req.city = previous.city; unclear = false; }
  const adjusted = options.result === 'plan' && !mentions.length && !weather
    && (req.interest !== previous.interest || req.mode !== previous.mode || req.count !== previous.count || req.days !== previous.days);
  if (adjusted && !wantsRoute && !wantsStay) req.kind = 'plan';
  // Bölgenin (Ege, Karadeniz) tek noktası yoktur: otel ve yol tarifi hesaplanmaz, sohbette anlatılır.
  const wide = (req.kind === 'route' && (req.city.kind === 'bölge' || req.from.kind === 'bölge')) || (req.kind === 'stay' && req.city.kind === 'bölge');
  return {
    req, topics: nearMe ? [nearMe] : topics, unclear: unclear || undefined,
    others: mentions.length === 1 && !nearMe ? mentions[0].others : [],
    calculate: !wide && (wantsPlan || wantsStay || wantsRoute || Boolean(again) || Boolean(changeMode) || adjusted),
  };
}

/** Dizinde olmayan ad (mahalle, işletme) adres aramasından bulunur: "Bostanlı'da ne yapılır". En çok iki ad, birer istek. */
async function searchUnknown(query: string, known: Mention[], context: { point?: { latitude: number; longitude: number } }, signal: AbortSignal): Promise<Mention[]> {
  const found: Mention[] = [];
  const around = known.find((item) => item.spot.kind !== 'bölge')?.spot;
  for (const item of unknownNames(query, known, isForeign(query)).slice(0, 2)) {
    const search = new AbortController();
    const stop = () => search.abort();
    signal.addEventListener('abort', stop);
    const timer = setTimeout(stop, 2_500);
    try {
      const near = around?.point ?? context.point;
      const key = nameKey(item.text);
      const hits = await searchAddresses(item.text + (around ? ' ' + around.name : ''), near, search.signal);
      const settlement = (icon?: string) => icon === 'map-outline' || icon === 'business-outline';
      const hit = hits.find((result) => nameKey(result.name) === key && (item.sure || settlement(result.icon)))
        ?? (item.sure ? hits.find((result) => key.length >= 5 && nameKey(result.name).startsWith(key)) : undefined);
      const city = hit && provinceFor(hit.point);
      if (hit && city) {
        const town = nearestTown(hit.point);
        found.push({ start: item.start, end: item.end, role: item.role, score: 60, others: [], spot: { key: 'adres-' + hit.id, name: hit.name, point: hit.point, plate: city.plate,
          province: city.name, district: town?.kind === 'ilçe' ? town.name : undefined, kind: 'adres', type: hit.subtitle.split(' · ')[0] } });
      }
    } catch { /* arama gelmezse soru bilinen adlarla cevaplanır */ } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
    if (signal.aborted) break;
  }
  return found;
}

/** Uygulamanın kullandığı okuma: ad dizini hazırlanır, tanınmayan adlar adres aramasından tamamlanır. */
export async function readQuestion(previous: TravelRequest, query: string, result: TravelResult['kind'] | undefined, signal: AbortSignal): Promise<Reading> {
  const here = hereSpot();
  await prepareNames(signal).catch(() => false);
  let mentions = findMentions(query, { plate: previous.named ? previous.city.plate : undefined, point: here?.point, foreign: isForeign(query) });
  const extra = await searchUnknown(query, mentions, { point: previous.named ? previous.city.point : here?.point }, signal);
  if (extra.length) {
    // "İzmir Bostanlı'da": bulunan mahalle, içinde olduğu ilin yerine geçer.
    mentions = [...mentions.filter((item) => !extra.some((other) => item.start < other.end && other.start < item.end)).filter((item) => item.role === 'from' || !extra.some((other) => other.spot.plate === item.spot.plate && (item.spot.kind === 'il' || item.spot.kind === 'ilçe'))), ...extra]
      .sort((a, b) => a.start - b.start);
  }
  return readTrip(previous, query, { here, mentions, result });
}

/* ───────────── Hesap ───────────── */
/** Yerin haritadaki durağı: veri setinde varsa kendi kaydı, yoksa merkez noktası. */
export function spotStop(spot: Spot) {
  const known = spot.row === undefined ? undefined : catalogPlace(spot.row);
  if (known) return { point: spot.point, place: known };
  const { point, name, province } = spot;
  const place: Place = {
    id: spot.kind === 'il' ? 'city-center-' + spot.plate : 'spot-' + spot.key, name, region: province || name, district: spot.district ?? name, regionKeys: [province || name], country: 'Türkiye',
    coordinateLabel: point.latitude + ', ' + point.longitude, category: 'Manzara', kind: 'Bilinen tarihî yer',
    description: '', verificationLabel: '', duration: '', icon: 'location-outline', color: '#6341B5',
    mapX: 0, mapY: 0, worldX: 0, worldY: 0,
  };
  return { point, place };
}

/** Bölge turu: bilinen yerlerin toplandığı, birbirinden en az 45 km uzak merkezler; sıra yakınlığa göre. */
export function regionBases(region: Spot, days: number): Spot[] {
  const rows = catalogTop({ plates: region.plates, minLinks: 6 }, 90).flatMap((index) => catalogRow(index) ?? []);
  const rated = rows.map((row) => ({ point: row.point, value: rows.filter((other) => distanceMeters(row.point, other.point) < 22_000)
    .map((other) => Math.log2(1 + other.links)).sort((a, b) => b - a).slice(0, 6).reduce((sum, value) => sum + value, 0) })).sort((a, b) => b.value - a.value);
  const bases: Spot[] = [];
  for (const { point } of rated) {
    if (bases.length >= days) break;
    if (bases.some((base) => distanceMeters(base.point, point) < 45_000)) continue;
    const town = nearestTown(point);
    if (town && !bases.some((base) => base.key === town.key)) bases.push(town);
  }
  for (let i = 1; i < bases.length - 1; i += 1) {
    const next = bases.slice(i).sort((a, b) => distanceMeters(bases[i - 1].point, a.point) - distanceMeters(bases[i - 1].point, b.point));
    bases.splice(i, next.length, ...next);
  }
  return bases;
}

/** Günlerin merkezleri: 5 gün, 3 şehir → 2 + 2 + 1. */
export function dayBases(r: Pick<TravelRequest, 'city' | 'tour' | 'days'>): Spot[] {
  const cities = r.tour?.length ? r.tour : [r.city];
  const days = Math.min(5, Math.max(r.days, cities.length));
  return Array.from({ length: days }, (_, day) => cities[Math.floor(day * cities.length / days)]);
}

/** İl planında yalnız o ilin yerleri; ilçe, köy ya da koyda ise çevresi (il sınırına bakılmaz: Şirince'den Efes'e, Assos'tan Truva'ya). */
function poolFor(base: Spot, mode: PlanMode, places: Place[]) {
  if (base.kind === 'il') return inProvince(places, base.plate);
  const reach = mode === 'Yaya' ? 3_000 : 38_000;
  return places.filter((place) => { const point = getPlaceCoordinates(place); return point && distanceMeters(base.point, point) <= reach; });
}

export function planDays(r: TravelRequest, places: Place[] | ((base: Spot) => Place[]), visited: Set<string>) {
  const days: DayPlan[] = [];
  const bases: Spot[] = [];
  const seen = new Set<string>();
  const pools = new Map<string, Place[]>();
  const spent = new Set<string>();
  for (const base of dayBases(r)) {
    if (spent.has(base.key)) continue;
    const pool = pools.get(base.key) ?? poolFor(base, r.mode, typeof places === 'function' ? places(base) : places);
    pools.set(base.key, pool);
    const plan = planDay(base.point, pool.filter((place) => !seen.has(planStopNameKey(place.name))), {
      mode: r.mode, interest: r.interest, maxStops: r.count, hours: r.hours ?? 8, strictInterest: true,
      minimumStartMeters: 15, visited, approximate: (place) => locationStatus(place) === 'approximate',
      excludedPoints: days.flatMap((day) => day.stops.map((stop) => stop.point)),
    });
    if (!plan.stops.length) { spent.add(base.key); continue; }
    days.push(plan);
    bases.push(base);
    plan.stops.forEach((stop) => seen.add(planStopNameKey(stop.place.name)));
  }
  return { days, bases };
}

export function closestHotels(city: Spot, places: Place[]): Hotel[] {
  return dedupeLodging(city.kind === 'il' ? inProvince(places, city.plate) : places).flatMap((place) => {
    const point = getPlaceCoordinates(place);
    if (!point || place.category !== 'Konaklama') return [];
    const meters = Math.round(distanceMeters(city.point, point));
    return meters <= 10_000 ? [{ place, meters }] : [];
  }).sort((a, b) => a.meters - b.meters).slice(0, 6);
}

export async function calculateTrip(r: TravelRequest, visited: Set<string>, signal: AbortSignal,
  preview: (value: TravelResult) => void): Promise<TravelResult> {
  const { city, mode } = r;
  if (r.kind === 'route') {
    if (sameSpot(r.from, city)) throw Error('same');
    // Haritadaki rotayla aynı hesap: süre tablosu, merkezine araç girmeyen köylerde (Şirince) boş dönüyor, diğerlerinde haritadan farklı süre veriyordu.
    const routes = await calculateRoutes([r.from.point, city.point], mode, false, signal, { alternatives: false })
      .catch((error) => { throw signal.aborted ? error : Error('unreachable'); });
    const route = routes[recommendedRouteIndex(routes, mode)] ?? routes[0];
    if (!route) throw Error('unreachable');
    const found: TravelResult = { kind: 'route', km: route.distanceMeters / 1000, minutes: Math.ceil(route.durationSeconds / 60), roads: true };
    preview(found);
    const stops = mode === 'Araç' ? stopsOnRoute(route.coordinates, route.distanceMeters, visited) : [];
    return stops.length ? { ...found, stops } : found;
  }
  if (r.kind === 'stay') {
    const area = { ...city.point, latitudeDelta: .18, longitudeDelta: .24 };
    const local = closestHotels(city, catalogLodging(area));
    if (local.length) preview({ kind: 'stay', hotels: local, offline: true });
    try {
      const search = new AbortController();
      const abort = () => search.abort();
      signal.addEventListener('abort', abort);
      const timeout = setTimeout(abort, 9500);
      const hotels = await getLodging(area, city.province || city.name, search.signal).finally(() => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
      });
      const nearby = closestHotels(city, hotels);
      return nearby.length ? { kind: 'stay', hotels: nearby, offline: false } : { kind: 'stay', hotels: local, offline: true };
    } catch (error) {
      if (signal.aborted) throw error;
      return { kind: 'stay', hotels: local, offline: true };
    }
  }
  const request = city.kind === 'bölge' && !r.tour ? { ...r, tour: regionBases(city, r.days) } : r;
  const pools = new Map<string, Place[]>();
  for (const base of new Set(dayBases(request))) {
    pools.set(base.key, await offlinePlacesForMap({ ...base.point, latitudeDelta: .84, longitudeDelta: 1.1 }, base.province, signal, 3000));
    if (signal.aborted) throw Error('cancelled');
  }
  const { days, bases } = planDays(request, (base) => pools.get(base.key) ?? [], visited);
  preview({ kind: 'plan', days: [...days], bases });
  // Ağ işi sınırlı: iki gün birden, yol verisi gelmezse plan kuş uçuşu sürelerle kalır.
  for (let i = 0; i < days.length; i += 2) {
    if (signal.aborted) throw Error('cancelled');
    const refined = await Promise.all(days.slice(i, i + 2).map((day, j) =>
      refinePlanWithRoads(bases[i + j].point, day, { mode, hours: r.hours ?? 8, trim: r.hours != null }, signal).catch(() => day)));
    refined.forEach((day, j) => {
      if (day.roads && (r.hours != null || day.stops.length === days[i + j].stops.length)) days[i + j] = day;
    });
  }
  const keep = days.map((day) => day.stops.length > 0);
  return { kind: 'plan', days: days.filter((_, i) => keep[i]), bases: bases.filter((_, i) => keep[i]) };
}

/* ───────────── Cevap ───────────── */
export const isEmptyResult = (result?: TravelResult) => (result?.kind === 'plan' && !result.days.length) || (result?.kind === 'stay' && !result.hotels.length);

function resultText(r: TravelRequest, result: TravelResult) {
  // Kartlar cevabın hemen altında açık durur: metin durakları yinelemesin diye yalnız en bilinenleri gider.
  if (result.kind === 'plan') return 'The app shows the complete ' + result.days.length + '-day itinerary as cards right below your answer; you only see its best-known stops. Do not go through the days one by one. In 3 to 5 sentences: what makes the plan good, up to 3 highlights with one fact each, when to start, one practical or food tip.\n'
    + result.days.map((day, i) => result.bases[i].name + ' (' + Math.round(day.totalMin / 60) + ' h): ' + [...day.stops].sort((a, b) => popularityOf(b.place) - popularityOf(a.place)).slice(0, 2).map((stop) => stop.place.name).join(', ')).join('\n');
  if (result.kind === 'stay') return 'The app lists these places to stay right below your answer (straight-line distance from the centre). Do NOT list them again; say which area suits whom and what to check before booking: ' + result.hotels.map((hotel) => hotel.place.name + ' (' + hotel.meters + ' m)').join('; ');
  // Kullanıcının konumundan hesaplanan mesafe sunucuya yazılmaz; ekrandaki kartta zaten görünür.
  if (r.from.key === 'konum') return 'The app already shows the road distance and duration from the user’s location to ' + r.city.name + '. Do not state numbers; give practical tips for getting there.';
  return 'The app shows this route as a card right below your answer: ' + r.from.name + ' → ' + r.city.name + ', ' + Math.round(result.km) + ' km, about ' + formatDuration(result.minutes * 60) + (r.mode === 'Araç' ? ' by car' : ' on foot')
    + '. Mention the total once at most, no list of route details. Suggest breaks or worthwhile stops on the way and one arrival tip.';
}

/** Cevap üretilecek yerin sunucuya giden bilgisi. Hesapla aynı anda toplanmaya başlar. */
export async function gatherFacts(reading: Reading, question: string, signal: AbortSignal) {
  const { req, topics } = reading;
  const subjects = topics.length > 1 && !reading.calculate ? topics : topics.length || req.named || reading.calculate ? [req.city] : [];
  const share = Math.floor(SUMMARY_MAX / Math.max(1, subjects.length)) - (subjects.length > 1 ? 40 : 0);
  return Promise.all(subjects.map(async (spot) => ({ spot, ...await spotFacts(spot, question, signal, share) })));
}
type Facts = Awaited<ReturnType<typeof gatherFacts>>;

export async function tripAdvice(reading: Reading, result: TravelResult | undefined, facts: Facts, question: string, turns: AssistantTurn[], signal: AbortSignal) {
  const { req } = reading;
  const [first] = facts;
  const wants = asks(question);
  const lines = [
    result && !isEmptyResult(result) && resultText(req, result),
    first && !req.named && 'The user did not name a place; this uses the area selected in the app (' + first.spot.name + '). Say so briefly.',
    reading.others.length && 'Other places with the same name: ' + reading.others.map((spot) => spot.name + ' (' + spot.province + ')').join(', ') + '. The answer is about the one in ' + req.city.province + '.',
    !first && 'The user has not named a place yet. Answer for Turkey as a whole. When you suggest places, always give their province. Do not assume a city.',
    !first && (wants.now || wants.weather) && todayLine(),
    ...facts.map((item) => (facts.length > 1 ? item.spot.name + ' (' + item.spot.province + '): ' : '') + item.text),
  ].filter((line): line is string => Boolean(line));
  const summary = lines.join('\n').slice(0, SUMMARY_MAX);
  const name = facts.length ? facts.map((item) => item.spot.name).join(', ') : 'Türkiye';
  const spot = facts.length === 1 ? first.spot : undefined;
  // Sunucu ilk soruları yer kimliğiyle önbelleğe alır: farklı bilgi ya da plan farklı kimlik ister.
  const key = Array.from(req.mode + summary).reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261);
  // Üretilen metin rotaya ya da kayıtlı gezilere yazılmaz; yalnız sohbette gösterilir.
  const { answer } = await api<{ answer: string }>('/v1/ai/ask', { method: 'POST', signal, timeoutMs: 35_000, body: {
    lang: currentLanguage(), question: question.trim().slice(0, 400),
    history: turns.slice(-6).map(({ role, text }) => ({ role, text })),
    place: { id: ('trip-' + (result?.kind ?? 'chat') + '-' + (spot?.key ?? 'tr') + '-' + key).slice(0, 120), name: name.slice(0, 120),
      type: spot?.type ?? (facts.length > 1 ? 'Comparison' : 'General question'), region: spot?.province, district: spot?.district,
      description: first && facts.length === 1 ? first.about.slice(0, 400) : undefined,
      lat: spot && spot.kind !== 'bölge' ? spot.point.latitude : undefined, lon: spot && spot.kind !== 'bölge' ? spot.point.longitude : undefined, summary },
  } });
  if (!answer?.trim()) throw Error('empty');
  return answer;
}

/** "Akçaabat köftesi", "Susurluk ayranı": yer değil yemek adıdır. */
const DISH = /^\s*(?:usulu |kasar |taze )?(?:kofte|ayran|ekme|kebap|kebab|tost|pide|borek|bore|sucu|pastirma|peynir|kahve|baklava|tava|pilav|lokum|kuzu|bal\b|bali\b|cay|corba|manti|kurusu|kunefe|dondurma|sabun|hali|mutfa|yemek|sarma|zeytin|sarab|simit|gevrek|kumru|tatli|meatball|cuisine|bread|coffee)/;

/** Cevapta adı geçen yerler: haritada açılabilen düğmeler olur. Konuşulan yer ve iller hariç. */
export function placesInAnswer(text: string, reading: Reading, result?: TravelResult): Spot[] {
  // "Taş Konak" gibi otel adları yer sanılmasın.
  const answer = result?.kind === 'stay' ? result.hotels.reduce((value, { place }) => value.replaceAll(place.name, ' '.repeat(place.name.length)), text) : text;
  const { city, named } = reading.req;
  const about = [...reading.topics, ...(named ? [city] : [])];
  return findMentions(answer, { plate: named ? city.plate : undefined, foreign: isForeign(), answer: true })
    .filter((item) => item.score >= 74 && !DISH.test(normalizeSearch(answer.slice(item.end, item.end + 24))) && item.spot.kind !== 'bölge' && !(item.spot.kind === 'il' && named) && !about.some((spot) => sameSpot(spot, item.spot)))
    .map((item) => item.spot).filter((spot, index, all) => all.findIndex((other) => sameSpot(other, spot)) === index).slice(0, 6);
}

/** Başlangıç durumu: seçili bölge yalnız yer söylenmeden plan/otel istenirse kullanılır. */
export function startingRequest(region: string, point: { latitude: number; longitude: number }): TravelRequest {
  const city = provinceSpot(findProvince(region) ?? provinceFor(point) ?? provinces[33]);
  return { kind: 'plan', city, from: city, days: 1, count: 4, interest: 'Karışık', mode: 'Araç' };
}
