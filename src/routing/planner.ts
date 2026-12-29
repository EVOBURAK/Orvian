import type { CalculatedRoute, GeoPoint, RouteMode } from './types';
import { distinctRoutes, measureEnd, rankRoutes, verifyRoutes } from './choice';
import { distanceMeters } from './geo';
import { keepHome, settledPoints, stayHome } from './homeland';
import { osrmRoutes } from './providers/osrm';
import { valhallaRoutes } from './providers/valhalla';
import { avoidsUnpaved } from './roads';

const definiteFailure = (error: unknown, signal?: AbortSignal) =>
  Boolean(signal?.aborted || (error instanceof Error && /rota bulunamadı|konumlarını seç|yürüyüş rotası bulunamadı/i.test(error.message)));

const primarySingleTimeout = 7_000;
const fallbackSingleTimeout = 12_000;
/** OSRM cevap verdikten sonra Valhalla en çok bu kadar beklenir (ortanca cevabı 0,11 sn); gelmezse sonradan katılır. */
const SECOND_OPINION_MS = 900;
/** Yeniden rotada (`all`) sürücü bekliyor: ikinci motor daha kısa beklenir. */
const REROUTE_OPINION_MS = 450;
const OSRM_PATIENCE_MS = 2_500;
/** Önizlemede arka planda en çok bu kadar beklenir (çok uzun yolculukta Valhalla 1–4 sn). */
const LATE_OPINION_MS = 7_000;
/** Önerilen rotada bu kadar toprak yol varsa asfaltın bittiği yere de bakılır (`withPavedEnd`) … */
const ROUGH_METERS = 300;
/** … ve bundan uzunsa önerilmese bile seçenek olarak gösterilir (kısa toprakta yalnız belirgin iyiyse). */
const LONG_ROUGH_METERS = 2_000;
/** Asfaltın bittiği yer hedefe en çok bu kadar uzak olabilir (kuş uçuşu; dağ zirvesi, kanyon). */
const MAX_PAVED_WALK_M = 7_000;

/**
 * Rota hesapla. `alternatives: false`: yalnız en iyi rota ve ikinci motorun rotası. `all`: güzergâhı yakın olan adaylar
 * da elenmez (navigasyonda yeniden rota: hangisinin başı sürücünün yönüne uyuyor, oturum seçer).
 *
 * Servis seçimi:
 *  - Araç (24 Aralık 2026): OSRM ve Valhalla AYNI ANDA sorulur, rotalar tek cetvelle (roads.ts) dizilir; ilk = önerilen.
 *    Eskiden yalnız OSRM soruluyor, Valhalla'nın daha iyi yolu ancak "alternatif" olabiliyordu. 75 gerçek yolculukta 19'unda
 *    seçim değişti: toprak yol 28,7 → 18,6 km (kalanı hedefin kendi yolu), daha az dönüş, daha az ara sokak.
 *  - Ücretli yoldan kaçınma yalnız Valhalla'da var. Bisiklet: önce OSRM (1 Aralık 2026 ölçümü).
 *  - Yaya/Trekking: önce Valhalla (eğime göre süre: 8,5 km yokuşa 217 dk; OSRM 40 dk diyordu), OSRM yedek.
 */
export async function calculateRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal?: AbortSignal, options: { alternatives?: boolean; heading?: number; all?: boolean } = {}) {
  return stayHome(points, mode, signal, (settled) => calculate(settled, mode, avoidTolls, signal, options));
}

