import { Ionicons } from '@react-native-vector-icons/ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { watchHeadingAsync, type LocationSubscription } from 'expo-location';
import { Accelerometer, Magnetometer } from 'expo-sensors';
import { StatusBar } from 'expo-status-bar';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, Linking, Modal, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistance, formatDuration, maneuverDistance } from '../../i18n/routeUnits';
import { type NavModel, type NavProgress } from '../../routing';
import {
  arProjector, cameraHeading, cameraTilt, headingDifference, pointAlong, toLocal, walkingRouteBearing,
  type ArPose, type LocalPoint, type ScreenPoint, type Vector3,
} from '../../services/walkingArGuidance';
import { TravelButton, TravelIconButton } from '../TravelUI';
import { ArrowMesh, arrowTriangles, type ArTriangle } from './ArArrow';
import { useReduceMotion } from '../motion';
import { ManeuverGlyph } from './ManeuverGlyph';
import { glyphFor, type Glyph } from './navFormat';

import { t, tx } from '../../i18n';
// Yaya AR (17 Aralık 2026, baştan): Google Live View mantığı. Kamera görüntüsünün üstünde
//  • önde giden ok: hep ~5 m önünde, yerden yükselmiş kısa bir 3B ok; yürüdükçe seninle ilerler, yolun yönünü gösterir;
//  • köşedeki dönüş oku: dönüşe 45 m kala kavşakta kıvrık bir ok + üstünde "Sağa dön · 25 m" tabelası; 14 m kala önde
//    giden ok çekilir, dönüş oku öne çıkar; köşeye gelince ok yeni sokağa geçer;
//  • yerde akan noktalar yolu gösterir (eski uzun şerit ve rotayı boydan boya izleyen dev ok kaldırıldı);
//  • son 90 m'de hedefte bayraklı işaret.
// Telefonun yönü (pusula), eğimi ve yana yatması (ivmeölçer) ile iğne deliği kamera kurulur; rota noktaları yerel metreye
// çevrilip ekrana izdüşürülür. Yeni native paket yok (expo-camera + expo-sensors kurulu): OTA ile gelir.

type Compass = {
  status: 'loading' | 'calibrating' | 'tilt' | 'unavailable' | 'ready';
  angle?: number;
  elevation?: number;
  roll?: number;
};

const waitingCompass: Compass = { status: 'loading' };

function useCameraCompass(enabled: boolean) {
  const [reading, setReading] = useState<Compass>(waitingCompass);
  useEffect(() => {
    setReading(waitingCompass);
    if (!enabled) return;
    let closed = false;
    let motion: ReturnType<typeof Accelerometer.addListener> | undefined;
    let magnet: ReturnType<typeof Magnetometer.addListener> | undefined;
    let heading: LocationSubscription | undefined;
    let up: Vector3 | undefined;
    let field: Vector3 | undefined;
    let correction: number | undefined;
    let calibrated = false;
    let previous = waitingCompass;

    function show(next: Compass) {
      if (closed) return;
      // Yarım dereceden küçük oynamalar yeniden çizdirmez (titreme ve gereksiz iş yok).
      if (previous.status === next.status && (next.angle === undefined || (previous.angle !== undefined
        && Math.abs(headingDifference(next.angle, previous.angle)) < 0.5
        && Math.abs((next.elevation ?? 0) - (previous.elevation ?? 0)) < 0.5
        && Math.abs((next.roll ?? 0) - (previous.roll ?? 0)) < 0.7))) return;
      previous = next;
      setReading(next);
    }

    function update() {
      if (!up || !field) return;
      if (!calibrated || correction === undefined) { show({ status: 'calibrating' }); return; }
      const angle = cameraHeading(up, field, correction);
      const tilt = cameraTilt(up);
      if (angle === undefined || !tilt) { show({ status: 'tilt' }); return; }
      const smooth = previous.angle === undefined ? angle : previous.angle + headingDifference(angle, previous.angle) * 0.35;
      show({ status: 'ready', angle: (smooth + 360) % 360, elevation: tilt.elevation, roll: tilt.roll });
    }

    const timeout = setTimeout(() => {
      if (previous.status === 'loading') show({ status: 'calibrating' });
    }, 2_500);
    void Promise.all([Accelerometer.isAvailableAsync(), Magnetometer.isAvailableAsync()]).then(([hasMotion, hasMagnet]) => {
      if (closed) return;
      if (!hasMotion || !hasMagnet) { show({ status: 'unavailable' }); return; }
      Accelerometer.setUpdateInterval(50);
      Magnetometer.setUpdateInterval(50);
      // Core Motion reports gravity with the opposite sign to Android's raw accelerometer.
      const sign = Platform.OS === 'ios' ? -1 : 1;
      motion = Accelerometer.addListener(({ x, y, z }) => {
        const next = { x: sign * x, y: sign * y, z: sign * z };
        up = up ? { x: up.x + (next.x - up.x) * 0.25, y: up.y + (next.y - up.y) * 0.25, z: up.z + (next.z - up.z) * 0.25 } : next;
        update();
      });
      magnet = Magnetometer.addListener((value) => { field = value; update(); });
      return watchHeadingAsync((value) => {
        calibrated = value.accuracy >= 2;
        if (value.trueHeading >= 0 && value.magHeading >= 0) correction = headingDifference(value.trueHeading, value.magHeading);
        update();
      }, () => show({ status: 'unavailable' })).then((subscription) => {
        if (closed) subscription.remove();
        else heading = subscription;
      });
    }).catch(() => show({ status: 'unavailable' }));

    return () => {
      closed = true;
      clearTimeout(timeout);
      motion?.remove();
      magnet?.remove();
      heading?.remove();
    };
  }, [enabled]);
  return reading;
}

