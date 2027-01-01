import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Image, PanResponder, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ImageRequireSource, ScrollViewInstance } from 'react-native';
import { pin } from '../../../appearance/darkColors';
import { currentLocale, t } from '../../../i18n';
import { flow, isRTL } from '../../../i18n/direction';
import type { IconName } from '../../../icons';
import { useFuelPrices } from '../../../services/fuelPrices';
import { carColors } from '../../../services/garage';
import { haptics } from '../../../services/haptics';
import type { SceneId } from '../../../services/plusSpots';
import { displayFont } from '../../../theme';
import { CarArt } from '../../garage/CarArt';
import { Glass } from '../../Glass';
import { JellyGlyph, JellyIcon } from '../../JellyIcon';
import type { JellyName } from '../../../data/jelly';
import { mapLooks, type MapLookId } from '../../map/mapLooks';
import { useReduceMotion } from '../../motion';
import { Pressable } from '../../Pressable';
import { lookArt } from '../plusArt';
import { scenes, soft } from './look';

/*
 * PLUS SAHNESİ: parmakla kaydırılan dört konu. Resim, ışık ve alttaki cam mercek kaydırma konumuna bağlıdır (yerel animasyon);
 * her konunun altında dokununca değişen tek bir küçük parça vardır. Örnekler örnek olduğunu söyler, akaryakıt fiyatı gerçektir.
 */
const order: readonly { id: SceneId; icon: JellyName; label: string; title: string; glow: readonly [string, string] }[] = [
  { id: 'plan', icon: 'Sparkles', label: 'Plan', title: 'Gününü Orvian dizsin', glow: [pin('#FF8A6B'), pin('#35BFC4')] },
  { id: 'garage', icon: 'Car', label: 'Garaj', title: 'Aracını tanıyan garaj', glow: [pin('#3E86FF'), pin('#7CD0FF')] },
  { id: 'map', icon: 'Map', label: 'Harita', title: 'Haritan senin tarzında', glow: [pin('#2FCB8E'), pin('#6FC7FF')] },
  { id: 'road', icon: 'Download', label: 'Çevrimdışı', title: 'Sinyal bitince de yanında', glow: [pin('#2FA8DC'), pin('#3E86FF')] },
];
const last = order.length - 1;
const TAB_GAP = 5;
/** Sayfanın aşağıdan kayarak açılması bu sürede biter (ms). */
const OPENING = 800;
/** Bundan geniş ekranda resim ortada durur, iki yanı sayfa rengidir. */
export const WIDE = 600;

