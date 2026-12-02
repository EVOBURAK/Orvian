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
import { ManeuverCard } from './navigation/ManeuverCard';
import { NavGlass, navSurfaceBackground } from './navigation/NavGlass';
import { nav, navShadow } from './navigation/navTheme';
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
  /** Varış kartında kısa bilgi (ör. "Park yerin kaydedildi"). */
  arrivalNote?: string;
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
/**
 * Harita düğmesi (Apple Haritalar): koyu kapsül içinde 48 pt kare dokunma alanı, tek renk simge.
 * Seçili durum renkle değil dolu simge + mavi ile gösterilir (yalnız "kuzey yukarı" gibi açık/kapalı düğmelerde).
 */
function NavButton({ icon, label, onPress, active, dim }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; active?: boolean; dim?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.navButton, pressed && styles.navButtonPressed]}>
    <Ionicons name={icon} size={22} color={dim ? nav.tertiary : active ? nav.blue : nav.label} />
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
      {/* Tek kapsülde gruplu: ses · genel bakış · yön. Ayrı kapsülde yakınlaştırma. */}
      <View style={styles.group}>
        <NavGlass radius={24} />
        <NavButton icon={voice === 'off' ? 'volume-mute' : voice === 'alerts' ? 'warning' : 'volume-high'} dim={voice === 'off'}
          label={voice === 'off' ? 'Sesi aç' : 'Sesi kapat'} onPress={() => changeVoice(voice === 'off' ? 'full' : 'off')} />
        <View style={styles.groupDivider} />
        <NavButton icon="map" label="Rotaya genel bakış" onPress={props.onOverview} />
        <View style={styles.groupDivider} />
        <NavButton icon={props.northUp ? 'compass' : 'navigate'} active={props.northUp}
          label={props.northUp ? 'Gidiş yönüne çevir' : 'Kuzey yukarı'} onPress={props.onToggleNorthUp} />
      </View>
      {props.onZoom ? <View style={styles.group}>
        <NavGlass radius={24} />
        <NavButton icon="add" label="Yakınlaştır" onPress={() => props.onZoom?.(1)} />
        <View style={styles.groupDivider} />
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
        <NavGlass radius={22} />
        <Ionicons name="checkmark-circle" size={18} color={nav.green} />
        <Text style={styles.gpsBackText}>GPS sinyali geri geldi</Text>
      </View></Rise> : null}
      {!props.following && !arrived ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma ortala" onPress={props.onRecenter} style={styles.recenter}>
        <Ionicons name="location" size={16} color={nav.label} /><Text style={styles.recenterText}>Konumuma dön</Text>
      </Pressable> : null}
      {props.fasterRoute && !arrived ? <Rise><View style={styles.faster} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <View style={styles.fasterIcon}><Ionicons name="flash" size={18} color={nav.green} /></View>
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
      {advisory && !arrived ? <Rise><View style={styles.advisory} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <Ionicons name={advisory.cue === 'night' ? 'moon' : 'cafe'} size={20} color={nav.orange} />
        <View style={styles.flex}>
          <Text style={styles.advisoryTitle}>{advisory.title}</Text>
          <Text style={styles.advisoryText}>{advisory.message}</Text>
          {advisory.cue !== 'night' ? <Pressable accessibilityRole="button" onPress={() => { setPanel('rest'); dismiss(); }} style={styles.advisoryAction}>
            <Text style={styles.advisoryLink}>Mola yerlerini göster</Text>
          </Pressable> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Hatırlatmayı kapat" onPress={dismiss} hitSlop={9}>
          <Ionicons name="close" size={18} color={nav.secondary} />
        </Pressable>
      </View></Rise> : null}
      {currentRoad && !arrived && !updating && !waiting ? <View style={styles.roadPill} accessibilityLabel={'Şu an ' + currentRoad}>
        <NavGlass radius={16} />
        <Text style={styles.roadPillText} numberOfLines={1}>{currentRoad}</Text>
      </View> : null}
      {arrived ? <ArrivalCard destination={props.destination} tone={tone} night={night} trip={props.trip} visited={props.visited} note={props.arrivalNote}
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
  // Apple Haritalar: düğmeler koyu kapsüllerde gruplu, ince ayırıcılı.
  group: { width: 48, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  groupDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 10, backgroundColor: nav.hairline },
  gpsBack: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44, borderRadius: 22,
    backgroundColor: navSurfaceBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  gpsBackText: { fontSize: 15, fontWeight: '600', color: nav.label },
  navButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navButtonPressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  left: { position: 'absolute', left: spacing.md },
  origin: { transformOrigin: 'left top' },
  originBottom: { transformOrigin: 'left bottom' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.sm, gap: spacing.xs },
  // Haritayı kaydırınca: tek mavi ana eylem.
  recenter: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, minHeight: 44, borderRadius: 22, backgroundColor: nav.blue, ...navShadow },
  recenterText: { fontSize: 16, fontWeight: '700', color: nav.label },
  faster: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 22, backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  fasterIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.raised },
  fasterTitle: { fontSize: 16, fontWeight: '600', color: nav.label },
  fasterText: { fontSize: 13, color: nav.secondary, marginTop: 1 },
  fasterStay: { fontSize: 16, fontWeight: '500', color: nav.secondary, paddingHorizontal: 6 },
  fasterGo: { paddingHorizontal: 18, minHeight: 40, justifyContent: 'center', borderRadius: 20, backgroundColor: nav.green },
  fasterGoText: { fontSize: 16, fontWeight: '600', color: '#062A12' },
  advisory: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, padding: spacing.sm, borderRadius: 22, backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  advisoryTitle: { fontSize: 16, fontWeight: '600', color: nav.label },
  advisoryText: { fontSize: 14, color: nav.secondary, marginTop: 2 },
  advisoryAction: { paddingTop: 8, alignSelf: 'flex-start', minHeight: 32 },
  advisoryLink: { color: nav.orange, fontSize: 15, fontWeight: '600' },
  // Şu anki yol: alt kartın üstünde küçük koyu hap.
  roadPill: { alignSelf: 'center', maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline },
  roadPillText: { color: nav.label, fontSize: 15, fontWeight: '600' },
});
