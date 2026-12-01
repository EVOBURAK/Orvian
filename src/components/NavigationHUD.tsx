import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '../services/haptics';
import { maneuverDistance } from '../services/navigation';
import { useSpeedLimit } from '../services/speedLimit';
import type { NavModel, NavProgress } from '../services/navigation';
import { serviceMeta, upcoming } from '../services/roadServices';
import type { RoadService, ServiceKind } from '../services/roadServices';
import { arrivalTime, formatDistance, formatDuration, stepIcon } from '../services/routing';
import { cardShadow, colors, radius, spacing } from '../theme';
import { useStored } from '../features/storage';
import { NAVIGATION_EFFECTS_KEY } from '../data/navigationAudio';
import { useVoiceGuidance } from '../services/voiceGuidance';
import { useDrivingAdvisories } from '../services/useDrivingAdvisories';
import type { GeoPoint } from '../services/geocoding';
import type { Lane, RouteStep } from '../routing';
import { Glass } from './Glass';
import { Rise, SpringPressable } from './motion';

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
  /** Yaya/patika modu: sesli uyarı mesafeleri kısalır. Verilmezse hızdan tahmin edilir. */
  walking?: boolean;
  driving: boolean;
  routeStart?: GeoPoint;
  routeRevision: number;
  fixAt?: number;
  /** Alt panelde seçilen hizmet türü değişince (harita o türün sıradaki noktalarını gösterir). */
  onPanelChange?: (kind: ServiceKind | null) => void;
  servicesLoading?: boolean;
  servicesError?: boolean;
  onRetryServices: () => void;
  /** Adım listesi, yol adı ve ilerleme çubuğu için rota modeli. */
  model?: NavModel | null;
  northUp: boolean;
  onToggleNorthUp: () => void;
  onShareEta: () => void;
  /** Yolculuk özeti: başlangıç zamanı ve gerçekte kat edilen mesafe. */
  trip: { startedAt: number; travelledMeters: number };
  onMarkVisited?: () => void;
  visited?: boolean;
  /** Yaklaşan hız kamerası (src/routing/session: 800 m kala). */
  camera?: { key: string; distance: number; maxspeed?: number };
  /** Sürüşte bulunan daha hızlı yol. */
  fasterRoute?: { savedSeconds: number };
  onAcceptFaster?: () => void;
  onDismissFaster?: () => void;
};

const quickKinds: ServiceKind[] = ['fuel', 'food', 'rest', 'ev'];
// Bisiklet ve yürüyüşte akaryakıt/şarj anlamsız: lezzet ve mola yerleri gösterilir.
const walkKinds: ServiceKind[] = ['food', 'rest'];

