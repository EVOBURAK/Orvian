import { buildNav, isOffRoute, locate } from './engine';
import type { NavModel, NavProgress } from './engine';
import { bearingBetween, distanceMeters } from './geo';
import type { GeoPoint } from './geo';
import { calculateRoutes, sameCorridor } from './planner';
import type { CalculatedRoute, RouteMode } from './types';

/*
 * NAVİGASYON OTURUMU — React'siz durum makinesi. Ekran yalnız `update(konum)` çağırır ve `subscribe` ile durumu çizer.
 * Eskiden bu mantık MapScreen'de bir useEffect + bir düzine useRef olarak duruyordu; test edilemiyor, ekrandan ayrı
 * çalışamıyordu. Kararlar aynen korundu (sahada ayarlanmış eşikler):
 *  - Zayıf GPS (doğruluk > 80 m) rotadan çıkış kararı verdirmez.
 *  - Rotadan çıkış (6 Aralık 2026'da hızlandı): en az 3 ölçüm VE 4 sn dışarıda; rotadan çok uzaksa ya da rotanın tersine
 *    gidiliyorsa 2 ölçüm VE 2 sn. Yeniden rotalar arası en az 8 sn (zorlanmadıkça). Eskiden 3 ölçüm / 5 sn / 15 sn.
 *  - Yeniden rota gidiş yönüyle istenir: servis başlangıcı karşı şeride oturtup "U dönüşü yap" demesin.
 *  - Ters yön: araç/bisiklet rotanın tersine gidiyorsa (hareket yönü rota yönüyle >110°) rotadan çıkmış sayılır.
 *  - Kat edilen yol: araçta ≥ 8 m, yürürken ≥ 3 m adımlar; 250 m'den büyük sıçrama sayılmaz.
 * Yeni:
 *  - Radar: rotaya 45 m'den yakın hız kameraları; araçta 800 m kala uyarı (o kameranın hız sınırıyla).
 *  - Daha hızlı yol: araçta ilk kontrol 3. dakikada, sonra 5 dk'da bir; en az 3 dk VE %8 kazanç ve farklı güzergâhsa önerilir.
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
  /** Test için saat. */
  now?: () => number;
  /** Daha hızlı yol kontrolü (varsayılan: araçta açık). */
  checkFasterRoutes?: boolean;
};

const POOR_FIX_M = 80;
const OFF_ROUTE_SAMPLES = 3;
const OFF_ROUTE_MS = 4_000;
const CLEAR_OFF_SAMPLES = 2;
const CLEAR_OFF_MS = 2_000;
const REROUTE_GAP_MS = 8_000;
/** Hareket yönü için son iki konum arasında gereken en az yol ve en çok süre. */
const MOVE_MIN_M = 10;
const MOVE_MAX_MS = 10_000;
const CAMERA_NEAR_M = 45;
const CAMERA_WARN_M = 800;
const FASTER_FIRST_MS = 3 * 60_000;
const FASTER_EVERY_MS = 5 * 60_000;
const FASTER_MIN_SAVING_S = 180;

export class NavigationSession {
  private options: SessionOptions;
  private now: () => number;
  private plan: NonNullable<SessionOptions['planner']>;
  private state: SessionState;
  private listeners = new Set<(state: SessionState) => void>();
  private stops: GeoPoint[];
  private hint = 0;
  private lastFixAt = 0;
  private offCount = 0;
  private offSince = 0;
  private lastReroute = 0;
  private task: AbortController | null = null;
  private lastTripPoint?: GeoPoint;
  private lastFix?: Fix;
  /** Hareket yönünü ölçmek için son konum (her ölçümde değil, en az MOVE_MIN_M uzaklaşınca güncellenir). */
  private moveFrom?: Fix;
  private travelHeading?: number;
  private clearlyOff = false;
  private cameras: Array<SpeedCamera & { along: number }> = [];
  private rawCameras: SpeedCamera[] = [];
  private nextFasterCheck: number;
  private fasterTask: AbortController | null = null;
  private stopped = false;

