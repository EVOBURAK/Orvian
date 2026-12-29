import { Ionicons } from '@react-native-vector-icons/ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { watchHeadingAsync, type LocationSubscription } from 'expo-location';
import { Accelerometer, DeviceMotion, Magnetometer } from 'expo-sensors';
import { StatusBar } from 'expo-status-bar';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, Linking, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { Modal } from '../Modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { physicalIcon } from '../../i18n/direction';
import { formatDistance, formatDuration, maneuverDistance } from '../../i18n/routeUnits';
import { type GeoPoint, type NavModel, type NavProgress } from '../../routing';
import {
  arEdge, buildScene, createArTracker, createArWalker, headingDifference, rateFromMotion, upFromAccelerometer, upFromMotion,
  type ArDot, type ArEdge, type ArMarker, type ArReading, type ArScene, type ArTracker,
} from '../../services/walkingArGuidance';
import { TravelButton, TravelIconButton } from '../TravelUI';
import { NavGlass } from './NavGlass';
import { ArrowMesh } from './ArArrow';
import { useReduceMotion } from '../motion';
import { ManeuverGlyph } from './ManeuverGlyph';
import { upcomingInstruction } from './ManeuverCard';
import { glyphFor, type Glyph } from './navFormat';

import { t, tx } from '../../i18n';
// Yaya AR (17 Aralık 2026, baştan): Google Live View mantığı. Kamera görüntüsünün üstünde
//  • önde giden ok: hep ~5 m önünde, yerden yükselmiş kısa bir 3B ok; yürüdükçe seninle ilerler, yolun yönünü gösterir;
//  • köşedeki dönüş oku: dönüşe 45 m kala kavşakta kıvrık bir ok + üstünde "Sağa dön · 25 m" tabelası; 14 m kala önde
//    giden ok çekilir, dönüş oku öne çıkar; köşeye gelince ok yeni sokağa geçer;
//  • yerde akan noktalar yolu gösterir; son 90 m'de hedefte bayraklı işaret.
// Hesap (duruş, rotadaki yer, izdüşüm) services/walkingArGuidance.ts'te, sınaması scripts/test-ar.mjs. Bu dosyada iki parça
// var: `WalkingArView` kamera, izin ve kartlar (saniyede bir yenilenir), `ArLive` sensörler ve çizim (saniyede en çok 30 kare).
// Canlı parça ayrı durmasa kartlardaki cam da her sensör ölçümünde yeniden çiziliyordu.

const FRAME_MS = 30;
/** Kamera bu sürede açılmazsa sonsuz bekleme yerine "Tekrar dene". */
const CAMERA_WAIT_MS = 12_000;
/** Rotadan ayrılık bu kadar sürerse (yeni rota gelmediyse) rotaya dönüş gösterilir; kısa GPS sıçraması saymaz. */
const ASTRAY_MS = 3_000;
const DOT_SIZE = 40;
/** Kamera görüntüsünün üstü: renkler karanlık temada çevrilmez. */
const white = pin('#FFFFFF');
const faint = pin('#FFFFFF66');
const veil = [pin('#050814A6'), pin('#05081400'), pin('#05081400'), pin('#05081499')] as const;

/** Düz devam ya da hafif kıvrım dönüş sayılmaz: önde giden ok yeter. */
function isRealTurn(glyph: Glyph) {
  if (glyph.kind === 'turn') return Math.abs(glyph.angle) >= 20;
  if (glyph.kind === 'icon') return glyph.icon !== 'navigate' && glyph.icon !== 'arrow-up';
  return true;
}