/** Uygulama içi navigasyon arayüzü: üstte manevra kartı, altta varış özeti ve yol üstü hizmet kısayolları. */
export function NavigationHUD(props: Props) {
  const { progress, tone, destination, speedMs, following, rerouting, waitingForGps, services } = props;
  const insets = useSafeAreaInsets();
  const [panel, setPanelState] = useState<ServiceKind | null>(null);
  const [stepsOpen, setStepsOpen] = useState(false);
  // Apple Haritalar gibi: kartı aşağı çek → adımlar açılır; yukarı kaydır → kapanır.
  const stepsPan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 14 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.4,
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 28) { haptics.selection(); setStepsOpen(true); }
      else if (gesture.dy < -28) { haptics.selection(); setStepsOpen(false); }
    },
  }), []);
  const model = props.model;
  // Kalan adımlar (dönüşler) ve şu an üzerinde bulunulan yolun adı.
  const remainingSteps = model && progress ? model.steps.map((step, index) => ({ step, index, at: (model.stepStarts[index] ?? 0) - progress.along }))
    .filter(({ index }) => index > progress.stepIndex) : [];
  const currentRoad = model && progress ? model.steps[progress.stepIndex]?.road : undefined;
  const travelled = model && progress ? Math.max(0, Math.min(1, progress.along / Math.max(1, model.total))) : 0;
  const elapsed = Math.max(0, (Date.now() - props.trip.startedAt) / 1000);
  const setPanel = (kind: ServiceKind | null) => { setPanelState(kind); props.onPanelChange?.(kind); };
  const next = progress?.next;
  const kmh = typeof speedMs === 'number' && speedMs >= 0 ? Math.round(speedMs * 3.6) : undefined;
  // Hız sınırı (OSM maxspeed) — yalnızca araçla; aşınca rozet kırmızıya döner ve bir kez titreşir.
  const speedLimit = useSpeedLimit(Boolean(props.driving) && !progress?.arrived, progress && progress.offset < 50 ? progress.snapped : undefined,
    progress?.bearing, currentRoad);
  // Yol sınırı (OSM maxspeed) bilinmiyorsa yaklaşan radarın sınırı kullanılır.
  const limit = speedLimit ?? props.camera?.maxspeed;
  const speeding = limit !== undefined && kmh !== undefined && kmh > limit + Math.max(4, limit * 0.06);
  const speedingWarned = useRef(false);
  useEffect(() => {
    if (speeding && !speedingWarned.current) { speedingWarned.current = true; haptics.warning(); }
    if (!speeding) speedingWarned.current = false;
  }, [speeding]);
  const list = panel && progress ? upcoming(services, panel, progress.along, 4) : [];
  // Navigasyon açıkken ekran kararmasın / kilitlenmesin.
  useKeepAwake('roamly-navigation');
  // Sesli yönlendirme (tercih cihazda saklanır).
  const [voice, setVoice, voiceLoaded] = useStored('nav.voice', true);
  const [effects, , effectsLoaded] = useStored(NAVIGATION_EFFECTS_KEY, true);
  const { advisory, dismiss } = useDrivingAdvisories(props.driving, progress?.arrived ?? false, progress?.snapped ?? props.routeStart);
  const { gpsLost, confirmVoice } = useVoiceGuidance({
    progress, rerouting, enabled: voiceLoaded && effectsLoaded && voice, effects, speedMs,
    walking: props.walking ?? false, driving: props.driving,
    fixAt: props.fixAt, routeRevision: props.routeRevision, services, advisory, camera: props.camera,
  });
  const waiting = waitingForGps || gpsLost;
  const updating = rerouting || progress?.offRoute;
  const maneuverTitle = gpsLost ? 'GPS sinyali zayıf' : rerouting ? 'Rota yenileniyor' : progress?.offRoute ? 'Rota dışında'
    : waiting || !progress ? 'Konum alınıyor' : maneuverDistance(next ? progress.toManeuver : progress.remainingMeters);
  const maneuverDetail = waiting ? 'Güncel konum bekleniyor' : updating ? 'Rota güncellenince yönlendirme devam edecek.'
    : next?.instruction ?? 'Varışa kadar devam et.';

  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {/* Manevra kartı */}
    <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + spacing.xs }]}>
      {progress?.arrived ? <Rise><View style={[styles.maneuver, { paddingBottom: spacing.md }]}>
        <Glass dark tint={colors.greenDark} pointerEvents="none" style={StyleSheet.absoluteFill} />
        <View style={styles.maneuverIcon}><Ionicons name="flag" size={30} color={colors.onDark} /></View>
        <View style={styles.flex}>
          <Text style={styles.maneuverDistance}>Vardın</Text>
          <Text style={styles.maneuverText} numberOfLines={2}>{destination}</Text>
        </View>
      </View></Rise> : <Rise key={'step-' + (progress?.stepIndex ?? -1) + (rerouting ? '-r' : '')}><View style={styles.maneuverCard}
        {...(remainingSteps.length ? stepsPan.panHandlers : null)}>
        <Glass dark tint={colors.ink} pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Pressable accessibilityRole="button" accessibilityLiveRegion="polite"
          accessibilityLabel={maneuverTitle + '. ' + maneuverDetail + (remainingSteps.length ? '. Tüm adımları göster' : '')}
          accessibilityHint={remainingSteps.length ? 'Kalan dönüşlerin listesini açar ya da kapatır' : undefined}
          disabled={!remainingSteps.length} onPress={() => { haptics.selection(); setStepsOpen((value) => !value); }}
          style={styles.maneuver}>
          <View style={[styles.maneuverIcon, { backgroundColor: tone }]}>
            {waiting || updating ? <ActivityIndicator color={colors.onDark} />
              : <Ionicons name={next ? stepIcon(next.instruction) : 'arrow-up'} size={34} color={colors.onDark} />}
          </View>
          <View style={styles.flex}>
            <Text style={styles.maneuverDistance}>{maneuverTitle}</Text>
            <Text style={styles.maneuverText} numberOfLines={2}>{maneuverDetail}</Text>
            {next?.road && !updating && !waiting ? <Text style={styles.road} numberOfLines={1}>{next.road}</Text> : null}
            {next?.toward && !updating && !waiting ? <View style={styles.signRow}>
              {next.exit ? <Text style={styles.exitBadge}>{next.exit}</Text> : null}
              <Text style={styles.toward} numberOfLines={1}>{next.toward} yönü</Text>
            </View> : null}
          </View>
        </Pressable>
        {next && progress && !updating && !waiting && progress.toManeuver < 1500 ? <LaneGuide step={next} /> : null}
        {stepsOpen && remainingSteps.length ? <ScrollView style={styles.stepsList} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          {remainingSteps.map(({ step, index, at }, order) => <StepRow key={index} order={order} tone={tone}
            icon={stepIcon(step.instruction)} title={step.instruction} road={step.road} distance={formatDistance(Math.max(0, at))} />)}
        </ScrollView> : null}
        {remainingSteps.length ? <Pressable accessibilityRole="button" accessibilityLabel={stepsOpen ? 'Adımları gizle' : 'Kalan adımları göster'}
          hitSlop={8} onPress={() => { haptics.selection(); setStepsOpen((value) => !value); }} style={styles.grabberHit}>
          <View style={styles.grabber} />
        </Pressable> : null}
      </View></Rise>}
      {progress?.after && !progress.arrived && !updating && !waiting && progress.toManeuver < 1200 ? <View style={styles.thenPill}>
        <Text style={styles.thenLabel}>Sonra</Text>
        <Ionicons name={stepIcon(progress.after.instruction)} size={15} color={colors.onDark} />
        <Text style={styles.thenText} numberOfLines={1}>{progress.after.instruction}</Text>
      </View> : null}
    </View>

    {/* Sağ kenar kontrolleri */}
    <View pointerEvents="box-none" style={[styles.side, { top: insets.top + 170 }]}>
      <Glass interactive style={styles.round}><Pressable accessibilityRole="button" accessibilityLabel={voice ? 'Sesli yönlendirmeyi kapat' : 'Sesli yönlendirmeyi aç'}
        accessibilityState={{ selected: voice }} onPress={() => { haptics.selection(); const next = !voice; setVoice(next); if (next) confirmVoice(); }} style={styles.roundHit}>
        <Ionicons name={voice ? 'volume-high' : 'volume-mute'} size={20} color={voice ? colors.green : colors.muted} /></Pressable></Glass>
      <Glass interactive style={styles.round}><Pressable accessibilityRole="button" accessibilityLabel={props.northUp ? 'Gidiş yönü yukarı' : 'Kuzey yukarı'}
        accessibilityState={{ selected: props.northUp }} onPress={() => { haptics.selection(); props.onToggleNorthUp(); }} style={styles.roundHit}>
        <Ionicons name={props.northUp ? 'compass' : 'compass-outline'} size={21} color={props.northUp ? tone : colors.ink} /></Pressable></Glass>
      <Glass interactive style={styles.round}><Pressable accessibilityRole="button" accessibilityLabel="Varış saatini paylaş" onPress={() => { haptics.selection(); props.onShareEta(); }} style={styles.roundHit}>
        <Ionicons name="share-social-outline" size={20} color={colors.ink} /></Pressable></Glass>
      <Glass interactive style={styles.round}><Pressable accessibilityRole="button" accessibilityLabel="Rotaya genel bakış" onPress={props.onOverview} style={styles.roundHit}>
        <Ionicons name="git-network-outline" size={20} color={colors.ink} /></Pressable></Glass>
      {!following ? <Glass interactive style={styles.round}><Pressable accessibilityRole="button" accessibilityLabel="Konumuma ortala" onPress={props.onRecenter} style={styles.roundHit}>
        <Ionicons name="navigate" size={20} color={tone} /></Pressable></Glass> : null}
    </View>

    {/* Hız */}
    {kmh !== undefined || limit !== undefined || props.camera ? <View style={[styles.speedStack, { bottom: insets.bottom + 168 }]} pointerEvents="none">
      {props.camera ? <CameraWarning camera={props.camera} /> : null}
      {limit !== undefined ? <View accessible accessibilityLabel={'Hız sınırı ' + limit + ' kilometre'} style={styles.limitSign}>
        <Text style={styles.limitValue}>{limit}</Text>
      </View> : null}
      {kmh !== undefined ? <View accessible accessibilityLabel={'Hız ' + kmh + ' kilometre' + (speeding ? ', hız sınırını aşıyorsun' : '')}
        style={[styles.speed, styles.speedInline, speeding && styles.speeding]}>
        <Text style={[styles.speedValue, speeding && styles.speedingText]}>{kmh}</Text><Text style={[styles.speedUnit, speeding && styles.speedingText]}>km/sa</Text>
      </View> : null}
    </View> : null}

    {/* Alt panel */}
    <View pointerEvents="box-none" style={[styles.bottom, { paddingBottom: insets.bottom + spacing.xs }]}>
      {props.fasterRoute && !progress?.arrived ? <Rise><View style={styles.faster} accessibilityLiveRegion="polite">
        <Ionicons name="flash" size={18} color={colors.onDark} />
        <Text style={styles.fasterText} numberOfLines={2}>{formatDuration(props.fasterRoute.savedSeconds)} daha hızlı bir yol bulundu</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Daha hızlı yola geç" onPress={() => { haptics.success(); props.onAcceptFaster?.(); }} style={styles.fasterGo}>
          <Text style={styles.fasterGoText}>Geç</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Bu yolda kal" hitSlop={8} onPress={() => { haptics.selection(); props.onDismissFaster?.(); }}>
          <Text style={styles.fasterStay}>Kalsın</Text>
        </Pressable>
      </View></Rise> : null}
      {panel ? <Rise><View style={styles.servicePanel}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
        <View style={styles.serviceHead}>
          <Ionicons name={serviceMeta[panel].icon} size={16} color={serviceMeta[panel].color} />
          <Text style={styles.serviceTitle}>Sıradaki {serviceMeta[panel].label.toLocaleLowerCase('tr-TR')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={10} onPress={() => setPanel(null)}><Ionicons name="close" size={18} color={colors.muted} /></Pressable>
        </View>
        {list.length ? list.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => props.onFocusService(item)} style={styles.serviceRow}>
          <View style={styles.flex}>
            <Text style={styles.serviceName} numberOfLines={1}>{item.name}{item.brand ? ' · ' + item.brand : ''}</Text>
            <Text style={styles.serviceMeta} numberOfLines={1}>{formatDistance(Math.max(0, item.alongMeters - (progress?.along ?? 0)))} sonra · {item.offsetMeters < 120 ? 'yol kenarında' : 'rotadan ' + formatDistance(item.offsetMeters)}{item.local ? ' · yöresel' : ''}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={item.name + ' durağını ekle'} hitSlop={6} onPress={() => { haptics.light(); props.onAddService(item); setPanel(null); }} style={[styles.addStop, { backgroundColor: serviceMeta[panel].color }]}>
            <Ionicons name="add" size={18} color={colors.onDark} />
          </Pressable>
        </Pressable>) : props.servicesError ? <Pressable accessibilityRole="button" onPress={props.onRetryServices} style={styles.serviceRow}>
          <Ionicons name="refresh-outline" size={19} color={tone} />
          <Text style={styles.serviceName}>Yeniden yükle</Text>
        </Pressable> : <Text style={styles.serviceMeta}>{props.servicesLoading ? 'Yol üstü hizmetler yükleniyor…'
          : 'Rotanın kalanında kayıtlı ' + serviceMeta[panel].short.toLocaleLowerCase('tr-TR') + ' noktası yok.'}</Text>}
      </View></Rise> : null}
      {advisory ? <View style={styles.advisory} accessibilityLiveRegion="polite">
        <Ionicons name={advisory.cue === 'night' ? 'moon-outline' : 'cafe-outline'} size={21} color={colors.amber} />
        <View style={styles.flex}>
          <Text style={styles.serviceTitle}>{advisory.title}</Text>
          <Text style={styles.serviceMeta}>{advisory.message}</Text>
          {advisory.cue !== 'night' ? <Pressable accessibilityRole="button" onPress={() => { setPanel('rest'); dismiss(); }} style={styles.advisoryAction}>
            <Text style={styles.advisoryLink}>Mola yerlerini göster</Text>
          </Pressable> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Hatırlatmayı kapat" onPress={dismiss} hitSlop={9} style={styles.advisoryClose}>
          <Ionicons name="close" size={18} color={colors.muted} />
        </Pressable>
      </View> : null}
      {currentRoad && !progress?.arrived && !updating && !waiting ? <View style={styles.roadPill} accessibilityLabel={'Şu an ' + currentRoad}>
        <Text style={styles.roadPillText} numberOfLines={1}>{currentRoad}</Text>
      </View> : null}
      {progress?.arrived ? <Rise><View style={styles.arrival}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Text style={styles.serviceTitle}>Yolculuk özeti</Text>
        <View style={styles.arrivalStats}>
          <Stat label="Süre" value={formatDuration(elapsed)} />
          <Stat label="Yol" value={formatDistance(props.trip.travelledMeters)} />
          <Stat label="Ort. hız" value={elapsed > 60 ? Math.round((props.trip.travelledMeters / elapsed) * 3.6) + ' km/sa' : '–'} />
        </View>
        <View style={styles.arrivalActions}>
          {props.onMarkVisited ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); props.onMarkVisited?.(); }}
            style={[styles.arrivalSecondary, props.visited && { borderColor: tone }]}>
            <Ionicons name={props.visited ? 'checkmark-circle' : 'flag-outline'} size={18} color={tone} />
            <Text style={[styles.arrivalSecondaryText, { color: tone }]}>{props.visited ? 'Gittim' : 'Gittim olarak işaretle'}</Text>
          </Pressable> : null}
          <SpringPressable accessibilityRole="button" onPress={() => { haptics.medium(); props.onExit(); }} style={styles.exit}>
            <Text style={styles.exitText}>Bitir</Text>
          </SpringPressable>
        </View>
      </View></Rise> : null}
      {progress?.arrived ? null : <View style={styles.summary}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
        <View style={styles.progressTrack}><View style={[styles.progressFill, { width: (travelled * 100) + '%', backgroundColor: tone }]} /></View>
        <View style={styles.summaryRow}>
          <View style={styles.trioRow} accessible accessibilityLabel={progress ? 'Varış ' + arrivalTime(progress.remainingSeconds) + ', '
            + formatDuration(progress.remainingSeconds) + ', ' + formatDistance(progress.remainingMeters) + ' kaldı' : 'Varış hesaplanıyor'}>
            <Trio value={progress ? arrivalTime(progress.remainingSeconds) : '--:--'} unit="varış" color={tone} />
            <Trio {...(progress ? durationParts(progress.remainingSeconds) : { value: '–', unit: 'dk' })} />
            <Trio {...(progress ? distanceParts(progress.remainingMeters) : { value: '–', unit: 'km' })} />
          </View>
          <SpringPressable accessibilityRole="button" accessibilityLabel="Navigasyonu bitir" onPress={() => { haptics.medium(); props.onExit(); }} style={styles.exit}>
            <Text style={styles.exitText}>Bitir</Text>
          </SpringPressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick}>
          {(props.driving ? quickKinds : walkKinds).map((kind) => {
            const count = progress ? services.filter((item) => item.kind === kind && item.alongMeters > progress.along).length : 0;
            const active = panel === kind;
            return <Pressable key={kind} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={serviceMeta[kind].label + ', ' + count}
              onPress={() => { haptics.selection(); setPanel(active ? null : kind); }}
              style={[styles.quickChip, active && { backgroundColor: serviceMeta[kind].color, borderColor: serviceMeta[kind].color }]}>
              <Ionicons name={serviceMeta[kind].icon} size={14} color={active ? colors.onDark : serviceMeta[kind].color} />
              <Text style={[styles.quickText, active && { color: colors.onDark }]}>{serviceMeta[kind].short}{count ? ' ' + count : ''}</Text>
            </Pressable>;
          })}
        </ScrollView>
      </View>}
    </View>
  </View>;
}