export function Stage({ width, start, member, onScene }: { width: number; start?: SceneId; member?: boolean; onScene: (scene: SceneId, look: MapLookId) => void }) {
  const reduce = useReduceMotion();
  const { fontScale } = useWindowDimensions();
  const [first] = useState(() => Math.max(0, order.findIndex(({ id }) => id === start)));
  const xOf = (index: number) => (isRTL ? last - index : index) * width;
  const scroll = useRef(new Animated.Value(xOf(first))).current;
  const pager = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(first);
  const [height, setHeight] = useState(0);
  const [look, setLook] = useState<MapLookId>('orvian');
  const [below, setBelow] = useState<MapLookId>();
  /** Dokunulana kadar konular kendiliğinden son sahneye ilerler; başa sarıp bütün resimleri bir anda geçirmez. */
  const [auto, setAuto] = useState(reduce ? 0 : last - first);
  /** Açılışta yalnız görünen sahne yüklenir; dört tam ekran resim birden yüklenince sayfa yarı yolda takılıyordu. */
  const [ready, setReady] = useState(false);
  const shown = (index: number) => ready || index === first;
  const hold = () => { setAuto(0); setReady(true); };
  // 0 … 3: hangi sahnedeyiz (sağdan sola düzende kaydırma ters sayar).
  const at = useMemo(() => scroll.interpolate({ inputRange: [0, last * width], outputRange: isRTL ? [last, 0] : [0, last] }), [scroll, width]);
  const go = (index: number, animated = true) => pager.current?.scrollTo({ x: xOf(index), animated: animated && !reduce });

  useEffect(() => { onScene(order[page].id, look); }, [look, onScene, page]);
  useEffect(() => { const timer = setTimeout(() => setReady(true), OPENING); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    if (!auto) return undefined;
    const timer = setTimeout(() => { setAuto(auto - 1); go(Math.min(last, page + 1)); }, 4600);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, page]);
  // Ekran dönünce aynı sahnede kal.
  useEffect(() => { scroll.setValue(xOf(page)); go(page, false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scroll } } }], { useNativeDriver: true, listener: (event: { nativeEvent: { contentOffset: { x: number } } }) => {
    const raw = Math.round(event.nativeEvent.contentOffset.x / width);
    setPage(Math.min(last, Math.max(0, isRTL ? last - raw : raw)));
  } }), [scroll, width]);

  // Resim yazının üst yarısına kadar iner ve orada zemine karışır. Telefonda kenardan kenara, geniş ekranda ortada durur.
  const box = Math.max(260, height - 96);
  const art = width < WIDE ? width : Math.min(width, Math.round(box * 1.12));
  const layer = (index: number, children: ReactNode) => <Animated.View key={order[index].id} style={[styles.layer, { width: art, height: box, start: (width - art) / 2,
    opacity: index ? at.interpolate({ inputRange: [index - 1, index], outputRange: [0, 1], extrapolate: 'clamp' }) : 1 }]}>
    <Animated.View style={[styles.fill, reduce ? null : { transform: [
      { translateX: at.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [44 * flow, 0, -44 * flow] }) },
      { scale: at.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [1.16, 1.03, 1.16] }) }] }]}>{shown(index) ? children : null}</Animated.View>
  </Animated.View>;
  // Çizimin konusu üst üçte ikidedir: kutu kısaysa üstten az, alttan çok kesilir.
  const drawing = (source: ImageRequireSource, lift = 0) => <Image source={source} accessible={false} fadeDuration={0} resizeMode="cover"
    style={{ width: art, height: art * 1.5, marginTop: -Math.max(0, Math.min(art * lift, art * 1.02 - box + 60)) }} />;

  const room = Math.min(width - 32, 460);
  const seg = (room - TAB_GAP * 2) / order.length;
  const drag = useMemo(() => {
    let left = 0;
    const follow = (x: number) => {
      const spot = Math.min(last, Math.max(0, (x - left) / seg - 0.5));
      pager.current?.scrollTo({ x: spot * width, animated: false });
      return Math.round(spot) * width;
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.abs(dx) > 5 && Math.abs(dx) > Math.abs(dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { left = (width - room) / 2 + TAB_GAP; setAuto(0); setReady(true); haptics.selection(); },
      onPanResponderMove: ({ nativeEvent }) => { follow(nativeEvent.pageX); },
      onPanResponderRelease: ({ nativeEvent }) => { const x = follow(nativeEvent.pageX); pager.current?.scrollTo({ x, animated: !reduce }); haptics.selection(); },
      onPanResponderTerminate: ({ nativeEvent }) => { pager.current?.scrollTo({ x: follow(nativeEvent.pageX), animated: false }); },
    });
  }, [reduce, room, seg, width]);

  return <View style={styles.stage}>
    <View style={styles.body} onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
      {height ? <>
        <View pointerEvents="none" style={[styles.arts, { height: box }]}>
          {layer(0, drawing(member ? scenes.cover : scenes.plan, 0.05))}
          {layer(1, drawing(scenes.garage, 0.09))}
          {layer(2, <View style={styles.map}>
            {below ? <Image source={lookArt[below].map} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.photo} /> : null}
            <FadeMap key={look} source={lookArt[look].map} still={reduce} />
            <CarArt body="hatchback" color={carColors.kirmizi.paint} size={104} style={styles.car} />
          </View>)}
          {layer(3, drawing(scenes.night))}
          <LinearGradient colors={[pin('#0A162A66'), pin('#0A162A00')]} style={[styles.topShade, { width: art, start: (width - art) / 2 }]} />
          {art < width ? <LinearGradient colors={[soft.page, soft.clear, soft.clear, soft.page]} locations={[0, 0.14, 0.86, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={[styles.layer, { width: art + 2, height: box, start: (width - art) / 2 - 1 }]} /> : null}
          <LinearGradient colors={[soft.clear, soft.haze, soft.page, soft.page]} locations={[0, 0.5, 0.9, 1]} style={styles.fade} />
        </View>
        {order.map(({ id, glow }, index) => <Animated.View key={id} pointerEvents="none" style={[styles.glow, { top: box - 1,
          opacity: at.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' }) }]}>
          {shown(index) ? <>
            <LinearGradient colors={[glow[0], soft.clear]} start={{ x: 0, y: 0.35 }} end={{ x: 0.75, y: 0.9 }} style={[styles.fill, styles.glowSoft]} />
            <LinearGradient colors={[glow[1], soft.clear]} start={{ x: 1, y: 0.75 }} end={{ x: 0.2, y: 0.25 }} style={[styles.fill, styles.glowSoft]} />
            <LinearGradient colors={[soft.page, soft.clear]} style={styles.glowTop} />
          </> : null}
        </Animated.View>)}
        <Animated.ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false} overScrollMode="never" contentOffset={{ x: xOf(first), y: 0 }}
          scrollEventThrottle={16} onScroll={onScroll} onScrollBeginDrag={hold} style={StyleSheet.absoluteFill}>
          {order.map(({ id, title }, index) => <View key={id} accessibilityElementsHidden={index !== page} importantForAccessibility={index === page ? 'auto' : 'no-hide-descendants'}
            style={[styles.page, { width }]}>
            {shown(index) ? <>
              <Text accessibilityRole="header" numberOfLines={fontScale > 1.3 ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.title}>{t(member && !index ? 'Her şey açık, iyi yolculuklar' : title)}</Text>
              <View style={styles.play} onTouchStart={hold}>
                {id === 'plan' ? <PlanPlay /> : id === 'garage' ? <FuelPlay /> : id === 'map' ? <LookPlay value={look} onChange={(next) => { setBelow(look); setLook(next); }} /> : <SignalPlay />}
              </View>
            </> : null}
          </View>)}
        </Animated.ScrollView>
      </> : null}
    </View>

    <Glass radius={32} style={[styles.tabs, { width: room }]}>
      <View {...drag.panHandlers} accessibilityRole="tablist" style={styles.tabRow}>
        <Animated.View pointerEvents="none" style={[styles.lens, { width: seg, transform: [{ translateX: at.interpolate({ inputRange: [0, last], outputRange: [0, last * seg * flow] }) }] }]} />
        {order.map(({ id, icon, label }, index) => <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: index === page }} accessibilityLabel={t(label)} motion="none"
          onPress={() => { hold(); haptics.selection(); go(index); }} style={styles.tab}>
          <JellyIcon name={icon} size={23} play={index === page} />
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={[styles.tabText, index === page && styles.tabOn]}>{t(label)}</Text>
        </Pressable>)}
      </View>
    </Glass>
  </View>;
}