/** GPS saniyede bir gelir; arada yürüme hızıyla tahmin edilir ki şerit her saniye geri sıçramasın. */
function usePredictedAlong(progress: NavProgress | null) {
  const last = useRef<{ along: number; at: number; speed: number } | null>(null);
  if (progress) {
    const now = Date.now();
    const previous = last.current;
    if (!previous || previous.along !== progress.along) {
      let speed = previous?.speed ?? 0;
      if (previous) {
        const seconds = (now - previous.at) / 1000;
        if (seconds > 0.3 && seconds < 6) speed = speed * 0.5 + Math.max(0, Math.min(2.5, (progress.along - previous.along) / seconds)) * 0.5;
        else speed = 0;
      }
      last.current = { along: progress.along, at: now, speed };
    }
  } else last.current = null;
  const state = last.current;
  if (!state) return undefined;
  return state.along + state.speed * Math.min(1.5, (Date.now() - state.at) / 1000);
}

/** Önde giden okun önünde durduğu mesafe (m). */
const LEAD_AHEAD = 5;
/** Dönüş oku bu mesafeden itibaren köşede görünür. */
const TURN_VISIBLE = 45;
/** Bu kadar kala önde giden ok çekilir, köşedeki ok öne çıkar. */
const TURN_TAKEOVER = 14;
/** Köşeye bu kadar kala ok yeni sokağa geçer. */
const TURN_PASS = 4;
/** Varış işareti bu mesafeden itibaren. */
const ARRIVAL_VISIBLE = 90;
const DOT_GAP = 2;
const DOT_RADIUS = 0.16;
const DOT_SIZE = 40;

type Dot = { key: number; x: number; y: number; w: number; h: number; angle: number; phase: number; fade: number };
type Marker = { x: number; y: number; size: number; footX: number; footY: number; pole: number; poleAngle: number; shadow: number };

function heading(a: LocalPoint, b: LocalPoint) {
  return Math.atan2(b.e - a.e, b.n - a.n);
}

function offset(point: LocalPoint, bearing: number, forward: number, side: number, up = point.u): LocalPoint {
  return {
    e: point.e + Math.sin(bearing) * forward + Math.cos(bearing) * side,
    n: point.n + Math.cos(bearing) * forward - Math.sin(bearing) * side,
    u: up,
  };
}

function span(a: ScreenPoint, b: ScreenPoint) {
  return { dx: b.x - a.x, dy: b.y - a.y, length: Math.hypot(b.x - a.x, b.y - a.y) };
}