/** Sensörleri `tracker`a bağlar. Dönen işlev hepsini kapatır; geç açılan abonelik de hemen kapanır. */
function listenPose(tracker: ArTracker) {
  const ios = Platform.OS === 'ios';
  const open: Array<{ remove: () => void }> = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let closed = false;
  let heading: LocationSubscription | undefined;
  let stamp = 0;

  function later(run: () => void, ms: number) {
    const timer = setTimeout(() => { timers.delete(timer); if (!closed) run(); }, ms);
    timers.add(timer);
  }

  function watchAccelerometer() {
    Accelerometer.setUpdateInterval(40);
    open.push(Accelerometer.addListener((sample) => tracker.gravity(upFromAccelerometer(sample, ios), Date.now(), false)));
  }

  // iOS'ta pusula hatası akışı bitirir; yeniden açılmazsa uyarı ekranda takılı kalıyordu.
  function watchCompass() {
    let failed = false;
    const again = () => {
      if (failed || closed) return;
      failed = true;
      later(() => { heading?.remove(); heading = undefined; watchCompass(); }, 3_000);
    };
    watchHeadingAsync((value) => { if (!closed) tracker.compass(value, Date.now()); }, again)
      .then((subscription) => { if (closed || failed) subscription.remove(); else heading = subscription; }, again);
  }

  Promise.all([DeviceMotion.isAvailableAsync(), Accelerometer.isAvailableAsync(), Magnetometer.isAvailableAsync()]).then(([motion, accelerometer, magnet]) => {
    if (closed) return;
    if (!motion && !accelerometer) { tracker.fail(); return; }
    if (motion) {
      DeviceMotion.setUpdateInterval(25);
      open.push(DeviceMotion.addListener(({ acceleration, accelerationIncludingGravity, rotationRate }) => {
        const now = Date.now();
        const rate = rateFromMotion(rotationRate, ios);
        if (rate) {
          // iOS her ölçümü bir kez, kendi saatiyle yollar: JS takılınca biriken ölçümler de doğru süreyle işlenir.
          const at = ios ? rotationRate?.timestamp ?? 0 : 0;
          tracker.rotate(rate, now, stamp && at > stamp ? at - stamp : undefined);
          stamp = at;
        }
        const up = upFromMotion(accelerationIncludingGravity, acceleration);
        // Android iki ivmeyi ayrı sensörlerden toplar; aynı ana ait değillerse farkta adım sarsıntısı kalır.
        if (up) tracker.gravity(up, now, Math.abs((acceleration?.timestamp ?? 0) - accelerationIncludingGravity.timestamp) < 0.012);
      }));
      if (accelerometer) later(() => { if (!tracker.moving) watchAccelerometer(); }, 1_200);
    } else watchAccelerometer();
    if (magnet) {
      Magnetometer.setUpdateInterval(50);
      open.push(Magnetometer.addListener((field) => tracker.magnetic(field, Date.now())));
    }
    watchCompass();
  }).catch(() => { if (!closed) tracker.fail(); });

  return () => {
    closed = true;
    timers.forEach(clearTimeout);
    open.forEach((subscription) => subscription.remove());
    heading?.remove();
  };
}

const Pulse = memo(function Pulse({ opacity }: { opacity?: Animated.AnimatedInterpolation<number> }) {
  return <Animated.View style={[styles.dot, opacity ? { opacity } : null]} />;
});

/** Yerdeki noktalar. Konum her karede değişir, parıltı yerel sürücüde akar; ikisi ayrı katmanda ki akış her karede baştan kurulmasın. */
const DotLayer = memo(function DotLayer({ dots, glow }: { dots: ArDot[]; glow?: Animated.AnimatedInterpolation<number>[] }) {
  return <>
    {dots.map((item) => <View key={item.key} style={[styles.origin, { opacity: item.fade,
      transform: [{ translateX: item.x }, { translateY: item.y }, { rotate: item.angle + 'deg' }, { scaleX: item.w / DOT_SIZE }, { scaleY: item.h / DOT_SIZE }] }]}>
      <Pulse opacity={glow?.[item.phase]} />
    </View>)}
  </>;
});