async function calculate(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal: AbortSignal | undefined, options: { alternatives?: boolean; heading?: number; all?: boolean }) {
  const heading = options.heading;
  const all = options.all ?? false;
  // Yönlü istek (yeniden rota) bulamazsa yönsüz bir kez daha denenir: yanlış ölçülmüş bir yön rotasız bırakmasın.
  if (heading !== undefined) {
    try {
      return await routeWith(points, mode, avoidTolls, signal, options.alternatives ?? true, heading, all);
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return routeWith(points, mode, avoidTolls, signal, options.alternatives ?? true, undefined, all);
}

async function routeWith(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal: AbortSignal | undefined, alternatives: boolean, heading: number | undefined, all: boolean) {
  const target = points[points.length - 1];
  if (mode === 'Araç' && avoidTolls) return dropDetours(rankRoutes(await valhallaRoutes(points, mode, true, signal, 20_000, alternatives, heading), target));
  // İki noktalı rota (ilk önizleme, yeniden rota): OSRM takılırsa yedeğe daha çabuk geç.
  const singleLeg = points.length === 2;
  if (mode === 'Araç') {
    const first = settle(osrmRoutes(points, mode, signal, alternatives, singleLeg ? primarySingleTimeout : undefined, heading));
    const second = settle(valhallaRoutes(points, mode, false, signal, singleLeg ? fallbackSingleTimeout : 20_000, alternatives, heading));
    // OSRM takılırsa ve Valhalla'nın rotası hazırsa 7 sn beklenmez (yeniden rotada her saniye önemli).
    const primary = await within(first, OSRM_PATIENCE_MS) ?? await Promise.race([first, second.then((other) => (other.routes.length ? { routes: [] } as Settled : first))]);
    if (signal?.aborted) throw new Error('İptal edildi');
    if (!primary.routes.length) {
      const fallback = await second;
      if (!fallback.routes.length) throw primary.error ?? fallback.error;
      return dropDetours(rankRoutes(fallback.routes, target));
    }
    const extra = await within(second, all ? REROUTE_OPINION_MS : SECOND_OPINION_MS);
    if (signal?.aborted) throw new Error('İptal edildi');
    const ranked = rankRoutes(distinctRoutes([...primary.routes, ...(extra?.routes ?? [])]), target);
    return all ? dropDetours(ranked) : choices(ranked);
  }
  if (mode === 'Bisiklet') {
    try {
      return dropDetours(await osrmRoutes(points, mode, signal, alternatives, singleLeg ? primarySingleTimeout : undefined, heading));
    } catch (error) {
      if (definiteFailure(error, signal)) throw error;
      return dropDetours(await valhallaRoutes(points, mode, false, signal, singleLeg ? fallbackSingleTimeout : 20_000, alternatives, heading));
    }
  }
  try {
    return dropDetours(await valhallaRoutes(points, mode, false, signal, mode === 'Trekking' ? 20_000 : 8_000, alternatives, heading));
  } catch (error) {
    if (signal?.aborted) throw error;
    try {
      return dropDetours(await osrmRoutes(points, 'Yaya', signal, alternatives, undefined, heading));
    } catch {
      throw error;
    }
  }
}

type Settled = { routes: CalculatedRoute[]; error?: unknown };
/** Hata fırlatmayan söz: iki motordan biri düşünce öbürü beklenebilsin (yakalanmamış ret olmasın). */
function settle(request: Promise<CalculatedRoute[]>): Promise<Settled> {
  return request.then((routes) => ({ routes }), (error: unknown) => ({ routes: [], error }));
}

/** Söz `ms` içinde bitmezse undefined (söz sürer; sonucu önbelleğe girer). */
function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    void promise.then((value) => { clearTimeout(timer); resolve(value); });
  });
}

/** Kullanıcıya sunulacak seçenekler: sıralı listeden dolambaçlılar ve önündeki iyinin kopyası sayılanlar çıkar, en çok 4. */
function choices(ranked: CalculatedRoute[]) {
  const kept: CalculatedRoute[] = [];
  for (const route of dropDetours(ranked)) {
    if (kept.length < 4 && !kept.some((other) => sameCorridor(other, route))) kept.push(route);
  }
  return kept;
}

/**
 * En hızlı rotadan %50'den uzun süren seçenekleri at (ilk rota her zaman kalır). 6 Aralık 2026 ölçümü: İstanbul →
 * Ankara 443 km'lik rotanın yanında 742 km'lik "Ücretsiz yol" öneriliyordu.
 */