/** Düz devam ya da hafif kıvrım dönüş sayılmaz: önde giden ok yeter. */
function isRealTurn(glyph: Glyph) {
  if (glyph.kind === 'turn') return Math.abs(glyph.angle) >= 20;
  if (glyph.kind === 'icon') return glyph.icon !== 'navigate' && glyph.icon !== 'arrow-up';
  return true;
}

/** Havada süzülen işaret (yerde gölgesi ve direği olan): dönüş tabelası, varış bayrağı. */
function marker(camera: ReturnType<typeof arProjector>, ground: LocalPoint, lift: number, min: number, max: number): Marker | undefined {
  const top = camera.project({ ...ground, u: lift });
  const foot = camera.project(ground);
  if (!top || !foot) return undefined;
  const pole = span(top, foot);
  return {
    x: top.x, y: top.y, size: Math.max(min, Math.min(max, camera.focal * 0.85 / top.z)),
    footX: foot.x, footY: foot.y, shadow: Math.max(14, Math.min(120, camera.focal * 0.7 / foot.z)),
    pole: pole.length, poleAngle: Math.atan2(pole.dy, pole.dx) * 180 / Math.PI - 90,
  };
}

/**
 * Ok yere yatık dururken telefon dik tutulunca neredeyse yandan görünür (ince bir çizgi). Uzaktaki kısımlar biraz
 * kaldırılır: ok kameraya doğru eğilmiş bir rampa gibi yüzünü gösterir. Yerdeki gölge (u = 0) yerinde kalır.
 */
function tilted(project: (point: LocalPoint) => ScreenPoint | undefined, from: LocalPoint, slope: number, cap: number) {
  const ref = Math.hypot(from.e, from.n);
  return (point: LocalPoint) => project(point.u > 0.01
    ? { ...point, u: point.u + Math.min(cap, slope * Math.max(0, Math.hypot(point.e, point.n) - ref)) }
    : point);
}

type SceneInput = {
  model: NavModel; along: number; turnAlong?: number; finalLeg: boolean; routeBearing?: number;
  pose: ArPose; width: number; height: number;
};

