import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { carBodies, type CarBody } from '../../data/carBodies';
import { t } from '../../i18n';
import { isRTL } from '../../i18n/direction';
import { carColors, type CarColor } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { routeColors, type RouteColorId } from '../../services/navPreferences';
import { CarArt } from '../garage/CarArt';
import { MapLookArt } from '../map/MapLookPicker';
import { mapLooks, type MapLookId } from '../map/mapLooks';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { PlusBadge } from '../PlusBadge';

const looks = Object.keys(mapLooks) as MapLookId[];
const bodies = Object.keys(carBodies) as CarBody[];
const colors = Object.keys(carColors) as CarColor[];
const routes = Object.keys(routeColors) as RouteColorId[];
type Pick = { look: MapLookId; body: CarBody; color: CarColor; route: RouteColorId };
const scene = (look: MapLookId, body: CarBody, color: CarColor, route: RouteColorId): Pick => ({ look, body, color, route });
/** Kendiliğinden gezen örnekler: harita, araç, renk, rota. */
const tour: readonly Pick[] = [
  scene('gunbatimi', 'spor', 'kirmizi', 'mavi'), scene('yayla', 'pikap', 'beyaz', 'mavi'), scene('gece', 'sedan', 'gumus', 'turkuaz'),
  scene('atlas', 'karavan', 'yesil', 'pembe'), scene('buzul', 'motosiklet', 'siyah', 'turkuaz'), scene('orvian', 'suv', 'turuncu', 'mavi'),
];
/** Plus sayfasının zemini: iki temada da aynı gece laciverti. Sahnenin altı bu renge erir. */
export const plusNight = '#070E1F';
const HEIGHT = 420;
/** Rotanın üstünde akan okların aralığı. */
const STEP = 26;

/** Plus sayfasının girişi: yaşayan harita. Haritayı, aracı ve rengini burada denersin; hiçbir şey kaydedilmez. */
export function PlusScene({ detail }: { detail: string }) {
  const reduce = useReduceMotion();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<Pick>();
  const now = picked ?? tour[step];
  const { look, body, color, route } = now;
  // Alttaki harita bir önceki görünüm: yenisi onun üstünde belirir.
  const [under, setUnder] = useState(look);
  const fade = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const road = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (picked || reduce) return undefined;
    const timer = setInterval(() => setStep((value) => (value + 1) % tour.length), 3_200);
    return () => clearInterval(timer);
  }, [picked, reduce]);
  useEffect(() => {
    if (look === under) return undefined;
    if (reduce) { setUnder(look); return undefined; }
    fade.setValue(0);
    const run = Animated.timing(fade, { toValue: 1, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) setUnder(look); });
    return () => run.stop();
  }, [fade, look, reduce, under]);
  useEffect(() => {
    if (reduce) return;
    pop.setValue(0.82);
    Animated.spring(pop, { toValue: 1, damping: 11, stiffness: 170, mass: 0.8, useNativeDriver: true }).start();
  }, [body, color, pop, reduce]);
  useEffect(() => {
    if (reduce) return undefined;
    const loop = Animated.loop(Animated.timing(road, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [reduce, road]);

  // Gezinen örneğin görünümü şeritte ortada kalsın.
  const rail = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (!isRTL) rail.current?.scrollTo({ x: Math.max(0, 16 + looks.indexOf(look) * 76 + 36 - width / 2), animated: !reduce });
  }, [look, reduce, width]);

  const pick = (patch: Partial<Pick>) => { haptics.selection(); setPicked({ ...now, ...patch }); };
  const scale = Math.max(5.2, width / 78);
  const line = pin(look === 'gece' ? routeColors[route].night : routeColors[route].day);

  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Aracı değiştir')} motion="none" onPress={() => pick({ body: bodies[(bodies.indexOf(body) + 1) % bodies.length] })} style={styles.scene}>
      <View pointerEvents="none" style={styles.plane}>
        <View style={[styles.map, { transform: [{ scale }, { translateY: 11 }] }]}><MapLookArt id={under} /></View>
        {look === under ? null : <Animated.View style={[styles.map, { opacity: fade, transform: [{ scale }, { translateY: 11 }] }]}><MapLookArt id={look} /></Animated.View>}
        <View style={[styles.route, { backgroundColor: line }]}>
          <Animated.View style={[styles.flow, { transform: [{ translateX: road.interpolate({ inputRange: [0, 1], outputRange: [-STEP, 0] }) }] }]}>
            {Array.from({ length: 20 }, (_, index) => <View key={index} style={styles.dash} />)}
          </Animated.View>
        </View>
        <Animated.View style={{ transform: [{ rotate: '38deg' }, { scale: pop }] }}><CarArt body={body} color={carColors[color].paint} size={138} /></Animated.View>
      </View>
      <LinearGradient pointerEvents="none" colors={[pin('#070E1FB8'), pin('#070E1F00')]} style={styles.sky} />
      <LinearGradient pointerEvents="none" colors={[pin('#070E1F00'), pin('#070E1FD9'), pin(plusNight)]} locations={[0, 0.62, 1]} style={styles.ground} />
      <View pointerEvents="none" style={styles.titles}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>Orvian Plus</Text>
          <PlusBadge size={32} />
        </View>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </Pressable>
    <ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={t('Harita görünümü')} contentContainerStyle={styles.looks}>
      {looks.map((id) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(mapLooks[id].label)} accessibilityState={{ checked: id === look }}
        onPress={() => pick({ look: id })} style={styles.lookItem}>
        <View style={[styles.look, id === look && styles.on]}>
          <View style={styles.lookClip}><View style={styles.lookArt}><MapLookArt id={id} /></View></View>
        </View>
        <Text style={[styles.lookName, id === look && styles.lookOn]} numberOfLines={1}>{t(mapLooks[id].label)}</Text>
      </Pressable>)}
    </ScrollView>
    <View style={styles.dots}>
      {colors.map((id) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(carColors[id].label)} accessibilityState={{ checked: id === color }}
        onPress={() => pick({ color: id })} hitSlop={{ top: 6, bottom: 6 }} style={[styles.dot, id === color && styles.on]}>
        <View style={[styles.dotFill, { backgroundColor: pin(carColors[id].paint) }]} />
      </Pressable>)}
      <View style={styles.rule} />
      {routes.slice(2).map((id) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t('Rota rengi') + ': ' + t(routeColors[id].label)} accessibilityState={{ checked: id === route }}
        onPress={() => pick({ route: id })} hitSlop={{ top: 6, bottom: 6 }} style={[styles.dot, id === route && styles.on]}>
        <View style={[styles.line, { backgroundColor: pin(routeColors[id].night) }]} />
      </Pressable>)}
    </View>
  </View>;
}

