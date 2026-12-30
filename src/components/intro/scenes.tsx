import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { t, tn } from '../../i18n';
import { flow } from '../../i18n/direction';
import { formatDistance } from '../../i18n/routeUnits';
import type { NavProgress, RouteStep } from '../../routing';
import { appleSpring } from '../../theme';
import { OrvianFace } from '../OrvianAvatar';
import { CartoonIcon, type CartoonIconName } from '../CartoonIcon';
import { useReduceMotion } from '../motion';
import { TravelMaterial, travel } from '../TravelUI';

/*
 * TANITIM SAHNELERİ (28 Aralık 2026: 3 sahneden 9'a). Açılıştaki Türkiye, veri setindeki 16.115 yerin gerçek konumlarından
 * çizildi (gece ışıkları). Haritalar Orvian haritasının kendi görüntüleri (assets/intro), noktalar o görüntülerdeki gerçek yerler,
 * rotalar ve mesafeler ölçülmüş. Navigasyon kartı ve hız göstergesi uygulamanın kendi bileşenleri. Hareketlerin tamamı
 * native sürücüyle: cam yüzeyler solmaz, kayar (iOS'ta yarı saydam ebeveynde cam bozulur).
 */
export const introBackground = '#FBFAFF';
export const introNight = { hero: '#120A2A', drive: '#141A36' };
export type SceneProps = {
  width: number; height: number; /** Üst çubuğun bittiği yer. */ top: number;
  /** Sayfa ekranda: hareketler bir kez oynar. */ live: boolean;
  index: number; scrollX: Animated.Value;
};
type Frame = { width: number; height: number; left: number; top: number };
type Point = readonly [x: number, y: number];

const MAP_RATIO = 680 / 430;
/** Küçük ekran (iPhone SE boyu): kartlar sıkışır, harita asıl noktaya kayar. */
const isShort = (height: number) => height < 430;
/** Harita görüntüsü ekranı kaplar; `focus` aralığı üstteki ve alttaki kartların arasına ortalanır. */
function mapFrame(width: number, height: number, bar: number, top: number, bottom: number, [from, to]: Point): Frame {
  const w = Math.max(width, height / MAP_RATIO), h = w * MAP_RATIO;
  const wanted = (bar + top + height - bottom) / 2 - (from + to) / 2 * h;
  // Üst çubuğun perdesi altında biraz boşluk kalabilir: çentikli telefonlarda varış noktası kartın altına girmez.
  return { width: w, height: h, left: (width - w) / 2, top: Math.min(bar * 0.4, Math.max(height - h, wanted)) };
}

function useEntrance(live: boolean, delay: number, duration?: number) {
  const reduce = useReduceMotion();
  const [value] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    if (reduce) { value.setValue(1); return; }
    if (!live) return;
    const motion = duration
      ? Animated.timing(value, { toValue: 1, delay, duration, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false })
      : Animated.spring(value, { toValue: 1, delay, useNativeDriver: true, isInteraction: false, ...appleSpring(0.5, 0.74) });
    motion.start();
    return () => motion.stop();
  }, [live, delay, duration, reduce, value]);
  return value;
}

const drift = ({ scrollX, index, width }: SceneProps, amount: number) => scrollX.interpolate({
  inputRange: [(index - 1) * width, index * width, (index + 1) * width], outputRange: [-width * amount, 0, width * amount], extrapolate: 'clamp',
});

function MapScene({ scene, source, focus, top = 0, bottom, credit, map, children, ground = introBackground }: {
  scene: SceneProps; source: ImageSourcePropType; focus: Point; top?: number; bottom: number; credit?: string; /** Sayfanın zemini. */ ground?: string;
  map: (frame: Frame) => ReactNode; children?: ReactNode;
}) {
  const { width, height, live } = scene;
  const frame = mapFrame(width, height, scene.top, top, bottom, focus);
  const settle = useEntrance(live, 0, 1600);
  return <View style={[styles.scene, { width, height }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={[styles.map, frame, { transform: [{ translateX: drift(scene, 0.22) },
      { scale: settle.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }) }] }]}>
      <Image source={source} fadeDuration={0} resizeMode="stretch" style={{ width: frame.width, height: frame.height }} />
      {map(frame)}
    </Animated.View>
    <LinearGradient colors={[ground, ground + 'D9', ground + '00']} locations={[0, 0.5, 1]}
      style={[styles.shade, { top: 0, height: scene.top + 34 }]} />
    <LinearGradient colors={[ground + '00', ground]} style={[styles.shade, { bottom: 0, height: Math.min(150, height * 0.3) }]} />
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift(scene, -0.1) }] }]}>{children}</Animated.View>
    <Text style={[styles.credit, ground !== introBackground && styles.creditNight]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{(credit ? credit + ' · ' : '') + '© OpenStreetMap'}</Text>
  </View>;
}

function Pin({ frame, at, size, live, delay, children }: { frame: Frame; at: Point; size: number; live: boolean; delay: number; children: ReactNode }) {
  const pop = useEntrance(live, delay);
  return <Animated.View style={[styles.pin, { left: at[0] * frame.width - size / 2, top: at[1] * frame.height - size / 2, width: size, height: size,
    transform: [{ scale: pop }] }]}>{children}</Animated.View>;
}

