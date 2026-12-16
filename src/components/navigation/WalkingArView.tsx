import { Ionicons } from '@react-native-vector-icons/ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { watchHeadingAsync, type LocationSubscription } from 'expo-location';
import { Accelerometer, Magnetometer } from 'expo-sensors';
import { StatusBar } from 'expo-status-bar';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, Linking, Modal, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistance, maneuverDistance } from '../../i18n/routeUnits';
import { type NavModel, type NavProgress } from '../../routing';
import {
  arProjector, cameraHeading, cameraTilt, headingDifference, pointAlong, toLocal, walkingRouteBearing,
  type ArPose, type LocalPoint, type ScreenPoint, type Vector3,
} from '../../services/walkingArGuidance';
import { TravelButton, TravelIconButton } from '../TravelUI';
import { ArrowMesh, arrowTriangles, type ArTriangle } from './ArArrow';
import { useReduceMotion } from '../motion';
import { ManeuverGlyph } from './ManeuverGlyph';
import { glyphFor } from './navFormat';

import { t, tx } from '../../i18n';
// Yaya AR (8 Aralık 2026, yeniden): kamera görüntüsünün üstüne rota, yere yatmış 3B bir şerit olarak çizilir
// (Google Live View gibi). Telefonun yönü (pusula), eğimi ve yana yatması (ivmeölçer) ile basit bir iğne deliği
// kamera kurulur; rota noktaları yerel metreye çevrilip ekrana izdüşürülür. Şerit üstünde ileri akan oklar,
// dönüş noktasında havada süzülen tabela, varışta bayrak. Ekranda yazı yerine yön kenardaki okla gösterilir.
// Yeni native paket yok (expo-camera + expo-sensors zaten kurulu): OTA ile gelir.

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

const RIBBON_WIDTH = 1.5;
const CHEVRON_GAP = 3;
const CHEVRON_SIZE = 100;
/** ArArrow uç uzunluğu (1,55 m) + pay. */
const HEAD_SPAN = 1.6;

type Ribbon = { key: string; x: number; y: number; length: number; width: number; angle: number };
type Chevron = { key: number; x: number; y: number; angle: number; scaleX: number; scaleY: number; phase: number };
type Sign = { x: number; y: number; size: number; groundX: number; groundY: number; shadow: number; pole: number; poleAngle: number };

function heading(a: LocalPoint, b: LocalPoint) {
  return Math.atan2(b.e - a.e, b.n - a.n);
}

function offset(point: LocalPoint, bearing: number, forward: number, side: number): LocalPoint {
  return {
    e: point.e + Math.sin(bearing) * forward + Math.cos(bearing) * side,
    n: point.n + Math.cos(bearing) * forward - Math.sin(bearing) * side,
    u: point.u,
  };
}

/** İzdüşümde iki ucun ekran vektörü. */
function span(a: ScreenPoint, b: ScreenPoint) {
  return { dx: b.x - a.x, dy: b.y - a.y, length: Math.hypot(b.x - a.x, b.y - a.y) };
}