export function dropDetours(routes: CalculatedRoute[]) {
  if (routes.length < 2) return routes;
  // Yere kadar gitmeyen (asfaltın sonunda biten) rota ölçü olmaz: kapıya kadar giden seçenek de listede kalsın.
  const reaching = routes.filter((route) => !route.endsAt);
  const fastest = Math.min(...(reaching.length ? reaching : routes).map((route) => route.durationSeconds));
  return routes.filter((route, index) => index === 0 || route.durationSeconds <= fastest * 1.5);
}

/** İki rota aynı güzergâh mı? B'nin noktalarının %88'i A'ya 300 m'den yakınsa aynı sayılır. */
export function sameCorridor(a: CalculatedRoute, b: CalculatedRoute) {
  if (Boolean(a.endsAt) !== Boolean(b.endsAt)) return false;
  if (Math.abs(a.distanceMeters - b.distanceMeters) > Math.max(a.distanceMeters, b.distanceMeters) * 0.12) return false;
  const thin = (points: GeoPoint[], count: number) => {
    const step = Math.max(1, Math.floor(points.length / count));
    return points.filter((_, index) => index % step === 0);
  };
  const reference = thin(a.coordinates, 500);
  const probe = thin(b.coordinates, 40);
  const cosine = Math.cos(((a.coordinates[0]?.latitude ?? 0) * Math.PI) / 180);
  const near = (point: GeoPoint) => reference.some((other) => {
    const dLat = (point.latitude - other.latitude) * 111_320;
    const dLon = (point.longitude - other.longitude) * 111_320 * cosine;
    return dLat * dLat + dLon * dLon < 300 * 300;
  });
  return probe.filter(near).length >= probe.length * 0.88;
}

/** Rotalara anlamlı adlar: En hızlı, En kısa, Ücretsiz yol, Asfalt yol, Alternatif n. İlk (önerilen) rota yerinde kalır. */
export function labelRoutes(routes: CalculatedRoute[]): CalculatedRoute[] {
  if (routes.length < 2) return routes.map((route) => ({ ...route, label: 'Önerilen' }));
  const fastest = routes.reduce((best, route) => (route.durationSeconds < best.durationSeconds ? route : best));
  const shortest = routes.reduce((best, route) => (route.distanceMeters < best.distanceMeters ? route : best));
  const someToll = routes.some((route) => route.hasToll === true);
  // Asfaltın sonunda biten seçenek varsa öbürlerinin en iyisi "Kapıya kadar" (toprak yoldan) gidendir.
  const toDoor = routes.some((route) => route.endsAt) ? routes.filter((route) => !route.endsAt)
    .reduce<CalculatedRoute | undefined>((best, route) => (best && (best.roads?.score ?? 0) <= (route.roads?.score ?? 0) ? best : route), undefined) : undefined;
  let other = 0;
  return routes.map((route) => {
    let label: string;
    if (route.endsAt) label = 'Asfalt yol';
    else if (route === toDoor) label = 'Kapıya kadar';
    else if (route === fastest) label = 'En hızlı';
    else if (route === shortest && shortest.distanceMeters < fastest.distanceMeters * 0.98) label = 'En kısa';
    else if (someToll && route.hasToll === false) label = 'Ücretsiz yol';
    else label = 'Alternatif ' + (other += 1);
    return { ...route, label };
  });
}

/**
 * "Güvenli ve kısa" önerisi (9 Aralık 2026): kullanıcı bir seçenek seçmedikçe kendiliğinden seçilen rota.
 * Eskiden her zaman ilk gelen (OSRM'nin en hızlı) rota seçiliydi; çok az daha hızlı ama belirgin uzun ya da köy
 * içlerinden kıvrılan bir yol önerilebiliyordu. Trafik verisi yok; bu yüzden puan ölçülebilen şeylerden:
 *  - süre (asıl ölçüt), + km başına 20 sn (kısa yol, yakıt),
 *  - manevra yoğunluğu: her dönüş 12 sn, U dönüşü 120 sn (karmaşık, ara sokaklardan geçen rota daha riskli),
 *  - adsız yol payı: adı olmayan yollar çoğu zaman tarla/orman yolu; payı başına 15 dk'ya kadar ceza.
 * Ücret bilgisi puana girmez (ücretli yoldan kaçınma ayrı bir anahtar). Eşitlikte ilk rota kalır.
 */
