import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { glyphFor } from '../components/navigation/navFormat';
import type { Glyph } from '../components/navigation/navFormat';
import type { NavProgress } from '../routing';
import { localNumber, localTimeUnit, maneuverDistance } from '../i18n/routeUnits';
import type { LocationFix } from './currentLocation';
import { notifyArrivalInBackground } from './pushNotifications';
import { t } from '../i18n';

/*
 * DİNAMİK ADA / KİLİT EKRANI (iOS Live Activity) — 1 Aralık 2026.
 *
 * Navigasyon sürerken sıradaki manevra (ok, mesafe, yol adı), varış saati, kalan süre ve ilerleme Dinamik Ada'da ve
 * kilit ekranında görünür. Yerel parçalar:
 *   modules/veyora-live-activity  — ActivityKit köprüsü (Expo yerel modülü: başlat / güncelle / bitir)
 *   targets/navigation-activity   — SwiftUI görünümü (Dinamik Ada kompakt/genişletilmiş/minimal + kilit ekranı)
 *
 * Bu modül rota oturumundan gelen durumu işler; konum ve Live Activity render döngüsünü beklemez.
 */

/** Swift tarafındaki `NavStateRecord` ile aynı alanlar. */
export type LiveNavState = {
  /** SF Symbols adı (ör. "arrow.turn.up.left"). */
  symbol: string;
  /** "300 m", "1,2 km", "Şimdi". */
  distance: string;
  /** Gidilecek yol ya da talimat. */
  street: string;
  /** Varış saati "20:43". */
  eta: string;
  /** Kalan süre "10 dk". */
  remaining: string;
  /** Kalan yol "6 km". */
  left: string;
  /** Yolculuk ilerlemesi 0…1. */
  progress: number;
  now: boolean;
  arrived: boolean;
  /** "Yeni rota", "GPS zayıf" gibi durum (varsa manevra yerine gösterilir). */
  status?: string;
};

/** Yol göstermenin kesildiği anlar. Metinleri seçili dilde burada kurulur; widget dil bilmez. */
export type LiveTrouble = 'gps' | 'tunnel' | 'reroute' | 'offRoute';
const troubleTitle = (trouble: LiveTrouble) => trouble === 'gps' ? t('GPS zayıf') : trouble === 'tunnel' ? t('Tünel')
  : trouble === 'reroute' ? t('Yeni rota') : t('Rota dışında');
/** `distance`: Dinamik Ada'nın dar hâlindeki kısa yazı. */
function troubleState(trouble: LiveTrouble | undefined, title: string) {
  const route = trouble === 'reroute' || trouble === 'offRoute';
  return { symbol: route ? 'arrow.clockwise' : 'location.slash', distance: route ? t('Rota') : 'GPS',
    street: route ? t('Rota yeniden hesaplanıyor…') : t('Güncel konum bekleniyor'), now: false, status: title };
}

type NavigationEvent = {
  onNavigationLocation: LocationFix & { sessionId: string };
  onNavigationLocationUnavailable: { sessionId: string };
};

type Subscription = { remove(): void };