function buildScene(model: NavModel, along: number, endAlong: number, signAlong: number | undefined, finalLeg: boolean,
  routeBearing: number | undefined, pose: ArPose, width: number, height: number) {
  const camera = arProjector(pose, width, height);
  const origin = pointAlong(model, along);
  const local = (distance: number) => toLocal(origin, pointAlong(model, distance));
  const limit = Math.max(along + 2, endAlong);
  const maxPx = Math.max(width, height) * 1.4;

  // 3B ok (16 Aralık 2026): 3–9 m önümüzde durur; dönüş 12 m'den yakınsa kavşağı geçip 5 m yeni sokağa girer (kıvrılarak
  // dönüş yönünü gösterir). Varışa çok az kala çizilmez (bayrak yeter).
  const turning = signAlong !== undefined && !finalLeg && signAlong < along + 12;
  const arrowEnd = Math.min(model.total, turning ? signAlong! + 5 : along + 9);
  const arrowStart = Math.max(along + 3.2, arrowEnd - (turning ? 9 : 6.5));
  let arrow: ArTriangle[] = [];
  if (arrowEnd - arrowStart >= HEAD_SPAN + 1) {
    const bodyEnd = arrowEnd - HEAD_SPAN;
    const center: LocalPoint[] = [];
    for (let d = arrowStart; d < bodyEnd; d += 0.9) center.push(local(d));
    center.push(local(bodyEnd));
    const headBearing = heading(local(Math.max(arrowStart, arrowEnd - 2.4)), local(arrowEnd));
    arrow = arrowTriangles(camera.project, center, headBearing, 'a');
  }

  // Şerit: yakında sık, uzakta seyrek örnek (ekranda eşit ayrıntı), virajda en çok 4 m. 3B ok varken okun ucundan
  // sonra başlar: yakındaki yolu ok gösterir (ayak ucundaki şerit kameraya çok yakın, ekranı dev lekelerle kaplıyordu).
  const samples: number[] = [];
  const ribbonFrom = arrow.length ? arrowEnd - along + 0.4 : 1;
  for (let d = ribbonFrom; along + d < limit; d = Math.min(d * 1.22, d + 4)) samples.push(along + d);
  samples.push(limit);
  const ribbon: Ribbon[] = [];
  for (let i = 0; i + 1 < samples.length; i += 1) {
    const a = local(samples[i]);
    const b = local(samples[i + 1]);
    const bearing = heading(a, b);
    const pa = camera.project(a);
    const pb = camera.project(b);
    if (!pa || !pb) continue;
    const segment = span(pa, pb);
    if (segment.length < 0.5 || segment.length > maxPx) continue;
    // Şeridin enini dik yönde ölç: yandan geçen şerit ekranda incelir.
    const middle = { e: (a.e + b.e) / 2, n: (a.n + b.n) / 2, u: 0 };
    const left = camera.project(offset(middle, bearing, 0, -RIBBON_WIDTH / 2));
    const right = camera.project(offset(middle, bearing, 0, RIBBON_WIDTH / 2));
    if (!left || !right) continue;
    const ux = segment.dx / segment.length;
    const uy = segment.dy / segment.length;
    const across = Math.abs(ux * (right.y - left.y) - uy * (right.x - left.x));
    const w = Math.max(2, Math.min(maxPx, across));
    ribbon.push({ key: 'r' + i, x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, length: segment.length + w * 0.5, width: w,
      angle: Math.atan2(segment.dy, segment.dx) * 180 / Math.PI });
  }

  // Oklar yere sabit: rotanın 3 m'lik katlarında (yürüdükçe kamerayla kaymaz). 3B okun altında kalanlar çizilmez.
  const chevrons: Chevron[] = [];
  for (let d = Math.ceil((Math.max(along + 1.6, arrow.length ? arrowEnd + 1 : 0)) / CHEVRON_GAP) * CHEVRON_GAP; d < limit - 0.5; d += CHEVRON_GAP) {
    const center = local(d);
    const ahead = local(Math.min(model.total, d + 1));
    const bearing = heading(center, ahead);
    const tip = camera.project(offset(center, bearing, 0.45, 0));
    const tail = camera.project(offset(center, bearing, -0.45, 0));
    const left = camera.project(offset(center, bearing, 0, -0.5));
    const right = camera.project(offset(center, bearing, 0, 0.5));
    const middle = camera.project(center);
    if (!tip || !tail || !left || !right || !middle) continue;
    const along2 = span(tail, tip);
    if (along2.length < 1.5) continue;
    const ux = along2.dx / along2.length;
    const uy = along2.dy / along2.length;
    const across = Math.abs(ux * (right.y - left.y) - uy * (right.x - left.x));
    if (across > maxPx) continue;
    chevrons.push({ key: Math.round(d), x: middle.x, y: middle.y, angle: Math.atan2(along2.dy, along2.dx) * 180 / Math.PI + 90,
      scaleX: across / CHEVRON_SIZE, scaleY: along2.length / (CHEVRON_SIZE * 0.9),
      phase: Math.round(d / CHEVRON_GAP) % 4 });
  }

  // Tabela: dönüş/varış noktasında, yerden 2 m yukarıda süzülür; direği ve yerde gölgesi var.
  let sign: Sign | undefined;
  if (signAlong !== undefined && signAlong > along + 1.5) {
    const ground = local(signAlong);
    const top = camera.project({ ...ground, u: 2.1 });
    const foot = camera.project(ground);
    if (top && foot) {
      const size = Math.max(44, Math.min(170, camera.focal * 0.95 / top.z));
      const pole = span(top, foot);
      sign = { x: top.x, y: top.y, size, groundX: foot.x, groundY: foot.y, shadow: Math.max(18, Math.min(150, camera.focal * 0.9 / foot.z)),
        pole: pole.length, poleAngle: Math.atan2(pole.dy, pole.dx) * 180 / Math.PI - 90 };
    }
  }

  // Yol kadrajda mı (yaklaşık 8 m ilerisi)?
  const probe = camera.project(local(Math.min(limit, along + 8)));
  const inView = Boolean(probe && probe.x > -20 && probe.x < width + 20 && probe.y > -20 && probe.y < height + 20);
  // Yol kadrajda değilse: telefonun baktığı yönde 4,2 m önde havada duran pusula oku, rotanın yönünü gösterir
  // (dönünce okun ucu döner; tam arkadaysa ok sana doğru bakar = "geri dön").
  let compass: ArTriangle[] = [];
  if (!inView && routeBearing !== undefined) {
    const look = pose.heading * Math.PI / 180;
    const toward = routeBearing * Math.PI / 180;
    const anchor = { e: Math.sin(look) * 4.2, n: Math.cos(look) * 4.2, u: 0 };
    const at = (forward: number) => ({ e: anchor.e + Math.sin(toward) * forward, n: anchor.n + Math.cos(toward) * forward, u: 0 });
    compass = arrowTriangles(camera.project, [at(-0.95), at(0.05)], toward, 'c', 0.5, 0.62);
  }
  return { ribbon, chevrons, sign, inView, arrow, compass };
}