function FadeMap({ source, still }: { source: ImageRequireSource; still: boolean }) {
  const shown = useRef(new Animated.Value(still ? 1 : 0)).current;
  return <Animated.Image source={source} accessible={false} fadeDuration={0} resizeMode="cover" style={[styles.photo, { opacity: shown }]}
    onLoad={() => { if (!still) Animated.timing(shown, { toValue: 1, duration: 380, useNativeDriver: true }).start(); }} />;
}

function Chips<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string, IconName])[]; value: T; onChange: (next: T) => void }) {
  return <View accessibilityRole="radiogroup" style={styles.chips}>{items.map(([id, label, icon]) => {
    const on = id === value;
    return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t(label)} hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => { haptics.selection(); onChange(id); }}>
      <Glass radius={19} tint={on ? soft.lens : undefined} style={[styles.chip, on && styles.chipOn]}>
        <JellyGlyph name={icon} size={16} color={soft.ink} play={on} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.chipText, on && styles.chipTextOn]}>{t(label)}</Text>
      </Glass>
    </Pressable>;
  })}</View>;
}

/** İçeriği değişince yumuşakça yerine oturan cam kart. */
function Card({ of, caption, children }: { of: string; caption?: string; children: ReactNode }) {
  const reduce = useReduceMotion();
  const shift = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce) return;
    shift.setValue(0);
    Animated.spring(shift, { toValue: 1, stiffness: 260, damping: 22, mass: 1, useNativeDriver: true }).start();
  }, [of, reduce, shift]);
  return <Glass radius={26} style={styles.card}>
    {caption ? <Text style={styles.caption} numberOfLines={1} maxFontSizeMultiplier={1.3}>{caption}</Text> : null}
    <Animated.View style={[styles.cardRow, { transform: [{ translateY: shift.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) }] }]}>{children}</Animated.View>
  </Glass>;
}