type NativeLiveActivity = {
  syncCarPlay?(id:string, destination:string, route:number[], state:LiveNavState, meters:number, seconds:number, turn:number):Promise<void>;
  endCarPlay?(id:string):Promise<void>;
  isSupported(): boolean;
  startNavigationActivity?(sessionId: string, destination: string, state: LiveNavState): Promise<boolean>;
  updateNavigationActivity?(sessionId: string, state: LiveNavState): Promise<void>;
  endNavigationActivity?(sessionId: string, state: LiveNavState, immediate: boolean): Promise<void>;
  startNavigationLocation?(sessionId: string, driving: boolean): Promise<boolean>;
  stopNavigationLocation?(sessionId: string): Promise<void>;
  addListener?<Event extends keyof NavigationEvent>(event: Event, listener: (event: NavigationEvent[Event]) => void): Subscription;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeLiveActivity>('VeyoraLiveActivity') : null;

/** Kavşak çizimi (Glyph) → SF Symbols adı. */
export function symbolFor(glyph: Glyph): string {
  if (glyph.kind === 'roundabout') return 'arrow.triangle.turn.up.right.circle.fill';
  if (glyph.kind === 'icon') {
    switch (glyph.icon) {
      case 'flag': return 'flag.checkered';
      case 'return-down-back': return 'arrow.uturn.left';
      case 'boat': return 'ferry.fill';
      case 'navigate': return 'location.north.fill';
      default: return 'arrow.up';
    }
  }
  const angle = glyph.angle;
  if (angle <= -120) return 'arrow.turn.down.left';
  if (angle >= 120) return 'arrow.turn.down.right';
  if (angle <= -60) return 'arrow.turn.up.left';
  if (angle >= 60) return 'arrow.turn.up.right';
  if (angle <= -10) return 'arrow.up.left';
  if (angle >= 10) return 'arrow.up.right';
  return 'arrow.up';
}

const clock = (seconds: number) => {
  const at = new Date(Date.now() + Math.max(0, seconds) * 1000);
  return String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
};
const minutesText = (seconds: number) => {
  const minutes = Math.max(0, Math.round(seconds / 60));
  const hour = ' ' + localTimeUnit('sa'), minute = ' ' + localTimeUnit('dk');
  return minutes >= 60 ? Math.floor(minutes / 60) + hour + ' ' + (minutes % 60) + minute : minutes + minute;
};
const kmText = (meters: number) => meters < 1000 ? Math.round(meters / 10) * 10 + ' m'
  : (meters < 10_000 ? localNumber((meters / 1000).toFixed(1).replace('.', ',')) : String(Math.round(meters / 1000))) + ' km';

/** Navigasyon ilerlemesinden Live Activity durumu. */
export function liveStateFrom(progress: NavProgress | null, trouble: LiveTrouble | undefined, walking: boolean, opening = t('Konum alınıyor')): LiveNavState {
  if (!progress) {
    return { eta: '--:--', remaining: '', left: '', progress: 0, arrived: false,
      ...troubleState(trouble, trouble ? troubleTitle(trouble) : opening), ...(trouble ? {} : { symbol: 'location.north.fill' }) };
  }
  const next = progress.next;
  const toManeuver = next ? progress.toManeuver : progress.remainingMeters;
  const now = Boolean(next && toManeuver <= (walking ? 25 : 120));
  const total = progress.along + progress.remainingMeters;
  return {
    symbol: progress.arrived ? 'flag.checkered' : symbolFor(glyphFor(next ?? undefined)),
    distance: progress.arrived ? t('Vardın') : now ? t('Şimdi') : maneuverDistance(toManeuver),
    street: progress.arrived ? t('Hedefe ulaştın') : next?.road || next?.toward || next?.instruction || t('Varışa kadar devam et'),
    eta: clock(progress.remainingSeconds),
    remaining: minutesText(progress.remainingSeconds),
    left: kmText(progress.remainingMeters),
    progress: total > 0 ? Math.max(0, Math.min(1, progress.along / total)) : 0,
    now,
    arrived: progress.arrived,
    ...(trouble && !progress.arrived ? troubleState(trouble, troubleTitle(trouble)) : {}),
  };
}

export type NavigationActivitySession = {
  id: string;
  update(progress: NavProgress | null, trouble?: LiveTrouble, route?: CarLine): void;
  stop(): void;
};

const UPDATE_INTERVAL = 1_500;
const STATIONARY_UPDATE_INTERVAL = 22_000;
let nextSession = 0;

function stateKey(state: LiveNavState) {
  return JSON.stringify([state.symbol, state.distance, state.street, state.eta, state.remaining, state.left,
    Math.round(state.progress * 50), state.status, state.now, state.arrived]);
}

type CarLine = {latitude:number; longitude:number}[];
export function startNavigationActivity(destination: string, walking: boolean, driving = false): NavigationActivitySession {
  const id = `${Date.now()}-${++nextSession}`;
  let latest = liveStateFrom(null, undefined, walking, t('Rota başlıyor'));
  let sent = { key: stateKey(latest), at: Date.now() };
  let closed = false;
  let arrivalNotified = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const bridge = native;
  let lastLine: CarLine | undefined;
  let pendingLine: CarLine | undefined;
  let nav: NavProgress | null = null;
  const started = Promise.resolve().then(() => !closed && bridge?.startNavigationActivity && bridge.isSupported()
    ? bridge.startNavigationActivity(id, destination, latest) : false).catch(() => false);
  let queue = Promise.resolve();

  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    const final = latest;
    if (driving) void bridge?.endCarPlay?.(id).catch(()=>undefined);
    void bridge?.stopNavigationLocation?.(id).catch(() => undefined);
    void queue.then(async () => {
      if (await started) await bridge?.endNavigationActivity?.(id, final, !final.arrived);
    }).catch(() => undefined);
  }

  function flush() {
    timer = undefined;
    if (closed) return;
    const state = latest;
    const key = stateKey(state);
    const now = Date.now();
    if (pendingLine === lastLine && key === sent.key && now - sent.at < STATIONARY_UPDATE_INTERVAL) return;
    sent = { key, at: now };
    if (driving && nav && pendingLine && bridge?.syncCarPlay) {
      const coords: number[] = [];
      if (lastLine !== pendingLine) {
        const stride = Math.ceil(pendingLine.length / 2500) || 1;
        pendingLine.forEach((p,i,line)=>{if(i%stride===0 || i===line.length-1)coords.push(p.latitude,p.longitude)});
        lastLine = pendingLine;
      }
      void bridge.syncCarPlay(id,destination,coords,state,nav.remainingMeters,nav.remainingSeconds,nav.toManeuver).catch(()=>undefined);
    }
    queue = queue.then(async () => {
      if (await started && !closed) await bridge?.updateNavigationActivity?.(id, state);
    }).catch(() => undefined);
  }

  return {
    id,
    update(progress, trouble, route) {
      if (driving && bridge?.syncCarPlay) { pendingLine=route; nav=progress; }
      // Uygulama arka plandayken varınca yerel bildirim (iOS ve Android; Live Activity olmasa da).
      if (progress?.arrived && !arrivalNotified && !closed) { arrivalNotified = true; notifyArrivalInBackground(destination); }
      if (closed || !bridge?.startNavigationActivity) return;
      latest = liveStateFrom(progress, trouble, walking);
      if (latest.arrived) { stop(); return; }
      if (timer !== undefined) return;
      const wait = UPDATE_INTERVAL - (Date.now() - sent.at);
      if (wait > 0) timer = setTimeout(flush, wait);
      else flush();
    },
    stop,
  };
}