const RibbonLayer = memo(function RibbonLayer({ ribbon, chevrons, flow, reduceMotion }: {
  ribbon: Ribbon[]; chevrons: Chevron[]; flow: Animated.Value; reduceMotion: boolean;
}) {
  return <>
    {ribbon.map((item) => <View key={item.key} style={[styles.ribbon, {
      left: item.x - item.length / 2, top: item.y - item.width / 2, width: item.length, height: item.width, borderRadius: item.width / 2,
      transform: [{ rotate: item.angle + 'deg' }],
    }]} />)}
    {chevrons.map((item) => {
      const glow = [0.4, 0.4, 0.4, 0.4, 0.4];
      glow[item.phase] = 1;
      if (item.phase === 0) glow[4] = 1;
      return <Animated.View key={item.key} style={[styles.chevron, {
        left: item.x - CHEVRON_SIZE / 2, top: item.y - CHEVRON_SIZE / 2,
        opacity: reduceMotion ? 0.95 : flow.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: glow }),
        transform: [{ rotate: item.angle + 'deg' }, { scaleX: item.scaleX }, { scaleY: item.scaleY }],
      }]}>
        <View style={[styles.chevronBar, styles.chevronLeft]} />
        <View style={[styles.chevronBar, styles.chevronRight]} />
      </Animated.View>;
    })}
  </>;
});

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

  // Oklar ileri akar, tabela hafifçe süzülür, kenar oku dürter (hepsi yerel sürücüde; Hareketi azalt'ta durur).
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
  const turn = ready && routeBearing !== undefined ? headingDifference(routeBearing, compass.angle!) : undefined;

  const finalLeg = !progress?.next;
  const signAlong = progress && model ? (finalLeg ? model.total : progress.along + progress.toManeuver) : undefined;
  const scene = ready && model && progress && along !== undefined
    ? buildScene(model, Math.min(along, (signAlong ?? model.total) - 0.5), Math.min(model.total, (signAlong ?? model.total) + (finalLeg ? 0 : 14), along + 70),
      signAlong, finalLeg, routeBearing, { heading: compass.angle!, elevation: compass.elevation! }, width, height)
    : undefined;
  const roll = Math.max(-50, Math.min(50, compass.roll ?? 0));

  // Yol kadrajda değilse ekranın kenarında, dönülecek tarafta büyük bir ok (pusula okunun yanında, 60°'den fazla sapmada).
  const side = scene && !scene.inView && turn !== undefined && Math.abs(turn) > 60 ? (turn < 0 ? 'left' : 'right') : undefined;
  const status = routeStatus ?? (compass.status === 'tilt' ? 'Telefonu karşıya tut'
    : compass.status === 'unavailable' ? 'Pusula kullanılamıyor'
      : compass.status === 'calibrating' ? 'Telefonu 8 çizerek salla' : undefined);

  const remaining = progress ? maneuverDistance(progress.next ? progress.toManeuver : progress.remainingMeters) : undefined;
  const instruction = progress?.next?.instruction ?? 'Varışa kadar devam et';
  const glyph = glyphFor(progress?.next);

  function allowCamera() {
    if (permission?.canAskAgain === false) { void Linking.openSettings().catch(() => undefined); return; }
    setRequesting(true);
    void requestPermission().catch(() => setCameraError(true)).finally(() => setRequesting(false));
  }

  const bobY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -8] });
  // Ok hafifçe süzülür (havada durduğu hissedilsin).
  const arrowBob = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const nudgeX = nudge.interpolate({ inputRange: [0, 1], outputRange: [0, side === 'left' ? -10 : 10] });

  return <Modal animationType={reduceMotion ? 'none' : 'fade'} presentationStyle="fullScreen" onRequestClose={onClose}>
    <View style={styles.screen} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <StatusBar style="light" />
      {activeCamera ? <CameraView style={StyleSheet.absoluteFill} facing="back" mode="picture" animateShutter={false}
        onCameraReady={() => setPreviewReady(true)} onMountError={() => { setPreviewReady(false); setCameraError(true); }} /> : null}
      <LinearGradient pointerEvents="none" colors={['#05081499', '#05081400', '#05081400', '#050814B3']}
        locations={[0, 0.18, 0.7, 1]} style={StyleSheet.absoluteFill} />

      {scene ? <View pointerEvents="none" accessible accessibilityLabel={instruction + (remaining ? ', ' + remaining : '')}
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: roll + 'deg' }] }]}>
        <RibbonLayer ribbon={scene.ribbon} chevrons={scene.chevrons} flow={flow} reduceMotion={reduceMotion} />
        {scene.arrow.length || scene.compass.length ? <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: arrowBob }] }]}>
          <ArrowMesh triangles={scene.arrow.length ? scene.arrow : scene.compass} limit={Math.max(width, height) * 2.5} />
        </Animated.View> : null}
        {scene.sign ? <>
          <View style={[styles.shadow, { left: scene.sign.groundX - scene.sign.shadow / 2, top: scene.sign.groundY - scene.sign.shadow / 6,
            width: scene.sign.shadow, height: scene.sign.shadow / 3, borderRadius: scene.sign.shadow / 2 }]} />
          <View style={[styles.pole, { left: (scene.sign.x + scene.sign.groundX) / 2 - 1.5, top: (scene.sign.y + scene.sign.groundY) / 2 - scene.sign.pole / 2,
            height: scene.sign.pole, transform: [{ rotate: scene.sign.poleAngle + 'deg' }] }]} />
          <Animated.View style={[styles.sign, finalLeg && styles.signFinish, {
            left: scene.sign.x - scene.sign.size / 2, top: scene.sign.y - scene.sign.size / 2,
            width: scene.sign.size, height: scene.sign.size, borderRadius: scene.sign.size / 2, borderWidth: Math.max(2, scene.sign.size / 26),
            transform: [{ translateY: bobY }],
          }]}>
            {finalLeg
              ? <Ionicons name="flag" size={scene.sign.size * 0.5} color="#FFFFFF" />
              : <ManeuverGlyph glyph={glyph} size={scene.sign.size * 0.56} color="#FFFFFF" ghostColor="#FFFFFF66" />}
          </Animated.View>
        </> : null}
      </View> : null}

      {side ? <Animated.View pointerEvents="none" style={[styles.edge, side === 'left' ? { left: 14 } : { right: 14 }, { transform: [{ translateX: nudgeX }] }]}>
        <Ionicons name={side === 'left' ? 'chevron-back' : 'chevron-forward'} size={44} color="#FFFFFF" />
      </Animated.View> : null}

      <View style={[styles.top, { paddingTop: insets.top + 9 }]}>
        <TravelIconButton icon="map-outline" label={t('Haritaya dön')} onPress={onClose} dark />
        <View style={styles.flex} />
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
          <Text style={styles.waitText}>{t('Rota, kameranın görüntüsünde yere çizilir. Kamera erişimine izin ver.')}</Text>
          <TravelButton title={permission.canAskAgain ? 'Kamera izni ver' : 'Ayarları aç'} busy={requesting} onPress={allowCamera} />
        </> : <ActivityIndicator size="large" color="#FFFFFF" />}
      </View> : null}

      {activeCamera && previewReady ? <View style={[styles.footer, { marginBottom: insets.bottom + 14 }]}>
        <View style={[styles.maneuver, finalLeg && styles.signFinish]}>
          {finalLeg ? <Ionicons name="flag" size={24} color="#FFFFFF" /> : <ManeuverGlyph glyph={glyph} size={30} color="#FFFFFF" ghostColor="#FFFFFF66" />}
        </View>
        <View style={styles.flex}>
          <Text style={styles.distance} numberOfLines={1}>{remaining ?? '—'}</Text>
          <Text style={styles.secondary} numberOfLines={1}>{finalLeg ? destination : instruction}</Text>
        </View>
        {progress ? <Text style={styles.total}>{formatDistance(progress.remainingMeters)}</Text> : null}
      </View> : null}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#070A14' },
  flex: { flex: 1, minWidth: 0 },
  top: { position: 'absolute', top: 0, left: 16, right: 16, zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#0B1224D9', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, maxWidth: 230 },
  statusText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 12 },
  waitTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  waitText: { color: '#E3E9F7', fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 5 },
  ribbon: { position: 'absolute', backgroundColor: '#2F6BFF80' },
  chevron: { position: 'absolute', width: CHEVRON_SIZE, height: CHEVRON_SIZE },
  chevronBar: { position: 'absolute', top: 38, width: 56, height: 17, borderRadius: 9, backgroundColor: '#FFFFFF' },
  chevronLeft: { left: 4, transform: [{ rotate: '-38deg' }] },
  chevronRight: { right: 4, transform: [{ rotate: '38deg' }] },
  shadow: { position: 'absolute', backgroundColor: '#0000004D' },
  pole: { position: 'absolute', width: 3, backgroundColor: '#FFFFFFB3', borderRadius: 2 },
  sign: { position: 'absolute', backgroundColor: '#1F4FB8', borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  signFinish: { backgroundColor: '#EE7623' },
  edge: { position: 'absolute', top: '44%', width: 64, height: 64, borderRadius: 32, backgroundColor: '#1F4FB8E6',
    borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  footer: { position: 'absolute', bottom: 0, left: 16, right: 16, backgroundColor: '#0B1224EB', borderRadius: 24, padding: 12,
    flexDirection: 'row', alignItems: 'center', gap: 12 },
  maneuver: { width: 50, height: 50, borderRadius: 17, backgroundColor: '#1F4FB8', alignItems: 'center', justifyContent: 'center' },
  distance: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  secondary: { color: '#D5DDF0', fontSize: 13, fontWeight: '600', marginTop: 1 },
  total: { color: '#AFC0E4', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
