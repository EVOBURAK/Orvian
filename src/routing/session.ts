import { compareRoutes, sharedTail, splitRoutes, staysOn, verifyRoutes } from './choice';
import { DeviationTracker } from './deviation';
import { buildNav, locate, pointAt, progressAt } from './engine';
import { PaceTracker } from './eta';
import type { NavModel, NavProgress } from './engine';
import { angleBetween, bearingBetween, distanceMeters, pointAhead, projectOnSegment } from './geo';
import type { GeoPoint } from './geo';
import { calculateRoutes } from './planner';
import { isTurnCue, routeFrom } from './roads';
import type { CalculatedRoute, RouteMode } from './types';

/*
 * NAVİGASYON OTURUMU — React'siz durum makinesi. Ekran yalnız `update(konum)` çağırır ve `subscribe` ile durumu çizer.
 * Eskiden bu mantık MapScreen'de bir useEffect + bir düzine useRef olarak duruyordu; test edilemiyor, ekrandan ayrı
 * çalışamıyordu. Kararlar aynen korundu (sahada ayarlanmış eşikler):
 *  - Zayıf GPS (doğruluk > 80 m) rotadan çıkış kararı verdirmez.
 *  - Rotadan çıkış kararı deviation.ts'te (25 Aralık 2026).
 *  - Yeniden rota gidiş yönüyle istenir: servis başlangıcı karşı şeride oturtup "U dönüşü yap" demesin.
 *  - Ters yön: araç/bisiklet rotanın tersine gidiyorsa (hareket yönü rota yönüyle >110°) rotadan çıkmış sayılır.
 *  - Kat edilen yol: araçta ≥ 8 m, yürürken ≥ 3 m adımlar; 250 m'den büyük sıçrama sayılmaz.
 * Yeni:
 *  - Radar: rotaya 45 m'den yakın hız kameraları; araçta 800 m kala uyarı (o kameranın hız sınırıyla).
 *  - Daha hızlı yol: araçta ilk kontrol 3. dakikada, sonra 5 dk'da bir; en az 3 dk VE %8 kazanç ve farklı güzergâhsa önerilir.
 * 15 Aralık 2026:
 *  - Uyarlamalı varış süresi (eta.ts): kalan süre gerçek ilerleme temposuna ve kişisel tempoya göre düzeltilir.
 *  - Tünel modu (`estimate`): GPS kesilince son hızla rota boyunca konum tahmini; dönüş anonsları tünelde de sürer.
 *  - Varış: hedefe 120 m içinde 25 sn duran araç da varmış sayılır (rota sonundan önce park etme); rota sonu hızla
 *    geçilse de (iki konum arasında 40 m eşiği atlansa da) varış kaçmaz.
 *  - Kat edilen yol: GPS kesintisinden sonra (tünel) aradaki yol, hızla açıklanabiliyorsa sayılır (eskiden atılıyordu).
 * 25 Aralık 2026 (yeniden rota; kullanıcı: "rotadan çıkınca sıkıntılı ayarlıyor"):
 *  - Eskiden sunucunun ilk rotası hiç bakılmadan alınıyordu. Şimdi bütün adaylar (iki motor + alternatifler) şu anki yere,
 *    hıza ve yöne göre değerlendirilir: geri döndüren, ilk dönüşüne yetişilemeyen aday geriye düşer; sürücü geri dönüşü
 *    dinlemedikçe ("ignored") geri döndüren rotanın cezası büyür, ileriye doğru giden seçilir.
 *  - Sunucu zaten bulunulan yolu verirse rota hiç değişmez (yanlış alarmda harita ve ses oynamaz).
 *  - Sürücü istek sürerken kendiliğinden rotaya dönerse istek iptal edilir.
 *  - Ağ hatasında 3 → 5 → 8 → 15 sn'de bir yeniden denenir (eskiden hep 8 sn).
 *  - Yeni rota arka planda gerçek yol kayıtlarıyla doğrulanır; belirgin iyisi varsa ve ayrım yeterince ilerideyse geçilir.
 */

export type Fix = GeoPoint & { accuracy?: number; speed?: number; heading?: number; at: number };
export type SpeedCamera = { point: GeoPoint; maxspeed?: number; id?: string };
/** `key`: aynı kamerayı tanımak için (sesli uyarı bir kez okunsun). */
export type UpcomingCamera = { key: string; distance: number; maxspeed?: number };

export type SessionState = {
  route: CalculatedRoute;
  model: NavModel;
  /** Yeniden rota sayacı (ekranın çizgiyi/sesleri sıfırlaması için). */
  revision: number;
  progress: NavProgress | null;
  offRoute: boolean;
  rerouting: boolean;
  arrived: boolean;
  /** Gidiş yönü (GPS yönü güvenilirse o, değilse rotanın yönü). */
  heading: number;
  startedAt: number;
  travelledMeters: number;
  camera?: UpcomingCamera;
  fasterRoute?: { route: CalculatedRoute; savedSeconds: number };
  /** Konum GPS'siz tahmin ediliyor (tünel). */
  estimated: boolean;
  /** Kalan süre çarpanı (1 = rota servisinin tahmini). */
  pace: number;
};

