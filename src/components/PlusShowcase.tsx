import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { pin } from '../appearance/darkColors';
import { carBodies, type CarBody } from '../data/carBodies';
import { t } from '../i18n';
import { carColors, type CarColor } from '../services/garage';
import { haptics } from '../services/haptics';
import { routeColors, type RouteColorId } from '../services/navPreferences';
import { CarArt } from './garage/CarArt';
import { MapLookArt } from './map/MapLookPicker';
import { mapLooks, type MapLookId } from './map/mapLooks';
import { useReduceMotion } from './motion';
import { Pressable } from './Pressable';
import { travel } from './TravelUI';

const looks = Object.keys(mapLooks) as MapLookId[];
const bodies = Object.keys(carBodies) as CarBody[];
const colors = Object.keys(carColors) as CarColor[];
const routes = Object.keys(routeColors) as RouteColorId[];
/** Kendiliğinden gezen örnekler: harita, araç, renk, rota. */
const tour: ReadonlyArray<readonly [MapLookId, CarBody, CarColor, RouteColorId]> = [
  ['orvian', 'suv', 'turuncu', 'mavi'], ['gunbatimi', 'spor', 'kirmizi', 'mor'], ['yayla', 'pikap', 'beyaz', 'mavi'],
  ['gece', 'sedan', 'gumus', 'turkuaz'], ['atlas', 'karavan', 'yesil', 'pembe'], ['buzul', 'motosiklet', 'siyah', 'turkuaz'],
];
const SCALE = 4.4;

/** Plus sayfasının canlı örneği: haritayı, aracı ve rengini burada denersin; hiçbir şey kaydedilmez. */
export function PlusShowcase() {
  const reduce = useReduceMotion();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<{ look: MapLookId; body: CarBody; color: CarColor; route: RouteColorId }>();
  useEffect(() => {
    if (picked || reduce) return undefined;
    const timer = setInterval(() => setStep((value) => (value + 1) % tour.length), 2_600);
    return () => clearInterval(timer);
  }, [picked, reduce]);
  const [look, body, color, route] = picked ? [picked.look, picked.body, picked.color, picked.route] : tour[step];
  const pick = (patch: Partial<NonNullable<typeof picked>>) => { haptics.selection(); setPicked({ look, body, color, route, ...patch }); };

  return <View style={styles.stack}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Aracı değiştir')} onPress={() => pick({ body: bodies[(bodies.indexOf(body) + 1) % bodies.length] })} style={styles.scene}>
      <View pointerEvents="none" style={styles.plane}>
        <View style={styles.map}><MapLookArt id={look} /></View>
        <View style={[styles.route, { backgroundColor: pin(look === 'gece' ? routeColors[route].night : routeColors[route].day) }]} />
        <CarArt body={body} color={carColors[color].paint} size={124} style={styles.car} />
      </View>
      <View pointerEvents="none" style={styles.caption}>
        <Text style={styles.captionText} numberOfLines={1}>{t(mapLooks[look].label) + ' · ' + t(carBodies[body].label)}</Text>
      </View>
    </Pressable>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={t('Harita görünümü')} contentContainerStyle={styles.looks}>
      {looks.map((id) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(mapLooks[id].label)} accessibilityState={{ checked: id === look }}
        onPress={() => pick({ look: id })} style={[styles.look, id === look && styles.on]}>
        <View style={styles.lookClip}><View style={styles.lookArt}><MapLookArt id={id} /></View></View>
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
        <View style={[styles.line, { backgroundColor: pin(routeColors[id].day) }]} />
      </Pressable>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  scene: { height: 216, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: pin('#DFE6EE') },
  // Harita çizimi büyütülür: yakın bakışta yol, araç kadar geniş görünür. Ortası ana yolun ortasına denk gelir.
  plane: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', transform: [{ perspective: 760 }, { rotateX: '30deg' }, { scale: 1.18 }] },
  map: { position: 'absolute', transform: [{ scale: SCALE }, { translateY: 11 }] },
  route: { position: 'absolute', width: 320, height: 11, borderRadius: 6, transform: [{ rotate: '-52deg' }, { translateX: 160 }] },
  car: { transform: [{ rotate: '38deg' }] },
  caption: { position: 'absolute', start: 12, bottom: 12, maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: pin('#0B1220C9') },
  captionText: { color: pin('#FFFFFF'), fontSize: 13.5, fontWeight: '700' },
  looks: { gap: 7, paddingVertical: 1 },
  look: { padding: 2, borderRadius: 18, borderCurve: 'continuous', borderWidth: 2, borderColor: 'transparent' },
  on: { borderColor: travel.pine },
  lookClip: { width: 48, height: 48, borderRadius: 13, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  lookArt: { transform: [{ scale: 0.6 }] },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dotFill: { width: 23, height: 23, borderRadius: 12, borderWidth: 1, borderColor: '#00000022' },
  line: { width: 7, height: 22, borderRadius: 4, transform: [{ rotate: '28deg' }] },
  rule: { width: 1, height: 20, backgroundColor: travel.line },
});