type Taste = 'tarih' | 'deniz' | 'doga';
const days: Record<Taste, readonly [string, string][]> = {
  tarih: [['09:30', 'Ksanthos'], ['12:15', 'Patara'], ['17:40', 'Antiphellos']],
  deniz: [['09:00', 'Kaputaş'], ['12:30', 'Kalkan'], ['17:10', 'Kaş']],
  doga: [['09:00', 'Saklıkent'], ['13:20', 'Gizlikent'], ['17:30', 'Kekova']],
};
/** Zevkini seç, günün değişsin: Kaş çevresinden örnek gün. */
function PlanPlay() {
  const [taste, setTaste] = useState<Taste>('deniz');
  return <>
    <Chips items={[['deniz', 'Deniz', 'sunny'], ['tarih', 'Tarih', 'library'], ['doga', 'Doğa', 'leaf']]} value={taste} onChange={setTaste} />
    <Card of={taste} caption={t('Kaş’ta örnek bir gün')}>
      <View style={styles.wire} />
      {days[taste].map(([hour, name]) => <View key={hour} style={styles.stop}>
        <View style={styles.knot} />
        <Text style={styles.hour} maxFontSizeMultiplier={1.3}>{hour}</Text>
        <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{name}</Text>
      </View>)}
    </Card>
  </>;
}

type Pump = 'benzin' | 'lpg' | 'dizel';
/** Örnek aracın 100 km'si (litre). LPG'de ilk 2 km benzinle gider (services/tripInsights). */
const burn: Record<Pump, number> = { benzin: 7.2, lpg: 9, dizel: 5.6 };
const pumpChips: readonly (readonly [Pump, string, IconName])[] = [['benzin', 'Benzin', 'water'], ['lpg', 'LPG', 'flame'], ['dizel', 'Dizel', 'water']];
function FuelPlay() {
  const [chosen, setPump] = useState<Pump>('lpg');
  const prices = useFuelPrices()?.prices;
  // O gün fiyatı gelmeyen yakıt seçeneklerde durmaz; hiç fiyat yoksa örnek litreyle gösterilir.
  const pumps = pumpChips.filter(([id]) => !prices || prices[id]);
  const pump = pumps.some(([id]) => id === chosen) ? chosen : pumps[0][0];
  const number = (value: number, digits = 0) => value.toLocaleString(currentLocale(), { maximumFractionDigits: digits });
  const price = prices?.[pump];
  return <>
    <Chips items={pumps} value={pump} onChange={setPump} />
    <Card of={pump}>
      <Text style={styles.big} maxFontSizeMultiplier={1.3}>{price ? number(burn[pump] * price) + ' ₺' : number(burn[pump], 1) + ' L'}</Text>
      <View style={styles.flex}>
        <Text style={styles.name} maxFontSizeMultiplier={1.3}>{t('Örnek araç, 100 km')}</Text>
        <Text style={styles.small} numberOfLines={2} maxFontSizeMultiplier={1.3}>{price ? t('Bugün litresi {price} ₺', { price: number(price, 2) }) : t('Günün pompa fiyatıyla hesaplanır')}</Text>
      </View>
    </Card>
  </>;
}

const looks = Object.keys(lookArt) as MapLookId[];
function LookPlay({ value, onChange }: { value: MapLookId; onChange: (next: MapLookId) => void }) {
  return <Glass radius={30} style={styles.looks}>
    <Text style={styles.name} maxFontSizeMultiplier={1.3}>{t(mapLooks[value].label)}</Text>
    <View accessibilityRole="radiogroup" style={styles.swatches}>{looks.map((id) => <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: id === value }} accessibilityLabel={t(mapLooks[id].label)}
      hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} onPress={() => { if (id === value) return; haptics.selection(); onChange(id); }} style={[styles.swatch, id === value && styles.swatchOn]}>
      <Image source={lookArt[id].small} accessible={false} fadeDuration={0} style={styles.swatchArt} />
    </Pressable>)}</View>
  </Glass>;
}

