import { placeMatches, type PlaceTheme } from './placeScope';
import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { popularityOf, visitLinks } from '../data/popularity';
import { lowerTr } from '../data/turkishCase';
import type { GeoPoint } from './geocoding';
import { isModernCity, isPaperCity, isPlainName } from './coordinateRefine';
import { distanceMeters } from './mapGeometry';
import { bestStopOrder, travelMatrix } from '../routing';
import { twoOptOpen } from '../core';

/*
 * "Bugün ne gezeyim" planlayıcısı (ağ gerektirmez, birkaç milisaniye).
 *  1) Aday yerler: başlangıca makul uzaklıkta, konumu olan, tekrarı olmayan yerler.
 *  2) Puan: bilinirlik (UNESCO, tescilli/bilinen), ilgi alanı, çeşitlilik (aynı türden çok yer kötü plan),
 *     gidilmiş yerler ve konumu yaklaşık olanlar geriye itilir; çeşme/sebil gibi küçük duraklar plana dolgu olmasın.
 *  3) Açgözlü seçim: her adımda "puan / (yol + ziyaret süresi)" en iyi olan, süre bütçesine sığan yer.
 *  4) Sıra 2-opt ile kısaltılır (başlangıç sabit, dönüş yok), sonra saat saat zaman çizelgesi çıkarılır.
 * Yol süresi kuş uçuşu × kıvrım katsayısı / ortalama hızla TAHMİNDİR; gerçek süre rota hesaplanınca görünür.
 */

export type PlanMode = 'Araç' | 'Yaya';
export type PlanInterest = PlaceTheme;
export type PlannedStop = {
  place: Place; point: GeoPoint; travelMin: number; arriveMin: number; visitMin: number; legKm: number;
  /** Yere en yakın yolun uzaklığı (m), yalnız gerçek yol tablosuyla ve 400 m'den fazlaysa: "araçtan sonra yürüme var". */
  walkMeters?: number;
};
/** roads: süreler gerçek yol ağından (OSRM) mı, yoksa kuş uçuşu tahmini mi. */
export type DayPlan = { stops: PlannedStop[]; totalMin: number; totalKm: number; radiusKm: number; roads?: boolean };

const MODE = {
  Araç: { kmh: 42, detour: 1.4, overheadMin: 8 }, // park etme, yürüme payı
  Yaya: { kmh: 4.3, detour: 1.3, overheadMin: 0 },
} as const;

/** Yer türüne göre tahmini ziyaret süresi (dk). */
export function visitMinutes(place: Place) {
  const label = lowerTr(place.typeLabel ?? place.kind ?? '');
  // Galata Kulesi, Kız Kulesi "müze" diye geçer; içi yarım saatte gezilir.
  if (/ [Kk]ulesi$/.test(place.name)) return 20;
  if (/müze/.test(label)) return 75;
  if (/^(eğlence parkı|kayak merkezi)$/.test(label)) return 210;
  if (/^(kasaba|hayvanat bahçesi)$/.test(label)) return 120;
  if (/^(akvaryum|köy|orman)$/.test(label)) return 80;
  if (/^(tarihî çarşı|semt|cadde|sahil|park)$/.test(label)) return 50;
  if (/^(meydan|deniz feneri)$/.test(label)) return 20;
  if (/antik kent|ören yeri|açık hava müzesi|arkeolojik/.test(label)) return 90;
  if (/milli park|doğa koruma|tabiat parkı/.test(label)) return 120;
  if (/plaj|yayla|ada$|lagün/.test(label)) return 90;
  if (/antik tiyatro|mağara kilisesi|nekropol|kaya mezarı/.test(label)) return 40;
  if (/şelale|kanyon|vadi|mağara|göl|kaplıca/.test(label)) return 60;
  if (/seyir noktası/.test(label)) return 20;
  if (/saray|kale|hisar|tahkimat|sur|manastır/.test(label)) return 50;
  if (/han|kervansaray|bedesten|hamam|medrese|külliye|konak|yalı|tarihî semt/.test(label)) return 25;
  if (/cami|mescit|kilise|sinagog|tekke|türbe|tapınak/.test(label)) return 20;
  if (/çeşme|sebil|anıt|saat kulesi|kule|mezar|kapı|kümbet|ayazma|su terazisi|şadırvan|yel değirmeni|höyük|şehitlik/.test(label)) return 10;
  if (place.category === 'Manzara') return 30;
  return 30;
}

