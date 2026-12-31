import type { Place as AdvicePlace } from '../data/places';
import { usePremium } from '../context/PremiumContext';
import { MotionGlyph, type GlyphName } from './OrvianMotion';
import { warmVoice } from '../services/modelSpeech';
import { useNavigationSponsor } from '../data/houseAds';
import { nearestProvince } from '../services/currentLocation';
import { navText } from '../i18n/navigation';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useKeepAwake } from 'expo-keep-awake';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStored } from '../features/storage';
import type { NavModel, NavProgress, RouteHazard } from '../routing';
import { hazardAhead } from '../routing';
import { formatDistance, formatDuration } from '../i18n/routeUnits';
import { flow } from '../i18n/direction';
import type { GeoPoint } from '../services/geocoding';
import { haptics } from '../services/haptics';
import { reportKinds, reportMeta, reportsShared } from '../services/roadReports';
import type { ReportKind } from '../services/roadReports';
import type { RoadService, ServiceKind } from '../services/roadServices';
import type { RouteTown } from '../services/routeTowns';
import { limitBucket, limitSlice } from '../services/routeAhead';
import { useRouteSpeedLimits, useSpeedLimit } from '../services/speedLimit';
import { useSteadySpeed } from '../services/steadySpeed';
import { useDrivingAdvisories } from '../services/useDrivingAdvisories';
import { useVoiceGuidance } from '../services/voiceGuidance';
import { useNavPreferences } from '../services/navPreferences';
import { appleSpring, spacing } from '../theme';
import { Rise, useReduceMotion } from './motion';
import { ArrivalBanner, ArrivalCard } from './navigation/ArrivalCard';
import { ManeuverCard } from './navigation/ManeuverCard';
import { NavGlass, navSurfaceBackground } from './navigation/NavGlass';
import { canFadeGlass } from './Glass';
import { NavSymbol } from './navigation/NavSymbol';
import type { NavigationSymbol } from './navigation/NavSymbol';
import { navDay, navNight, NavigationAppearance, navShadow, useNavigationPalette } from './navigation/navTheme';
import type { NavPalette } from './navigation/navTheme';
import type { AheadCamera, AheadSignal } from './navigation/RouteAhead';
import { SpeedCluster, speedWarning } from './navigation/SpeedCluster';
import { TripSheet } from './navigation/TripSheet';
import type { NavStop } from './navigation/TripSheet';
import type { VoiceLevel } from './navigation/TripSheet';
import { useGlide, useMotionMode } from './navigation/useMotionMode';
import { useTrafficReporter } from '../services/traffic';
import { apiEnabled } from '../services/social/api';
import { NavAdBanner } from './navigation/NavAdBanner';

import { t, tType, tx } from '../i18n';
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
  /** Rotanın kalanını, üstteki ve alttaki kartların arasına sığdırır; açıkken yeniden basınca araca döner. */
  onOverview: (edges: { top: number; bottom: number }) => void;
  overview?: boolean;
  onFocusService: (service: RoadService) => void;
  onAddService: (service: RoadService) => void;
  /** Rotadaki ara duraklar (rota başından uzaklıklarıyla); alt kartta tek tek çıkarılabilir. */
  stops?: NavStop[];
  onRemoveStop?: (stop: NavStop) => void;
  /** Rotada önündeki en yakın sürücü bildirimi (kaza / hız kontrolü). */
  report?: { id: string; kind: ReportKind; distance: number };
  /** Önündeki yavaş trafik (sesli uyarı). */
  traffic?: { key: string; distance: number };
  /** Bulunduğun yere kaza / hız kontrolü bildir. */
  onReport?: (kind: ReportKind) => void;
  /** Yanından geçerken: hâlâ var mı? */
  onVoteReport?: (id: string, still: boolean) => void;
  /** Yaya/patika modu: sesli uyarı mesafeleri kısalır. */
  walking?: boolean;
  driving: boolean;
  routeStart?: GeoPoint;
  routeRevision: number;
  fixAt?: number;
  /** GPS yok, konum son hızla tahmin ediliyor (tünel modu, routing/session.estimate). */
  estimated?: boolean;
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
  /** Koyu (standart) ya da açık tema. */
  night?: boolean;
  onToggleTheme?: () => void;
  /** Rotanın geçtiği şehirler (önündeki yol şeridi + panelde varış saatleri). */
  towns?: RouteTown[];
  /** Rota üstündeki bütün radarlar (önündeki yol şeridi). */
  cameras?: AheadCamera[];
  /** Rota üstündeki trafik ışıkları (OSM; services/trafficSignals). */
  signals?: AheadSignal[];
  /** Varışta "Çevreyi keşfet". */
  onExplore?: () => void;
  alternative?: {why: string; place: AdvicePlace; accept:()=>void};
  onWalkLastLeg?: () => void;
  /** Yakınlaştır (+1) / uzaklaştır (−1): takip sürerken de geçerli kalır. */
  onZoom?: (delta: number) => void;
  onOpenWalkingAr?: () => void;
  /** Haritaya dokunulunca artar: sürüşte gizlenen düğmeler 6 sn görünür. */
  revealRequest?: number;
  /** Rota üstündeki hemzemin geçit, kasis ve toprak yol başlangıçları (routing/hazards). */
  hazards?: RouteHazard[];
  /** Rota önizlemesi: konum GPS'ten değil rotadan gelir. */
  preview?: boolean;
};