/** Kart yerine kayarak gelir: `from` artıysa aşağıdan, eksiyse yukarıdan. */
function SlideIn({ live, delay, from, style, children }: { live: boolean; delay: number; from: number; style: object; children: ReactNode }) {
  const slide = useEntrance(live, delay);
  return <Animated.View style={[styles.dock, style, { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>
    {children}
  </Animated.View>;
}

/** Rota çiziliyormuş gibi açılır (yukarı ya da sağa): pencere kayar, içindeki resim yerinde kalır. */
function RouteReveal({ frame, source, sideways = false, from, to, live, delay }: {
  frame: Frame; source: ImageSourcePropType; sideways?: boolean; from: number; to: number; live: boolean; delay: number;
}) {
  const progress = useEntrance(live, delay, 1500);
  const size = { width: frame.width, height: frame.height };
  const shift = progress.interpolate({ inputRange: [0, 1],
    outputRange: sideways ? [(from - 1) * size.width, (to - 1) * size.width] : [from * size.height, to * size.height] });
  const back = Animated.multiply(shift, -1);
  return <Animated.View style={[styles.map, size, styles.clip, { transform: [sideways ? { translateX: shift } : { translateY: shift }] }]}>
    <Animated.Image source={source} fadeDuration={0} resizeMode="stretch"
      style={[size, { transform: [sideways ? { translateX: back } : { translateY: back }] }]} />
  </Animated.View>;
}

/** Parmak dokunuşu: iki halka açılıp kapanır. */
function Tap({ frame, at, live, delay }: { frame: Frame; at: Point; live: boolean; delay: number }) {
  const reduce = useReduceMotion();
  const wave = useEntrance(live && !reduce, delay, 720);
  if (reduce) return null;
  const opacity = wave.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.95, 0] });
  return <View style={[styles.pin, { left: at[0] * frame.width - 60, top: at[1] * frame.height - 60, width: 120, height: 120 }]}>
    <Animated.View style={[styles.ripple, { opacity, transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] }]} />
    <Animated.View style={[styles.finger, { opacity: wave.interpolate({ inputRange: [0, 0.1, 0.55, 0.8], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
      transform: [{ scale: wave.interpolate({ inputRange: [0, 0.18, 0.4], outputRange: [1.5, 0.86, 1], extrapolate: 'clamp' }) }] }]} />
  </View>;
}

/** Sahnenin adımları: her süre dolunca bir sonrakine geçer. Hareket kapalıysa doğrudan son hâli. */
function useSteps(live: boolean, times: readonly number[]) {
  const reduce = useReduceMotion();
  const [step, setStep] = useState(0);
  const last = times.length;
  const key = times.join();
  useEffect(() => {
    if (!live || reduce) return;
    const timers = key.split(',').map((at, index) => setTimeout(() => setStep((value) => Math.max(value, index + 1)), Number(at)));
    return () => timers.forEach(clearTimeout);
  }, [live, reduce, key]);
  return reduce ? last : step;
}

/* ── 1 · Açılış: gece ışıklarıyla Türkiye ── */
const LIGHTS_RATIO = 1600 / 713;
const istanbul: Point = [0.1833, 0.2112];
/** `x`: fotoğrafın yatay yeri, `lift`: haritadan uzaklığı (0–1). Üstte üç, altta dört. */
const wonders: readonly { name: string; at: Point; x: number; lift: number; below?: boolean; source: ImageSourcePropType }[] = [
  { name: 'Ayasofya', at: istanbul, x: 0.17, lift: 0.35, source: require('../../../assets/intro/spot-ayasofya.webp') },
  { name: 'Göreme', at: [0.4796, 0.5608], x: 0.5, lift: 0.9, source: require('../../../assets/intro/spot-goreme.webp') },
  { name: 'Sümela Manastırı', at: [0.7226, 0.259], x: 0.82, lift: 0.3, source: require('../../../assets/intro/spot-sumela.webp') },
  { name: 'Efes', at: [0.1006, 0.6618], x: 0.13, lift: 0.75, below: true, source: require('../../../assets/intro/spot-efes.webp') },
  { name: 'Ölüdeniz', at: [0.1902, 0.8603], x: 0.375, lift: 0.3, below: true, source: require('../../../assets/intro/spot-oludeniz.webp') },
  { name: 'Nemrut Dağı', at: [0.6763, 0.656], x: 0.625, lift: 0.85, below: true, source: require('../../../assets/intro/spot-nemrut.webp') },
  { name: 'Akdamar Adası', at: [0.8933, 0.6042], x: 0.87, lift: 0.35, below: true, source: require('../../../assets/intro/spot-akdamar.webp') },
];
export function HeroScene(scene: SceneProps) {
  const { width, height, top, live } = scene;
  const small = isShort(height);
  const mapW = Math.min(width * 1.04, 640), mapH = mapW / LIGHTS_RATIO;
  const left = (width - mapW) / 2, y = top + (height - top - mapH) / 2 - (small ? 4 : 10);
  const size = small ? 46 : Math.min(76, Math.max(58, width * 0.165));
  const label = small ? 0 : 17;
  // Uzaktan bakış: kamera İstanbul'un ışıklarından bütün ülkeye açılır.
  const [lit, setLit] = useState(false);
  const open = useEntrance(live && lit, 150, 2500);
  const from = 2.7;
  const shift = (value: number) => open.interpolate({ inputRange: [0, 1], outputRange: [-value * from, 0] });
  const layer = { width: mapW, height: mapH };
  return <View style={[styles.night, { width, height }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <LinearGradient colors={['#120A2A', '#2C1762', '#120A2A']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
    <Animated.View style={[styles.map, { ...layer, left, top: y, transform: [{ translateX: Animated.add(drift(scene, 0.22), shift((istanbul[0] - 0.5) * mapW)) },
      { translateY: shift((istanbul[1] - 0.5) * mapH) }, { scale: open.interpolate({ inputRange: [0, 1], outputRange: [from, 1] }) }] }]}>
      <Image source={require('../../../assets/intro/lights.webp')} onLoad={() => setLit(true)} fadeDuration={0} resizeMode="stretch" style={layer} />
      <Twinkle live={live} source={require('../../../assets/intro/lights-a.webp')} size={layer} />
      <Twinkle live={live} late source={require('../../../assets/intro/lights-b.webp')} size={layer} />
    </Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift(scene, 0.12) }] }]}>
      {wonders.map((item, index) => {
        const px = left + item.at[0] * mapW, py = y + item.at[1] * mapH;
        const room = item.below ? height - 26 - (y + mapH) - size - label : y - top - size - label;
        const cx = item.x * width, near = Math.max(6, Math.min(small ? 26 : 74, room) * item.lift);
        const cy = item.below ? y + mapH + near + size / 2 : y - near - size / 2 - label;
        return <Wonder key={item.name} item={item} size={size} label={!small} live={live && lit} delay={1900 + index * 190}
          from={[px, py]} to={[Math.min(width - size / 2 - 8, Math.max(size / 2 + 8, cx)), cy]} />;
      })}
    </Animated.View>
    <Text style={[styles.credit, styles.creditNight, styles.creditSmall]} numberOfLines={2} maxFontSizeMultiplier={1}>
      {t('Fotoğraflar: {authors}', { authors: 'Adli Wahid, MusikAnimal, Bjørn Chr. Tørrissen, Benh Lieu Song, Andrzej Szkopiński, Klearchos Kapoutsis, gozturk' }) + ' (CC BY, CC BY-SA) · © OpenStreetMap'}
    </Text>
  </View>;
}
/** Işıkların bir bölümü ağır ağır parlayıp söner. */
function Twinkle({ live, late = false, source, size }: { live: boolean; late?: boolean; source: ImageSourcePropType; size: { width: number; height: number } }) {
  const reduce = useReduceMotion();
  const [glow] = useState(() => new Animated.Value(late ? 0.35 : 1));
  useEffect(() => {
    if (reduce) { glow.setValue(1); return; }
    if (!live) return;
    const to = (value: number) => Animated.timing(glow, { toValue: value, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false });
    const loop = Animated.loop(Animated.sequence(late ? [to(1), to(0.35)] : [to(0.35), to(1)]));
    loop.start();
    return () => loop.stop();
  }, [glow, late, live, reduce]);
  return <Animated.Image source={source} fadeDuration={0} resizeMode="stretch" style={[styles.map, size, { opacity: glow }]} />;
}
/** Haritadaki yerinden ince bir çizgiyle çıkan yuvarlak fotoğraf. */
function Wonder({ item, size, label, live, delay, from, to }: {
  item: (typeof wonders)[number]; size: number; label: boolean; live: boolean; delay: number; from: Point; to: Point;
}) {
  const pop = useEntrance(live, delay);
  const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy);
  return <>
    <Animated.View style={[styles.thread, { width: length, left: (from[0] + to[0] - length) / 2, top: (from[1] + to[1]) / 2 - 0.6, opacity: pop,
      transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }] }]} />
    <Animated.View style={[styles.beacon, { left: from[0] - 5, top: from[1] - 5, transform: [{ scale: pop }] }]} />
    <Animated.View style={[styles.wonder, { width: size, height: size, borderRadius: size / 2, left: to[0] - size / 2, top: to[1] - size / 2, transform: [{ scale: pop }] }]}>
      <Image source={item.source} fadeDuration={0} style={{ width: size - 5, height: size - 5, borderRadius: size / 2 }} />
      {label ? <Text style={[styles.wonderName, { top: size + 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{t(item.name)}</Text> : null}
    </Animated.View>
  </>;
}

/** Haritasız sahnelerin zemini: yukarıdan inen yumuşak renk. */
function SoftScene({ scene, tint, children }: { scene: SceneProps; tint: readonly [string, string]; children: ReactNode }) {
  const { width, height } = scene;
  return <View style={[styles.soft, { width, height }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <LinearGradient colors={[tint[0], tint[1], introBackground]} locations={[0, 0.52, 1]} style={StyleSheet.absoluteFill} />
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift(scene, 0.1) }] }]}>{children}</Animated.View>
  </View>;
}