/** Havada süzülen işaret: yerde gölge, ince direk, üstte yuvarlak levha ve altında küçük yazı. */
function FloatingSign({ sign, bob, finish, children, caption }: {
  sign: ArMarker; bob?: Animated.AnimatedInterpolation<number>; finish?: boolean; children: ReactNode; caption?: string;
}) {
  return <>
    <View style={[styles.origin, { transform: [{ translateX: sign.footX }, { translateY: sign.footY }, { scaleX: sign.shadow / 100 }, { scaleY: sign.shadow / 300 }] }]}>
      <View style={styles.shadow} />
    </View>
    <View style={[styles.origin, { transform: [{ translateX: (sign.x + sign.footX) / 2 }, { translateY: (sign.y + sign.footY) / 2 },
      { rotate: sign.poleAngle + 'deg' }, { scaleY: sign.pole / 100 }] }]}>
      <View style={styles.pole} />
    </View>
    <View style={[styles.origin, { transform: [{ translateX: sign.x }, { translateY: sign.y }] }]}>
      <Animated.View style={[styles.signWrap, { top: -sign.size / 2 }, bob ? { transform: [{ translateY: bob }] } : null]}>
        <View style={[styles.sign, finish && styles.finish, {
          width: sign.size, height: sign.size, borderRadius: sign.size / 2, borderWidth: Math.max(2, Math.round(sign.size / 24)),
        }]}>{children}</View>
        {caption ? <View style={[styles.caption, finish && styles.finish]}>
          <Text style={styles.captionText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{caption}</Text>
        </View> : null}
      </Animated.View>
    </View>
  </>;
}

/** Yol kadrajda değilse ekranın kenarında, dönülecek tarafta büyük ok ve kısa yazı. */
const EdgeHint = memo(function EdgeHint({ edge, nudge }: { edge: ArEdge; nudge?: Animated.AnimatedInterpolation<number> }) {
  const left = edge.side === 'left';
  return <Animated.View style={[styles.edgeWrap, left ? styles.edgeLeft : styles.edgeRight, nudge ? { transform: [{ translateX: nudge }] } : null]}>
    <View style={styles.edge}>
      <Ionicons name={physicalIcon(edge.behind ? 'return-down-back' : left ? 'chevron-back' : 'chevron-forward')} size={40} color={white} />
    </View>
    <View style={styles.edgeLabel}>
      <NavGlass radius={15} />
      <Text style={styles.edgeText} maxFontSizeMultiplier={1.5} accessibilityLiveRegion="polite">
        {t(edge.behind ? 'Arkanı dön' : left ? 'Sola çevir' : 'Sağa çevir')}</Text>
    </View>
  </Animated.View>;
});

/** Noktalar ileri akar, ok ve tabelalar hafifçe süzülür, kenar oku dürter (yerel sürücüde; Hareketi azalt'ta durur). */
function useArMotion(still: boolean) {
  const [motion] = useState(() => {
    const flow = new Animated.Value(0);
    const bob = new Animated.Value(0);
    const nudge = new Animated.Value(0);
    const to = (value: Animated.Value, distance: number) => value.interpolate({ inputRange: [0, 1], outputRange: [0, distance] });
    return {
      flow, bob, nudge, sign: to(bob, -7), arrow: to(bob, -4), left: to(nudge, -10), right: to(nudge, 10),
      // Yürüme yönünde akan parıltı: dört noktada bir yanar, ileri kayar.
      glow: [0, 1, 2, 3].map((phase) => flow.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1],
        outputRange: [0, 1, 2, 3, 4].map((step) => step % 4 === phase ? 1 : 0.45) })),
    };
  });
  useEffect(() => {
    if (still) return;
    const { flow, bob, nudge } = motion;
    const step = (value: Animated.Value, toValue: number, duration: number, easing: (value: number) => number) =>
      Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });
    const loops = [
      Animated.loop(step(flow, 1, 1_100, Easing.linear)),
      Animated.loop(Animated.sequence([step(bob, 1, 1_300, Easing.inOut(Easing.sin)), step(bob, 0, 1_300, Easing.inOut(Easing.sin))])),
      Animated.loop(Animated.sequence([step(nudge, 1, 520, Easing.out(Easing.quad)), step(nudge, 0, 520, Easing.in(Easing.quad))])),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [motion, still]);
  return still ? undefined : motion;
}

type LiveProps = {
  model: NavModel | null;
  progress: NavProgress | null;
  /** Rota ya da konum güncel değil: yanlış yeri göstermemek için ok çizilmez. */
  hidden: boolean;
  back?: { from: GeoPoint; to: GeoPoint };
  glyph: Glyph;
  caption?: string;
  destination: string;
  width: number;
  height: number;
  reduceMotion: boolean;
  onCompass: (status: ArReading['status']) => void;
};