// Gerçek dönüşler (düz devam, şerit koru, varış, sesli bildirimler sayılmaz).
const turnCues = new Set<string>(['left', 'right', 'slight-left', 'slight-right', 'sharp-left', 'sharp-right', 'roundabout', 'fork-left', 'fork-right', 'end-left', 'end-right']);

/** Bundan uzun toprak yol, asfalt seçeneği varken önerilmez (m). */
const LONG_DIRT_M = 10_000;
/** Yürüyüş en çok bu kadar uzuyorsa puanı iyi olan yeter (m): Truva'da 811 m tarla yolu yerine 90 m fazla yürüyüş. */
const SMALL_WALK_M = 250;
/** Asfaltın sonunda biten rota (kalan yürüyüş puanında) kapıya kadar gidene göre önerilecek kadar iyi mi? */
function prefersPavedEnd({ roads: paved }: CalculatedRoute, { roads: direct }: CalculatedRoute) {
  if (!paved || !direct) return false;
  const extraWalk = (paved.walkMeters ?? Number.POSITIVE_INFINITY) - (direct.walkMeters ?? 0);
  return paved.score < direct.score * (extraWalk <= SMALL_WALK_M ? 1 : 0.9) || direct.unpavedMeters > LONG_DIRT_M;
}

export function recommendedRouteIndex(routes: readonly CalculatedRoute[], mode: RouteMode = 'Araç') {
  if (routes.length < 2) return 0;
  // Araçta yol ölçüsü (roads.ts): süre + yol cinsi + dönüşler, bütün seçeneklerde aynı cetvel.
  if (routes.every((route) => route.roads)) {
    const best = Math.min(...routes.filter((route) => !route.endsAt).map((route) => route.roads!.score));
    // Puanı başa baş olanlardan sürüşü belirgin kısa olan (Uludağ: 68 km ve 38 km aynı puanda çıkıyordu); değilse ilki.
    const drive = (route: CalculatedRoute) => route.durationSeconds + (route.distanceMeters / 1000) * 20;
    let pick = -1;
    routes.forEach((route, index) => {
      if (!route.endsAt && route.roads!.score <= best * 1.01 && (pick < 0 || drive(route) < drive(routes[pick]) * 0.97)) pick = index;
    });
    const paved = routes.findIndex((route) => route.endsAt);
    return paved >= 0 && (pick < 0 || prefersPavedEnd(routes[paved], routes[pick])) ? paved : pick;
  }
  const perKm = mode === 'Araç' ? 20 : 0;
  let best = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  routes.forEach((route, index) => {
    let turns = 0;
    let uTurns = 0;
    let unnamed = 0;
    for (const step of route.steps) {
      if (step.cue === 'u-turn') uTurns += 1;
      else if (step.cue && turnCues.has(step.cue)) turns += 1;
      if (!step.road?.trim() && step.distanceMeters > 150) unnamed += step.distanceMeters;
    }
    const unnamedShare = route.distanceMeters > 0 ? Math.min(1, unnamed / route.distanceMeters) : 0;
    const score = route.durationSeconds + (route.distanceMeters / 1000) * perKm + turns * 12 + uTurns * 120 + unnamedShare * 900;
    // %1'den küçük farklar gürültü: önerilen yol gereksiz yere oynamasın.
    if (score < bestScore * 0.99) { best = index; bestScore = score; }
    else if (index === 0) bestScore = score;
  });
  return best;
}

/**
 * İlk rota gösterildikten sonra: Valhalla'nın geç gelen seçenekleri, ücretli kesim varsa ücretsiz yol, hedefe uzun toprak
 * yol gidiyorsa asfaltın bittiği yer; araçta en iyi iki rota gerçek yol kayıtlarıyla doğrulanır. `base`'in sırası korunur (kullanıcının elle seçtiği sıra kaymasın); aynı
 * güzergâhın kopyaları elenir. En fazla 4 rota.
 */