export type SessionOptions = {
  route: CalculatedRoute;
  destination: GeoPoint;
  /** Önündeki ara duraklar (sırayla). */
  stops?: GeoPoint[];
  mode: RouteMode;
  avoidTolls: boolean;
  /** Test/özelleştirme için rota hesaplayıcı (varsayılan: planner, yalnız en iyi rota). `heading`: gidiş yönü. */
  planner?: (points: GeoPoint[], mode: RouteMode, avoidTolls: boolean, signal: AbortSignal, heading?: number) => Promise<CalculatedRoute[]>;
  /** Adayları gerçek yol kayıtlarıyla doğrular (varsayılan: choice.verifyRoutes; özel planner verilirse kapalı). */
  verifier?: (routes: CalculatedRoute[], target: GeoPoint, signal: AbortSignal) => Promise<CalculatedRoute[]>;
  /** Test için saat. */
  now?: () => number;
  /** Daha hızlı yol kontrolü (varsayılan: araçta açık). */
  checkFasterRoutes?: boolean;
  /** Kişisel tempo: önceki sürüşlerden öğrenilen süre çarpanı (eta.learnPace). */
  pacePrior?: number;
  /** Akıllı varış: hedefe yakın park edince yolculuk biter (varsayılan açık; Ayarlar › Navigasyon). */
  autoArrive?: boolean;
};

const POOR_FIX_M = 80;
/** Yeniden rota aralığı: yeni rota alındıktan / sunucu aynı yolu verdikten / hatadan sonra. */
const REROUTE_GAP_MS = 4_000;
const SAME_ROUTE_GAP_MS = 3_000;
const RETRY_MS = [3_000, 5_000, 8_000, 15_000];
/** İstek bundan uzun sürerse ekranda "rota yeniden hesaplanıyor" (kısa istekte yanıp sönmesin). */
const BUSY_AFTER_MS = 700;
/** Yeniden rota, isteğin gidip geleceği süre kadar ileriden istenir (sn) ve en çok bu kadar (m). */
const LEAD_S = 1.2;
/** Şüphede önden istenen rota: en sık aralık ve kullanılabileceği süre. */
const SCOUT_GAP_MS = 6_000;
const SCOUT_FRESH_MS = 5_000;
/** Araç bu uzaklığa kadar rota çizgisinin üstünde gösterilir (şeritler ve GPS payı). */
const MATCH_M = 32;
const MATCH_WALK_M = 20;
/** Çizgiye oturtma payı: GPS zayıfken (dar sokak, yüksek bina) pay büyür, yoksa araç yolda giderken çizgiden kayıp durur. */
const matchLimit = (walking: boolean, accuracy: number | undefined) => walking ? Math.max(MATCH_WALK_M, Math.min(35, (accuracy ?? 0) * 1.2)) : Math.max(MATCH_M, Math.min(60, (accuracy ?? 0) * 1.8));
const LEAD_MAX_M = 45;
/** Bu kadar yakındaki hedefte alternatifler de istenir (uzun yolda yanıt büyür). */
const ALTERNATIVES_WITHIN_M = 60_000;
const TURN_BACK_S = 60;
const IGNORED_S = 90;
const UNREACHABLE_S = 60;
const REACT_S = 2.5;
/** Hareket yönü için son iki konum arasında gereken en az yol ve en çok süre. */
const MOVE_MIN_M = 10;
const MOVE_MAX_MS = 10_000;
const CAMERA_NEAR_M = 45;
const CAMERA_WARN_M = 800;
const FASTER_FIRST_MS = 3 * 60_000;
const FASTER_EVERY_MS = 5 * 60_000;
const FASTER_MIN_SAVING_S = 180;
/** Tünel modu: GPS bu kadar susunca başlar, en çok bu kadar sürer / bu kadar yol tahmin eder. */
const ESTIMATE_AFTER_MS = 2_500;
const ESTIMATE_MAX_MS = 120_000;
const ESTIMATE_MAX_M = 3_000;
/** Tünel modu için en düşük hız (m/sn, ~18 km/sa). */
const ESTIMATE_MIN_SPEED = 5;
/** Hedef yakınında duruş = varış. */
const PARKED_NEAR_M = 120;
const PARKED_MS = 25_000;

export class NavigationSession {
  private options: SessionOptions;
  private now: () => number;
  private plan: NonNullable<SessionOptions['planner']>;
  private state: SessionState;
  private listeners = new Set<(state: SessionState) => void>();
  private stops: GeoPoint[];
  private hint = 0;
  private lastFixAt = 0;
  private deviation: DeviationTracker;
  /** Sıkı kuralla çıkıldığı an: sonuç gelene dek ekranda "rota dışında" yazmaz (yanlış alarm olabilir). */
  private suspectSince = 0;
  /** Sapma şüphesinde arka planda istenen rota: karar kesinleşince beklemeden kullanılır. */
  private scout: { results: Promise<CalculatedRoute[]>; controller: AbortController; at: number; from: GeoPoint } | null = null;
  private nextScout = 0;
  private nextReroute = 0;
  private failures = 0;
  private task: AbortController | null = null;
  private forced = false;
  private verify?: SessionOptions['verifier'];
  private verifyTask: AbortController | null = null;
  /** Son yeniden rota: ne zaman alındı, ilk dönüşü geçildi mi, sürücü kaç kez dinlemedi. */
  private adoptedAt = 0;
  private firstTurnAt = Number.POSITIVE_INFINITY;
  private followed = true;
  private ignored = 0;
  private lastTripPoint?: GeoPoint;
  private lastFix?: Fix;
  /** Hareket yönünü ölçmek için son konum (her ölçümde değil, en az MOVE_MIN_M uzaklaşınca güncellenir). */
  private moveFrom?: Fix;
  private travelHeading?: number;
  private cameras: Array<SpeedCamera & { along: number }> = [];
  private rawCameras: SpeedCamera[] = [];
  private nextFasterCheck: number;
  private fasterTask: AbortController | null = null;
  private dismissed?: CalculatedRoute;
  private stopped = false;
  private pace: PaceTracker;
  /** Son GERÇEK (GPS'li) ilerleme; tünel tahmini bunu değiştirmez. */
  private realProgress: NavProgress | null = null;
  /** Yumuşatılmış hız (m/sn), yalnız iyi ölçümlerden. */
  private speed = 0;
  private lastTripAt = 0;
  private parkedSince = 0;