/** Sensörler ve sahne. Yalnız kamera görüntüsü varken kurulur; kapanınca sensör, döngü ve animasyon kalmaz. */
const ArLive = memo(function ArLive({ model, progress, hidden, back, glyph, caption, destination, width, height, reduceMotion, onCompass }: LiveProps) {
  const [frame, setFrame] = useState<{ scene: ArScene; roll: number; edge?: ArEdge }>();
  const motion = useArMotion(reduceMotion);
  const input = useMemo(() => {
    const finalLeg = !progress?.next;
    const end = progress && model ? (finalLeg ? model.total : progress.along + progress.toManeuver) : 0;
    return { model, progress, hidden, back, width, height, finalLeg, end, turnAlong: !finalLeg && isRealTurn(glyph) ? end : undefined };
  }, [back, glyph, height, hidden, model, progress, width]);
  const latest = useRef(input);
  useLayoutEffect(() => { latest.current = input; }, [input]);

  useEffect(() => {
    const tracker = createArTracker(Date.now());
    const walker = createArWalker();
    const stop = listenPose(tracker);
    let request = 0;
    let drawnAt = 0;
    let drawn: { input: typeof input; heading: number; elevation: number; roll: number; along: number; scene: ArScene; edge?: ArEdge } | undefined;
    let told: ArReading['status'] | undefined;
    let hintUntil = 0;
    let nextHintAt = 0;

    function draw(time: number) {
      request = requestAnimationFrame(draw);
      if (time - drawnAt < FRAME_MS) return;
      drawnAt = time;
      const now = Date.now();
      const next = latest.current;
      const reading = tracker.read(now);
      if (next.model && next.progress) walker.update(next.model, next.progress, now);

      // Ok görünürken kalibrasyon önerisi dakikada en çok bir kez, 10 saniye durur.
      if (reading.weak && now >= nextHintAt) { hintUntil = now + 10_000; nextHintAt = now + 60_000; }
      const status = reading.status === 'ready' && reading.weak && now < hintUntil ? 'calibrating' : reading.status;
      if (status !== told) { told = status; onCompass(status); }

      if (reading.status !== 'ready' || next.hidden || !next.model || !next.progress || next.height <= 0) {
        if (drawn) { drawn = undefined; setFrame(undefined); }
        return;
      }
      const along = Math.min(walker.at(now), next.end - 0.5);
      if (drawn && drawn.input === next && Math.abs(drawn.along - along) < 0.02 && Math.abs(headingDifference(reading.heading, drawn.heading)) < 0.1
        && Math.abs(reading.elevation - drawn.elevation) < 0.1 && Math.abs(headingDifference(reading.roll, drawn.roll)) < 0.15) return;
      const scene = buildScene({ model: next.model, along, turnAlong: next.turnAlong, finalLeg: next.finalLeg, pose: reading,
        width: next.width, height: next.height, wasInView: drawn?.scene.inView, back: next.back });
      const edge = arEdge(scene, drawn?.edge);
      drawn = { input: next, heading: reading.heading, elevation: reading.elevation, roll: reading.roll, along, scene, edge };
      setFrame({ scene, roll: reading.roll, edge });
    }
    request = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(request); stop(); };
  }, [onCompass]);

  if (!frame) return null;
  const { scene, roll, edge } = frame;
  const limit = Math.max(width, height) * 2.5;
  const arrows = scene.inView ? [...scene.turn, ...scene.lead] : scene.compass;
  const near = (sign?: ArMarker) => sign && Math.abs(sign.x) < limit && Math.abs(sign.y) < limit && Math.abs(sign.footY) < limit ? sign : undefined;
  const turnSign = near(scene.turnSign);
  const arrival = near(scene.arrival);
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.live]}>
    <View style={[styles.middle, { transform: [{ rotate: roll + 'deg' }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <DotLayer dots={scene.dots} glow={motion?.glow} />
      {arrows.length ? <Animated.View style={[styles.origin, motion ? { transform: [{ translateY: motion.arrow }] } : null]}>
        <ArrowMesh triangles={arrows} limit={limit} />
      </Animated.View> : null}
      {turnSign ? <FloatingSign sign={turnSign} bob={motion?.sign} caption={caption}>
        <ManeuverGlyph glyph={glyph} size={turnSign.size * 0.56} color={white} ghostColor={faint} />
      </FloatingSign> : null}
      {arrival ? <FloatingSign sign={arrival} bob={motion?.sign} finish caption={destination}>
        <Ionicons name="flag" size={arrival.size * 0.48} color={white} />
      </FloatingSign> : null}
    </View>
    {edge ? <EdgeHint edge={edge} nudge={edge.side === 'left' ? motion?.left : motion?.right} /> : null}
  </View>;
});

/** `value` kesintisiz `ms` sürünce doğru olur, bitince hemen yanlış. */
function useLasting(value: boolean, ms: number) {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!value) { setLasting(false); return; }
    const timer = setTimeout(() => setLasting(true), ms);
    return () => clearTimeout(timer);
  }, [ms, value]);
  return value && lasting;
}