export async function findMoreRoutes(points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, base: CalculatedRoute[], signal?: AbortSignal, options: { osrmAlternativesIncluded?: boolean; heading?: number } = {}) {
  if ((mode !== 'Araç' && (mode !== 'Bisiklet' || points.length !== 2)) || !base.length) return labelRoutes(base);
  if (mode === 'Araç') return moreDrivingRoutes(points, avoidTolls, base, signal, options.heading);
  points = settledPoints(points, mode);
  const requests: Array<Promise<CalculatedRoute[]>> = [];
  // İlk istek OSRM alternatiflerini zaten getirdiyse (uygulama böyle soruyor) aynı isteği yeniden atma.
  if (!options.osrmAlternativesIncluded && base.length === 1 && base[0].source !== 'Valhalla') requests.push(osrmRoutes(points, mode, signal));
  requests.push(valhallaRoutes(points, mode, false, signal));
  const merged = [...base];
  for (const result of await Promise.allSettled(requests)) {
    if (result.status !== 'fulfilled') continue;
    for (const route of result.value) {
      if (merged.length < 4 && !merged.some((existing) => sameCorridor(existing, route))) merged.push({ ...route, id: 'more-' + merged.length });
    }
  }
  if (signal?.aborted) throw new Error('İptal edildi');
  return labelRoutes(dropDetours(keepHome(merged, points)));
}

async function moreDrivingRoutes(points: GeoPoint[], avoidTolls: boolean, base: CalculatedRoute[], signal?: AbortSignal, heading?: number) {
  points = settledPoints(points, 'Araç');
  const target = points[points.length - 1];
  const alternatives = points.length === 2;
  // Aynı istekler önbellekten/sürmekte olandan gelir (queue.ts): ilk hesapta yetişmeyen Valhalla burada katılır.
  const wanted = avoidTolls ? [settle(valhallaRoutes(points, 'Araç', true, signal, 20_000, alternatives, heading))]
    : [settle(osrmRoutes(points, 'Araç', signal, alternatives, alternatives ? primarySingleTimeout : undefined, heading)),
      within(settle(valhallaRoutes(points, 'Araç', false, signal, alternatives ? fallbackSingleTimeout : 20_000, alternatives, heading)), LATE_OPINION_MS)];
  const found = (await Promise.all(wanted)).flatMap((result) => result?.routes ?? []);
  if (signal?.aborted) throw new Error('İptal edildi');
  let ranked = rankRoutes(distinctRoutes(keepHome([...base, ...found], points)), target);
  ranked = await verifyRoutes(ranked, target, signal);
  // Ücretsiz seçenek yalnız önerilen rotalarda ücretli kesim varsa aranır (eskiden her yolculukta bir istek).
  if (!avoidTolls && ranked.slice(0, 3).some((route) => route.hasToll) && !ranked.some((route) => route.hasToll === false)) {
    const free = await settle(valhallaRoutes(points, 'Araç', true, signal, 20_000, alternatives, heading));
    ranked = rankRoutes(distinctRoutes(keepHome([...ranked, ...free.routes], points)), target);
  }
  ranked = await withPavedEnd(points, avoidTolls, ranked, signal);
  if (signal?.aborted) throw new Error('İptal edildi');
  return labelRoutes(placeInOrder(base, choices(ranked)));
}

/**
 * ASFALTIN BİTTİĞİ YER (25 Aralık 2026). Motorlar varışı yere en yakın yola oturtur; dağ, kanyon, mağara, ören yeri gibi
 * yerlerde bu çoğu zaman tarla yolu oluyor ve rota kilometrelerce toprağa giriyordu (34 uzak yerin 10'unda > 1,5 km):
 *   Konya → Mavi Boğaz Kanyonu  120,9 km / 148 dk, 5,8 km toprak  →  80,5 km / 85 dk, tamamı asfalt, son 900 m yürüyüş
 *   Bursa → Uludağ (zirve)      13,6 km dağ toprağı               →  asfalt köy yolu
 *   Çanakkale → Truva           811 m tarla yolu (ören yerinin arkası) → asıl giriş, 90 m fazla yürüyüş
 * Önerilen rotada uzun toprak yol varsa (öbür motor öyle diyorsa da) sonu yol kayıtlarıyla ölçülür, sonra yere en yakın
 * gerçek yolda biten rota istenir ve kalan yürüyüşle birlikte aynı cetvelle sıralanır. En çok 2 istek, yalnız bu durumda.
 */