/* ── 3 · Orvian'a sor ── */
export function AskScene(scene: SceneProps) {
  const { live, top, height } = scene;
  const small = isShort(height);
  const step = useSteps(live, [900, 2400]);
  return <SoftScene scene={scene} tint={['#E2D4FF', '#F1EAFF']}>
    <View style={[styles.talk, { top, bottom: small ? 4 : 18, gap: small ? 9 : 14 }]}>
      <Lift live={live} delay={150} from={-60} style={styles.center}>
        <View style={styles.face}><OrvianFace size={small ? 62 : 96} active={live} pose={step === 1 ? 'thinking' : 'idle'} /></View>
      </Lift>
      <Lift live={live} delay={450} from={60} style={styles.right}>
        <View style={[styles.say, styles.sayMine]}><Text maxFontSizeMultiplier={1.2} style={styles.sayMineText}>{t('Efes mi, Bergama mı?')}</Text></View>
      </Lift>
      {step === 1 ? <View style={[styles.say, styles.sayTheirs, styles.dots]}><TypingDots /></View> : null}
      {step >= 2 ? <Lift live delay={0} from={36} style={styles.answer}>
        <View style={[styles.say, styles.sayTheirs]}>
          <Text maxFontSizeMultiplier={1.2} style={styles.sayText}>{t('Bir günün varsa Efes. Celsus Kütüphanesi, Büyük Tiyatro ve Yamaç Evler aynı yürüyüş yolunda.')}</Text>
          {small ? null : <View style={styles.sayPlace}>
            <Image source={require('../../../assets/intro/spot-efes.webp')} fadeDuration={0} style={styles.sayPhoto} />
            <View style={styles.flex}>
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.stopName2}>{t('Efes')}</Text>
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.placeMeta}>Selçuk, İzmir</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={travel.muted} />
          </View>}
        </View>
      </Lift> : null}
    </View>
    {small ? null : <Text style={styles.credit} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('Fotoğraf: {author}', { author: 'Benh Lieu Song, CC BY-SA 3.0' })}</Text>}
  </SoftScene>;
}
function Lift({ live, delay, from, style, children }: { live: boolean; delay: number; from: number; style?: object; children: ReactNode }) {
  const enter = useEntrance(live, delay);
  return <Animated.View style={[style, { opacity: enter.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>{children}</Animated.View>;
}
function TypingDots() {
  const reduce = useReduceMotion();
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.timing(beat, { toValue: 3, duration: 1000, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    loop.start();
    return () => loop.stop();
  }, [beat, reduce]);
  return <>{[0, 1, 2].map((dot) => <Animated.View key={dot} style={[styles.typing, { opacity: beat.interpolate({
    inputRange: [0, dot + 0.01, dot + 0.5, dot + 1, 3.02], outputRange: [0.3, 0.3, 1, 0.3, 0.3], extrapolate: 'clamp' }) }]} />)}</>;
}

/* ── 6 · Pasaport ── */
const badges: readonly { name: string; ink: string; source: ImageSourcePropType; tilt: string }[] = [
  { name: 'İstanbul', ink: '#0E5A54', source: require('../../../assets/passport/istanbul.png'), tilt: '-6deg' },
  { name: 'Nevşehir', ink: '#8A4A1F', source: require('../../../assets/passport/nevsehir.png'), tilt: '4deg' },
  { name: 'İzmir', ink: '#0E5A54', source: require('../../../assets/passport/izmir.png'), tilt: '-3deg' },
  { name: 'Antalya', ink: '#8A4A1F', source: require('../../../assets/passport/antalya.png'), tilt: '5deg' },
  { name: 'Bursa', ink: '#0E5A54', source: require('../../../assets/passport/bursa.png'), tilt: '-5deg' },
  { name: 'Ankara', ink: '#8A4A1F', source: require('../../../assets/passport/ankara.png'), tilt: '3deg' },
];
export function PassportScene(scene: SceneProps) {
  const { live, top, width, height } = scene;
  const small = isShort(height);
  const shown = small ? badges.slice(0, 3) : badges;
  const card = Math.min(width - 40, 430), badge = Math.min(small ? 74 : 92, (card - 60) / 3);
  const fill = useEntrance(live, 700, 1700);
  return <SoftScene scene={scene} tint={['#FFE4C9', '#FFF4E8']}>
    <View style={[styles.stage, { top, bottom: small ? 6 : 22 }]}>
      <Lift live={live} delay={100} from={90}>
        <View style={[styles.passport, { width: card }]}>
          <View style={styles.passportHead}>
            <View style={styles.flex}>
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.passportTitle}>{t('Gezgin pasaportu')}</Text>
              <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.passportMeta}>{tn('{n} şehir', shown.length)}</Text>
            </View>
            <Image source={require('../../../assets/experience/orvian-profile-mascot.webp')} fadeDuration={0} style={small ? styles.guideSmall : styles.guide} />
          </View>
          <View style={styles.stamps}>
            {shown.map((item, index) => <Stamp key={item.name} item={item} size={badge} live={live} delay={650 + index * 260} />)}
          </View>
          <View style={styles.bar}><Animated.View style={[styles.barFill, { transform: [{ translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-card * flow, (-card + (card - 36) * shown.length / 81 + 14) * flow] }) }], width: card }]} /></View>
          <Text maxFontSizeMultiplier={1.2} style={styles.passportCount}>{shown.length} / 81</Text>
        </View>
      </Lift>
    </View>
  </SoftScene>;
}
/** Damga: yukarıdan vurulur, hafif eğik kalır. */
function Stamp({ item, size, live, delay }: { item: (typeof badges)[number]; size: number; live: boolean; delay: number }) {
  const hit = useEntrance(live, delay);
  return <Animated.View style={[styles.stamp, { width: size + 8, opacity: hit.interpolate({ inputRange: [0, 0.25], outputRange: [0, 1], extrapolate: 'clamp' }),
    transform: [{ scale: hit.interpolate({ inputRange: [0, 1], outputRange: [1.9, 1] }) }, { rotate: item.tilt }] }]}>
    <View style={[styles.seal, { width: size, height: size, borderRadius: size / 2, borderColor: item.ink }]}>
      <Image source={item.source} fadeDuration={0} style={{ width: size * 0.82, height: size * 0.82 }} />
    </View>
    <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.stampName, { color: item.ink }]}>{item.name}</Text>
  </Animated.View>;
}