/** Core Location is optional for Expo Go and older binaries. A foreground watcher can take over on rejection. */
export async function watchBackgroundNavigationLocation(
  sessionId: string,
  driving: boolean,
  onFix: (fix: LocationFix) => void,
  onUnavailable: () => void,
): Promise<Subscription | undefined> {
  const bridge = native;
  if (!bridge?.startNavigationLocation || !bridge.stopNavigationLocation || !bridge.addListener) return undefined;

  let started = false;
  let lost = false;
  const fixes = bridge.addListener('onNavigationLocation', (event) => {
    if (event.sessionId !== sessionId || lost) return;
    const { latitude, longitude, at, accuracy, speed, heading } = event;
    onFix({ latitude, longitude, at, accuracy, speed, heading });
  });
  const unavailable = bridge.addListener('onNavigationLocationUnavailable', (event) => {
    if (event.sessionId !== sessionId) return;
    lost = true;
    if (started) { remove(); onUnavailable(); }
  });
  function remove() {
    fixes.remove();
    unavailable.remove();
    void bridge?.stopNavigationLocation?.(sessionId).catch(() => undefined);
  }

  started = await bridge.startNavigationLocation(sessionId, driving).catch(() => false);
  if (started && !lost) return { remove };
  remove();
  return undefined;
}