function SignalPlay() {
  const [signal, setSignal] = useState<'yok' | 'var'>('yok');
  const off = signal === 'yok';
  return <>
    <Chips items={[['var', 'Sinyal var', 'wifi'], ['yok', 'Sinyal yok', 'moon']]} value={signal} onChange={setSignal} />
    <Card of={signal}>
      <JellyGlyph name={off ? 'checkmark-circle' : 'cloud-download'} size={27} color={soft.ink} play={off} />
      <View style={styles.flex}>
        <Text style={styles.name} maxFontSizeMultiplier={1.3}>{t(off ? 'Yerler ve fotoğraflar açık' : 'Bölgeyi tek dokunuşla indir')}</Text>
        <Text style={styles.small} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('Plus’ta istediğin kadar bölge')}</Text>
      </View>
    </Card>
  </>;
}

const styles = StyleSheet.create({
  stage: { flex: 1, alignItems: 'center' },
  body: { alignSelf: 'stretch', flex: 1, minHeight: 380 },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  photo: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: 'auto', height: 'auto' },
  arts: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  layer: { position: 'absolute', top: 0, overflow: 'hidden' },
  map: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  car: { transform: [{ rotate: '28deg' }], marginBottom: 24 },
  topShade: { position: 'absolute', top: 0, height: 120 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 190 },
  /** Zemindeki renkli ışık: camların arkasında durur, sahneyle birlikte değişir. */
  glow: { position: 'absolute', left: 0, right: 0, height: 560 },
  glowSoft: { opacity: 0.34 },
  glowTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 150 },
  page: { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 14, gap: 12 },
  title: { width: '100%', maxWidth: 460, color: soft.ink, fontFamily: displayFont, fontSize: 30, lineHeight: 37, letterSpacing: -0.4, textAlign: 'center' },
  play: { width: '100%', maxWidth: 460, minHeight: 146, justifyContent: 'flex-end', gap: 10 },
  chips: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  chip: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13 },
  chipOn: { boxShadow: '0px 4px 14px #0E1B3324' },
  chipText: { color: soft.muted, fontSize: 14.5, fontWeight: '600' },
  chipTextOn: { color: soft.ink, fontWeight: '800' },
  card: { minHeight: 68, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 11 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  flex: { flex: 1, minWidth: 0 },
  caption: { color: soft.muted, fontSize: 12.5, lineHeight: 16, fontWeight: '600', textAlign: 'center', marginBottom: 6 },
  wire: { position: 'absolute', top: 4, start: '16%', end: '16%', height: 2, borderRadius: 1, backgroundColor: soft.line },
  stop: { flex: 1, minWidth: 0, alignItems: 'center' },
  knot: { width: 10, height: 10, borderRadius: 5, backgroundColor: soft.blue, marginBottom: 4 },
  hour: { color: soft.muted, fontSize: 13, lineHeight: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  name: { color: soft.ink, fontSize: 15.5, lineHeight: 20, fontWeight: '700' },
  small: { color: soft.muted, fontSize: 13.5, lineHeight: 18 },
  big: { color: soft.ink, fontSize: 31, lineHeight: 38, fontWeight: '800', letterSpacing: -0.9, fontVariant: ['tabular-nums'] },
  looks: { alignSelf: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 11 },
  swatches: { flexDirection: 'row', gap: 3 },
  swatch: { padding: 2, borderRadius: 23, borderWidth: 2.5, borderColor: 'transparent' },
  swatchOn: { borderColor: soft.blue },
  swatchArt: { width: 34, height: 34, borderRadius: 17 },
  tabs: { padding: TAB_GAP, boxShadow: '0px 10px 26px #0E1B3322' },
  tabRow: { flexDirection: 'row' },
  lens: { position: 'absolute', start: 0, top: 0, bottom: 0, borderRadius: 27, borderCurve: 'continuous', backgroundColor: soft.lens, boxShadow: '0px 4px 14px #0E1B332B' },
  tab: { flex: 1, minWidth: 0, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 3 },
  tabText: { color: soft.muted, fontSize: 12, lineHeight: 15, fontWeight: '600' },
  tabOn: { color: soft.ink, fontWeight: '800' },
});