/* ── 7 · Arkadaşlar: uygulamadaki sohbetin örneği (kişi adı yok) ── */
const wave = [5, 9, 15, 21, 13, 8, 17, 24, 19, 11, 6, 14, 22, 16, 9, 5, 12, 20, 25, 18, 10, 6, 13, 19, 11, 7];
export function FriendsScene(scene: SceneProps) {
  const { live, top, height } = scene;
  const small = isShort(height);
  const heart = useEntrance(live, 2300);
  const heard = useEntrance(live, 1700, 4200);
  const waveW = wave.length * 5;
  return <SoftScene scene={scene} tint={['#D9ECFF', '#EEF6FF']}>
    <View style={[styles.talk, { top, bottom: small ? 4 : 18, gap: small ? 9 : 12 }]}>
      {small ? null : <Lift live={live} delay={100} from={-50} style={styles.center}>
        <Image source={require('../../../assets/experience/orvian-social-mascot.webp')} fadeDuration={0} style={styles.pair} />
      </Lift>}
      <Lift live={live} delay={500} from={60} style={styles.answer}>
        <View style={[styles.say, styles.sayTheirs, styles.card2]}>
          <Image source={require('../../../assets/places/routes/02-1.jpg')} resizeMethod="resize" fadeDuration={0} style={[styles.shared, small && styles.sharedSmall]} />
          <View style={styles.sharedRow}><Ionicons name="location" size={16} color={travel.pine} />
            <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.stopName2, styles.flex]}>{t('Nemrut Dağı')}</Text></View>
        </View>
        <Animated.View style={[styles.heart, { transform: [{ scale: heart }] }]}><Text allowFontScaling={false} style={styles.heartText}>❤️</Text></Animated.View>
      </Lift>
      <Lift live={live} delay={1150} from={60} style={styles.right}>
        <View style={[styles.say, styles.sayMine, styles.voice]}>
          <View style={styles.play}><Ionicons name="pause" size={18} color={travel.pine} /></View>
          <View style={{ width: waveW, height: 28, direction: 'ltr' }}>
            <Wave color="#FFFFFF66" />
            <Animated.View style={[styles.heard, { width: waveW, transform: [{ translateX: heard.interpolate({ inputRange: [0, 1], outputRange: [-waveW, 0] }) }] }]}>
              <Animated.View style={{ transform: [{ translateX: heard.interpolate({ inputRange: [0, 1], outputRange: [waveW, 0] }) }] }}><Wave color="#FFFFFF" /></Animated.View>
            </Animated.View>
          </View>
          <Text maxFontSizeMultiplier={1.1} style={styles.voiceTime}>0:07</Text>
        </View>
      </Lift>
    </View>
    <Text style={styles.credit} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('Fotoğraf: {author}', { author: 'Klearchos Kapoutsis, CC BY 2.0' })}</Text>
  </SoftScene>;
}
const Wave = ({ color }: { color: string }) => <View style={styles.waveRow}>{wave.map((bar, index) => <View key={index} style={{ width: 3, height: bar, borderRadius: 1.5, backgroundColor: color }} />)}</View>;