const noTowns: RouteTown[] = [];
const noSignals: AheadSignal[] = [];
const noServices: RoadService[] = [];

type ControlActions = { toggleReport: () => void; openAr: () => void; overview: () => void; north: () => void; zoom: (delta: number) => void };

const controlGlyphs:Partial<Record<NavigationSymbol,GlyphName>>={
  alerts:'TriangleAlert',route:'Route',north:'Navigation',compass:'Compass',plus:'Plus',minus:'Minus',
};
function NavButton({ symbol, label, onPress, active, shortLabel }: {
  symbol: NavigationSymbol; label: string; onPress: () => void; active?: boolean; shortLabel?: string;
}) {
  const nav = useNavigationPalette();
  const styles = hudStyles(nav);
  const glyph=controlGlyphs[symbol];
  const [press,setPress]=useState(1);
  return <Pressable onPressIn={()=>setPress(p=>p+1)} accessibilityRole="button" accessibilityLabel={tx(label)} accessibilityState={active === undefined ? undefined : { selected: active }}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.navButton, active && styles.navButtonActive, pressed && styles.navButtonPressed]}>
    {glyph?<MotionGlyph trigger={press} name={glyph} size={23} color={active?nav.blue:nav.label}/>
      :<NavSymbol name={symbol} size={shortLabel ? 19 : 23} color={active ? nav.blue : nav.label} />}
    {shortLabel ? <Text style={styles.navButtonShortLabel}>{tx(shortLabel)}</Text> : null}
  </Pressable>;
}

const NavControls = memo(function NavControls({ canReport, canAr, northUp, canZoom, overview, actions }: {
  canReport: boolean; canAr: boolean; northUp: boolean; canZoom: boolean; overview: boolean;
  actions: { current: ControlActions };
}) {
  const styles = hudStyles(useNavigationPalette());
  return <>
    {canReport || canAr ? <View style={styles.group}>
      <NavGlass radius={17} material="glass" />
      {canReport ? <NavButton symbol="alerts" label={t('Yol durumu bildir')} onPress={() => actions.current.toggleReport()} /> : null}
      {canReport && canAr ? <View style={styles.groupDivider} /> : null}
      {canAr ? <NavButton symbol="ar" shortLabel="AR" label={t('Yaya AR modunu aç')} onPress={() => actions.current.openAr()} /> : null}
    </View> : null}
    <View style={styles.group}>
      <NavGlass radius={17} material="glass" />
      <NavButton symbol="route" active={overview} label={overview ? t('Konumuma dön') : t('Rotaya genel bakış')} onPress={() => actions.current.overview()} />
      <View style={styles.groupDivider} />
      <NavButton symbol={northUp ? 'north' : 'compass'} active={northUp}
        label={northUp ? t('Gidiş yönüne çevir') : t('Kuzey yukarı')} onPress={() => actions.current.north()} />
    </View>
    {canZoom ? <View style={styles.group}>
      <NavGlass radius={17} material="glass" />
      <NavButton symbol="plus" label={t('Yakınlaştır')} onPress={() => actions.current.zoom(1)} />
      <View style={styles.groupDivider} />
      <NavButton symbol="minus" label={t('Uzaklaştır')} onPress={() => actions.current.zoom(-1)} />
    </View> : null}
  </>;
});

/**
 * Tema değişince haritada araçtan bir dalga yayılır (veyoraMapHtml startWave). Paneller dalga onlara ulaştığı anda renk
 * değiştirir: hafifçe içeri çekilir, rengi döner, yaylanarak yerine oturur. (Solma yok: iOS'ta cam saydam ebeveynde bozulur.)
 */
function useThemeSwap(night: boolean, still: boolean) {
  const [shown, setShown] = useState(night);
  const [beat] = useState(() => new Animated.Value(0));
  const pressed = useRef(false);
  useEffect(() => {
    const settle = () => {
      if (!pressed.current) return;
      pressed.current = false;
      Animated.spring(beat, { toValue: 0, useNativeDriver: true, isInteraction: false, ...appleSpring(0.45, 0.68) }).start();
    };
    if (shown === night) { settle(); return undefined; }
    if (still) { setShown(night); return undefined; }
    pressed.current = true;
    const press = Animated.timing(beat, { toValue: 1, delay: 90, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false });
    press.start(({ finished }) => { if (finished) setShown(night); });
    return () => press.stop();
  }, [night, shown, still, beat]);
  const scale = useMemo(() => beat.interpolate({ inputRange: [0, 1], outputRange: [1, 0.982] }), [beat]);
  return { shown, scale };
}