type Props = {
  destination: string;
  progress: NavProgress | null;
  model: NavModel | null;
  /** Gerçek konum (rotaya oturtulmamış): rotadan çıkınca rotaya dönüş buradan gösterilir. */
  position?: GeoPoint | null;
  fixAt?: number;
  accuracy?: number;
  rerouting: boolean;
  onClose: () => void;
};

export function WalkingArView({ destination, progress, model, position, fixAt, accuracy, rerouting, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const window = useWindowDimensions();
  // Android'de pencere ölçüsü sistem çubuklarını saymayabilir; ufuk çizgisi ekranın gerçek ortasında olmalı.
  const [screen, setScreen] = useState<{ width: number; height: number }>();
  const { width, height } = screen ?? window;
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [requesting, setRequesting] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  // Geç açılan kamera sökülmez: uyarı görünür, görüntü gelince ekran kendiliğinden düzelir.
  const [cameraSlow, setCameraSlow] = useState(false);
  const [cameraTry, setCameraTry] = useState(0);
  const [previewReady, setPreviewReady] = useState(false);
  const [fixExpired, setFixExpired] = useState(true);
  const [poorFix, setPoorFix] = useState(false);
  const [compass, setCompass] = useState<ArReading['status']>('loading');

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      // 'inactive' (bildirim merkezi, denetim merkezi, izin penceresi) kamerayı kapatmaz: her seferinde siyah ekran geliyordu.
      if (state === 'background') { setForeground(false); setPreviewReady(false); }
      else if (state === 'active') { setForeground(true); setCameraError(false); setCameraSlow(false); void getPermission().catch(() => undefined); }
    });
    return () => listener.remove();
  }, [getPermission]);

  useEffect(() => {
    const remaining = fixAt === undefined ? 0 : fixAt + 15_000 - Date.now();
    setFixExpired(remaining <= 0);
    if (remaining > 0) {
      const timer = setTimeout(() => setFixExpired(true), remaining);
      return () => clearTimeout(timer);
    }
  }, [fixAt]);

  const activeCamera = foreground && Boolean(permission?.granted) && !cameraError;
  const live = activeCamera && previewReady;
  useEffect(() => {
    if (!activeCamera || previewReady || cameraSlow) return;
    const timer = setTimeout(() => setCameraSlow(true), CAMERA_WAIT_MS);
    return () => clearTimeout(timer);
  }, [activeCamera, previewReady, cameraSlow]);
  useEffect(() => { if (!live) setCompass('loading'); }, [live]);

  // Doğruluk sınırda gidip gelince ok yanıp sönmesin.
  const poor = (accuracy ?? 0) > (poorFix ? 35 : 45);
  if (poor !== poorFix) setPoorFix(poor);
  const astray = useLasting(Boolean(progress && (progress.offRoute || progress.matched === false)), ASTRAY_MS);
  const goBack = astray && !rerouting && Boolean(position);
  const updating = rerouting || !goBack && Boolean(progress?.offRoute || astray);
  const waiting = !progress || fixExpired || poor;
  const routeStatus = updating ? t('Rota güncelleniyor') : waiting ? t('GPS konumu bekleniyor') : undefined;
  const from = goBack ? position : undefined;
  const to = goBack ? progress?.snapped : undefined;
  const back = useMemo(() => from && to ? { from, to } : undefined, [from, to]);

  const next = progress?.next;
  const finalLeg = !next;
  const glyph = useMemo(() => glyphFor(next), [next]);
  const compassStatus = compass === 'tilt' ? t('Telefonu karşıya tut')
    : compass === 'unavailable' ? t('Pusula kullanılamıyor')
      : compass === 'calibrating' ? t('Telefonu 8 çizerek salla') : undefined;
  const status = routeStatus ?? compassStatus ?? (goBack && progress ? t('Rotaya dön') + ' · ' + formatDistance(progress.offset) : undefined);

  const toManeuver = progress ? (next ? progress.toManeuver : progress.remainingMeters) : undefined;
  const remaining = toManeuver !== undefined ? maneuverDistance(toManeuver) : undefined;
  const instruction = next ? tx(upcomingInstruction(next)) : destination;

  function allowCamera() {
    if (permission?.canAskAgain === false) { void Linking.openSettings().catch(() => undefined); return; }
    setRequesting(true);
    void requestPermission().catch(() => setCameraError(true)).finally(() => setRequesting(false));
  }

  // iOS camı saydam başlayan (fade) pencerede hiç görünmeyebiliyor: pencere kayarak açılır.
  return <Modal animationType={reduceMotion ? 'none' : 'slide'} presentationStyle="fullScreen" onRequestClose={onClose}>
    <View style={styles.screen} accessibilityViewIsModal onAccessibilityEscape={onClose} onLayout={({ nativeEvent: { layout } }) => {
      if (layout.width > 0 && layout.height > 0 && (screen?.width !== layout.width || screen.height !== layout.height)) setScreen({ width: layout.width, height: layout.height });
    }}>
      <StatusBar style="light" />
      {activeCamera ? <CameraView key={cameraTry} style={StyleSheet.absoluteFill} facing="back" mode="picture" animateShutter={false}
        onCameraReady={() => { setPreviewReady(true); setCameraSlow(false); }} onMountError={() => { setPreviewReady(false); setCameraError(true); }} /> : null}
      <LinearGradient pointerEvents="none" colors={veil}
        locations={[0, 0.24, 0.74, 1]} style={StyleSheet.absoluteFill} />

      {live ? <ArLive model={model} progress={progress} hidden={Boolean(routeStatus)} back={back} glyph={glyph} caption={remaining}
        destination={destination} width={width} height={height} reduceMotion={reduceMotion} onCompass={setCompass} /> : null}

      <View pointerEvents="none" style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {live ? <View style={styles.card} accessible accessibilityLabel={(remaining ? remaining + ', ' : '') + instruction + (next?.road ? ', ' + next.road : '')}>
          <NavGlass radius={24} />
          <View style={[styles.cardGlyph, finalLeg && styles.finish]}>
            {finalLeg ? <Ionicons name="flag" size={26} color={white} /> : <ManeuverGlyph glyph={glyph} size={34} color={white} ghostColor={faint} />}
          </View>
          <View style={styles.flex}>
            <Text style={styles.distance} numberOfLines={1} maxFontSizeMultiplier={1.4}>{remaining ?? '…'}</Text>
            <Text style={styles.instruction} numberOfLines={2} maxFontSizeMultiplier={1.5}>{instruction}</Text>
            {next?.road ? <Text style={styles.road} numberOfLines={1} maxFontSizeMultiplier={1.5}>{next.road}</Text> : null}
          </View>
        </View> : null}
        {status && live ? <View style={styles.status} accessibilityLiveRegion="polite">
          <NavGlass radius={18} />
          {routeStatus ? <ActivityIndicator size="small" color={white} />
            : <Ionicons name={compassStatus ? 'phone-portrait-outline' : 'navigate-outline'} size={16} color={white} />}
          <Text style={styles.statusText} numberOfLines={2} maxFontSizeMultiplier={1.5}>{status}</Text>
        </View> : null}
      </View>

      {!live ? <View style={[styles.center, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 82 }]}>
        {cameraError || cameraSlow ? <>
          <Text style={styles.waitTitle} maxFontSizeMultiplier={1.4}>{t('Kamera açılamadı')}</Text>
          <TravelButton title={t('Tekrar dene')} onPress={() => { setCameraError(false); setCameraSlow(false); setCameraTry((n) => n + 1); if (!permission?.granted) allowCamera(); }} />
        </> : permission && !permission.granted ? <>
          <Ionicons name="camera-outline" size={42} color={white} />
          <Text style={styles.waitTitle} maxFontSizeMultiplier={1.4}>{t('Yolu kamerada gör')}</Text>
          <Text style={styles.waitText} maxFontSizeMultiplier={1.4}>{t('Önünde giden ok ve köşelerdeki dönüş tabelaları kameranın görüntüsünde gösterilir. Kamera erişimine izin ver.')}</Text>
          <TravelButton title={t(permission.canAskAgain ? 'Kamera izni ver' : 'Ayarları aç')} busy={requesting} onPress={allowCamera} />
        </> : <ActivityIndicator size="large" color={white} />}
      </View> : null}

      <View pointerEvents="box-none" style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        <TravelIconButton icon="map-outline" label={t('Haritaya dön')} onPress={onClose} dark />
        {progress && live ? <View style={styles.trip}>
          <NavGlass radius={22} />
          <Text style={styles.tripText} numberOfLines={1} maxFontSizeMultiplier={1.5}>
            {formatDistance(progress.remainingMeters)} · {formatDuration(progress.remainingSeconds)}
          </Text>
        </View> : null}
      </View>
    </View>
  </Modal>;
}

