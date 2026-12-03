import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import type { GeoPoint } from './geocoding';
import { nearSettlementCenter } from './coordinateRefine';
import { distanceMeters } from './mapGeometry';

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
export type PlanInterest = 'Karışık' | 'Tarih' | 'Doğa';
export type PlannedStop = { place: Place; point: GeoPoint; travelMin: number; arriveMin: number; visitMin: number; legKm: number };
export type DayPlan = { stops: PlannedStop[]; totalMin: number; totalKm: number; radiusKm: number };

const MODE = {
  Araç: { kmh: 42, detour: 1.4, overheadMin: 8 }, // park etme, yürüme payı
  Yaya: { kmh: 4.3, detour: 1.3, overheadMin: 0 },
} as const;

/** Yer türüne göre tahmini ziyaret süresi (dk). */
export function visitMinutes(place: Place) {
  const label = (place.typeLabel ?? place.kind ?? '').toLocaleLowerCase('tr-TR');
  if (/müze/.test(label)) return 75;
  if (/antik kent|ören yeri|açık hava müzesi|arkeolojik/.test(label)) return 90;
  if (/milli park|doğa koruma|tabiat parkı/.test(label)) return 120;
  if (/plaj|yayla|ada$|lagün/.test(label)) return 90;
  if (/şelale|kanyon|vadi|mağara|göl|kaplıca/.test(label)) return 60;
  if (/antik tiyatro|mağara kilisesi|nekropol|kaya mezarı/.test(label)) return 40;
  if (/seyir noktası/.test(label)) return 20;
  if (/saray|kale|hisar|tahkimat|sur|manastır/.test(label)) return 50;
  if (/han|kervansaray|bedesten|hamam|medrese|külliye|konak|yalı|tarihî semt/.test(label)) return 25;
  if (/cami|mescit|kilise|sinagog|tekke|türbe|tapınak/.test(label)) return 20;
  if (/çeşme|sebil|anıt|saat kulesi|kule|mezar|kapı|kümbet|ayazma|su terazisi|şadırvan|yel değirmeni|höyük|şehitlik/.test(label)) return 10;
  if (place.category === 'Manzara') return 30;
  return 30;
}

const minor = /çeşme|sebil|mezar|anıt$|kapısı|tarihî bina/;

/**
 * Bilinirlik puanı. Wikidata kayıtlarında Vikipedi bağlantı sayısı (Ayasofya 152 → ~18, köy camisi 1 → ~4),
 * diğerlerinde tür/etiket. İlk sürüm kaba puanla (bilinen = 6) küçük camileri seçip Sultanahmet Camii, Topkapı,
 * Göreme Açık Hava Müzesi gibi asıl görülecek yerleri atlıyordu.
 */
function baseScore(place: Place, interest: PlanInterest) {
  const label = (place.typeLabel ?? '').toLocaleLowerCase('tr-TR');
  const links = place.details?.sitelinks;
  let score = typeof links === 'number' ? 2 + 2.2 * Math.log2(1 + links)
    : place.details?.wikidata ? 6
      : place.details?.heritageRef || (place.kind === 'Bilinen tarihî yer' && !place.lesserKnown) ? 5
        : place.kind === 'Gizli seyir noktası' ? 4.5
          : place.lesserKnown ? 2.5 : 3.5;
  if (place.details?.unesco) score += 6;
  if (place.imageUrl) score += 0.6;
  if (minor.test(label)) score *= 0.45;
  if (/^dağ$/.test(label) && interest !== 'Doğa') score *= 0.4;
  const history = place.category === 'Tarih' || place.category === 'Mimari miras';
  const nature = place.category === 'Doğa' || place.category === 'Manzara' || place.category === 'Yürüyüş';
  if (interest === 'Tarih') score *= history ? 1.6 : 0.35;
  if (interest === 'Doğa') score *= nature ? 1.8 : 0.35;
  if (place.category === 'Konaklama') return 0;
  return score;
}

function nameKey(name: string) {
  return name.toLocaleLowerCase('tr-TR').replace(/[^a-z0-9çğıöşüâîû]+/g, '');
}