export function NavigationHUD(props: Props) {
  const { progress, speedMs, rerouting, waitingForGps, services } = props;
  const reduce = useReduceMotion();
  const { shown: night, scale } = useThemeSwap(Boolean(props.night), reduce);
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const nav = night ? navNight : navDay;
  const styles = hudStyles(nav);
  const shortViewport = height < 550 || height < width * 0.77;
  const [panel, setPanelState] = useState<ServiceKind | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [topHeight, setTopHeight] = useState(168);
  const [bottomHeight, setBottomHeight] = useState(128);
  // Alt panel kapalıyken alttaki kartların boyu (panelden "genel bakış" seçilince panel kapanırken de doğru sığsın).
  const restBottom = useRef(128);
  // Kaza / hız kontrolü bildirme kartı ve "bildirildi" onayı (2,5 sn).
  const [reporting, setReporting] = useState(false);
  const [reportSent, setReportSent] = useState<ReportKind | null>(null);
  useEffect(() => {
    if (!reportSent) return;
    const timer = setTimeout(() => setReportSent(null), 2_500);
    return () => clearTimeout(timer);
  }, [reportSent]);
  const setPanel = (kind: ServiceKind | null) => { setPanelState(kind); props.onPanelChange?.(kind); };
  const walking = props.walking ?? false;

  useKeepAwake('roamly-navigation');

  // Ses: üç kademe. Ana anahtar 'nav.voice' (Ayarlar ile ortak), "yalnız uyarılar" ayrı tercih.
  const [voiceOn, setVoiceOn, voiceLoaded] = useStored('nav.voice', true);
  const [alertsOnly, setAlertsOnly, alertsLoaded] = useStored('nav.voiceAlertsOnly', false);
  const voice: VoiceLevel = !voiceOn ? 'off' : alertsOnly ? 'alerts' : 'full';
  const currentRoad = props.model && progress ? props.model.steps[progress.stepIndex]?.road : undefined;
  // Önündeki en az 5 km'nin hız sınırları önceden iner (sinyal giderse sınır bellekten okunur).
  const limitWindow = limitBucket(progress?.along ?? 0);
  const limitAhead = useMemo(() => (props.driving && props.model ? limitSlice(props.model, limitWindow, props.routeRevision) : undefined),
    [props.driving, props.model, limitWindow, props.routeRevision]);
  // Uzun rotanın önizlemesi yolu dakikalar içinde geçer: hız sınırı sunucusuna art arda sorulmaz.
  const corridor = useRouteSpeedLimits(props.driving && !progress?.arrived && !(props.preview && (props.model?.total ?? 0) > 80_000), limitAhead);
  const speedLimit = useSpeedLimit(props.driving && !progress?.arrived, progress && !progress.offRoute && !waitingForGps && !rerouting && progress.offset < 24 ? progress.snapped : undefined, progress?.bearing, currentRoad, corridor);
  // Kameranın limiti ilerideki noktaya ait olabilir. Güncel yolun doğrulanmış sınırı ayrı tutulur.
  const limit = speedLimit?.limit;
  const limitEstimated = Boolean(speedLimit?.estimated);
  const kmh = useSteadySpeed(speedMs, props.fixAt);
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
  // Sıradaki dikkat noktası (routing/hazards): hemzemin geçit, kasis, toprak yola giriş.
  const nextHazard = progress && !walking && !progress.offRoute && props.hazards ? hazardAhead(props.hazards, progress.along) : undefined;
  const crossingKey = nextHazard?.kind === 'crossing' && nextHazard.distance <= 300 ? nextHazard.key : undefined;
  useEffect(() => { if (crossingKey) haptics.warning(); }, [crossingKey]);
  const [ignored,setIgnored] = useState<string>();
  const { advisory, dismiss } = useDrivingAdvisories(props.driving && !props.preview, progress?.arrived ?? false, progress?.snapped ?? props.routeStart);
  const startRegion = useRef<string | undefined>(undefined);
  const origin = props.routeStart ?? progress?.snapped;
  if (!startRegion.current && origin) startRegion.current = nearestProvince(origin)?.name;
  const { active: adFree } = usePremium();
  const sponsor = useNavigationSponsor(!props.preview && !adFree && voiceLoaded && alertsLoaded && voiceOn && !alertsOnly, startRegion.current);
  useEffect(()=>{if(voiceOn)warmVoice([progress?.next?.cue,progress?.after?.cue,advisory?.cue].map(c=>c||''),sponsor);},
    [voiceOn,progress?.next?.cue,progress?.after?.cue,sponsor,advisory?.cue]);
  // Hangi uyarıların sesli okunacağı Ayarlar › Navigasyon'dan (hizmet anonsu varsayılan kapalı).
  const prefs = useNavPreferences();
  const { gpsLost, speaking, replay, voiceError } = useVoiceGuidance({
    sponsor,
    progress, rerouting, destination: props.destination, enabled: voiceLoaded && alertsLoaded && voiceOn, alertsOnly, speedMs,
    walking, driving: props.driving, fixAt: props.fixAt, routeRevision: props.routeRevision, services: prefs.serviceAlerts ? services : noServices, advisory,
    camera: prefs.cameraAlerts ? props.camera : undefined, signal: prefs.signalAlerts ? nextSignal : undefined,
    report: props.report && prefs.reportAlerts ? { key: props.report.id, distance: props.report.distance, kind: props.report.kind } : undefined,
    fasterRoute: Boolean(props.fasterRoute), limit: props.driving && !limitEstimated && prefs.speedWarning ? limit : undefined,
    speedTolerance: prefs.speedTolerance, traffic: prefs.trafficAlerts ? props.traffic : undefined,
  });
  // GPS geri gelince 3,5 sn yeşil bildirim (sesli anons useVoiceGuidance'ta).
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
    setVoiceOn(level !== 'off');
    if (level !== 'off') setAlertsOnly(level === 'alerts');
  }

  // Sağdaki düğme sütunu memo'lu NavControls'ta; geri çağırmalar ref'ten okunur ki her GPS anında yeniden çizilmesin.
  const controlActions = useRef<ControlActions>({ toggleReport() {}, openAr() {}, overview() {}, north() {}, zoom() {} });
  controlActions.current = {
    toggleReport: () => setReporting((value) => !value),
    openAr: () => props.onOpenWalkingAr?.(),
    overview: () => { holdControls(); props.onOverview({ top: topHeight, bottom: detailsOpen ? restBottom.current : bottomHeight }); },
    north: () => { holdControls(); props.onToggleNorthUp(); },
    zoom: (delta) => { holdControls(); props.onZoom?.(delta); },
  };
  const waiting = waitingForGps || gpsLost;
  const updating = Boolean(rerouting || progress?.offRoute);
  const status = gpsLost ? { title: t('GPS zayıf'), detail: t('Güncel konum bekleniyor'), busy: true }
    : rerouting ? { title: t('Yeni rota'), detail: t('Rota yeniden hesaplanıyor…'), busy: true }
      : progress?.offRoute ? { title: t('Rota dışında'), detail: t('Rota güncellenince yönlendirme sürecek.'), busy: true }
        : waiting || !progress ? { title: t('Konum alınıyor'), detail: t('GPS sinyali bekleniyor'), busy: true } : undefined;
  const arrived = Boolean(progress?.arrived);
  // Anonim trafik örneği (yalnız araç, rotadayken): services/traffic.
  // Tünel modunda konum ve hız tahmindir: trafik örneği gönderilmez.
  useTrafficReporter(props.driving && !props.preview && !arrived && !waiting && !updating && !props.estimated, progress?.along, progress?.snapped, progress?.bearing, limit);
  const speedAlert = props.driving && !arrived && !waiting && speedWarning(kmh, limit, limitEstimated);
  const cameraKey = props.driving && !arrived ? props.camera?.key : undefined;
  useEffect(() => { if (speedAlert) haptics.warning(); }, [speedAlert]);
  useEffect(() => { if (cameraKey) haptics.warning(); }, [cameraKey]);
  // Hareket hâlinde harita araçları geri çekilir. Yolculuk özeti ve hız ekranda kalır.
  const moving = useMotionMode(speedMs, walking);
  const [peek, setPeek] = useState(false);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revealControls = useCallback(() => {
    clearTimeout(revealTimer.current);
    setPeek(true);
    revealTimer.current = setTimeout(() => setPeek(false), 8_000);
  }, []);
  // Düğmelere basıldıkça süre baştan başlar: eskiden kullanırken 6 sn dolunca parmağın altından kaçıyorlardı.
  const holdControls = revealControls;
  useEffect(() => {
    if (props.revealRequest) revealControls();
  }, [props.revealRequest, revealControls]);
  useEffect(() => () => clearTimeout(revealTimer.current), []);
  const calm = moving && !peek && !panel && !reporting && !detailsOpen && !arrived;
  const room = height - topHeight - bottomHeight - 16;
  // Hangi düğmelerin olduğu yalnız ekran boyuna bağlı: eskiden altta bir kart açılınca düğmeler tek tek kayboluyor, kalanlar
  // yer değiştiriyordu. Yer kalmayınca ya da alttaki panel açıkken sütun bütün olarak kenara çekilir.
  const showAuxTools = height >= 560 && Boolean(props.onReport || props.onOpenWalkingAr);
  const showZoomTools = height >= 640 && Boolean(props.onZoom);
  // Tek sütun: bildir (yayada AR ile), genel bakış + pusula, yakınlaştır + uzaklaştır.
  const auxTools = showAuxTools ? (props.onReport ? 1 : 0) + (props.onOpenWalkingAr ? 1 : 0) : 0;
  const columnHeight = (2 + auxTools + (showZoomTools ? 2 : 0)) * CONTROL_SIZE + ((auxTools ? 1 : 0) + (showZoomTools ? 1 : 0)) * 7;
  const showMapTools = !arrived && width >= 272;
  const toolsAway = calm || reporting || detailsOpen || Boolean(panel) || height - topHeight - columnHeight - insets.bottom - 150 < 0;
  const showSpeed = !arrived && room >= (speedAlert ? 80 : 63);
  const visibleCamera = room >= 143 && props.driving ? props.camera : undefined;
  const visibleHazard = !updating && room >= (visibleCamera ? 200 : 143) ? nextHazard : undefined;
  const visibleSignal = !updating && room >= 143 + (visibleCamera ? 57 : 0) + (visibleHazard ? 57 : 0) ? nextSignal : undefined;
  const calmValue = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) { calmValue.setValue(toolsAway ? 1 : 0); return undefined; }
    const animation = Animated.spring(calmValue, { toValue: toolsAway ? 1 : 0, useNativeDriver: true, isInteraction: false, overshootClamping: toolsAway, ...appleSpring(0.34, 0.88) });
    animation.start();
    return () => animation.stop();
  }, [toolsAway, calmValue, reduce]);
  // Araç sütunu cam düğmeler: iOS'ta solmaz (saydam ebeveyndeki cam bozulur), ekranın dışına kayar.
  const columnTop = useGlide(topHeight + 10, reduce);
  const slide = useMemo(() => ({
    opacity: canFadeGlass ? calmValue.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' }) : 1,
    transform: [{ translateY: columnTop }, { translateX: calmValue.interpolate({ inputRange: [0, 1], outputRange: [0, (canFadeGlass ? 30 : CONTROL_SIZE + insets.right + 40) * flow] }) }],
  }), [calmValue, columnTop, insets.right]);
  const viewport = width - insets.left - insets.right;
  const inset = Math.max(10, (viewport - 640) / 2);
  const maneuverInsets = viewport >= 744
    ? { paddingLeft: insets.left + 18, paddingRight: insets.right + viewport - Math.min(540, viewport * 0.6) }
    : undefined;
  const horizontalInsets = { paddingLeft: insets.left + inset, paddingRight: insets.right + inset };

  return <NavigationAppearance.Provider value={nav}><Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { transform: [{ scale }] }]}>
    {/* Üst: manevra kartı ya da varış */}
    <View pointerEvents="box-none" style={[styles.top, maneuverInsets ?? horizontalInsets, { paddingTop: insets.top + 6 }]} onLayout={(event) => setTopHeight(Math.round(event.nativeEvent.layout.height))}>
      {arrived ? <ArrivalBanner destination={props.destination} />
        : <ManeuverCard progress={progress} model={props.model} walking={walking} compact={shortViewport} status={status}
            onReplay={status || props.estimated ? undefined : replay} speaking={speaking} />}
    </View>

    {showMapTools ? <Animated.View pointerEvents={toolsAway ? 'none' : 'box-none'} importantForAccessibility={toolsAway ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={toolsAway} style={[styles.right, { right: horizontalInsets.paddingRight }, slide]}>
      <NavControls overview={Boolean(props.overview)} canReport={Boolean(showAuxTools && props.onReport)} canAr={Boolean(showAuxTools && props.onOpenWalkingAr)}
        northUp={Boolean(props.northUp)} canZoom={showZoomTools} actions={controlActions} />
    </Animated.View> : null}

    {/* Alt: bildirimler + panel */}
    <View pointerEvents="box-none" style={[styles.bottom, horizontalInsets, { paddingBottom: insets.bottom + 7 }]} onLayout={(event) => {
      const size = Math.round(event.nativeEvent.layout.height);
      if (!detailsOpen && !reporting) restBottom.current = size;
      setBottomHeight(size);
    }}>
      {/* Hız göstergesi alttaki yığına bağlı: panel parmakla çekilirken de tam üstünde durur. */}
      {showSpeed ? <View pointerEvents="none" style={[styles.speed, { left: horizontalInsets.paddingLeft }]}>
        <SpeedCluster kmh={waiting ? undefined : kmh} limit={props.driving && !waiting ? limit : undefined} limitEstimated={limitEstimated} driving={props.driving}
          compact={shortViewport || room < 112} camera={visibleCamera} signal={visibleSignal} hazard={visibleHazard} />
      </View> : null}
      {props.preview && !arrived ? <Rise><View style={styles.gpsBack}>
        <NavGlass radius={22} />
        <Ionicons name="play-circle" size={18} color={nav.blue} />
        <Text style={styles.gpsBackText}>{t('Rota önizlemesi')}</Text>
      </View></Rise> : null}
      {props.estimated && !arrived ? <Rise><View style={styles.gpsBack} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <Ionicons name="speedometer-outline" size={18} color={nav.label} />
        <Text style={styles.gpsBackText}>{t('Tünel modu · konum tahmin ediliyor')}</Text>
      </View></Rise> : null}
      {voiceError && voiceOn && !arrived && !waiting && !gpsBack && !props.estimated ? <Rise><View style={styles.gpsBack} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <Ionicons name="volume-mute-outline" size={18} color={nav.label} />
        <Text style={[styles.gpsBackText, { flexShrink: 1, paddingVertical: 6 }]}>{t('Bu dilin ses paketini cihaz ayarlarından yükleyip tekrar dene.')}</Text>
      </View></Rise> : null}
      {gpsBack && !arrived ? <Rise><View style={styles.gpsBack} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <Ionicons name="checkmark-circle" size={18} color={nav.green} />
        <Text style={styles.gpsBackText}>{t('GPS sinyali geri geldi')}</Text>
      </View></Rise> : null}
      {!props.following && !arrived ? <Pressable accessibilityRole="button" accessibilityLabel={t('Konumuma dön')} onPress={props.onRecenter}
        style={({ pressed }) => [styles.recenter, pressed && styles.recenterPressed]}>
        <NavGlass radius={22} />
        <NavSymbol name="locate" size={21} color={nav.label} /><Text style={styles.recenterText}>{t('Konumuma dön')}</Text>
      </Pressable> : null}
      {reporting && props.onReport && !arrived ? <Rise><View style={styles.reportPicker}>
        <NavGlass radius={22} />
        <View style={styles.reportHead}>
          <Text style={styles.fasterTitle}>{t('Yol durumu')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Bildirimi kapat')} style={styles.dismissButton} onPress={() => setReporting(false)}>
            <Ionicons name="close" size={20} color={nav.secondary} />
          </Pressable>
        </View>
        {/* 12 tür, 4 sütun: sürerken tek dokunuş. Bildirim bütün sürücülere gider (sunucu varsa). */}
        <ScrollView style={{ maxHeight: Math.min(280, height * 0.37) }} contentContainerStyle={styles.reportGrid}>
          {reportKinds.map((kind) => <Pressable key={kind} accessibilityRole="button" accessibilityLabel={t('{label} bildir', { label: t(reportMeta[kind].label) })}
            onPress={() => { haptics.success(); props.onReport?.(kind); setReporting(false); setReportSent(kind); }}
            style={({ pressed }) => [styles.reportChoice, pressed && styles.reportPressed]}>
            <View style={[styles.reportBadge, { backgroundColor: reportMeta[kind].color }]}>
              <Ionicons name={reportMeta[kind].icon} size={24} color="#FFFFFF" />
            </View>
            <Text style={styles.reportChoiceText} numberOfLines={2}>{tx(reportMeta[kind].label)}</Text>
          </Pressable>)}
        </ScrollView>
        <Text style={styles.reportNote}>{reportsShared ? t('Bildirimin bu yoldan geçen bütün sürücülere gider.') : t('Bildirimin bu cihazda görünür.')}</Text>
      </View></Rise> : null}
      {reportSent && !reporting && !arrived ? <Rise><View style={styles.gpsBack} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <Ionicons name="checkmark-circle" size={18} color={nav.green} />
        <Text style={styles.gpsBackText}>{tx(reportMeta[reportSent].label)} · {reportsShared?t('Sürücülere iletildi'):t('Bildirildi')}</Text>
      </View></Rise> : null}
      {props.report && !reporting && !arrived ? <Rise><View style={styles.faster} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <View style={[styles.fasterIcon, { backgroundColor: reportMeta[props.report.kind].color }]}><Ionicons name={reportMeta[props.report.kind].icon} size={18} color="#FFFFFF" /></View>
        <View style={styles.flex}>
          <Text style={styles.fasterTitle}>{navText(props.report.kind)||tx(reportMeta[props.report.kind].ahead)}</Text>
          <Text style={styles.fasterText}>{props.report.distance <= 200 ? t('Hâlâ var mı?') : formatDistance(props.report.distance) + ' · '+t('Sürücü bildirimi')}</Text>
        </View>
        {props.report.distance <= 200 && props.onVoteReport ? <>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Bildirim artık yok')} style={styles.dismissButton} onPress={() => { haptics.selection(); props.onVoteReport?.(props.report!.id, false); }}>
            <Text style={styles.fasterStay}>{t('Yok')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Bildirim hâlâ var')} onPress={() => { haptics.success(); props.onVoteReport?.(props.report!.id, true); }} style={styles.fasterGo}>
            <Text style={styles.fasterGoText}>{t('Var')}</Text>
          </Pressable>
        </> : null}
      </View></Rise> : null}
      {props.fasterRoute && !arrived ? <Rise><View style={styles.faster} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <View style={styles.fasterIcon}><Ionicons name="flash" size={18} color={nav.green} /></View>
        <View style={styles.flex}>
          <Text style={styles.fasterTitle}>{t('{time} daha hızlı',{time:formatDuration(props.fasterRoute.savedSeconds)})}</Text>
          <Text style={styles.fasterText}>{t('Trafiksiz süre tahminine göre daha kısa')}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Bu yolda kal')} style={styles.dismissButton} onPress={() => { haptics.selection(); props.onDismissFaster?.(); }}>
          <Text style={styles.fasterStay}>{t('Kalsın')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Daha hızlı yola geç')} onPress={() => { haptics.success(); props.onAcceptFaster?.(); }} style={styles.fasterGo}>
          <Text style={styles.fasterGoText}>{tType('Geç')}</Text>
        </Pressable>
      </View></Rise> : null}
      {advisory && !arrived ? <Rise><View style={styles.advisory} accessibilityLiveRegion="polite">
        <NavGlass radius={22} />
        <Ionicons name={advisory.cue === 'night' ? 'moon' : 'cafe'} size={20} color={nav.orange} />
        <View style={styles.flex}>
          <Text style={styles.advisoryTitle}>{advisory.cue === 'night' ? navText('nightTitle') : navText('break')}</Text>
          <Text style={styles.advisoryText}>{advisory.cue === 'night' ? navText('advice') : tx(advisory.message)}</Text>
          {advisory.cue !== 'night' ? <Pressable accessibilityRole="button" onPress={() => { setPanel('rest'); dismiss(); }} style={styles.advisoryAction}>
            <Text style={styles.advisoryLink}>{t('Mola yerlerini göster')}</Text>
          </Pressable> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Hatırlatmayı kapat')} onPress={dismiss} style={styles.dismissButton}>
          <Ionicons name="close" size={18} color={nav.secondary} />
        </Pressable>
      </View></Rise> : null}
      {props.alternative && props.alternative.place.id!==ignored && !arrived && !advisory && !props.fasterRoute && !reporting && !props.report && !waiting && !updating && !panel && !detailsOpen && (!props.driving || (kmh!==undefined && kmh<3)) ?
        <View style={styles.advisory}>
          <NavGlass radius={22}/>
          <Ionicons name="trail-sign-outline" color={nav.blue} size={21}/>
          <View style={styles.flex}>
            <Text style={styles.advisoryTitle}>{tx(props.alternative.why)}</Text>
            <Pressable accessibilityRole="button" style={styles.advisoryAction} onPress={props.alternative.accept}>
              <Text style={styles.advisoryLink}>{t('{name} rotasına bak', { name: props.alternative.place.name })}</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Öneriyi kapat')} style={styles.dismissButton} onPress={()=>setIgnored(props.alternative?.place.id)}>
            <Ionicons name="close" size={18} color={nav.secondary}/>
          </Pressable>
        </View> : null}
      {/* Durunca küçük reklam bandı: başka bir uyarı/panel açıkken gösterilmez. */}
      {!adFree && props.driving && !props.preview && !arrived ? <NavAdBanner province={startRegion.current}
        stopped={!props.alternative && !waiting && !updating && kmh !== undefined && kmh < 3 && !reporting && !props.report && !props.fasterRoute && !advisory && !detailsOpen && !panel} /> : null}
      {currentRoad && !shortViewport && !detailsOpen && !arrived && !updating && !waiting ? <View style={styles.roadPill} accessibilityLabel={t('Şu an {road}', { road: currentRoad })}>
        <NavGlass radius={16} />
        <Text style={styles.roadPillText} numberOfLines={1}>{tx(currentRoad)}</Text>
      </View> : null}
      {arrived ? props.preview ? null : <ArrivalCard trip={props.trip} visited={props.visited} note={props.arrivalNote} askTraffic={props.driving && apiEnabled}
        onMarkVisited={props.onMarkVisited} onWalkLastLeg={props.onWalkLastLeg} onExplore={props.onExplore} onExit={props.onExit} />
        : <TripSheet progress={progress} destination={props.destination} driving={props.driving} trip={props.trip}
          towns={props.towns ?? noTowns} services={services} servicesLoading={props.servicesLoading} servicesError={props.servicesError}
          onRetryServices={props.onRetryServices} panel={panel} onPanel={setPanel} onFocusService={props.onFocusService} onAddService={props.onAddService}
          stops={props.stops} onRemoveStop={props.onRemoveStop}
          voice={voice} speaking={speaking} onVoice={changeVoice} northUp={props.northUp} onToggleNorthUp={props.onToggleNorthUp} onShareEta={props.onShareEta}
          onOverview={() => controlActions.current.overview()} onExit={props.onExit} compact={calm} onReveal={revealControls} onExpandedChange={setDetailsOpen}
          onToggleVoice={() => changeVoice(voice === 'off' ? alertsOnly ? 'alerts' : 'full' : 'off')}
          onOpenWalkingAr={props.onOpenWalkingAr} onToggleReport={props.onReport ? () => controlActions.current.toggleReport() : undefined}
          onToggleTheme={props.onToggleTheme} />}
    </View>
  </Animated.View></NavigationAppearance.Provider>;
}

const CONTROL_SIZE = 46;

function makeStyles(nav: NavPalette) { return StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  right: { position: 'absolute', top: 0, alignItems: 'flex-end', gap: 7 },
  group: { width: CONTROL_SIZE, alignItems: 'center', borderRadius: 17, borderCurve: 'continuous', overflow: 'hidden',
    backgroundColor: navSurfaceBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  groupDivider: { height: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginHorizontal: 11, backgroundColor: nav.hairline },
  gpsBack: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44, borderRadius: 22,
    backgroundColor: navSurfaceBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  gpsBackText: { fontSize: 15, fontWeight: '600', color: nav.label },
  navButton: { width: CONTROL_SIZE, height: CONTROL_SIZE, alignItems: 'center', justifyContent: 'center' },
  navButtonActive: { backgroundColor: nav.blueWash },
  navButtonShortLabel: { color: nav.label, fontSize: 11, fontWeight: '800' },
  navButtonPressed: { backgroundColor: nav.pressed },
  // Yığının hemen üstünde 400'lük boş alan, gösterge onun dibinde durur. `bottom: '100%'` iOS'ta iç boşluğu saymıyor, boyu sıfır
  // kutu da uyarı kartı eklenince kayıyordu: ikisinde de gösterge alt panelin arkasına giriyordu.
  speed: { position: 'absolute', top: -410, height: 400, justifyContent: 'flex-end', alignItems: 'flex-start' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: spacing.xs },
  recenter: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 15, minHeight: 46,
    borderRadius: 22, borderCurve: 'continuous', backgroundColor: navSurfaceBackground, ...navShadow },
  recenterPressed: { opacity: 0.82 },
  recenterText: { flexShrink: 1, fontSize: 15, fontWeight: '800', color: nav.label },
  faster: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 22, backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  fasterIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.raised },
  fasterTitle: { fontSize: 16, fontWeight: '600', color: nav.label },
  fasterText: { fontSize: 13, color: nav.secondary, marginTop: 1 },
  dismissButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  fasterStay: { fontSize: 14, fontWeight: '700', color: nav.secondary, paddingHorizontal: 4 },
  fasterGo: { paddingHorizontal: 18, minHeight: 44, justifyContent: 'center', borderRadius: 22, backgroundColor: nav.greenWash },
  fasterGoText: { fontSize: 15, fontWeight: '700', color: nav.green },
  reportPicker: { padding: spacing.sm, borderRadius: 22, backgroundColor: navSurfaceBackground, gap: spacing.sm, overflow: 'hidden' },
  reportHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  reportGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  reportChoice: { width: '25%', minHeight: 78, borderRadius: 16, alignItems: 'center', justifyContent: 'flex-start', gap: 5, paddingTop: 4 },
  reportBadge: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  reportNote: { fontSize: 12, color: nav.secondary, textAlign: 'center' },
  reportPressed: { opacity: 0.75 },
  reportChoiceText: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: nav.label, textAlign: 'center' },
  advisory: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, padding: spacing.sm, borderRadius: 22, backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  advisoryTitle: { fontSize: 16, fontWeight: '600', color: nav.label },
  advisoryText: { fontSize: 14, color: nav.secondary, marginTop: 2 },
  advisoryAction: { justifyContent: 'center', alignSelf: 'flex-start', minHeight: 44 },
  advisoryLink: { color: nav.orange, fontSize: 15, fontWeight: '600' },
  // Şu anki yol: alt kartın üstünde küçük koyu hap.
  roadPill: { alignSelf: 'center', maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline },
  roadPillText: { color: nav.label, fontSize: 15, fontWeight: '600' },
});
}

const dayStyles = makeStyles(navDay);
const nightStyles = makeStyles(navNight);
const hudStyles = (nav: NavPalette) => nav === navNight ? nightStyles : dayStyles;