/** Kalabalığı bilet alınan bir yerden gelmeyenler: ünü, kalma süresini uzatmaz. */
const busyPlace = /^(Meydan|Semt|Köy|Kasaba|Cadde|Sahil|Park|Orman|Plaj|Tarihî çarşı|Akvaryum|Eğlence parkı|Hayvanat bahçesi|Kayak merkezi|Yayla|Göl|Milli park|Tabiat parkı)$/;

const minor = /çeşme|sebil|mezar|anıt$|kapısı|tarihî bina/;

/**
 * Bilinirlik puanı: yere ne kadar gidildiği (data/popularity; Ayasofya 98 → ~18, köy camisi 8 → ~3),
 * diğerlerinde tür/etiket. İlk sürüm kaba puanla (bilinen = 6) küçük camileri seçip Sultanahmet Camii, Topkapı,
 * Göreme Açık Hava Müzesi gibi asıl görülecek yerleri atlıyordu.
 */
function baseScore(place: Place, interest: PlanInterest) {
  const label = lowerTr(place.typeLabel ?? '');
  const visits = popularityOf(place);
  // Dik artar: üç sıradan durak bir Galata Kulesi etmesin (98 → 18, 80 → 13, 60 → 8, 40 → 4).
  let score = visits > 0 ? 1 + 17 * (visits / 98) ** 1.8
    : place.details?.wikidata ? 6
      : place.details?.heritageRef || (place.kind === 'Bilinen tarihî yer' && !place.lesserKnown) ? 5
        : place.kind === 'Gizli seyir noktası' ? 4.5
          : place.lesserKnown ? 2.5 : 3.5;
  if (place.details?.unesco) score += 2;
  if (place.imageUrl) score += 0.4;
  if (minor.test(label)) score *= 0.45;
  if (/^dağ$/.test(label) && interest !== 'Doğa') score *= 0.4;
  const history = place.category === 'Tarih' || place.category === 'Mimari miras';
  const nature = place.category === 'Doğa' || place.category === 'Manzara' || place.category === 'Yürüyüş';
  if (interest === 'Tarih') score *= history ? 1.6 : 0.35;
  if (interest === 'Doğa') score *= nature ? 1.8 : 0.35;
  if (place.category === 'Konaklama') return 0;
  return score;
}

/** Türkçe adlardaki ASCII dışı harfler ve atılan noktalama. Tabloda olmayan harf görülürse ad yavaş yoldan geçer. */
const planLetters = new Map<string, string>([
  ...'çğıöşüé'.split('').map((letter): [string, string] => [letter, letter]),
  ['Ç', 'ç'], ['Ğ', 'ğ'], ['İ', 'i'], ['Ö', 'ö'], ['Ş', 'ş'], ['Ü', 'ü'], ['É', 'é'],
  ['â', 'a'], ['Â', 'a'], ['î', 'i'], ['Î', 'i'], ['û', 'u'], ['Û', 'u'], ['ê', 'e'], ['Ê', 'e'], ['ô', 'o'], ['Ô', 'o'],
  ...'’‘“”–—…·•´'.split('').map((sign): [string, string] => [sign, '']),
]);
/**
 * Aynı yerin iki kaydını tanımaya yarayan ad anahtarı: küçük harf (Türkçe), düzeltme işaretsiz (â → a), yalnız harf ve rakam.
 * Harf harf yazılır: Android'de `normalize` ve `toLocaleLowerCase` her çağrıda Java'ya gidiyor, Keşfet açılırken 1.600
 * adayda yarım saniyeden uzun sürüyordu (25 Aralık 2026 ölçümü).
 */