/** Sahne hesabı (React'siz; önizleme betiği de kullanır). */
export function buildScene({ model, along, turnAlong, finalLeg, routeBearing, pose, width, height }: SceneInput) {
  const camera = arProjector(pose, width, height);
  const origin = pointAlong(model, along);
  const clamp = (distance: number) => Math.max(0, Math.min(model.total, distance));
  const local = (distance: number) => toLocal(origin, pointAlong(model, clamp(distance)));
  // Yolun o noktadaki yönü: köşe noktasında ok birden dönmesin diye biraz geriden biraz ileriye bakılır.
  const bearingAt = (distance: number) => heading(local(distance - 1.5), local(distance + 2));
  const toTurn = turnAlong !== undefined ? turnAlong - along : undefined;
  const toEnd = model.total - along;

  // 1) Önde giden ok.
  let leadAt: number | undefined = along + LEAD_AHEAD;
  if (toTurn !== undefined && toTurn <= TURN_TAKEOVER) leadAt = toTurn <= TURN_PASS ? turnAlong! + TURN_PASS : undefined;
  if (leadAt !== undefined && leadAt > model.total - 1.5) leadAt = toEnd > 7 ? model.total - 2 : undefined;
  let lead: ArTriangle[] = [];
  if (leadAt !== undefined) {
    const bearing = bearingAt(leadAt);
    const base = local(leadAt);
    const tail = offset(base, bearing, -0.9, 0);
    lead = arrowTriangles(tilted(camera.project, tail, 0.5, 1.1), [tail, base], bearing, 'l', 0.3, 0.85);
  }

  // 2) Köşedeki dönüş oku: kavşaktan 3 m önce başlar, köşeyi kıvrılarak döner, yeni sokakta ucu ileri bakar.
  const turnShown = toTurn !== undefined && toTurn > TURN_PASS && toTurn < TURN_VISIBLE;
  let turn: ArTriangle[] = [];
  let turnSign: Marker | undefined;
  if (turnShown) {
    const center = [-3, -1.5, 0, 1.3, 2.4].map((k) => local(turnAlong! + k));
    turn = arrowTriangles(tilted(camera.project, center[0], 0.3, 1), center, heading(local(turnAlong! + 1.2), local(turnAlong! + 2.8)), 't', 0.3, 1);
    turnSign = marker(camera, local(turnAlong!), 2.6, 58, 112);
  }

  // 3) Varış bayrağı.
  const arrival = finalLeg && toEnd < ARRIVAL_VISIBLE && toEnd > 1.5 ? marker(camera, local(model.total), 2.4, 60, 120) : undefined;

  // 4) Yerde noktalar: rotanın 2 m'lik katlarında (yere sabit), okların altında kalanlar çizilmez, uzaklaştıkça solar.
  const dots: Dot[] = [];
  const dotEnd = Math.min(model.total - 0.5, along + 36, turnAlong !== undefined ? turnAlong + 10 : Infinity);
  for (let d = Math.ceil((along + 3) / DOT_GAP) * DOT_GAP; d < dotEnd; d += DOT_GAP) {
    if (leadAt !== undefined && d > leadAt - 1.5 && d < leadAt + 2.1) continue;
    if (turnShown && d > turnAlong! - 3.6 && d < turnAlong! + 4.6) continue;
    const center = local(d);
    const bearing = bearingAt(d);
    const middle = camera.project(center);
    const front = camera.project(offset(center, bearing, DOT_RADIUS, 0));
    const back = camera.project(offset(center, bearing, -DOT_RADIUS, 0));
    const left = camera.project(offset(center, bearing, 0, -DOT_RADIUS));
    const right = camera.project(offset(center, bearing, 0, DOT_RADIUS));
    if (!middle || !front || !back || !left || !right) continue;
    const across = span(left, right);
    const depth = span(back, front);
    if (across.length < 2 || across.length > width) continue;
    // Elipsin kısa ekseni: derinlik vektörünün, genişlik vektörüne dik bileşeni.
    const ux = across.dx / across.length;
    const uy = across.dy / across.length;
    const h = Math.max(1.5, Math.abs(depth.dx * -uy + depth.dy * ux));
    dots.push({ key: Math.round(d), x: middle.x, y: middle.y, w: across.length, h, angle: Math.atan2(across.dy, across.dx) * 180 / Math.PI,
      phase: Math.round(d / DOT_GAP) % 4, fade: Math.max(0.25, Math.min(1, 1.15 - (d - along) / 36)) });
  }

  // Yol kadrajda mı (yaklaşık 8 m ilerisi)?
  const probe = camera.project(local(along + 8));
  const inView = Boolean(probe && probe.x > -20 && probe.x < width + 20 && probe.y > -20 && probe.y < height + 20);
  // Yol kadrajda değilse: telefonun baktığı yönde 4 m önde havada duran ok rotanın yönünü gösterir.
  let compass: ArTriangle[] = [];
  if (!inView && routeBearing !== undefined) {
    const look = pose.heading * Math.PI / 180;
    const toward = routeBearing * Math.PI / 180;
    const anchor = { e: Math.sin(look) * 4, n: Math.cos(look) * 4, u: 0 };
    const at = (forward: number) => ({ e: anchor.e + Math.sin(toward) * forward, n: anchor.n + Math.cos(toward) * forward, u: 0 });
    compass = arrowTriangles(camera.project, [at(-0.9), at(0.05)], toward, 'c', 0.55, 0.62);
  }
  return { dots, lead: inView ? lead : [], turn, turnSign, arrival, compass, inView };
}

const DotLayer = memo(function DotLayer({ dots, flow, reduceMotion }: { dots: Dot[]; flow: Animated.Value; reduceMotion: boolean }) {
  return <>
    {dots.map((item) => {
      // Yürüme yönünde akan parıltı: dört noktada bir yanar, ileri kayar.
      const glow = [0.45, 0.45, 0.45, 0.45, 0.45];
      glow[item.phase] = 1;
      if (item.phase === 0) glow[4] = 1;
      return <Animated.View key={item.key} style={[styles.dot, {
        left: item.x - DOT_SIZE / 2, top: item.y - DOT_SIZE / 2,
        opacity: reduceMotion ? item.fade : Animated.multiply(flow.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: glow }), item.fade),
        transform: [{ rotate: item.angle + 'deg' }, { scaleX: item.w / DOT_SIZE }, { scaleY: item.h / DOT_SIZE }],
      }]} />;
    })}
  </>;
});