/** "1:09 sa" / "23 dk" — büyük sayı, altında küçük birim (Apple Haritalar özeti gibi). */
function durationParts(seconds: number) {
  const minutes = Math.max(0, Math.round(seconds / 60));
  if (minutes >= 60) return { value: Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0'), unit: 'sa' };
  return { value: String(minutes), unit: 'dk' };
}

function distanceParts(meters: number) {
  if (meters < 1000) return { value: String(Math.max(0, Math.round(meters / 10) * 10)), unit: 'm' };
  const km = meters / 1000;
  return { value: km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km)), unit: 'km' };
}

function Trio({ value, unit, color }: { value: string; unit: string; color?: string }) {
  return <View style={styles.trio}>
    <Text style={[styles.trioValue, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={styles.trioUnit}>{unit}</Text>
  </View>;
}

/** Adım satırı: sırayla, hafif gecikmeyle kayarak ve belirerek gelir. */
function StepRow({ order, tone, icon, title, road, distance }: {
  order: number; tone: string; icon: ReturnType<typeof stepIcon>; title: string; road?: string; distance: string;
}) {
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // Düz zamanlı değil yay fiziğiyle: satırlar sırayla, hafif yaylanarak yerine oturur.
    Animated.sequence([Animated.delay(Math.min(order, 8) * 35),
      Animated.spring(appear, { toValue: 1, stiffness: 320, damping: 26, useNativeDriver: true })]).start();
  }, [appear, order]);
  return <Animated.View style={[styles.stepRow, { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
    <View style={[styles.stepIcon, { backgroundColor: tone }]}><Ionicons name={icon} size={18} color={colors.onDark} /></View>
    <View style={styles.flex}>
      <Text style={styles.stepTitle} numberOfLines={2}>{title}</Text>
      {road ? <Text style={styles.stepRoad} numberOfLines={1}>{road}</Text> : null}
    </View>
    <Text style={styles.stepDistance}>{distance}</Text>
  </Animated.View>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

/** Şerit yönü → ok açısı (derece, yukarı = düz). */
const laneAngles: Record<string, number> = {
  straight: 0, 'slight left': -40, left: -90, 'sharp left': -135, 'slight right': 40, right: 90, 'sharp right': 135,
  uturn: -180, 'merge to left': -25, 'merge to right': 25, none: 0,
};

/**
 * Şerit rehberi. OSM'de şerit bilgisi varsa (turn:lanes) her şerit oku çizilir, rotanın kullandığı şeritler vurgulanır.
 * Türkiye'de bu veri çok seyrek: yoksa çıkış/ayrım/rampada "sağ/sol şeritte kal" önerisi gösterilir.
 */
function LaneGuide({ step }: { step: RouteStep }) {
  if (step.lanes?.length) {
    return <View style={styles.lanes} accessible accessibilityLabel={'Şeritler: ' + step.lanes.map((lane: Lane, index: number) => (index + 1) + '. şerit ' + (lane.valid ? 'uygun' : 'değil')).join(', ')}>
      {step.lanes.map((lane: Lane, index: number) => <View key={index} style={[styles.lane, lane.valid && styles.laneValid]}>
        <Ionicons name="arrow-up" size={20} color={lane.valid ? colors.onDark : colors.onDarkMuted}
          style={{ transform: [{ rotate: (laneAngles[lane.indications[0]] ?? 0) + 'deg' }] }} />
      </View>)}
    </View>;
  }
  if (!step.keepSide) return null;
  const left = step.keepSide === 'left';
  return <View style={[styles.lanes, styles.keepSide]} accessible accessibilityLabel={left ? 'Sol şeritte kal' : 'Sağ şeritte kal'}>
    {left ? <Ionicons name="arrow-back" size={16} color={colors.onDark} /> : null}
    <Text style={styles.keepSideText}>{left ? 'Sol şeritte kal' : 'Sağ şeritte kal'}</Text>
    {left ? null : <Ionicons name="arrow-forward" size={16} color={colors.onDark} />}
  </View>;
}

/** Radar uyarısı: kalan mesafe ve (biliniyorsa) hız sınırı. Her yeni kamerada bir kez titreşir. */
function CameraWarning({ camera }: { camera: { distance: number; maxspeed?: number } }) {
  const warned = useRef(false);
  useEffect(() => {
    if (!warned.current) { warned.current = true; haptics.warning(); }
  }, []);
  return <View accessible accessibilityLiveRegion="assertive" accessibilityLabel={'Radar, ' + Math.round(camera.distance) + ' metre' + (camera.maxspeed ? ', sınır ' + camera.maxspeed : '')}
    style={styles.camera}>
    <Ionicons name="camera" size={15} color={colors.onDark} />
    <Text style={styles.cameraText}>{maneuverDistance(camera.distance)}</Text>
  </View>;
}

const styles = StyleSheet.create({
  signRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  exitBadge: { fontSize: 12, fontWeight: '900', color: '#111111', backgroundColor: '#F2C200', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  toward: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.onDark },
  lanes: { flexDirection: 'row', alignSelf: 'center', gap: 4, marginTop: spacing.xs, marginBottom: 2, padding: 4, borderRadius: radius.sm, backgroundColor: '#0B1A33' },
  lane: { width: 32, height: 34, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1F2A3D' },
  laneValid: { backgroundColor: '#1F4FB8' },
  keepSide: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, gap: 6, backgroundColor: '#1F4FB8' },
  keepSideText: { fontSize: 13, fontWeight: '800', color: colors.onDark },
  camera: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: '#D62D20' },
  cameraText: { fontSize: 12, fontWeight: '900', color: colors.onDark, fontVariant: ['tabular-nums'] },
  faster: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: 10, borderRadius: radius.lg, backgroundColor: '#17775C' },
  fasterText: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.onDark },
  fasterGo: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.onDark },
  fasterGoText: { fontSize: 14, fontWeight: '800', color: '#17775C' },
  fasterStay: { fontSize: 13, fontWeight: '700', color: colors.onDark, paddingHorizontal: 4 },
  flex: { flex: 1, minWidth: 0 },
  maneuverCard: { borderRadius: radius.lg, overflow: 'hidden' },
  stepsList: { maxHeight: 300, paddingHorizontal: spacing.md },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)' },
  stepIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stepTitle: { fontSize: 15, fontWeight: '600', color: colors.onDark },
  stepRoad: { fontSize: 13, color: colors.onDarkMuted, marginTop: 1 },
  stepDistance: { fontSize: 15, fontWeight: '800', color: colors.onDark, fontVariant: ['tabular-nums'] },
  grabberHit: { alignItems: 'center', paddingTop: 2, paddingBottom: 7 },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.38)' },
  trioRow: { flex: 1, flexDirection: 'row', alignItems: 'flex-end' },
  trio: { flex: 1, minWidth: 0 },
  trioValue: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  trioUnit: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: -1 },
  roadPill: { alignSelf: 'center', maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.ink + 'E6' },
  roadPillText: { color: colors.onDark, fontSize: 14, fontWeight: '700' },
  progressTrack: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: colors.line },
  progressFill: { height: 3 },
  arrival: { borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', padding: spacing.md, gap: 4 },
  arrivalStats: { flexDirection: 'row', alignSelf: 'stretch', marginVertical: spacing.sm },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  arrivalActions: { flexDirection: 'row', alignSelf: 'stretch', gap: spacing.sm },
  arrivalSecondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, borderRadius: radius.pill,
    borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  arrivalSecondaryText: { fontSize: 15, fontWeight: '700' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: spacing.sm, gap: 6 },
  maneuver: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, paddingBottom: spacing.xs, borderRadius: radius.lg, overflow: 'hidden' },
  maneuverIcon: { width: 62, height: 62, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  maneuverDistance: { fontSize: 32, fontWeight: '800', color: colors.onDark, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  maneuverText: { fontSize: 17, fontWeight: '600', color: colors.onDark, marginTop: 1 },
  road: { fontSize: 13, color: colors.onDarkMuted, marginTop: 2 },
  thenPill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '88%', paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: '#2A2D2C' },
  thenLabel: { fontSize: 12, fontWeight: '700', color: colors.onDarkMuted, textTransform: 'uppercase' },
  thenText: { fontSize: 14, fontWeight: '600', color: colors.onDark, flexShrink: 1 },
  side: { position: 'absolute', right: spacing.sm, gap: spacing.xs },
  round: { width: 48, height: 48, borderRadius: 24 },
  roundHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  speed: { position: 'absolute', left: spacing.sm, width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 3, borderColor: colors.ink, ...cardShadow },
  speedStack: { position: 'absolute', left: spacing.sm, alignItems: 'center', gap: 6 },
  speedInline: { position: 'relative', left: 0, bottom: 0 },
  limitSign: { width: 50, height: 50, borderRadius: 25, borderWidth: 5, borderColor: '#D62D20', backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  limitValue: { fontSize: 18, fontWeight: '900', color: '#111111', fontVariant: ['tabular-nums'] },
  speeding: { backgroundColor: '#D62D20' },
  speedingText: { color: '#FFFFFF' },
  speedValue: { fontSize: 22, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'], lineHeight: 24 },
  speedUnit: { fontSize: 9, fontWeight: '700', color: colors.muted },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.sm, gap: spacing.xs },
  advisory: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    flexDirection: 'row', alignItems: 'flex-start', padding: spacing.sm, gap: spacing.xs, ...cardShadow },
  advisoryClose: { padding: spacing.xxs },
  advisoryAction: { paddingTop: 6, alignSelf: 'flex-start' },
  advisoryLink: { color: colors.greenDark, fontSize: 13, fontWeight: '700' },
  summary: { borderRadius: radius.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs, overflow: 'hidden' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, gap: spacing.sm },
  eta: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  etaMeta: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  exit: { minHeight: 46, paddingHorizontal: 22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.coral },
  exitText: { fontSize: 16, fontWeight: '700', color: colors.onDark },
  quick: { gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 2 },
  quickChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  quickText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  servicePanel: { padding: spacing.md, gap: spacing.xs, borderRadius: radius.lg, overflow: 'hidden' },
  serviceHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  serviceTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  serviceName: { fontSize: 15, fontWeight: '600', color: colors.ink },
  serviceMeta: { fontSize: 13, color: colors.muted, marginTop: 1 },
  addStop: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