  constructor(options: SessionOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.plan = options.planner ?? ((points, mode, avoidTolls, signal, heading) => calculateRoutes(points, mode, avoidTolls, signal,
      { alternatives: points.length === 2 && distanceMeters(points[0], points[1]) < ALTERNATIVES_WITHIN_M, heading, all: true }));
    this.verify = options.verifier ?? (options.planner ? undefined : verifyRoutes);
    this.deviation = new DeviationTracker(options.mode === 'Yaya' || options.mode === 'Trekking');
    this.stops = [...(options.stops ?? [])];
    const start = this.now();
    this.nextFasterCheck = start + FASTER_FIRST_MS;
    this.pace = new PaceTracker(options.pacePrior ?? 1);
    this.state = {
      route: options.route, model: buildNav(options.route), revision: 0, progress: null, offRoute: false, rerouting: false,
      arrived: false, heading: 0, startedAt: start, travelledMeters: 0, estimated: false, pace: this.pace.pace.value,
    };
  }

  get snapshot() { return this.state; }

  subscribe(listener: (state: SessionState) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener(this.state));
  }

  private get walking() { return this.options.mode === 'Yaya' || this.options.mode === 'Trekking'; }

  /** Yeni konum: rotaya oturt, ilerlemeyi hesapla, gerekirse yeniden rota / radar / daha hızlı yol. */
  update(fix: Fix) {
    if (this.stopped || this.state.arrived) return this.state;
    const now = this.now();
    if (now - fix.at >= 15_000) return this.state; // bayat konum
    this.lastFix = fix;
    // Önceki GERÇEK ilerleme: tünel tahmini ileri kaçmış olabilir, oturtma ona göre yapılmaz.
    const previous = this.realProgress;
    const seconds = this.lastFixAt ? (now - this.lastFixAt) / 1000 : 1;
    this.lastFixAt = now;
    const next = locate(this.state.model, fix, this.hint, { previousAlong: previous?.along, heading: fix.heading, speed: fix.speed, seconds });
    // Yaya kapıya kadar gider: 40 m kala "vardın" demek erkendi (araçta hedefin önünde durabilmek için gerekli).
    if (this.walking && next.arrived) next.arrived = next.remainingMeters < 20;
    const poorFix = (fix.accuracy ?? 0) > POOR_FIX_M;
    const moved = this.trackMovement(fix);
    // Telefonun kendi yönü (hareket hâlinde). Android bilmediğinde 0 döndürebiliyor: 0 yalnız harita yönü için kullanılır.
    const gpsHeading = fix.heading !== undefined && fix.heading >= 0 && (fix.speed ?? 0) > 2 ? fix.heading : undefined;
    const course = gpsHeading !== undefined && gpsHeading !== 0 && (fix.speed ?? 0) > 3 ? gpsHeading : undefined;
    const angle = moved === undefined ? undefined : angleBetween(moved, next.bearing);
    const courseAngle = course === undefined ? undefined : angleBetween(course, next.bearing);
    // Ters yön: hareket yönü rotanın o noktadaki yönüyle 110°'den fazla çelişiyor (yanlış yöne çıkış, bölünmüş yolun
    // karşı şeridi). Yürürken sayılmaz (yayalar sık sık geri döner). Rotadan uzaklık küçük olsa da yeniden rota gerekir.
    // Rotadaki ilerleme de geriye gitmeli: keskin virajın tepesinde yön bir an ters görünse de ilerleme artar.
    // 36 km/sa altında hareket yönü her ölçümde bilinmez (10 m yol gerekir): arada telefonun yönü, o da yoksa önceki karar.
    const opposite = angle ?? courseAngle;
    const backwards = this.walking || (fix.accuracy ?? 0) > 30 || previous === null ? false : opposite === undefined ? undefined
      : opposite > 110 && next.along < previous.along - (angle === undefined ? 1 : 3);
    const deviation = poorFix ? undefined : this.deviation.update({
      now, offset: next.offset, accuracy: fix.accuracy ?? 15, speed: Math.max(0, fix.speed ?? this.speed),
      angle, course: courseAngle, backwards,
    });
    // Yakın mesafede fark edilen sapmada önce sunucuya sorulur; ekran ancak gerçekten çıkıldıysa "rota dışında" der.
    if (!deviation?.off) this.suspectSince = 0;
    else if (!this.suspectSince) this.suspectSince = now;
    const offRoute = deviation ? deviation.off && (deviation.sure || now - this.suspectSince > 2_500) : this.state.offRoute;
    const onRoute = deviation ? !deviation.off : !this.state.offRoute;
    if (onRoute) this.hint = next.segment;
    // Kötü ölçümde önceki karar sürer; tek sıçrama aracı çizgiden koparmaz.
    const matched = next.offset < matchLimit(this.walking, fix.accuracy) && (deviation ? !deviation.leaving && !deviation.off : !this.state.offRoute);

    // Kat edilen yol (yalnız güvenilir ölçümler). Sıçrama sınırı 250 m; ama GPS bir süre sustuysa (tünel) aradaki yol
    // hızla açıklanabildiği kadar sayılır (eskiden tünel sonrası her şey atılıyor, sürüş günlüğü eksik km yazıyordu).
    let travelled = this.state.travelledMeters;
    if (!poorFix) {
      const last = this.lastTripPoint;
      const step = last ? distanceMeters(last, fix) : 0;
      const gap = Math.max(0, (fix.at - this.lastTripAt) / 1000);
      const jumpLimit = this.walking ? 250 : Math.max(250, Math.min(5_000, gap * 45));
      if (!last || step > jumpLimit) { this.lastTripPoint = fix; this.lastTripAt = fix.at; }
      else if (step >= (this.walking ? 3 : 8)) { this.lastTripPoint = fix; this.lastTripAt = fix.at; travelled += step; }
    }
    if (!poorFix && typeof fix.speed === 'number' && Number.isFinite(fix.speed) && fix.speed >= 0) {
      this.speed = this.speed > 0 ? this.speed * 0.6 + fix.speed * 0.4 : fix.speed;
    }

    // Yön: GPS yönü (hareket hâlinde) ama rotadayken yolun yönüyle 60°'den fazla çelişiyorsa yolun yönü. Android
    // yönü bilmediğinde 0 (kuzey) döndürebiliyor; emülatörde harita sürüş boyunca kuzeye kilitli kalıyor, araç ekranda
    // aşağı/yana gidiyordu (2 Aralık). Rotadayken yanlış GPS yönü kamerayı çeviremez.
    const disagrees = gpsHeading !== undefined && angleBetween(gpsHeading, next.bearing) > 60;
    // Çizgiden ayrıldıysa rotanın yönü geçersizdir: gerçekten gidilen yön, yoksa telefonunki.
    const heading = matched ? (gpsHeading === undefined || disagrees ? next.bearing : gpsHeading)
      : moved ?? course ?? this.travelHeading ?? gpsHeading ?? next.bearing;
    // Yeniden rota için gidiş yönü: önce gerçekten kat edilen yolun yönü, yoksa (hareket hâlindeki) GPS yönü.
    this.travelHeading = moved ?? course ?? this.travelHeading;
    // Uyarlamalı süre: yalnız rotadayken ve iyi ölçümde tempo ölçülür; kalan süre her zaman düzeltilir.
    if (onRoute && !poorFix) this.pace.sample(fix.at, next.along, next.remainingSeconds, fix.speed);
    const arrived = next.arrived || this.passedEnd(previous, next) || this.parkedNearEnd(next, fix, now);
    const progress: NavProgress = {
      ...next, offRoute, matched, arrived, routeSeconds: next.remainingSeconds, remainingSeconds: this.pace.adjust(next.remainingSeconds),
    };
    this.realProgress = progress;
    this.emit({
      progress, offRoute, heading, travelledMeters: travelled, arrived, camera: this.upcomingCamera(next.along),
      estimated: false, pace: this.pace.pace.value,
    });
    if (arrived) { this.cancelTasks(); return this.state; }

    if (deviation?.confirmed) void this.reroute();
    else if (deviation?.leaving && !backwards) this.lookAhead(fix, now);
    else if (deviation && !deviation.off) {
      // Sürücü kendiliğinden rotaya döndü: bekleyen yeniden rota artık gereksiz (duraklı/elle istek sürer).
      if (this.task && !this.forced) { this.task.abort(); this.task = null; this.emit({ rerouting: false }); }
      this.dropScout();
      this.failures = 0;
      if (progress.along > this.firstTurnAt + 15 || now - this.adoptedAt > 60_000) { this.followed = true; this.ignored = 0; }
      this.maybeCheckFaster(progress);
    }
    return this.state;
  }

  /**
   * Rota sonu hızla geçildi: önceki konumda varışa < 150 m vardı, şimdi rotanın sonundayız (ilerleme sona kırpıldı) ve
   * hâlâ yakındayız. 1 sn'lik GPS aralığında 50+ km/sa ile 40 m'lik varış eşiği atlanabiliyordu.
   */
  private passedEnd(previous: NavProgress | null, next: NavProgress) {
    return previous !== null && !previous.offRoute && previous.remainingMeters < 150 && next.remainingMeters < 5 && next.offset < 200;
  }

  /** Araç hedefe 120 m içinde 25 sn duruyor: park etti (rota sonu çoğu zaman otoparkın değil yolun üstünde). */
  private parkedNearEnd(next: NavProgress, fix: Fix, now: number) {
    if (this.options.autoArrive === false || this.walking || next.remainingMeters > 250 || (fix.accuracy ?? 0) > 50
      || distanceMeters(fix, this.options.destination) > PARKED_NEAR_M || (fix.speed ?? 0) >= 1) {
      this.parkedSince = 0;
      return false;
    }
    if (!this.parkedSince) this.parkedSince = now;
    return now - this.parkedSince >= PARKED_MS;
  }

  /**
   * TÜNEL MODU: GPS susunca (tünel, alt geçit, kapalı otopark girişi) son güvenilir hızla rota boyunca konumu tahmin
   * eder ve ilerlemeyi yayınlar (manevra kartı, dönüş anonsları, kalan süre sürer). Ekran saniyede bir çağırır; gerçek
   * konum gelince her şey ona oturur (oturtma son GERÇEK ilerlemeden yapılır). Koşullar: araç/bisiklet, rotada
   * (son konum rotaya ≤ 35 m, doğruluk ≤ 40 m), hız ≥ 18 km/sa, GPS ≥ 2,5 sn sessiz; en çok 2 dk ve 3 km; varışa 30 m
   * kala durur (sahte varış yok). Tahmin yoksa null.
   */
  estimate(): { point: GeoPoint; heading: number; speed: number } | null {
    const now = this.now();
    const real = this.realProgress;
    const fix = this.lastFix;
    const silent = now - this.lastFixAt;
    const usable = !this.stopped && !this.state.arrived && !this.state.rerouting && !this.walking && real !== null && fix !== undefined
      && !real.offRoute && real.matched !== false && real.offset <= 35 && (fix.accuracy ?? 0) <= 40 && this.speed >= ESTIMATE_MIN_SPEED
      && silent >= ESTIMATE_AFTER_MS && silent <= ESTIMATE_MAX_MS;
    if (!usable || !real) {
      if (this.state.estimated && silent > ESTIMATE_MAX_MS) this.emit({ estimated: false });
      return null;
    }
    const model = this.state.model;
    const along = Math.min(model.total - 30, real.along + Math.min(ESTIMATE_MAX_M, (this.speed * silent) / 1000));
    if (along <= real.along) return null;
    const { point, segment } = pointAt(model, along);
    const base = progressAt(model, along, point, segment, 0);
    const progress: NavProgress = {
      ...base, arrived: false, offRoute: false, matched: true, estimated: true,
      routeSeconds: base.remainingSeconds, remainingSeconds: this.pace.adjust(base.remainingSeconds),
    };
    this.emit({ progress, estimated: true, heading: base.bearing, camera: this.upcomingCamera(along) });
    return { point, heading: base.bearing, speed: this.speed };
  }

  /**
   * ROTA ÖNİZLEMESİ: ilerlemeyi rotanın `along` metresine koyar (routing/preview.previewStep). Oturtma, rotadan çıkış,
   * yeniden rota ve tempo öğrenme çalışmaz; ağa istek gitmez. Haritada gösterilecek konumu döndürür.
   */
  preview(along: number): { point: GeoPoint; heading: number } | null {
    if (this.stopped) return null;
    const model = this.state.model;
    const target = Math.max(0, Math.min(model.total, along));
    const { point, segment } = pointAt(model, target);
    const progress: NavProgress = { ...progressAt(model, target, point, segment, 0), offRoute: false, matched: true };
    this.emit({ progress, offRoute: false, heading: progress.bearing, arrived: progress.arrived, travelledMeters: target,
      estimated: false, camera: progress.arrived ? undefined : this.upcomingCamera(target) });
    return { point, heading: progress.bearing };
  }

  /** Yolculuğun ölçülen temposu (varışta kişisel tempoyu güncellemek için); kısa yolculukta undefined. */
  get tripPace() { return this.pace.tripPace; }

  /**
   * Gerçek hareket yönü: son referans konumdan en az MOVE_MIN_M uzaklaşınca ölçülür (GPS'in kendi yön bilgisi düşük
   * hızda ve Android'de güvenilmez). Uzun ara (tünel, duraklama) varsa referans sıfırlanır. Ölçüm yoksa undefined.
   */
  private trackMovement(fix: Fix) {
    if ((fix.accuracy ?? 0) > 30) return undefined;
    const from = this.moveFrom;
    if (!from || fix.at - from.at > MOVE_MAX_MS) { this.moveFrom = fix; return undefined; }
    if (distanceMeters(from, fix) < Math.max(MOVE_MIN_M, (fix.accuracy ?? 0) * 0.8)) return undefined;
    this.moveFrom = fix;
    return bearingBetween(from, fix);
  }

  /** Önündeki ara duraklar ve varış. */
  private remainingStops(along: number) {
    return this.stops
      .map((point) => ({ point, along: locate(this.state.model, point).along }))
      .filter((item) => item.along > along + 50)
      .sort((a, b) => a.along - b.along).map(({ point }) => point);
  }

  /** Sapma şüphesi: karar beklenirken rota şimdiden istenir (en çok 6 sn'de bir). Kullanılmazsa hiçbir şey değişmez. */
  private lookAhead(fix: Fix, now: number) {
    if (this.walking || this.scout || this.task || this.failures || now < this.nextScout || now < this.nextReroute || this.travelHeading === undefined) return;
    this.nextScout = now + SCOUT_GAP_MS;
    const controller = new AbortController();
    const along = this.state.progress?.along ?? 0;
    const results = this.plan([this.startPoint(fix), ...this.remainingStops(along), this.options.destination], this.options.mode, this.options.avoidTolls, controller.signal, this.travelHeading);
    results.catch(() => undefined);
    this.scout = { results, controller, at: now, from: fix };
  }

  private dropScout() {
    this.scout?.controller.abort();
    this.scout = null;
  }

  /** Önden istenen rota hâlâ geçerliyse adayları: araç bu arada başka sokağa girmediyse ve istek taze ise. */
  private async scouted(controller: AbortController) {
    const scout = this.scout;
    this.scout = null;
    if (!scout) return undefined;
    controller.signal.addEventListener('abort', () => scout.controller.abort());
    if (this.now() - scout.at > SCOUT_FRESH_MS) { scout.controller.abort(); return undefined; }
    const results = await scout.results;
    return results.some((route) => { const start = this.startOf(route); return start.offset < 25 && !start.back; }) ? results : undefined;
  }

  /** Rotadan çıkınca (ya da `force`) bulunduğun yerden varışa yeniden hesaplar. Ağ yoksa eski rotada kalınır. */
  async reroute(force = false, extraStops: GeoPoint[] = []) {
    const fix = this.lastFix;
    const now = this.now();
    if (this.stopped || !fix || now - fix.at >= 15_000) return false;
    if (!force && (this.task || now < this.nextReroute)) return false;
    this.task?.abort();
    this.verifyTask?.abort();
    const controller = new AbortController();
    this.task = controller;
    this.forced = force;
    if (!force && this.adoptedAt && !this.followed) this.ignored += 1;
    if (force) this.emit({ rerouting: true, fasterRoute: undefined });
    const busy = force ? undefined : setTimeout(() => { if (this.task === controller && !this.stopped) this.emit({ rerouting: true, fasterRoute: undefined }); }, BUSY_AFTER_MS);
    try {
      const along = this.state.progress?.along ?? 0;
      const ahead = [...this.remainingStops(along), ...extraStops];
      const heading = this.walking ? undefined : this.travelHeading;
      if (force) this.dropScout();
      const asked = this.scout?.from ?? fix;
      let results = await this.scouted(controller) ?? await this.plan([this.startPoint(this.lastFix ?? fix), ...ahead, this.options.destination], this.options.mode, this.options.avoidTolls, controller.signal, heading);
      if (controller.signal.aborted || this.stopped) return false;
      let route = this.pick(results);
      // Cevap gelene kadar araç yeni rotayı da geçip gittiyse eski cevapla uğraştırma: şu anki yerden bir kez daha sor.
      if (route && !force && distanceMeters(asked, this.lastFix ?? asked) > 15 && this.movingAway(route)) {
        const again = await this.plan([this.startPoint(this.lastFix ?? fix), ...ahead, this.options.destination], this.options.mode, this.options.avoidTolls, controller.signal, this.travelHeading).catch(() => undefined);
        if (controller.signal.aborted || this.stopped) return false;
        const fresh = again && this.pick(again);
        if (again && fresh && this.startOf(fresh).offset < this.startOf(route).offset) { results = again; route = fresh; }
      }
      if (!route) { this.retryLater(); return false; }
      this.failures = 0;
      // Sunucu zaten üstünde olduğun yolu verdi: harita, ses ve kalan süre oynamaz.
      const rest = force ? undefined : this.remaining();
      if (rest && staysOn(rest, this.fromHere(route))) {
        this.nextReroute = this.now() + SAME_ROUTE_GAP_MS;
        this.deviation.calm(this.now());
        this.suspectSince = 0;
        if (this.state.offRoute) this.emit({ offRoute: false, progress: this.state.progress && { ...this.state.progress, offRoute: false } });
        return false;
      }
      this.stops = ahead;
      this.nextReroute = this.now() + REROUTE_GAP_MS;
      this.adopt(route);
      this.adoptedAt = this.now();
      this.followed = false;
      this.firstTurnAt = (this.state.progress?.along ?? 0) + this.startOf(route).toTurn;
      void this.refine(route, results);
      return true;
    } catch {
      if (!controller.signal.aborted) this.retryLater();
      return false;
    } finally {
      clearTimeout(busy);
      if (this.task === controller) { this.task = null; this.emit({ rerouting: false }); }
    }
  }

  private retryLater() {
    this.nextReroute = this.now() + RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)];
    this.failures += 1;
  }

  /** İstek gidip gelene kadar araç ilerler: rota birkaç metre ileriden istenir ki ilk dönüş geçilmiş olmasın. */
  private startPoint(fix: Fix): GeoPoint {
    if (this.walking || this.travelHeading === undefined || this.speed < 5 || (fix.accuracy ?? 0) > 30) return fix;
    return pointAhead(fix, this.travelHeading, Math.min(LEAD_MAX_M, this.speed * LEAD_S));
  }

  /** Rotanın önümüzde kalan bölümü (yol ölçüsüyle). */
  private remaining() {
    const at = this.realProgress;
    if (!at || this.state.route.coordinates.length < 2) return undefined;
    return routeFrom(this.state.route, at.snapped, at.segment, at.along, at.routeSeconds ?? at.remainingSeconds);
  }

  /** Adayın şu anki yerden sonrası: sunucu başlangıcı geriye oturtmuş ya da araç bu arada ilerlemiş olabilir. */
  private fromHere(route: CalculatedRoute) {
    const fix = this.lastFix;
    if (!fix || route.coordinates.length < 2) return route;
    const at = locate(buildNav(route), fix, 0, { heading: fix.heading, speed: fix.speed });
    return at.along < 5 || at.offset > 60 ? route : routeFrom(route, at.snapped, at.segment, at.along, at.remainingSeconds);
  }

  /** Rotanın başı sürücüye göre nasıl? Yola uzaklık, geri döndürüyor mu, ilk gerçek dönüşe kaç metre. */
  private startOf(route: CalculatedRoute) {
    const fix = this.lastFix;
    if (!fix) return { offset: 0, back: false, toTurn: Number.POSITIVE_INFINITY };
    let along = 0;
    let offset = Number.POSITIVE_INFINITY;
    let at = 0;
    let bearing = 0;
    for (let index = 0; index + 1 < route.coordinates.length && along < 400; index += 1) {
      const [a, b] = [route.coordinates[index], route.coordinates[index + 1]];
      const length = distanceMeters(a, b);
      const projected = projectOnSegment(fix, a, b);
      if (length > 1 && projected.distance < offset) { offset = projected.distance; at = along + length * projected.t; bearing = bearingBetween(a, b); }
      along += length;
    }
    let toTurn = Number.POSITIVE_INFINITY;
    let uTurn = false;
    let start = 0;
    for (const step of route.steps) {
      if (start > at + 1 && (step.cue === 'u-turn' || isTurnCue(step.cue))) { toTurn = start - at; uTurn = step.cue === 'u-turn'; break; }
      start += step.distanceMeters;
    }
    const back = this.travelHeading !== undefined && offset < 40 && angleBetween(this.travelHeading, bearing) > 110;
    return { offset, back: back || (uTurn && toTurn < 400), toTurn };
  }

  /** Araç, yeni gelen rotanın çizgisinden de uzaklaşmış mı? */
  private movingAway(route: CalculatedRoute) {
    return !this.walking && this.speed > 3 && this.startOf(route).offset > Math.max(35, (this.lastFix?.accuracy ?? 0) * 1.5);
  }

  /** Adaylardan sürücünün şu anki yerine, hızına ve yönüne en uygun olanı. */
  private pick(results: CalculatedRoute[]): CalculatedRoute | undefined {
    const usable = results.filter((route) => route.coordinates.length > 1);
    if (usable.length < 2 || this.walking) return usable[0];
    const rest = this.remaining();
    let best: CalculatedRoute | undefined;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const route of usable) {
      const own = route.roads?.score ?? route.durationSeconds;
      const { back, toTurn } = this.startOf(route);
      let score = own;
      if (back) score += TURN_BACK_S + this.ignored * IGNORED_S;
      else if (this.speed > 4 && toTurn < this.speed * REACT_S) score += UNREACHABLE_S;
      // Kullanıcının üstünde olduğu (belki elle seçtiği) yola dönen aday, eşit sayılacak kadar yakınsa kalsın.
      if (rest) score -= Math.min(90, own * 0.04) * sharedTail(rest, route);
      if (score < bestScore) { best = route; bestScore = score; }
    }
    return best;
  }

  /**
   * Alınan rotayı arka planda gerçek yol kayıtlarıyla doğrular (toprak yol OSRM yanıtında görünmez). Belirgin daha iyisi
   * çıkarsa ve ayrım noktası yeterince ilerideyse ona geçilir; yakındaki dönüşler asla değişmez.
   */
  private async refine(adopted: CalculatedRoute, results: CalculatedRoute[]) {
    if (!this.verify || this.options.mode !== 'Araç' || results.length < 2) return;
    const controller = new AbortController();
    this.verifyTask?.abort();
    this.verifyTask = controller;
    try {
      const list = await this.verify([adopted, ...results.filter((route) => route !== adopted)], this.options.destination, controller.signal);
      const best = list[0];
      const own = list.find((route) => route.coordinates === adopted.coordinates);
      if (controller.signal.aborted || this.stopped || this.task || this.state.route !== adopted || !best || !own || best === own) return;
      const split = splitRoutes(own, best);
      if (!split || compareRoutes(own, best, this.options.destination, split).score > -45) return;
      const along = this.state.progress?.along ?? 0;
      if (split.from - along < Math.max(250, this.speed * 12) || this.startOf(best).back) return;
      this.adopt(best);
      this.adoptedAt = this.now();
    } catch { /* doğrulama isteğe bağlı */ } finally {
      if (this.verifyTask === controller) this.verifyTask = null;
    }
  }

  /** Yol üstünden durak ekle (akaryakıt, mola…): yeni durakla hemen yeniden hesaplanır. */
  addStops(points: GeoPoint[]) { return this.reroute(true, points); }

  /** Ara durağı çıkar (40 m içindeki durak sayılır) ve kalan duraklarla hemen yeniden hesapla. */
  removeStop(point: GeoPoint) {
    const before = this.stops.length;
    this.stops = this.stops.filter((stop) => distanceMeters(stop, point) > 40);
    if (this.stops.length === before) return Promise.resolve(false);
    return this.reroute(true);
  }

  /** Henüz geçilmemiş ara duraklar (rota sırasıyla). */
  get upcomingStops() { return this.remainingStops(this.state.progress?.along ?? 0); }

  private adopt(route: CalculatedRoute) {
    this.hint = 0;
    this.realProgress = null;
    this.pace.resetSegment();
    this.deviation.reset(!this.walking && this.speed > 3);
    this.dropScout();
    this.suspectSince = 0;
    this.dismissed = undefined;
    const model = buildNav(route);
    // Yeni rotadaki yer hemen bilinir: ekran bir an "konum alınıyor"a düşmez, ilk dönüş bir GPS anı erken okunur.
    const fix = this.lastFix;
    let progress: NavProgress | null = null;
    if (fix && this.now() - fix.at < 5_000 && (fix.accuracy ?? 0) <= POOR_FIX_M) {
      const next = locate(model, fix, 0, { heading: fix.heading, speed: fix.speed });
      this.hint = next.segment;
      progress = { ...next, arrived: false, offRoute: false, matched: next.offset < matchLimit(this.walking, undefined), routeSeconds: next.remainingSeconds, remainingSeconds: this.pace.adjust(next.remainingSeconds) };
      this.realProgress = progress;
    }
    this.state = { ...this.state, route, model, progress, offRoute: false, revision: this.state.revision + 1, fasterRoute: undefined };
    this.locateCameras();
    this.emit({ camera: this.upcomingCamera(progress?.along ?? 0) });
  }

  // ---- Radar
  /** Rota boyunca bulunan hız kameraları (cameras.ts). Rotaya 45 m'den uzak olanlar (karşı yol, paralel yol) atılır. */
  setCameras(cameras: SpeedCamera[]) {
    this.rawCameras = cameras;
    this.locateCameras();
    this.emit({ camera: this.upcomingCamera(this.state.progress?.along ?? 0) });
  }

  private locateCameras() {
    this.cameras = this.rawCameras.flatMap((camera) => {
      const at = locate(this.state.model, camera.point);
      return at.offset <= CAMERA_NEAR_M ? [{ ...camera, along: at.along }] : [];
    }).sort((a, b) => a.along - b.along);
  }

  get cameraCount() { return this.cameras.length; }

  /** Rotadaki bütün radarlar, rota başından uzaklıklarıyla (navigasyon ekranının "önündeki yol" şeridi için). */
  get cameraList(): Array<{ key: string; along: number; maxspeed?: number; point: GeoPoint }> {
    return this.cameras.map((camera) => ({ key: camera.id ?? 'along-' + Math.round(camera.along), along: camera.along, maxspeed: camera.maxspeed, point: camera.point }));
  }

  private upcomingCamera(along: number): UpcomingCamera | undefined {
    if (this.walking) return undefined;
    const ahead = this.cameras.find((camera) => camera.along > along - 10);
    if (!ahead) return undefined;
    const distance = ahead.along - along;
    return distance <= CAMERA_WARN_M
      ? { key: ahead.id ?? 'along-' + Math.round(ahead.along), distance: Math.max(0, distance), maxspeed: ahead.maxspeed } : undefined;
  }

  // ---- Daha hızlı yol
  private maybeCheckFaster(progress: NavProgress) {
    const enabled = this.options.checkFasterRoutes ?? this.options.mode === 'Araç';
    const now = this.now();
    if (!enabled || this.fasterTask || this.task || this.state.fasterRoute || now < this.nextFasterCheck) return;
    if (progress.remainingMeters < 5_000 || progress.remainingSeconds < 10 * 60) return;
    this.nextFasterCheck = now + FASTER_EVERY_MS;
    const fix = this.lastFix;
    if (!fix) return;
    const controller = new AbortController();
    this.fasterTask = controller;
    const ahead = this.remainingStops(progress.along);
    this.plan([fix, ...ahead, this.options.destination], this.options.mode, this.options.avoidTolls, controller.signal, this.travelHeading).then((results) => {
      const candidate = results[0];
      const rest = this.remaining();
      if (!candidate || !rest || controller.signal.aborted || this.stopped || this.task) return;
      // Yalnız ayrıldıkları kesim karşılaştırılır: aynı yolun iki tahmini arasındaki fark "daha hızlı yol" sayılmaz.
      const next = this.fromHere(candidate);
      const split = splitRoutes(rest, next);
      if (!split || (this.dismissed && sharedTail(this.dismissed, next) > 0.98)) return;
      const difference = compareRoutes(rest, next, this.options.destination, split);
      const saved = -difference.seconds;
      if (saved >= FASTER_MIN_SAVING_S && saved >= rest.durationSeconds * 0.08 && difference.score < 0) {
        this.emit({ fasterRoute: { route: candidate, savedSeconds: saved } });
      }
    }).catch(() => undefined).finally(() => { if (this.fasterTask === controller) this.fasterTask = null; });
  }

  acceptFasterRoute() {
    const offer = this.state.fasterRoute;
    if (offer) this.adopt(offer.route);
  }

  dismissFasterRoute() {
    if (!this.state.fasterRoute) return;
    // Reddedilen yol aynı yolculukta yeniden önerilmez.
    this.dismissed = this.state.fasterRoute.route;
    this.emit({ fasterRoute: undefined });
  }

  private cancelTasks() {
    this.dropScout();
    this.task?.abort();
    this.task = null;
    this.verifyTask?.abort();
    this.verifyTask = null;
    this.fasterTask?.abort();
    this.fasterTask = null;
  }

  stop() {
    this.stopped = true;
    this.cancelTasks();
    this.listeners.clear();
  }
}