const styles = PinnedStyles.create({
  scene: { height: HEIGHT, overflow: 'hidden', backgroundColor: plusNight },
  // Harita çizimi büyütülür: yakın bakışta yol, araç kadar geniş görünür. Ortası ana yolun ortasına denk gelir.
  plane: { ...StyleSheet.absoluteFill, top: -40, bottom: 90, alignItems: 'center', justifyContent: 'center', transform: [{ perspective: 760 }, { rotateX: '32deg' }, { scale: 1.36 }] },
  map: { position: 'absolute' },
  route: { position: 'absolute', width: 460, height: 13, borderRadius: 7, overflow: 'hidden', transform: [{ rotate: '-52deg' }, { translateX: 230 }] },
  flow: { flexDirection: 'row', alignItems: 'center', height: 13, width: 20 * STEP },
  dash: { width: 9, height: 4, borderRadius: 2, marginEnd: STEP - 9, backgroundColor: '#FFFFFFB0' },
  sky: { position: 'absolute', left: 0, right: 0, top: 0, height: 110 },
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 210 },
  titles: { position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center', paddingHorizontal: 26, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: '#FFFFFF', fontSize: 38, lineHeight: 45, fontWeight: '800', letterSpacing: -1.2 },
  detail: { color: '#C6D4EE', fontSize: 17, lineHeight: 23, textAlign: 'center', maxWidth: 330 },
  looks: { gap: 4, paddingHorizontal: 16, paddingTop: 10, flexGrow: 1, justifyContent: 'center' },
  lookItem: { width: 72, alignItems: 'center', gap: 4 },
  look: { padding: 3, borderRadius: 21, borderCurve: 'continuous', borderWidth: 2, borderColor: 'transparent' },
  on: { borderColor: '#5AA7FF' },
  lookClip: { width: 52, height: 52, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  lookArt: { transform: [{ scale: 0.62 }] },
  lookName: { color: '#8D9DBD', fontSize: 12.5, lineHeight: 16, fontWeight: '600' },
  lookOn: { color: '#FFFFFF' },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 12 },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dotFill: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: '#FFFFFF38' },
  line: { width: 7, height: 21, borderRadius: 4, transform: [{ rotate: '28deg' }] },
  rule: { width: 1, height: 20, marginHorizontal: 2, backgroundColor: '#FFFFFF2E' },
});