const styles = PinnedStyles.create({
  screen: { flex: 1, backgroundColor: '#070A14' },
  flex: { flex: 1, minWidth: 0 },
  // Sahne gerçek dünyayı gösterir: sağdan sola dillerde ayna görüntüsü olmamalı.
  live: { direction: 'ltr' },
  middle: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 },
  origin: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  top: { position: 'absolute', top: 0, start: 14, end: 14, zIndex: 1, gap: 8, alignItems: 'flex-start' },
  card: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, borderCurve: 'continuous',
    paddingVertical: 12, paddingHorizontal: 14, boxShadow: '0px 6px 20px #00000040' },
  cardGlyph: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#1F4FB8', alignItems: 'center', justifyContent: 'center', direction: 'ltr' },
  distance: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  instruction: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', marginTop: 1 },
  road: { color: '#D9E4FF', fontSize: 13, fontWeight: '600', marginTop: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, maxWidth: '100%' },
  statusText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 12 },
  waitTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  waitText: { color: '#E3E9F7', fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 5 },
  dot: { position: 'absolute', left: -DOT_SIZE / 2, top: -DOT_SIZE / 2, width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2,
    backgroundColor: '#FFFFFF', borderWidth: 6, borderColor: '#2F6BFF' },
  shadow: { position: 'absolute', left: -50, top: -50, width: 100, height: 100, borderRadius: 50, backgroundColor: '#00000047' },
  pole: { position: 'absolute', left: -1.5, top: -50, width: 3, height: 100, backgroundColor: '#FFFFFFB3' },
  signWrap: { position: 'absolute', left: -90, width: 180, alignItems: 'center', gap: 6 },
  sign: { backgroundColor: '#1F4FB8', borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', boxShadow: '0px 6px 10px #00000059' },
  caption: { backgroundColor: '#1F4FB8', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 180,
    borderWidth: 1.5, borderColor: '#FFFFFF' },
  captionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  finish: { backgroundColor: '#EE7623' },
  edgeWrap: { position: 'absolute', top: '42%', gap: 8 },
  edgeLeft: { left: 14, alignItems: 'flex-start' },
  edgeRight: { right: 14, alignItems: 'flex-end' },
  edge: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#1F4FB8E6', borderWidth: 3, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center' },
  edgeLabel: { borderRadius: 15, paddingHorizontal: 11, paddingVertical: 6 },
  edgeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  footer: { position: 'absolute', bottom: 0, start: 16, end: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  trip: { minHeight: 44, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 16, flexShrink: 1 },
  tripText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