export function planDay(start: GeoPoint, pool: Place[], options: {
  hours: number; mode: PlanMode; interest: PlanInterest; visited?: Set<string>; approximate?: (place: Place) => boolean; maxStops?: number;
}): DayPlan {
  const { hours, mode, interest } = options;
  const speed = MODE[mode];
  const budget = hours * 60;
  // Araçla saat başına ~5 km yarıçap (6 saatte 30 km: Manisa planı İzmir'e kaçmasın), en çok 50 km; yürüyerek 1,5–5 km.
  const radiusKm = mode === 'Araç' ? Math.min(50, 5 * hours) : Math.min(5, 0.75 * hours);
  const travel = (a: GeoPoint, b: GeoPoint) => {
    const km = (distanceMeters(a, b) / 1000) * speed.detour;
    return { km, min: (km / speed.kmh) * 60 + (km > 0.3 ? speed.overheadMin : 0) };
  };

  // 1) Adaylar
  const seen = new Set<string>();
  const candidates: Array<{ place: Place; point: GeoPoint; score: number; visit: number }> = [];
  for (const place of pool) {
    if (seen.has(place.id)) continue;
    seen.add(place.id);
    const point = getPlaceCoordinates(place);
    if (!point || distanceMeters(start, point) / 1000 > radiusKm) continue;
    // Bugünkü şehrin merkezine oturan antik kent kaydı (Konstantinopolis, Magnesia ad Sipylum) şehrin kendisidir,
    // gezilecek bir durak değil.
    if (place.typeLabel === 'Antik kent' && nearSettlementCenter(point, 2_500)) continue;
    let score = baseScore(place, interest);
    if (score <= 0) continue;
    if (options.visited?.has(place.id)) score *= 0.3;
    if (options.approximate?.(place)) score *= 0.75;
    // Ünlü yerde daha uzun kalınır: Ayasofya 20 dk değil ~50 dk, Topkapı ~100 dk.
    const links = place.details?.sitelinks ?? 0;
    const visit = Math.round((visitMinutes(place) * (1 + Math.min(1.5, links / 60))) / 5) * 5;
    candidates.push({ place, point, score, visit });
  }

  type Candidate = (typeof candidates)[number];
  const maxStops = options.maxStops ?? (mode === 'Araç' ? 7 : 8);
  const chosen: Candidate[] = [];
  const names = new Set<string>();
  const typeCount = new Map<string, number>();
  const typeOf = (item: Candidate) => item.place.typeLabel ?? item.place.category;
  const allowed = (item: Candidate) => !chosen.includes(item) && !names.has(nameKey(item.place.name))
    // Aynı yerin iki kaydı (ör. "Manisa Kalesi" ve "Sandıkkale" 60 m arayla) iki durak olmasın.
    && !chosen.some((other) => distanceMeters(other.point, item.point) < 60);
  const take = (item: Candidate) => {
    chosen.push(item);
    names.add(nameKey(item.place.name));
    typeCount.set(typeOf(item), (typeCount.get(typeOf(item)) ?? 0) + 1);
  };

  // Sıra 2-opt ile kısaltılır: başlangıç sabit, açık yol (dönüş yok).
  const pathKm = (list: Candidate[]) => list.reduce((sum, item, index) => sum + travel(index ? list[index - 1].point : start, item.point).km, 0);
  const optimize = (list: Candidate[]) => {
    const order = [...list];
    for (let improved = true, guard = 0; improved && guard < 50; guard += 1) {
      improved = false;
      for (let i = 0; i < order.length - 1; i += 1) {
        for (let k = i + 1; k < order.length; k += 1) {
          const next = [...order.slice(0, i), ...order.slice(i, k + 1).reverse(), ...order.slice(k + 1)];
          if (pathKm(next) + 0.01 < pathKm(order)) { order.splice(0, order.length, ...next); improved = true; }
        }
      }
    }
    return order;
  };
  const duration = (list: Candidate[]) => list.reduce((sum, item, index) => sum + travel(index ? list[index - 1].point : start, item.point).min + item.visit, 0);

  // 2) "Mutlaka görülecekler": bütçenin yarısına kadar en önemli yerler (Topkapı, Ayasofya, Göreme…). Tek aşamalı
  //    açgözlü seçim uzun ziyaretleri hep geriye itiyor, 4 saatlik Sultanahmet planına Topkapı girmiyordu.
  const top = Math.max(0, ...candidates.map((item) => item.score));
  for (const item of [...candidates].sort((a, b) => b.score - a.score)) {
    if (item.score < top * 0.6 || chosen.length >= Math.ceil(maxStops / 2)) break;
    if (!allowed(item)) continue;
    if (duration(optimize([...chosen, item])) > budget * 0.6) continue;
    take(item);
  }

  // 3) Boşluğu doldur: önem baskın (puanın 1,6. kuvveti), ek süre = en yakın seçili noktadan sapma + ziyaret.
  while (chosen.length < maxStops) {
    let best: { item: Candidate; value: number } | undefined;
    const used = duration(optimize(chosen));
    for (const item of candidates) {
      if (!allowed(item)) continue;
      const near = Math.min(travel(start, item.point).min, ...chosen.map((other) => travel(other.point, item.point).min));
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
  while (order.length > 1 && duration(order) > budget) {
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