  constructor(options: SessionOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.plan = options.planner ?? ((points, mode, avoidTolls, signal, heading) => calculateRoutes(points, mode, avoidTolls, signal, { alternatives: false, heading }));
    this.stops = [...(options.stops ?? [])];
    const start = this.now();
    this.nextFasterCheck = start + FASTER_FIRST_MS;
    this.state = {
      route: options.route, model: buildNav(options.route), revision: 0, progress: null, offRoute: false, rerouting: false,
      arrived: false, heading: 0, startedAt: start, travelledMeters: 0,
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
    const previous = this.state.progress;
    const seconds = this.lastFixAt ? (now - this.lastFixAt) / 1000 : 1;
    this.lastFixAt = now;
    const next = locate(this.state.model, fix, this.hint, { previousAlong: previous?.along, heading: fix.heading, speed: fix.speed, seconds });
    const poorFix = (fix.accuracy ?? 0) > POOR_FIX_M;
    const moved = this.trackMovement(fix);
    // Ters yön: hareket yönü rotanın o noktadaki yönüyle 110°'den fazla çelişiyor (yanlış yöne çıkış, bölünmüş yolun
    // karşı şeridi). Yürürken sayılmaz (yayalar sık sık geri döner). Rotadan uzaklık küçük olsa da yeniden rota gerekir.
    // Rotadaki ilerleme de geriye gitmeli: keskin virajın tepesinde yön bir an ters görünse de ilerleme artar.
    const wrongWay = !this.walking && moved !== undefined && (fix.accuracy ?? 0) <= 30
      && previous !== null && next.along < previous.along - 3
      && Math.abs(((moved - next.bearing + 540) % 360) - 180) > 110;
    const outside = isOffRoute(next, fix.accuracy, this.walking, this.state.offRoute);
    const offRoute = poorFix ? this.state.offRoute : outside || wrongWay;
    this.clearlyOff = !poorFix && (wrongWay || next.offset > (this.walking ? 90 : 140) + Math.min(60, fix.accuracy ?? 0));
    if (!offRoute) this.hint = next.segment;

    // Kat edilen yol (yalnız güvenilir ölçümler).
    let travelled = this.state.travelledMeters;
    if (!poorFix) {
      const last = this.lastTripPoint;
      const step = last ? distanceMeters(last, fix) : 0;
      if (!last || step > 250) this.lastTripPoint = fix;
      else if (step >= (this.walking ? 3 : 8)) { this.lastTripPoint = fix; travelled += step; }
    }

    // Yön: GPS yönü (hareket hâlinde) ama rotadayken yolun yönüyle 60°'den fazla çelişiyorsa yolun yönü. Android
    // yönü bilmediğinde 0 (kuzey) döndürebiliyor; emülatörde harita sürüş boyunca kuzeye kilitli kalıyor, araç ekranda
    // aşağı/yana gidiyordu (2 Aralık). Rotadayken yanlış GPS yönü kamerayı çeviremez.
    const gpsHeading = fix.heading !== undefined && fix.heading >= 0 && (fix.speed ?? 0) > 2 ? fix.heading : undefined;
    const disagrees = gpsHeading !== undefined && Math.abs(((gpsHeading - next.bearing + 540) % 360) - 180) > 60;
    const heading = gpsHeading === undefined || (!offRoute && disagrees) ? next.bearing : gpsHeading;
    // Yeniden rota için gidiş yönü: önce gerçekten kat edilen yolun yönü, yoksa (hareket hâlindeki) GPS yönü. Android'in
    // bilinmeyen yön için verdiği 0 kullanılmaz.
    this.travelHeading = moved ?? (gpsHeading !== undefined && gpsHeading !== 0 && (fix.speed ?? 0) > 3 ? gpsHeading : this.travelHeading);
    const progress = { ...next, offRoute };
    this.emit({ progress, offRoute, heading, travelledMeters: travelled, arrived: next.arrived, camera: this.upcomingCamera(next.along) });
    if (next.arrived) { this.cancelTasks(); return this.state; }

    if (offRoute && !poorFix) {
      this.offCount += 1;
      if (!this.offSince) this.offSince = now;
      const [samples, wait] = this.clearlyOff ? [CLEAR_OFF_SAMPLES, CLEAR_OFF_MS] : [OFF_ROUTE_SAMPLES, OFF_ROUTE_MS];
      if (this.offCount >= samples && now - this.offSince >= wait) void this.reroute();
    } else if (!offRoute) {
      this.offCount = 0;
      this.offSince = 0;
      this.maybeCheckFaster(progress);
    }
    return this.state;
  }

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

  /** Rotadan çıkınca (ya da `force`) bulunduğun yerden varışa yeniden hesaplar. Ağ yoksa eski rotada kalınır. */
  async reroute(force = false, extraStops: GeoPoint[] = []) {
    const fix = this.lastFix;
    const now = this.now();
    if (this.stopped || !fix || now - fix.at >= 15_000) return false;
    if (!force && (this.task || now - this.lastReroute < REROUTE_GAP_MS)) return false;
    this.task?.abort();
    const controller = new AbortController();
    this.task = controller;
    this.lastReroute = now;
    this.emit({ rerouting: true, fasterRoute: undefined });
    try {
      const along = this.state.progress?.along ?? 0;
      const ahead = [...this.remainingStops(along), ...extraStops];
      const heading = this.walking ? undefined : this.travelHeading;
      const results = await this.plan([fix, ...ahead, this.options.destination], this.options.mode, this.options.avoidTolls, controller.signal, heading);
      const route = results[0];
      if (!route || route.coordinates.length < 2 || controller.signal.aborted || this.stopped) return false;
      this.stops = ahead;
      this.adopt(route);
      return true;
    } catch {
      return false;
    } finally {
      if (this.task === controller) { this.task = null; this.emit({ rerouting: false }); }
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
    this.offCount = 0;
    this.offSince = 0;
    const model = buildNav(route);
    this.state = { ...this.state, route, model, progress: null, offRoute: false, revision: this.state.revision + 1, fasterRoute: undefined };
    this.locateCameras();
    this.emit({});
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
  get cameraList(): Array<{ key: string; along: number; maxspeed?: number }> {
    return this.cameras.map((camera) => ({ key: camera.id ?? 'along-' + Math.round(camera.along), along: camera.along, maxspeed: camera.maxspeed }));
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
      const current = this.state.progress;
      if (!candidate || !current || controller.signal.aborted || this.stopped || this.state.rerouting) return;
      const saved = current.remainingSeconds - candidate.durationSeconds;
      // Aynı güzergâh ise öneri değil (yalnız tahmin farkı).
      const remaining = { ...this.state.route, coordinates: this.state.model.coords.slice(current.segment), distanceMeters: current.remainingMeters };
      if (saved >= FASTER_MIN_SAVING_S && saved >= current.remainingSeconds * 0.08 && !sameCorridor(remaining, candidate)) {
        this.emit({ fasterRoute: { route: candidate, savedSeconds: saved } });
      }
    }).catch(() => undefined).finally(() => { if (this.fasterTask === controller) this.fasterTask = null; });
  }

  acceptFasterRoute() {
    const offer = this.state.fasterRoute;
    if (offer) this.adopt(offer.route);
  }

  dismissFasterRoute() {
    if (this.state.fasterRoute) this.emit({ fasterRoute: undefined });
  }

  private cancelTasks() {
    this.task?.abort();
    this.task = null;
    this.fasterTask?.abort();
    this.fasterTask = null;
  }

  stop() {
    this.stopped = true;
    this.cancelTasks();
    this.listeners.clear();
  }
}