export function planStopNameKey(name: string) {
  let key = '';
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) key += name[i];
    else if (code === 73) key += 'ı';
    else if (code >= 65 && code <= 90) key += String.fromCharCode(code + 32);
    else if (code > 127) {
      const letter = planLetters.get(name[i]);
      if (letter === undefined) return slowNameKey(name);
      key += letter;
    }
  }
  return key;
}
function slowNameKey(name: string) {
  return name.normalize('NFC').toLocaleLowerCase('tr-TR').normalize('NFD')
    .replace(/\u0302/g, '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
}

/** İstanbul Boğazı'nın orta çizgisi (enlem, boylam): kuş uçuşu 2 km görünen karşı yaka yürüyerek gidilmez, araçla köprü ister. */
const bosphorus = [[40.94, 28.985], [41.005, 28.999], [41.03, 29.012], [41.045, 29.035], [41.08, 29.058], [41.12, 29.068], [41.17, 29.06], [41.23, 29.13]] as const;
function shore({ latitude, longitude }: GeoPoint): 0 | 1 | 2 {
  if (latitude < 40.94 || latitude > 41.23 || longitude < 28.5 || longitude > 29.6) return 0;
  const at = Math.max(1, bosphorus.findIndex(([lat]) => lat >= latitude));
  const [south, west] = bosphorus[at - 1];
  const [north, east] = bosphorus[at];
  return longitude > west + (east - west) * (latitude - south) / (north - south) ? 2 : 1;
}

export function planDay(start: GeoPoint, pool: Place[], options: {
  hours: number; mode: PlanMode; interest: PlanInterest; visited?: Set<string>; approximate?: (place: Place) => boolean; maxStops?: number;
  excludedPoints?: readonly GeoPoint[]; strictInterest?: boolean; flexibleTime?: boolean; minimumStartMeters?: number;
  /** Boşluğu doldururken en iyi durağın puanına göre alt sınır (0–1): üç duraktan sonra adı duyulmamış yerler eklenmez. */
  fillAbove?: number;
}): DayPlan {
  const { hours, mode, interest } = options;
  const speed = MODE[mode];
  const budget = options.flexibleTime ? Infinity : hours * 60;
  // Araçla saat başına ~5 km yarıçap (6 saatte 30 km: Manisa planı İzmir'e kaçmasın), en çok 50 km; yürüyerek 1,5–5 km.
  const radiusKm = mode === 'Araç' ? Math.min(50, 5 * hours) : Math.min(5, 0.75 * hours);
  const travel = (a: GeoPoint, b: GeoPoint) => {
    const from = shore(a);
    const across = from !== 0 && shore(b) === 3 - from ? 12 : 0;
    const km = (distanceMeters(a, b) / 1000) * speed.detour + across;
    return { km, min: (km / speed.kmh) * 60 + (km > 0.3 ? speed.overheadMin : 0) };
  };

  const startShore = shore(start);

  // 1) Adaylar
  const seen = new Set<string>();
  const candidates: Array<{ place: Place; point: GeoPoint; nameKey: string; score: number; visit: number }> = [];
  for (const place of pool) {
    if (seen.has(place.id) || (options.strictInterest && !placeMatches(place, interest))) continue;
    seen.add(place.id);
    const point = getPlaceCoordinates(place);
    if (!point) continue;
    const fromStart = distanceMeters(start, point);
    if (fromStart > radiusKm * 1000 || fromStart < (options.minimumStartMeters ?? 0)) continue;
    if (mode === 'Yaya' && startShore && shore(point) === 3 - startShore) continue;
    if (options.excludedPoints?.some((previous) => Math.abs(previous.latitude - point.latitude) < 0.0006
      && distanceMeters(previous, point) < 60)) continue;
    // Bugünkü şehrin merkezine oturan antik kent kaydı (Konstantinopolis, Magnesia ad Sipylum) şehrin kendisidir,
    // gezilecek bir durak değil.
    if (isPaperCity(place) || isPlainName(place) || (place.typeLabel === 'Antik kent' && isModernCity(place.id, point))) continue;
    let score = baseScore(place, interest);
    if (score <= 0) continue;
    if (options.visited?.has(place.id)) score *= 0.3;
    if (options.approximate?.(place)) score *= 0.75;
    // Ünlü yerde daha uzun kalınır: Ayasofya 20 dk değil ~50 dk, Topkapı ~100 dk.
    const links = busyPlace.test(place.typeLabel ?? '') ? 0 : visitLinks(place);
    const visit = Math.round((visitMinutes(place) * (1 + Math.min(1.5, links / 60))) / 5) * 5;
    candidates.push({ place, point, nameKey: planStopNameKey(place.name), score, visit });
  }

  type Candidate = (typeof candidates)[number];
  const maxStops = Math.max(0, Math.floor(options.maxStops ?? (mode === 'Araç' ? 7 : 8)));
  const chosen: Candidate[] = [];
  const names = new Set<string>();
  const typeCount = new Map<string, number>();
  const typeOf = (item: Candidate) => item.place.typeLabel ?? item.place.category;
  const allowed = (item: Candidate) => !chosen.includes(item) && !names.has(item.nameKey)
    // Aynı yerin iki kaydı (ör. "Manisa Kalesi" ve "Sandıkkale" 60 m arayla) iki durak olmasın.
    && !chosen.some((other) => distanceMeters(other.point, item.point) < 60
      // İçindeki yapı ya da çevresindeki park ayrı durak değil: Efes ile Efes Tiyatrosu, Abant Gölü ile millî parkı.
      || (Math.min(other.nameKey.length, item.nameKey.length) >= 4 && (other.nameKey.startsWith(item.nameKey) || item.nameKey.startsWith(other.nameKey))
        && distanceMeters(other.point, item.point) < 3_000));
  const take = (item: Candidate) => {
    chosen.push(item);
    names.add(item.nameKey);
    typeCount.set(typeOf(item), (typeCount.get(typeOf(item)) ?? 0) + 1);
  };

  // Sıra 2-opt ile kısaltılır: başlangıç sabit, açık yol (dönüş yok). Arama Rust çekirdeğinde (km tablosu burada).
  const optimize = (list: Candidate[]) => {
    if (list.length < 2) return [...list];
    const points = [start, ...list.map((item) => item.point)];
    const n = points.length;
    const cost = new Float64Array(n * n);
    for (let from = 0; from < n; from += 1) for (let to = 0; to < n; to += 1) if (from !== to) cost[from * n + to] = travel(points[from], points[to]).km;
    return twoOptOpen(cost, n, list.map((_, index) => index + 1), 0.01, 50).map((index) => list[index - 1]);
  };
  // Yürüyerek gezilen günün yolu: süre yetse de 7,5 km'den uzunu yorucu olur.
  const walkLimit = mode === 'Yaya' ? 7.5 : Infinity;
  const length = (list: Candidate[]) => list.reduce((sum, item, index) => sum + travel(index ? list[index - 1].point : start, item.point).km, 0);
  const duration = (list: Candidate[]) => list.reduce((sum, item, index) => sum + travel(index ? list[index - 1].point : start, item.point).min + item.visit, 0);

  // 2) "Mutlaka görülecekler": bütçenin yarısına kadar en önemli yerler (Topkapı, Ayasofya, Göreme…). Tek aşamalı
  //    açgözlü seçim uzun ziyaretleri hep geriye itiyor, 4 saatlik Sultanahmet planına Topkapı girmiyordu.
  const top = Math.max(0, ...candidates.map((item) => item.score));
  for (const item of [...candidates].sort((a, b) => b.score - a.score)) {
    if (item.score < top * 0.6 || chosen.length >= Math.ceil(maxStops / 2)) break;
    if (!allowed(item)) continue;
    // En ünlü yer tek başına günün çoğunu alabilir (Efes ~3,5 saat): yarım günlük planda dışarıda kalmasın.
    const longer = optimize([...chosen, item]);
    if (duration(longer) > budget * (chosen.length ? 0.6 : 0.9) || length(longer) > walkLimit) continue;
    take(item);
  }

  // 3) Boşluğu doldur: önem baskın (puanın 1,6. kuvveti), ek süre = en yakın seçili noktadan sapma + ziyaret.
  while (chosen.length < maxStops) {
    let best: { item: Candidate; value: number } | undefined;
    const path = optimize(chosen);
    const used = duration(path);
    const walked = length(path);
    for (const item of candidates) {
      if (!allowed(item) || (chosen.length >= 3 && item.score < top * (options.fillAbove ?? 0))) continue;
      const near = Math.min(travel(start, item.point).min, ...chosen.map((other) => travel(other.point, item.point).min));
      if (walked + near / 60 * speed.kmh > walkLimit) continue;
      const cost = near + item.visit;
      if (used + cost > budget) continue;
      const repeats = typeCount.get(typeOf(item)) ?? 0;
      const value = Math.pow(item.score * Math.pow(0.6, repeats), 1.6) / (cost + 30);
      if (!best || value > best.value) best = { item, value };
    }
    if (!best) break;
    take(best.item);
  }

  // 4) Sırala; tahmin bütçeyi aşarsa en düşük puanlı durağı çıkar.
  let order = optimize(chosen);
  while (order.length > 1 && (duration(order) > budget || length(order) > walkLimit)) {
    const weakest = order.reduce((low, item) => (item.score < low.score ? item : low));
    order = optimize(order.filter((item) => item !== weakest));
  }

  // Zaman çizelgesi
  let clock = 0;
  let totalKm = 0;
  let previous = start;
  const stops: PlannedStop[] = order.map((item) => {
    const leg = travel(previous, item.point);
    clock += leg.min;
    const stop = { place: item.place, point: item.point, travelMin: Math.round(leg.min), arriveMin: Math.round(clock), visitMin: item.visit, legKm: leg.km };
    clock += item.visit;
    totalKm += leg.km;
    previous = item.point;
    return stop;
  });
  return { stops, totalMin: Math.round(clock), totalKm, radiusKm };
}

/**
 * Planı gerçek yol ağıyla düzelt (8 Aralık 2026): kuş uçuşu tahmini körfez, nehir, dağ karşısındaki yeri "yakın"
 * sanıyordu (İzmir'de Karşıyaka ↔ Konak kuş uçuşu 5 km, yol 14 km). OSRM süre tablosuyla (tek istek) en kısa sıra
 * yeniden bulunur, saatler gerçek sürelerle yazılır, yola ulaşılamayan yer çıkarılır. `trim` açıksa süre bütçesini
 * aşan planın en az bilinen durağı çıkarılır. Ağ yoksa plan olduğu gibi döner (roads: false).
 */
export async function refinePlanWithRoads(start: GeoPoint, plan: DayPlan, options: { mode: PlanMode; hours: number; trim?: boolean }, signal?: AbortSignal): Promise<DayPlan> {
  if (!plan.stops.length) return plan;
  const speed = MODE[options.mode];
  const matrix = await travelMatrix([start, ...plan.stops.map(({ point }) => point)], options.mode, signal);
  if (!matrix.roads) return plan;
  const reachable = plan.stops.map((_, index) => index + 1).filter((index) => matrix.durations[0]?.[index] != null);
  let order = bestStopOrder(matrix, reachable);
  const build = (indexes: number[]) => {
    let clock = 0;
    let totalKm = 0;
    let previous = 0;
    const stops: PlannedStop[] = [];
    for (const index of indexes) {
      // Bir durak başlangıçtan erişilebilir olsa bile tek yönlü yolda önceki duraktan erişilemeyebilir.
      const meters = matrix.distances[previous]?.[index];
      const seconds = matrix.durations[previous]?.[index];
      if (meters == null || seconds == null || !Number.isFinite(meters + seconds)) continue;
      const stop = plan.stops[index - 1];
      const km = meters / 1000;
      const min = seconds / 60 + (km > 0.3 ? speed.overheadMin : 0);
      clock += min;
      const snap = matrix.snapMeters[index] ?? 0;
      const next: PlannedStop = { ...stop, travelMin: Math.round(min), arriveMin: Math.round(clock), legKm: km, walkMeters: snap > 400 ? Math.round(snap) : undefined };
      clock += stop.visitMin;
      totalKm += km;
      previous = index;
      stops.push(next);
    }
    return { ...plan, stops, totalMin: Math.round(clock), totalKm, roads: true };
  };
  let result = build(order);
  while (options.trim && order.length && result.totalMin > options.hours * 60) {
    const weakest = order.reduce((low, index) => (popularityOf(plan.stops[index - 1].place) < popularityOf(plan.stops[low - 1].place) ? index : low));
    order = bestStopOrder(matrix, order.filter((index) => index !== weakest));
    result = build(order);
  }
  return result;
}