/* ── 8 · Araçlar ── */
const extras: readonly { icon: CartoonIconName; title: string; text: string; paper: string }[] = [
  { icon: 'food', title: 'Yöresel lezzetler', text: 'İl il ne yenir?', paper: '#FFEBDD' },
  { icon: 'car', title: 'Kaç saatlik yol?', text: '30 dakikadan 3 saate, gidilecek yerler', paper: '#DFEEFF' },
  { icon: 'flag', title: 'Ortada buluşalım', text: 'Herkese yakın buluşma noktası', paper: '#E9E0FF' },
  { icon: 'camera', title: 'Altın saat', text: 'Fotoğraf için en güzel ışık', paper: '#FFF1CC' },
  { icon: 'globe', title: 'Cep sözlüğü', text: '5 dilde sesli ifadeler', paper: '#DDF5EC' },
  { icon: 'compass', title: 'Acil durum', text: '112 ve konumun', paper: '#FFE0E4' },
];
export function ToolsScene(scene: SceneProps) {
  const { live, top, width, height } = scene;
  const small = isShort(height);
  const tile = (Math.min(width, 520) - 32 - 12) / 2;
  const room = (height - top - (small ? 10 : 34) - 24) / 3;
  const tall = Math.min(158, Math.max(74, room));
  const roomy = tall > 118;
  return <SoftScene scene={scene} tint={['#D5F2E6', '#EDFAF5']}>
    <View style={[styles.stage, { top, bottom: small ? 6 : 26 }]}>
      <View style={[styles.bento, { width: tile * 2 + 12 }]}>
        {extras.map((item, index) => <Lift key={item.title} live={live} delay={150 + index * 130} from={70} style={{ width: tile, height: tall }}>
          <View style={[styles.tile, { backgroundColor: item.paper }, !roomy && styles.tileRow]}>
            <CartoonIcon name={item.icon} size={roomy ? 46 : 36} />
            <View style={roomy ? undefined : styles.flex}>
              <Text maxFontSizeMultiplier={1.15} numberOfLines={roomy ? 1 : 2} style={[styles.tileTitle, !roomy && styles.tileTitleSmall]}>{t(item.title)}</Text>
              {roomy ? <Text maxFontSizeMultiplier={1.15} numberOfLines={2} style={styles.tileText}>{t(item.text)}</Text> : null}
            </View>
          </View>
        </Lift>)}
      </View>
    </View>
  </SoftScene>;
}