/** Havada süzülen işaret: yerde gölge, ince direk, üstte yuvarlak levha ve altında küçük yazı. */
function FloatingSign({ sign, bob, finish, children, caption }: {
  sign: Marker; bob: Animated.AnimatedInterpolation<number>; finish?: boolean; children: ReactNode; caption?: string;
}) {
  return <>
    <View style={[styles.shadow, { left: sign.footX - sign.shadow / 2, top: sign.footY - sign.shadow / 6,
      width: sign.shadow, height: sign.shadow / 3, borderRadius: sign.shadow / 2 }]} />
    <View style={[styles.pole, { left: (sign.x + sign.footX) / 2 - 1.5, top: (sign.y + sign.footY) / 2 - sign.pole / 2,
      height: sign.pole, transform: [{ rotate: sign.poleAngle + 'deg' }] }]} />
    <Animated.View style={[styles.signWrap, { left: sign.x - 90, top: sign.y - sign.size / 2, transform: [{ translateY: bob }] }]}>
      <View style={[styles.sign, finish && styles.finish, {
        width: sign.size, height: sign.size, borderRadius: sign.size / 2, borderWidth: Math.max(2, sign.size / 24),
      }]}>{children}</View>
      {caption ? <View style={[styles.caption, finish && styles.finish]}>
        <Text style={styles.captionText} numberOfLines={1}>{caption}</Text>
      </View> : null}
    </Animated.View>
  </>;
}

type Props = {
  destination: string;
  progress: NavProgress | null;
  model: NavModel | null;
  fixAt?: number;
  accuracy?: number;
  rerouting: boolean;
  onClose: () => void;
};

