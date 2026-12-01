import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { glyphFor } from '../components/navigation/navFormat';
import type { Glyph } from '../components/navigation/navFormat';
import type { NavProgress } from '../routing';
import { maneuverDistance } from '../routing';

/*
 * DİNAMİK ADA / KİLİT EKRANI (iOS Live Activity) — 1 Aralık 2026.
 *
 * Navigasyon sürerken sıradaki manevra (ok, mesafe, yol adı), varış saati, kalan süre ve ilerleme Dinamik Ada'da ve
 * kilit ekranında görünür. Yerel parçalar:
 *   modules/veyora-live-activity  — ActivityKit köprüsü (Expo yerel modülü: başlat / güncelle / bitir)
 *   targets/navigation-activity   — SwiftUI görünümü (Dinamik Ada kompakt/genişletilmiş/minimal + kilit ekranı)
 *
 * Expo Go'da yerel modül yoktur: bu dosyadaki her şey sessizce hiçbir şey yapmaz (uygulama bozulmaz). Çalışması için
 * uygulamanın kendi derlemesi gerekir (EAS Build + Apple Developer Program; bkz. targets/navigation-activity/OKU.md).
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

type NativeLiveActivity = {
  isSupported(): boolean;
  start(destination: string, state: LiveNavState): Promise<boolean>;
  update(state: LiveNavState): Promise<void>;
  end(state: LiveNavState | null, immediate: boolean): Promise<void>;
};

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeLiveActivity>('VeyoraLiveActivity') : null;

/** Yerel modül var ve kullanıcı Live Activity'lere izin veriyorsa true (Expo Go'da her zaman false). */
export function liveActivitySupported() {
  try { return Boolean(native?.isSupported()); } catch { return false; }
}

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
  return minutes >= 60 ? Math.floor(minutes / 60) + ' sa ' + (minutes % 60) + ' dk' : minutes + ' dk';
};
const kmText = (meters: number) => meters < 1000 ? Math.round(meters / 10) * 10 + ' m'
  : (meters < 10_000 ? (meters / 1000).toFixed(1).replace('.', ',') : String(Math.round(meters / 1000))) + ' km';

/** Navigasyon ilerlemesinden Live Activity durumu. */
export function liveStateFrom(progress: NavProgress | null, status: string | undefined, walking: boolean): LiveNavState {
  if (!progress) {
    return { symbol: 'location.north.fill', distance: '', street: status ?? 'Konum alınıyor', eta: '--:--', remaining: '', left: '', progress: 0, now: false, arrived: false, status: status ?? 'Konum alınıyor' };
  }
  const next = progress.next;
  const toManeuver = next ? progress.toManeuver : progress.remainingMeters;
  const now = Boolean(next && toManeuver <= (walking ? 25 : 120));
  const total = progress.along + progress.remainingMeters;
  return {
    symbol: progress.arrived ? 'flag.checkered' : symbolFor(glyphFor(next ?? undefined)),
    distance: progress.arrived ? 'Vardın' : now ? 'Şimdi' : maneuverDistance(toManeuver),
    street: progress.arrived ? 'Hedefe ulaştın' : next?.road || next?.toward || next?.instruction || 'Varışa kadar devam et',
    eta: clock(progress.remainingSeconds),
    remaining: minutesText(progress.remainingSeconds),
    left: kmText(progress.remainingMeters),
    progress: total > 0 ? Math.max(0, Math.min(1, progress.along / total)) : 0,
    now,
    arrived: progress.arrived,
    status,
  };
}

/**
 * Navigasyon ekranı açıkken Live Activity'yi yaşatır: açılınca başlatır, ilerledikçe (görünen bir şey değişince,
 * en sık 1,5 sn'de bir) günceller, kapanınca bitirir. Varışta etkinlik bir dakika daha kilit ekranında kalır.
 */
export function useNavigationLiveActivity({ destination, progress, status, walking }: {
  destination: string; progress: NavProgress | null; status?: string; walking: boolean;
}) {
  const started = useRef<Promise<boolean> | null>(null);
  const last = useRef({ key: '', at: 0 });
  const latest = useRef<LiveNavState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Başlat / bitir: ekranın ömrü boyunca bir etkinlik.
  useEffect(() => {
    if (!native || !liveActivitySupported()) return undefined;
    const first = liveStateFrom(null, 'Rota başlıyor', walking);
    started.current = native.start(destination, first).catch(() => false);
    return () => {
      clearTimeout(timer.current);
      const final = latest.current;
      const pending = started.current;
      started.current = null;
      void pending?.then((ok) => { if (ok) void native.end(final, !final?.arrived).catch(() => undefined); });
    };
    // Varış adı değişse de aynı yolculuk: etkinlik yeniden başlamaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Güncelle: yalnız görünen içerik değişince; çok sık değişirse son durum 1,5 sn sonra gönderilir.
  useEffect(() => {
    if (!native || !started.current) return;
    const state = liveStateFrom(progress, status, walking);
    latest.current = state;
    const key = [state.symbol, state.distance, state.street, state.eta, state.remaining, state.left, Math.round(state.progress * 50), state.status ?? ''].join('|');
    if (key === last.current.key) return;
    const send = () => {
      const current = latest.current;
      const pending = started.current;
      if (!current || !pending) return;
      last.current = { key, at: Date.now() };
      void pending.then((ok) => { if (ok) void native.update(current).catch(() => undefined); });
    };
    clearTimeout(timer.current);
    const wait = 1_500 - (Date.now() - last.current.at);
    if (wait <= 0) send(); else timer.current = setTimeout(send, wait);
  }, [progress, status, walking]);
}