/* ── 2 · Keşif: İstanbul ── */
const sights: readonly (readonly [CartoonIconName, Point])[] = [
  ['castle', [0.311, 0.384]], ['palace', [0.4695, 0.5747]], ['lighthouse', [0.8367, 0.4477]], ['mosque', [0.12, 0.5111]], ['palace', [0.7512, 0.2241]],
];
export function ExploreScene(scene: SceneProps) {
  const { live, height } = scene;
  return <MapScene scene={scene} source={require('../../../assets/intro/explore.webp')} focus={isShort(height) ? [0.38, 0.68] : [0.2, 0.66]} bottom={122}
    credit={t('Fotoğraf: {author}', { author: 'Adli Wahid, CC BY-SA 3.0' })}
    map={(frame) => <>
      {sights.map(([icon, at], index) => <Pin key={index} frame={frame} at={at} size={42} live={live} delay={350 + index * 110}>
        <CartoonIcon name={icon} size={42} /></Pin>)}
      <Pin frame={frame} at={[0.406, 0.6196]} size={64} live={live} delay={950}>
        <View style={styles.halo} /><CartoonIcon name="mosque" size={50} />
      </Pin>
      <Tap frame={frame} at={[0.406, 0.6196]} live={live} delay={1500} />
    </>}>
    <SlideIn live={live} delay={2050} from={190} style={{ bottom: 26 }}>
      <View style={styles.place}>
        <TravelMaterial radius={26} floating />
        <Image source={require('../../../assets/places/commons-istanbul.jpg')} resizeMethod="resize" fadeDuration={0} style={styles.photo} />
        <View style={styles.flex}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.placeName}>{t('Ayasofya')}</Text>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.placeMeta}>{t('UNESCO Dünya Mirası')}</Text>
        </View>
        <View style={styles.go}><Ionicons name="navigate" size={20} color="#FFFFFF" /></View>
      </View>
    </SlideIn>
  </MapScene>;
}

/* ── 5 · Yol: Ortaköy (araç dönüşe 311 m uzakta) ── */
const turn: RouteStep = { instruction: 'Sağa dön', cue: 'right', distanceMeters: 86, durationSeconds: 20, toward: 'Ortaköy' };
const driving: NavProgress = {
  snapped: { latitude: 41.047874, longitude: 29.024052 }, segment: 0, along: 0, offset: 0, stepIndex: 0, toManeuver: 311, next: turn,
  remainingMeters: 397, remainingSeconds: 60, bearing: 62, arrived: false,
};
export function DriveScene(scene: SceneProps) {
  const { live, top, height } = scene;
  // Navigasyon bileşenleri ilk açılışı ağırlaştırmasın: bu sayfa kurulurken yüklenir.
  const { ManeuverCard } = require('../navigation/ManeuverCard') as typeof import('../navigation/ManeuverCard');
  const { SpeedCluster } = require('../navigation/SpeedCluster') as typeof import('../navigation/SpeedCluster');
  const small = isShort(height);
  const car = useEntrance(live, 150);
  return <MapScene scene={scene} ground={introNight.drive} source={require('../../../assets/intro/drive.webp')} focus={small ? [0.5, 0.72] : [0.33, 0.72]} top={small ? 90 : 146} bottom={30}
    map={(frame) => <>
      <RouteReveal frame={frame} source={require('../../../assets/intro/drive-route.webp')} from={0.66} to={0.35} live={live} delay={650} />
      {small ? null : <Pin frame={frame} at={finish} size={40} live={live} delay={2100}>
        <Image source={require('../../../assets/pins/route-finish.png')} fadeDuration={0} style={styles.flag} />
      </Pin>}
      <Animated.View style={[styles.pin, { left: 0.5107 * frame.width - 37, top: 0.6513 * frame.height - 37, width: 74, height: 74, transform: [
        { translateY: car.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }) }, { perspective: 380 }, { rotateX: '44deg' }] }]}>
        <Image source={require('../../../assets/vehicle/car-00.png')} fadeDuration={0} style={styles.car} />
      </Animated.View>
    </>}>
    <SlideIn live={live} delay={450} from={-top - 190} style={{ top: top + 6 }}>
      <ManeuverCard progress={driving} walking={false} compact={small} />
    </SlideIn>
    <SlideIn live={live} delay={900} from={260} style={{ bottom: 26, left: undefined }}>
      <SpeedCluster kmh={46} limit={50} signal={small ? undefined : { key: 'tanitim', distance: 180, more: 0 }} driving />
    </SlideIn>
  </MapScene>;
}
const finish: Point = [0.8115, 0.3981];