async function withPavedEnd(points: GeoPoint[], avoidTolls: boolean, ranked: CalculatedRoute[], signal?: AbortSignal) {
  const target = points[points.length - 1];
  const roads = ranked[0]?.roads;
  if (!avoidsUnpaved() || !roads || Math.max(roads.unpavedMeters, roads.suspectMeters ?? 0) < ROUGH_METERS) return ranked;
  const measured = await measureEnd(ranked[0], signal);
  const list = measured === ranked[0] ? ranked : rankRoutes([measured, ...ranked.slice(1)], target);
  if (signal?.aborted || (list[0].roads?.unpavedMeters ?? 0) < ROUGH_METERS) return list;
  const { routes: [paved] } = await settle(valhallaRoutes(points, 'Araç', avoidTolls, signal, LATE_OPINION_MS, false, undefined, true));
  const end = paved?.coordinates[paved.coordinates.length - 1];
  const directEnd = list[0].coordinates[list[0].coordinates.length - 1];
  if (!paved?.roads || !end || distanceMeters(end, target) > MAX_PAVED_WALK_M || distanceMeters(end, directEnd) < 100) return list;
  const options = rankRoutes([...list, { ...paved, id: 'asfalt', endsAt: end }], target);
  const own = options.find((route) => route.endsAt)!;
  const direct = options.find((route) => !route.endsAt)!;
  if (prefersPavedEnd(own, direct)) return options;
  // Belirgin kötüyse (kısa toprak için uzun yürüyüş) sunulmaz.
  return direct.roads!.unpavedMeters < LONG_ROUGH_METERS || own.roads!.score > direct.roads!.score * 1.15 ? list : options;
}

/**
 * Yeni sıralamayı ekrandaki listeye oturtur: her eski seçenek yerinde kalır (aynı güzergâhın daha iyi ölçülen kopyası
 * onun yerine geçebilir), yeni güzergâhlar sona eklenir.
 */
function placeInOrder(base: readonly CalculatedRoute[], ranked: readonly CalculatedRoute[]) {
  const left = [...ranked];
  const kept: CalculatedRoute[] = [];
  for (const route of base) {
    let index = left.findIndex((other) => other.coordinates === route.coordinates);
    if (index < 0) index = left.findIndex((other) => sameCorridor(route, other));
    if (index < 0) continue;
    kept.push({ ...left[index], id: route.id });
    left.splice(index, 1);
  }
  const ids = new Set(kept.map((route) => route.id));
  for (const route of left) {
    let id = route.id;
    for (let next = kept.length; ids.has(id); next += 1) id = 'more-' + next;
    ids.add(id);
    kept.push({ ...route, id });
  }
  return kept.slice(0, 4);
}

/**
 * Ekrandaki liste ile sonradan gelenleri birleştirir. Değişmeyen rotalar aynı nesne kalır (harita ve hizmetler yeniden
 * yüklenmesin); hiçbir şey değişmediyse null.
 */
export function mergeRoutes(shown: CalculatedRoute[], more: CalculatedRoute[]): CalculatedRoute[] | null {
  let changed = false;
  const merged = more.map((route) => {
    const existing = shown.find((other) => other.id === route.id);
    if (!existing) { changed = true; return route; }
    const same = existing.coordinates === route.coordinates
      && Math.abs(existing.durationSeconds - route.durationSeconds) <= Math.max(45, existing.durationSeconds * 0.03)
      && Math.abs((existing.roads?.unpavedMeters ?? 0) - (route.roads?.unpavedMeters ?? 0)) < 150
      && Math.abs((existing.roads?.score ?? 0) - (route.roads?.score ?? 0)) <= (existing.roads?.score ?? 0) * 0.015;
    if (same) return existing;
    changed = true;
    return route;
  });
  return changed || merged.length !== shown.length ? merged : null;
}
