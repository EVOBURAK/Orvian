import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NAVIGATION_EFFECTS_KEY } from '../data/navigationAudio';
import { useStored } from '../features/storage';
import type { NavModel, NavProgress } from '../routing';
import { formatDuration } from '../routing';
import type { GeoPoint } from '../services/geocoding';
import { haptics } from '../services/haptics';
import type { RoadService, ServiceKind } from '../services/roadServices';
import type { RouteTown } from '../services/routeTowns';
import { useRouteSpeedLimits, useSpeedLimit } from '../services/speedLimit';
import { useDrivingAdvisories } from '../services/useDrivingAdvisories';
import { useNavigationLiveActivity } from '../services/liveActivity';
import { useVoiceGuidance } from '../services/voiceGuidance';
import { colors, radius, spacing, springs } from '../theme';
import { Glass } from './Glass';
import { Rise, useReduceMotion } from './motion';
import { ArrivalBanner, ArrivalCard } from './navigation/ArrivalCard';
import { ManeuverCard, NAV_BLUE } from './navigation/ManeuverCard';
import type { AheadCamera, AheadSignal } from './navigation/RouteAhead';
import { SpeedCluster } from './navigation/SpeedCluster';
import { TripSheet } from './navigation/TripSheet';
import type { VoiceLevel } from './navigation/TripSheet';
import { animateMotionLayout, useMotionMode } from './navigation/useMotionMode';

/*
 * UYGULAMA İÇİ NAVİGASYON EKRANI (1 Aralık 2026, sıfırdan; 2 Aralık'ta kullanıcı isteğiyle sadeleşti).
 *
 *   ┌──────────── Manevra kartı (tam genişlik, büyük: kavşak çizimi, mesafe, tabela, şerit) ────────────┐
 *   │                                                                                   [ses]          │
 *   │ [ışık/radar]                                                                      [genel bakış]  │
 *   │ (hız)(sınır)                    [Ortala]                                          [kuzey] [+][−] │
 *   └──────── Yolculuk paneli (araç hareket edince kaybolur; durunca ya da dokununca geri gelir) ───────┘
 *
 * Sağdaki "önündeki yol" şeridi kaldırıldı; düğmeler sağ alta indi. Harita navigasyonda hep koyu.
 */
type Props = {
  progress: NavProgress | null;
  tone: string;
  destination: string;
  speedMs?: number;
  following: boolean;
  rerouting: boolean;
  waitingForGps: boolean;
  services: RoadService[];
  onExit: () => void;
  onRecenter: () => void;
  onOverview: () => void;
  onFocusService: (service: RoadService) => void;
  onAddService: (service: RoadService) => void;
  /** Yaya/patika modu: sesli uyarı mesafeleri kısalır. */
  walking?: boolean;
  driving: boolean;
  routeStart?: GeoPoint;
  routeRevision: number;
  fixAt?: number;
  /** Panelde seçilen hizmet türü değişince (harita o türün sıradaki noktalarını gösterir). */
  onPanelChange?: (kind: ServiceKind | null) => void;
  servicesLoading?: boolean;
  servicesError?: boolean;
  onRetryServices: () => void;
  model?: NavModel | null;
  northUp: boolean;
  onToggleNorthUp: () => void;
  onShareEta: () => void;
  trip: { startedAt: number; travelledMeters: number };
  onMarkVisited?: () => void;
  visited?: boolean;
  /** Yaklaşan hız kamerası (src/routing/session: 800 m kala). */
  camera?: { key: string; distance: number; maxspeed?: number };
  fasterRoute?: { savedSeconds: number };
  onAcceptFaster?: () => void;
  onDismissFaster?: () => void;
  /** Gece sürüşü: panel koyu cam. */
  night?: boolean;
  /** Rotanın geçtiği şehirler (önündeki yol şeridi + panelde varış saatleri). */
  towns?: RouteTown[];
  /** Rota üstündeki bütün radarlar (önündeki yol şeridi). */
  cameras?: AheadCamera[];
  /** Rota üstündeki trafik ışıkları (OSM; services/trafficSignals). */
  signals?: AheadSignal[];
  /** Varışta "Çevreyi keşfet". */
  onExplore?: () => void;
  /** Yakınlaştır (+1) / uzaklaştır (−1): takip sürerken de geçerli kalır. */
  onZoom?: (delta: number) => void;
  /** Haritaya dokunulunca artar: sürüşte gizlenen düğmeler 6 sn görünür. */
  revealRequest?: number;
  /** Önündeki 5 km (services/routeAhead): hız sınırları bu hat boyunca önceden indirilir. */
  ahead?: { key: string; line: GeoPoint[] };
};