/* ── 4 · Plan: Kapadokya (18,6 km, 35 dk; OSRM) ── */
const stops: readonly { at: Point; time: string; name: string; image: ImageSourcePropType }[] = [
  { at: [0.1433, 0.3775], time: '09:00', name: 'Uçhisar Kalesi', image: require('../../../assets/pins/stop-1.png') },
  { at: [0.3039, 0.5032], time: '10:30', name: 'Göreme Açık Hava Müzesi', image: require('../../../assets/pins/stop-2.png') },
  { at: [0.5767, 0.4655], time: '13:30', name: 'Paşabağ', image: require('../../../assets/pins/stop-3.png') },
  { at: [0.8566, 0.3834], time: '16:00', name: 'Avanos', image: require('../../../assets/pins/stop-4.png') },
];
export function PlanScene(scene: SceneProps) {
  const { live, top, height } = scene;
  const small = isShort(height);
  const ask = useEntrance(live, 250);
  return <MapScene scene={scene} source={require('../../../assets/intro/plan.webp')} focus={[0.37, 0.53]} top={54} bottom={small ? 170 : 200}
    map={(frame) => <>
      <RouteReveal frame={frame} source={require('../../../assets/intro/plan-route.webp')} sideways from={0.12} to={0.9} live={live} delay={1000} />
      {stops.map((stop, index) => <Pin key={stop.name} frame={frame} at={stop.at} size={34} live={live} delay={1150 + index * 400}>
        <Image source={stop.image} fadeDuration={0} style={styles.stop} />
      </Pin>)}
    </>}>
    <Animated.View style={[styles.bubble, { top: top + 6, transform: [{ scale: ask }] }]}>
      <Ionicons name="sparkles" size={16} color="#FFFFFF" />
      <Text maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.bubbleText}>{t('Kapadokya’da bir gün planla')}</Text>
    </Animated.View>
    <SlideIn live={live} delay={750} from={320} style={{ bottom: 26 }}>
      <View style={styles.plan}>
        <TravelMaterial radius={26} floating />
        {small ? null : <View style={styles.planHead}>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.placeName, styles.flex]}>{t('Kapadokya’da bir gün')}</Text>
          <Text maxFontSizeMultiplier={1.2} style={styles.planMeta}>{formatDistance(18_600)}</Text>
        </View>}
        {stops.map((stop, index) => <View key={stop.name} style={styles.planRow}>
          <View style={styles.number}><Text allowFontScaling={false} style={styles.numberText}>{index + 1}</Text></View>
          <Text maxFontSizeMultiplier={1.2} style={styles.time}>{stop.time}</Text>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.stopName}>{t(stop.name)}</Text>
        </View>)}
      </View>
    </SlideIn>
  </MapScene>;
}

/* ── 9 · Konum: Kadıköy ── */
const near: readonly { icon: CartoonIconName; at: Point; name?: string; meters?: number }[] = [
  { icon: 'monument', at: [0.8583, 0.504] }, { icon: 'museum', at: [0.3722, 0.5843], name: 'Barış Manço Müzesi', meters: 570 },
  { icon: 'church', at: [0.3423, 0.2378] },
];
export function NearbyScene(scene: SceneProps) {
  const { live, height } = scene;
  const small = isShort(height);
  return <MapScene scene={scene} source={require('../../../assets/intro/nearby.webp')} focus={small ? [0.3, 0.7] : [0.14, 0.66]} bottom={small ? 90 : 24}
    map={(frame) => <>
      <Me frame={frame} at={[0.4427, 0.3573]} live={live} />
      {near.map(({ icon, at, name, meters }, index) => small && at[1] < 0.3 ? null : <Pin key={index} frame={frame} at={at} size={44} live={live} delay={500 + index * 160}>
        <CartoonIcon name={icon} size={44} />
        {name && meters ? <View style={styles.tag}><Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.tagText}>
          {t(name)}<Text style={styles.tagMeters}>{'  ' + formatDistance(meters)}</Text></Text></View> : null}
      </Pin>)}
    </>} />;
}