export function WalkingArView({ destination, progress, model, fixAt, accuracy, rerouting, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [requesting, setRequesting] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [fixExpired, setFixExpired] = useState(true);
  const flow = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const nudge = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state !== 'active') setPreviewReady(false);
      else void getPermission().catch(() => undefined);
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

  // Noktalar ileri akar, ok ve tabelalar hafifçe süzülür, kenar oku dürter (yerel sürücüde; Hareketi azalt'ta durur).
  useEffect(() => {
    if (reduceMotion) return;
    const loops = [
      Animated.loop(Animated.timing(flow, { toValue: 1, duration: 1_100, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1_300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 1_300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])),
      Animated.loop(Animated.sequence([
        Animated.timing(nudge, { toValue: 1, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(nudge, { toValue: 0, duration: 520, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ])),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [bob, flow, nudge, reduceMotion]);

  const activeCamera = foreground && Boolean(permission?.granted) && !cameraError;
  const compass = useCameraCompass(activeCamera && previewReady);
  const along = usePredictedAlong(progress);
  const routeBearing = useMemo(() => progress ? walkingRouteBearing(model, progress) : undefined, [model, progress]);
  const routeStatus = rerouting || progress?.offRoute ? 'Rota güncelleniyor'
    : !progress || fixExpired || (accuracy ?? 0) > 45 ? 'GPS konumu bekleniyor'
    : undefined;
  const ready = !routeStatus && compass.status === 'ready' && compass.angle !== undefined && compass.elevation !== undefined;
  const turnAngle = ready && routeBearing !== undefined ? headingDifference(routeBearing, compass.angle!) : undefined;

  const finalLeg = !progress?.next;
  const glyph = glyphFor(progress?.next);
  const maneuverAlong = progress && model ? (finalLeg ? model.total : progress.along + progress.toManeuver) : undefined;
  const turnAlong = !finalLeg && maneuverAlong !== undefined && isRealTurn(glyph) ? maneuverAlong : undefined;
  const scene = ready && model && progress && along !== undefined
    ? buildScene({
      model, along: Math.min(along, (maneuverAlong ?? model.total) - 0.5), turnAlong, finalLeg, routeBearing,
      pose: { heading: compass.angle!, elevation: compass.elevation! }, width, height,
    })
    : undefined;
  const roll = Math.max(-50, Math.min(50, compass.roll ?? 0));

  // Yol kadrajda değilse ekranın kenarında, dönülecek tarafta büyük ok ve kısa yazı.
  const side = scene && !scene.inView && turnAngle !== undefined && Math.abs(turnAngle) > 50 ? (turnAngle < 0 ? 'left' : 'right') : undefined;
  const behind = turnAngle !== undefined && Math.abs(turnAngle) > 140;
  const status = routeStatus ?? (compass.status === 'tilt' ? 'Telefonu karşıya tut'
    : compass.status === 'unavailable' ? 'Pusula kullanılamıyor'
      : compass.status === 'calibrating' ? 'Telefonu 8 çizerek salla' : undefined);

  const toManeuver = progress ? (progress.next ? progress.toManeuver : progress.remainingMeters) : undefined;
  const remaining = toManeuver !== undefined ? maneuverDistance(toManeuver) : undefined;
  const instruction = progress?.next?.instruction ?? t('Varışa kadar devam et');
  const road = progress?.next?.road;

  function allowCamera() {
    if (permission?.canAskAgain === false) { void Linking.openSettings().catch(() => undefined); return; }
    setRequesting(true);
    void requestPermission().catch(() => setCameraError(true)).finally(() => setRequesting(false));
  }

  const signBob = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -7] });
  // Ok havada durduğu hissedilsin diye hafifçe süzülür.
  const arrowBob = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const nudgeX = nudge.interpolate({ inputRange: [0, 1], outputRange: [0, side === 'left' ? -10 : 10] });
  const meshLimit = Math.max(width, height) * 2.5;
  const arrows = scene ? (scene.inView ? [...scene.turn, ...scene.lead] : scene.compass) : [];

  return <Modal animationType={reduceMotion ? 'none' : 'fade'} presentationStyle="fullScreen" onRequestClose={onClose}>
    <View style={styles.screen} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <StatusBar style="light" />
      {activeCamera ? <CameraView style={StyleSheet.absoluteFill} facing="back" mode="picture" animateShutter={false}
        onCameraReady={() => setPreviewReady(true)} onMountError={() => { setPreviewReady(false); setCameraError(true); }} /> : null}
      <LinearGradient pointerEvents="none" colors={['#050814A6', '#05081400', '#05081400', '#05081499']}
        locations={[0, 0.24, 0.74, 1]} style={StyleSheet.absoluteFill} />

      {scene ? <View pointerEvents="none" accessible accessibilityLabel={tx(instruction) + (remaining ? ', ' + remaining : '')}
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: roll + 'deg' }] }]}>
        {scene.inView ? <DotLayer dots={scene.dots} flow={flow} reduceMotion={reduceMotion} /> : null}
        {arrows.length ? <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: arrowBob }] }]}>
          <ArrowMesh triangles={arrows} limit={meshLimit} />
        </Animated.View> : null}
        {scene.inView && scene.turnSign ? <FloatingSign sign={scene.turnSign} bob={signBob} caption={remaining}>
          <ManeuverGlyph glyph={glyph} size={scene.turnSign.size * 0.56} color="#FFFFFF" ghostColor="#FFFFFF66" />
        </FloatingSign> : null}
        {scene.arrival ? <FloatingSign sign={scene.arrival} bob={signBob} finish caption={destination}>
          <Ionicons name="flag" size={scene.arrival.size * 0.48} color="#FFFFFF" />
        </FloatingSign> : null}
      </View> : null}

      {side ? <Animated.View pointerEvents="none" style={[styles.edgeWrap, side === 'left' ? { left: 14 } : { right: 14, alignItems: 'flex-end' },
        { transform: [{ translateX: nudgeX }] }]}>
        <View style={styles.edge}>
          <Ionicons name={behind ? 'return-down-back' : side === 'left' ? 'chevron-back' : 'chevron-forward'} size={40} color="#FFFFFF" />
        </View>
        <View style={styles.edgeLabel}>
          <Text style={styles.edgeText}>{t(behind ? 'Arkanı dön' : side === 'left' ? 'Sola çevir' : 'Sağa çevir')}</Text>
        </View>
      </Animated.View> : null}

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {activeCamera && previewReady ? <View style={[styles.card, finalLeg && styles.finish]}>
          <View style={styles.cardGlyph}>
            {finalLeg ? <Ionicons name="flag" size={26} color="#FFFFFF" /> : <ManeuverGlyph glyph={glyph} size={34} color="#FFFFFF" ghostColor="#FFFFFF66" />}
          </View>
          <View style={styles.flex}>
            <Text style={styles.distance} numberOfLines={1}>{remaining ?? '—'}</Text>
            <Text style={styles.instruction} numberOfLines={2}>{finalLeg ? destination : tx(instruction)}</Text>
            {!finalLeg && road ? <Text style={styles.road} numberOfLines={1}>{road}</Text> : null}
          </View>
        </View> : null}
        {status && previewReady ? <View style={styles.status}>
          {routeStatus ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="phone-portrait-outline" size={16} color="#FFFFFF" />}
          <Text style={styles.statusText} numberOfLines={1}>{tx(status)}</Text>
        </View> : null}
      </View>

      {!activeCamera || !previewReady ? <View style={styles.center}>
        {cameraError ? <>
          <Text style={styles.waitTitle}>{t('Kamera açılamadı')}</Text>
          <TravelButton title={t('Tekrar dene')} onPress={() => { setCameraError(false); if (!permission?.granted) allowCamera(); }} />
        </> : permission && !permission.granted ? <>
          <Ionicons name="camera-outline" size={42} color="#FFFFFF" />
          <Text style={styles.waitTitle}>{t('Yolu kamerada gör')}</Text>
          <Text style={styles.waitText}>{t('Önünde giden ok ve köşelerdeki dönüş tabelaları kameranın görüntüsünde gösterilir. Kamera erişimine izin ver.')}</Text>
          <TravelButton title={t(permission.canAskAgain ? 'Kamera izni ver' : 'Ayarları aç')} busy={requesting} onPress={allowCamera} />
        </> : <ActivityIndicator size="large" color="#FFFFFF" />}
      </View> : null}

      <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        <TravelIconButton icon="map-outline" label={t('Haritaya dön')} onPress={onClose} dark />
        {progress && activeCamera && previewReady ? <View style={styles.trip}>
          <Text style={styles.tripText} numberOfLines={1}>
            {formatDistance(progress.remainingMeters)} · {formatDuration(progress.remainingSeconds)}
          </Text>
        </View> : null}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#070A14' },
  flex: { flex: 1, minWidth: 0 },
  top: { position: 'absolute', top: 0, left: 14, right: 14, zIndex: 1, gap: 8, alignItems: 'flex-start' },
  card: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1F4FB8F2', borderRadius: 22,
    paddingVertical: 12, paddingHorizontal: 14, shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  cardGlyph: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#FFFFFF26', alignItems: 'center', justifyContent: 'center' },
  distance: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  instruction: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', marginTop: 1 },
  road: { color: '#D9E4FF', fontSize: 13, fontWeight: '600', marginTop: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#0B1224D9', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, maxWidth: 260 },
  statusText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 12 },
  waitTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  waitText: { color: '#E3E9F7', fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 5 },
  dot: { position: 'absolute', width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2, backgroundColor: '#FFFFFF',
    borderWidth: 6, borderColor: '#2F6BFF' },
  shadow: { position: 'absolute', backgroundColor: '#00000047' },
  pole: { position: 'absolute', width: 3, backgroundColor: '#FFFFFFB3', borderRadius: 2 },
  signWrap: { position: 'absolute', width: 180, alignItems: 'center', gap: 6 },
  sign: { backgroundColor: '#1F4FB8', borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  caption: { backgroundColor: '#1F4FB8', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 180,
    borderWidth: 1.5, borderColor: '#FFFFFF' },
  captionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  finish: { backgroundColor: '#EE7623' },
  edgeWrap: { position: 'absolute', top: '42%', alignItems: 'flex-start', gap: 8 },
  edge: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#1F4FB8E6', borderWidth: 3, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center' },
  edgeLabel: { backgroundColor: '#0B1224D9', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  edgeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  footer: { position: 'absolute', bottom: 0, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  trip: { backgroundColor: '#0B1224D9', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  tripText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
