import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { carBodies, type CarBody } from '../../data/carBodies';
import { countLimits, plusLooks } from '../../data/plus';
import { t } from '../../i18n';
import { carColors, type CarColor } from '../../services/garage';
import { haptics } from '../../services/haptics';
import { CarArt } from '../garage/CarArt';
import { mapLooks, type MapLookId } from '../map/mapLooks';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { lookArt } from './plusArt';

// Etkileşimli harita ve araç örnekleri yalnız görünüm bölümü açıldığında yüklenir.
const looks = Object.keys(lookArt) as MapLookId[];
const bodies = Object.keys(carBodies) as CarBody[];
const paints = Object.keys(carColors) as CarColor[];

export function PlusChapters() {
  return <View style={styles.chapters}>
    <MapLooks />
    <Garage />
  </View>;
}

function Chapter({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return <View style={styles.chapter}>
    {children}
    <View style={styles.words}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  </View>;
}

/** Gerçek harita: dokunulan görünüm eskisinin üstüne belirir. Dokunulana kadar görünümler bir tur kendiliğinden değişir. */
function MapLooks() {
  const reduce = useReduceMotion();
  const [look, setLook] = useState<MapLookId>('atlas');
  const [under, setUnder] = useState<MapLookId>();
  const [auto, setAuto] = useState(looks.length - 1);
  const shown = useRef(new Animated.Value(1)).current;

  const choose = (next: MapLookId) => {
    if (next === look) return;
    shown.setValue(reduce ? 1 : 0);
    setUnder(look);
    setLook(next);
  };
  useEffect(() => {
    if (reduce || auto <= 0) return undefined;
    const timer = setTimeout(() => { setAuto((left) => left - 1); choose(looks[(looks.indexOf(look) + 1) % looks.length]); }, 2600);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, reduce]);

  const free = looks.filter((id) => !plusLooks.mapLook(id)).length;
  return <Chapter title={t('Haritana kendi rengini ver')} detail={t('Dokun ve dene: toplam {n} görünüm var, ücretsiz hesapta {m} tanesi açık.', { n: looks.length, m: free })}>
    <View style={[styles.frame, styles.map]}>
      {under ? <Image source={lookArt[under].map} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.fill} /> : null}
      {/* Yeni kare çözülünce belirir: önce görünürse boş zemin yanıp söner. */}
      <Animated.Image key={look} source={lookArt[look].map} accessible={false} fadeDuration={0} resizeMode="cover" style={[styles.fill, { opacity: shown }]}
        onLoad={() => { if (!reduce) Animated.timing(shown, { toValue: 1, duration: 420, useNativeDriver: true }).start(); }} />
      <View style={[styles.pill, styles.pillLow]}><Text style={styles.pillText}>{t(mapLooks[look].label)}</Text></View>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches} style={styles.bleed}>
      {looks.map((id) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === look }} accessibilityLabel={t(mapLooks[id].label)}
        onPress={() => { haptics.selection(); setAuto(0); choose(id); }} style={[styles.swatch, id === look && styles.swatchOn]}>
        <Image source={lookArt[id].small} accessible={false} fadeDuration={0} style={styles.swatchArt} />
      </Pressable>)}
    </ScrollView>
  </Chapter>;
}

/** Otopark: dokuz gövde yan yana durur, seçilen boya hepsine gelir. */
function Garage() {
  const [paint, setPaint] = useState<CarColor>();
  return <Chapter title={t('Garajında hepsi dursun')}
    detail={t('Toplam {n} araç tipi, {m} renk ve sınırsız yakıt defteri. Ücretsiz hesapta garajda {k} araç durur.', { n: bodies.length, m: paints.length, k: countLimits.garage })}>
    <View style={[styles.frame, styles.lot]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bays}>
        {bodies.map((body, index) => <View key={body} style={[styles.bay, index > 0 && styles.bayLine]}>
          <CarArt body={body} color={carColors[paint ?? paints[(index * 3 + 4) % paints.length]].paint} size={176} style={styles.car} />
          <Text style={styles.bayText} numberOfLines={1}>{t(carBodies[body].label)}</Text>
        </View>)}
      </ScrollView>
    </View>
    <View style={styles.paints}>
      {paints.map((id) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: id === paint }} accessibilityLabel={t(carColors[id].label)}
        hitSlop={4} onPress={() => { haptics.selection(); setPaint(id); }} style={[styles.paint, id === paint && styles.paintOn]}>
        <View style={[styles.paintDot, { backgroundColor: pin(carColors[id].paint) }]} />
      </Pressable>)}
    </View>
  </Chapter>;
}

const styles = StyleSheet.create({
  chapters: { gap: 20, paddingBottom: 15 },
  chapter: { gap: 14 },
  words: { gap: 5, paddingHorizontal: 4 },
  title: { color: travel.ink, fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.6 },
  detail: { color: travel.muted, fontSize: 16.5, lineHeight: 23 },
  frame: { borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: 'auto', height: 'auto' },
  map: { aspectRatio: 1.8, backgroundColor: pin('#DDE6EC') },
  pill: { position: 'absolute', start: 14, top: 14, minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderRadius: 17, backgroundColor: pin('#FFFFFFF2') },
  pillLow: { top: undefined, start: undefined, end: 14, bottom: 14 },
  pillText: { color: pin('#10203C'), fontSize: 15, lineHeight: 20, fontWeight: '700' },
  bleed: { marginHorizontal: -20 },
  swatches: { gap: 8, paddingHorizontal: 20 },
  swatch: { padding: 3, borderRadius: 20, borderCurve: 'continuous', borderWidth: 2.5, borderColor: 'transparent' },
  swatchOn: { borderColor: travel.accent },
  swatchArt: { width: 52, height: 52, borderRadius: 14 },
  lot: { backgroundColor: pin('#39424E') },
  bays: { paddingHorizontal: 14 },
  bay: { width: 92, height: 214, alignItems: 'center', justifyContent: 'flex-end' },
  bayLine: { borderStartWidth: 3, borderStartColor: pin('#FFFFFF66') },
  car: { position: 'absolute', top: 6, start: -44 },
  bayText: { color: pin('#DCE4EF'), fontSize: 13, lineHeight: 18, fontWeight: '600', paddingBottom: 10, maxWidth: 86 },
  paints: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
  paint: { width: 42, height: 42, borderRadius: 21, borderWidth: 2.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  paintOn: { borderColor: travel.accent },
  paintDot: { width: 31, height: 31, borderRadius: 15.5, borderWidth: 1, borderColor: pin('#00000024') },
});