/** Haritadaki "ben" işaretinin aynısı: beyaz halkalı mavi nokta, nabız atan halka. */
function Me({ frame, at, live }: { frame: Frame; at: Point; live: boolean }) {
  const reduce = useReduceMotion();
  const pop = useEntrance(live, 200);
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!live || reduce) { pulse.setValue(0.35); return; }
    pulse.setValue(0);
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }));
    loop.start();
    return () => loop.stop();
  }, [live, pulse, reduce]);
  return <Animated.View style={[styles.pin, styles.me, { left: at[0] * frame.width - 60, top: at[1] * frame.height - 60, transform: [{ scale: pop }] }]}>
    <Animated.View style={[styles.pulse, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }) }] }]} />
    <View style={styles.dot} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  scene: { overflow: 'hidden', backgroundColor: '#E8E6EF' },
  // Harita ve üstündeki iğneler Arapçada aynalanmaz: görüntünün kendisi aynalanmıyor.
  map: { position: 'absolute', left: 0, top: 0, direction: 'ltr' },
  clip: { overflow: 'hidden' },
  shade: { position: 'absolute', left: 0, right: 0 },
  credit: { position: 'absolute', left: 22, right: 22, bottom: 5, color: travel.faint, fontSize: 10, lineHeight: 14 },
  pin: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dock: { position: 'absolute', left: 16, right: 16 },
  flex: { flex: 1, minWidth: 0 },
  halo: { position: 'absolute', width: 64, height: 64, borderRadius: 32, backgroundColor: '#6B44C933', borderWidth: 2, borderColor: '#6B44C9' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 11, borderRadius: 26, borderCurve: 'continuous' },
  photo: { width: 64, height: 64, borderRadius: 17 },
  placeName: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  placeMeta: { color: travel.muted, fontSize: 14, lineHeight: 19, fontWeight: '500', marginTop: 1 },
  go: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
  flag: { width: 40, height: 40, resizeMode: 'contain' },
  car: { width: 74, height: 74 },
  stop: { width: 34, height: 34, resizeMode: 'contain' },
  bubble: { position: 'absolute', right: 16, maxWidth: '82%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 15, paddingVertical: 11,
    borderRadius: 22, borderBottomRightRadius: 7, borderCurve: 'continuous', backgroundColor: travel.pine, transformOrigin: 'right bottom' },
  bubbleText: { flexShrink: 1, color: '#FFFFFF', fontSize: 16, lineHeight: 21, fontWeight: '600' },
  plan: { paddingHorizontal: 15, paddingVertical: 12, borderRadius: 26, borderCurve: 'continuous' },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 6 },
  planMeta: { color: travel.muted, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30 },
  number: { width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A6BE0' },
  numberText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  time: { color: travel.muted, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  stopName: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  me: { width: 120, height: 120 },
  pulse: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: '#2F6BFF66' },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 3.5, borderColor: '#FFFFFF', backgroundColor: '#2F6BFF',
    shadowColor: '#0B1A4A', shadowOpacity: 0.35, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  tag: { position: 'absolute', top: 45, width: 230, alignItems: 'center' },
  tagText: { overflow: 'hidden', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14, backgroundColor: '#FFFFFF', color: travel.ink, fontSize: 13, fontWeight: '700' },
  tagMeters: { color: travel.accent, fontWeight: '700' },
  creditNight: { color: '#C9BCEB' },
  creditSmall: { fontSize: 8.5, lineHeight: 11.5, textAlign: 'center' },
  ripple: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: travel.accent, backgroundColor: '#6B44C926' },
  finger: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFFE6', borderWidth: 2, borderColor: travel.accent },
  night: { overflow: 'hidden', backgroundColor: introNight.hero, direction: 'ltr' },
  thread: { position: 'absolute', height: 1.2, backgroundColor: '#FFE3B399' },
  beacon: { position: 'absolute', width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#FFB45C' },
  wonder: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  wonderName: { position: 'absolute', width: 112, textAlign: 'center', color: '#FFFFFF', fontSize: 11.5, lineHeight: 15, fontWeight: '700',
    textShadowColor: '#120A2A', textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
  soft: { overflow: 'hidden', backgroundColor: introBackground },
  talk: { position: 'absolute', left: 18, right: 18, justifyContent: 'center', maxWidth: 560, alignSelf: 'center' },
  stage: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center' },
  right: { alignSelf: 'flex-end', maxWidth: '84%' },
  answer: { alignSelf: 'flex-start', maxWidth: '88%' },
  face: { borderRadius: 60, backgroundColor: '#FFFFFF', padding: 7, boxShadow: '0px 10px 26px rgba(60, 25, 130, 0.18)' },
  say: { borderRadius: 24, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 12 },
  sayMine: { backgroundColor: travel.pine, borderBottomRightRadius: 7 },
  sayTheirs: { backgroundColor: '#FFFFFF', borderBottomLeftRadius: 7, boxShadow: '0px 8px 24px rgba(40, 20, 90, 0.10)' },
  sayMineText: { color: '#FFFFFF', fontSize: 17, lineHeight: 23, fontWeight: '600' },
  sayText: { color: travel.ink, fontSize: 16.5, lineHeight: 23 },
  sayPlace: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 11, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  sayPhoto: { width: 46, height: 46, borderRadius: 13 },
  stopName2: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  dots: { flexDirection: 'row', alignSelf: 'flex-start', gap: 6, paddingVertical: 17 },
  typing: { width: 9, height: 9, borderRadius: 5, backgroundColor: travel.accent },
  passport: { borderRadius: 32, borderCurve: 'continuous', backgroundColor: '#FFFCF6', padding: 18, boxShadow: '0px 16px 40px rgba(120, 66, 12, 0.16)' },
  passportHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  passportTitle: { color: '#3B2312', fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  passportMeta: { color: '#7B5A3C', fontSize: 15, lineHeight: 20, fontWeight: '600', marginTop: 1 },
  guide: { width: 92, height: 108, marginTop: -52, marginBottom: -6, resizeMode: 'contain' },
  guideSmall: { width: 54, height: 62, marginTop: -22, resizeMode: 'contain' },
  stamps: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', rowGap: 14 },
  stamp: { alignItems: 'center', gap: 4 },
  seal: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, backgroundColor: '#F8EFE0' },
  stampName: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  bar: { height: 8, borderRadius: 4, marginTop: 16, overflow: 'hidden', backgroundColor: '#F0E3CF' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: '#E0762B' },
  passportCount: { color: '#7B5A3C', fontSize: 13, lineHeight: 18, fontWeight: '700', marginTop: 6, textAlign: 'right', fontVariant: ['tabular-nums'] },
  pair: { width: 176, height: 150, resizeMode: 'contain' },
  card2: { padding: 6, width: 252, maxWidth: '100%' },
  shared: { width: '100%', height: 138, borderRadius: 19 },
  sharedSmall: { height: 84 },
  sharedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 9 },
  heart: { position: 'absolute', right: -10, bottom: -10, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
    boxShadow: '0px 4px 12px rgba(40, 20, 90, 0.18)' },
  heartText: { fontSize: 18 },
  voice: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 10 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  waveRow: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 2 },
  heard: { position: 'absolute', left: 0, top: 0, height: 28, overflow: 'hidden' },
  voiceTime: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bento: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flex: 1, borderRadius: 26, borderCurve: 'continuous', padding: 14, justifyContent: 'space-between' },
  tileRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 10, paddingVertical: 8, borderRadius: 22 },
  tileTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  tileTitleSmall: { fontSize: 14.5, lineHeight: 18 },
  tileText: { color: '#4A4160', fontSize: 13, lineHeight: 17, marginTop: 2 },
});