/** Yandex Navigator'daki koyu, köşeleri yuvarlak kare harita düğmesi. */
function NavButton({ icon, label, onPress, active, dim }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; active?: boolean; dim?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.navButton, active && styles.navButtonActive, pressed && styles.navButtonPressed]}>
    <Ionicons name={icon} size={24} color={dim ? 'rgba(255,255,255,0.45)' : colors.onDark} />
  </Pressable>;
}

const noTowns: RouteTown[] = [];
const noCameras: AheadCamera[] = [];
const noSignals: AheadSignal[] = [];

export function NavigationHUD(props: Props) {
  const { progress, tone, speedMs, rerouting, waitingForGps, services } = props;
  const night = Boolean(props.night);
  const insets = useSafeAreaInsets();
  const [panel, setPanelState] = useState<ServiceKind | null>(null);
  const [topHeight, setTopHeight] = useState(220);
  const [bottomHeight, setBottomHeight] = useState(150);
  const setPanel = (kind: ServiceKind | null) => { setPanelState(kind); props.onPanelChange?.(kind); };
  const walking = props.walking ?? false;

  useKeepAwake('roamly-navigation');

  // Ses: üç kademe. Ana anahtar 'nav.voice' (Ayarlar ile ortak), "yalnız uyarılar" ayrı tercih.
  const [voiceOn, setVoiceOn, voiceLoaded] = useStored('nav.voice', true);
  const [alertsOnly, setAlertsOnly, alertsLoaded] = useStored('nav.voiceAlertsOnly', false);
  const [effects, , effectsLoaded] = useStored(NAVIGATION_EFFECTS_KEY, true);
  const voice: VoiceLevel = !voiceOn ? 'off' : alertsOnly ? 'alerts' : 'full';
  const currentRoad = props.model && progress ? props.model.steps[progress.stepIndex]?.road : undefined;
  // Önündeki 5 km'nin hız sınırları önceden iner (sinyal giderse sınır bellekten okunur).
  const corridor = useRouteSpeedLimits(props.driving && !progress?.arrived, props.ahead);
  const speedLimit = useSpeedLimit(props.driving && !progress?.arrived, progress && progress.offset < 50 ? progress.snapped : undefined, progress?.bearing, currentRoad, corridor);
  const limit = speedLimit ?? props.camera?.maxspeed;
  const kmh = typeof speedMs === 'number' && speedMs >= 0 ? Math.round(speedMs * 3.6) : undefined;
  // Sıradaki trafik ışığı (araç/bisiklet): 600 m kala gösterilir; ardından 1 km içinde kaç ışık daha var.
  const signals = props.signals ?? noSignals;
  let nextSignal: { key: string; distance: number; more: number } | undefined;
  if (progress && !walking && signals.length) {
    const index = signals.findIndex((item) => item.along > progress.along - 8);
    const first = index >= 0 ? signals[index] : undefined;
    if (first && first.along - progress.along <= 600) {
      let more = 0;
      for (let k = index + 1; k < signals.length && signals[k].along - first.along <= 1000; k += 1) more += 1;
      nextSignal = { key: first.key, distance: Math.max(0, first.along - progress.along), more };
    }
  }
  const { advisory, dismiss } = useDrivingAdvisories(props.driving, progress?.arrived ?? false, progress?.snapped ?? props.routeStart);
  const { gpsLost, confirmVoice } = useVoiceGuidance({
    progress, rerouting, enabled: voiceLoaded && alertsLoaded && effectsLoaded && voiceOn, alertsOnly, effects, speedMs,
    walking, driving: props.driving, fixAt: props.fixAt, routeRevision: props.routeRevision, services, advisory, camera: props.camera, signal: nextSignal,
    fasterRoute: Boolean(props.fasterRoute), limit: props.driving ? limit : undefined,
  });
  // GPS geri gelince 3,5 sn yeşil bildirim (sesli anons ve zil useVoiceGuidance'ta).
  const [gpsBack, setGpsBack] = useState(false);
  const wasLost = useRef(false);
  useEffect(() => {
    if (gpsLost) { wasLost.current = true; setGpsBack(false); return undefined; }
    if (!wasLost.current) return undefined;
    wasLost.current = false;
    haptics.success();
    setGpsBack(true);
    const timer = setTimeout(() => setGpsBack(false), 3_500);
    return () => clearTimeout(timer);
  }, [gpsLost]);

  function changeVoice(level: VoiceLevel) {
    const wasOff = !voiceOn;
    setVoiceOn(level !== 'off');
    setAlertsOnly(level === 'alerts');
    if (wasOff && level !== 'off') confirmVoice();
  }

  const waiting = waitingForGps || gpsLost;
  const updating = Boolean(rerouting || progress?.offRoute);
  const status = gpsLost ? { title: 'GPS zayıf', detail: 'Güncel konum bekleniyor', busy: true }
    : rerouting ? { title: 'Yeni rota', detail: 'Rota yeniden hesaplanıyor…', busy: true }
      : progress?.offRoute ? { title: 'Rota dışında', detail: 'Rota güncellenince yönlendirme sürecek.', busy: true }
        : waiting || !progress ? { title: 'Konum alınıyor', detail: 'GPS sinyali bekleniyor', busy: true } : undefined;
  const arrived = Boolean(progress?.arrived);
  // Dinamik Ada ve kilit ekranı (iOS Live Activity; Expo Go'da sessizce kapalı).
  useNavigationLiveActivity({ destination: props.destination, progress, status: status?.title, walking });
  // SÜRÜŞ MODU (Yandex gibi): araç hareket edince yan düğmeler sağa kayıp çekilir, araç çubuğu kapanır, hız göstergesi
  // büyür; durunca (ya da haritaya dokununca 6 sn) hepsi yaylanarak geri gelir. Hizmet paneli açıksa sade mod yok.
  const moving = useMotionMode(speedMs, walking);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (!props.revealRequest) return undefined;
    animateMotionLayout();
    setPeek(true);
    const timer = setTimeout(() => { animateMotionLayout(); setPeek(false); }, 6_000);
    return () => clearTimeout(timer);
  }, [props.revealRequest]);
  const calm = moving && !peek && !panel && !arrived;
  const reduce = useReduceMotion();
  const calmValue = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) { calmValue.setValue(calm ? 1 : 0); return undefined; }
    const animation = Animated.spring(calmValue, { toValue: calm ? 1 : 0, useNativeDriver: true, ...springs.enter });
    animation.start();
    return () => animation.stop();
  }, [calm, calmValue, reduce]);
  const slide = { transform: [{ translateX: calmValue.interpolate({ inputRange: [0, 1], outputRange: [0, 96] }) },
    { scale: calmValue.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }] };
  const grow = { transform: [{ scale: calmValue.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) }] };
  // Yeni manevra: kart yukarıdan hafifçe düşüp yerine oturur (hangi dönüşün geldiği göze çarpsın).
  const bump = useRef(new Animated.Value(1)).current;
  const stepKey = progress?.stepIndex;
  useEffect(() => {
    if (stepKey === undefined || reduce) return undefined;
    bump.setValue(0);
    const animation = Animated.spring(bump, { toValue: 1, useNativeDriver: true, ...springs.enter });
    animation.start();
    return () => animation.stop();
  }, [stepKey, bump, reduce]);
  const bumpStyle = { transform: [{ translateY: bump.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) },
    { scale: bump.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] };

  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {/* Üst: manevra kartı ya da varış */}
    <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + spacing.xs }]} onLayout={(event) => setTopHeight(event.nativeEvent.layout.height)}>
      {arrived ? <ArrivalBanner destination={props.destination} />
        : <Animated.View style={[styles.origin, bumpStyle]}><ManeuverCard progress={progress} model={props.model} tone={tone} walking={walking} status={status} /></Animated.View>}
    </View>

    {/* Sağ alt: bütün harita düğmeleri tek sütunda, başparmağa yakın — ses, genel bakış, yön/kuzey, ardından + / −.
        Araç hareket edince sağa çekilir; durunca ya da haritaya dokununca geri gelir. */}
    {!arrived ? <Animated.View pointerEvents={calm ? 'none' : 'box-none'} style={[styles.right, { bottom: bottomHeight + spacing.sm }, slide]}>
      <NavButton icon={voice === 'off' ? 'volume-mute' : voice === 'alerts' ? 'warning-outline' : 'volume-high'} dim={voice === 'off'}
        label={voice === 'off' ? 'Sesi aç' : 'Sesi kapat'} onPress={() => changeVoice(voice === 'off' ? 'full' : 'off')} />
      <NavButton icon="git-network-outline" label="Rotaya genel bakış" onPress={props.onOverview} />
      <NavButton icon={props.northUp ? 'compass' : 'navigate-circle-outline'} active={props.northUp}
        label={props.northUp ? 'Gidiş yönüne çevir' : 'Kuzey yukarı'} onPress={props.onToggleNorthUp} />
      {props.onZoom ? <View style={styles.zoomPair}>
        <NavButton icon="add" label="Yakınlaştır" onPress={() => props.onZoom?.(1)} />
        <View style={styles.zoomDivider} />
        <NavButton icon="remove" label="Uzaklaştır" onPress={() => props.onZoom?.(-1)} />
      </View> : null}
    </Animated.View> : null}

    {/* Sol alt: radar + hız */}
    {!arrived ? <Animated.View pointerEvents="none" style={[styles.left, styles.originBottom, { bottom: bottomHeight + spacing.sm }, grow]}>
      <SpeedCluster kmh={kmh} limit={props.driving ? limit : undefined} camera={props.camera} signal={updating ? undefined : nextSignal} night={night} />
    </Animated.View> : null}

    {/* Alt: bildirimler + panel */}
    <View pointerEvents="box-none" style={[styles.bottom, { paddingBottom: insets.bottom + spacing.xs }]} onLayout={(event) => setBottomHeight(event.nativeEvent.layout.height)}>
      {gpsBack && !arrived ? <Rise><View style={styles.gpsBack} accessibilityLiveRegion="polite">
        <Ionicons name="locate" size={17} color={colors.onDark} />
        <Text style={styles.gpsBackText}>GPS sinyali geri geldi</Text>
      </View></Rise> : null}
      {!props.following && !arrived ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma ortala" onPress={props.onRecenter} style={styles.recenter}>
        <Ionicons name="navigate" size={16} color={colors.onDark} /><Text style={styles.recenterText}>Ortala</Text>
      </Pressable> : null}
      {props.fasterRoute && !arrived ? <Rise><View style={styles.faster} accessibilityLiveRegion="polite">
        <View style={styles.fasterIcon}><Ionicons name="flash" size={18} color="#17775C" /></View>
        <View style={styles.flex}>
          <Text style={styles.fasterTitle}>{formatDuration(props.fasterRoute.savedSeconds)} kazandıran yol</Text>
          <Text style={styles.fasterText}>Trafiksiz süre tahminine göre daha kısa</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Bu yolda kal" hitSlop={8} onPress={() => { haptics.selection(); props.onDismissFaster?.(); }}>
          <Text style={styles.fasterStay}>Kalsın</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Daha hızlı yola geç" onPress={() => { haptics.success(); props.onAcceptFaster?.(); }} style={styles.fasterGo}>
          <Text style={styles.fasterGoText}>Geç</Text>
        </Pressable>
      </View></Rise> : null}
      {advisory && !arrived ? <Rise><View style={[styles.advisory, night && styles.advisoryNight]} accessibilityLiveRegion="polite">
        <Ionicons name={advisory.cue === 'night' ? 'moon' : 'cafe'} size={20} color={colors.amber} />
        <View style={styles.flex}>
          <Text style={[styles.advisoryTitle, night && styles.onDark]}>{advisory.title}</Text>
          <Text style={[styles.advisoryText, night && styles.onDarkMuted]}>{advisory.message}</Text>
          {advisory.cue !== 'night' ? <Pressable accessibilityRole="button" onPress={() => { setPanel('rest'); dismiss(); }} style={styles.advisoryAction}>
            <Text style={styles.advisoryLink}>Mola yerlerini göster</Text>
          </Pressable> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Hatırlatmayı kapat" onPress={dismiss} hitSlop={9}>
          <Ionicons name="close" size={18} color={night ? colors.onDarkMuted : colors.muted} />
        </Pressable>
      </View></Rise> : null}
      {currentRoad && !arrived && !updating && !waiting ? <View style={styles.roadPill} accessibilityLabel={'Şu an ' + currentRoad}>
        <Text style={styles.roadPillText} numberOfLines={1}>{currentRoad}</Text>
      </View> : null}
      {arrived ? <ArrivalCard destination={props.destination} tone={tone} night={night} trip={props.trip} visited={props.visited}
        onMarkVisited={props.onMarkVisited} onExplore={props.onExplore} onExit={props.onExit} />
        : calm ? null : <TripSheet progress={progress} destination={props.destination} tone={tone} night={night} driving={props.driving} trip={props.trip}
          towns={props.towns ?? noTowns} services={services} servicesLoading={props.servicesLoading} servicesError={props.servicesError}
          onRetryServices={props.onRetryServices} panel={panel} onPanel={setPanel} onFocusService={props.onFocusService} onAddService={props.onAddService}
          voice={voice} onVoice={changeVoice} northUp={props.northUp} onToggleNorthUp={props.onToggleNorthUp} onShareEta={props.onShareEta}
          onOverview={props.onOverview} onExit={props.onExit} compact={calm} />}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: colors.onDarkMuted },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: spacing.sm },
  right: { position: 'absolute', right: spacing.sm, alignItems: 'center', gap: spacing.sm },
  zoomPair: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#1E2129F2' },
  zoomDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.18)' },
  gpsBack: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 40, borderRadius: radius.pill,
    backgroundColor: '#17775C', shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  gpsBackText: { fontSize: 15, fontWeight: '800', color: colors.onDark },
  navButton: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1E2129F2',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  navButtonActive: { backgroundColor: NAV_BLUE },
  navButtonPressed: { transform: [{ scale: 0.94 }] },
  left: { position: 'absolute', left: spacing.md },
  origin: { transformOrigin: 'left top' },
  originBottom: { transformOrigin: 'left bottom' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.sm, gap: spacing.xs },
  recenter: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, minHeight: 40, borderRadius: radius.pill, backgroundColor: '#1F4FB8',
    shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  recenterText: { fontSize: 15, fontWeight: '800', color: colors.onDark },
  faster: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: '#17775C' },
  fasterIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.onDark },
  fasterTitle: { fontSize: 15, fontWeight: '800', color: colors.onDark },
  fasterText: { fontSize: 12, fontWeight: '600', color: colors.onDarkMuted, marginTop: 1 },
  fasterStay: { fontSize: 14, fontWeight: '700', color: colors.onDark, paddingHorizontal: 4 },
  fasterGo: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.onDark },
  fasterGoText: { fontSize: 15, fontWeight: '800', color: '#17775C' },
  advisory: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.surface,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  advisoryNight: { backgroundColor: '#101A2E' },
  advisoryTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  advisoryText: { fontSize: 13, color: colors.muted, marginTop: 1 },
  advisoryAction: { paddingTop: 6, alignSelf: 'flex-start' },
  advisoryLink: { color: colors.amber, fontSize: 13, fontWeight: '800' },
  roadPill: { alignSelf: 'center', maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: '#101A2EE6' },
  roadPillText: { color: colors.onDark, fontSize: 14, fontWeight: '700' },
});
