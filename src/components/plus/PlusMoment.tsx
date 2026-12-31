import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Easing, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { PinnedStatusBar } from '../../appearance/pinned';
import { useDiscovery } from '../../context/DiscoveryContext';
import { usePremium } from '../../context/PremiumContext';
import { useSocial } from '../../context/SocialContext';
import { currentLocale, t, tn } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import type { PlusMomentKind } from '../../services/plusGate';
import { ProgressDial } from '../Flourish';
import { JellyIcon } from '../JellyIcon';
import { mapLooks, useMapLook, type MapLookId } from '../map/mapLooks';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { TravelButton } from '../TravelUI';
import { lookArt, plusPhotos } from './plusArt';

/*
 * PLUS ANLARI (31 Aralık 2026, kullanıcı: "satın alınca çıkan özel ekran, sonra iptal edince özel ekran").
 *  - welcome: üyelik kartı dönerek gelir, kişi haritasının ilk görünümünü hemen seçer; arkadaki harita seçilene döner.
 *  - cancelled: yenileme kapandı. Ne zamana kadar açık olduğunu ve sonra neyin kaldığını söyler; vazgeçirmeye çalışmaz.
 * Renkler iki temada aynıdır (fotoğraf ve harita üstü).
 */
const looks = Object.keys(lookArt) as MapLookId[];
const DAY = 86_400_000;
const longDate = (time: number) => new Date(time).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' });

export function PlusMoment({ kind, onClosed }: { kind: PlusMomentKind; onClosed: () => void }) {
  const reduce = useReduceMotion();
  const shown = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);
  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(shown, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onClosed);
  }, [onClosed, shown]);

  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: reduce ? 120 : 340, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => back.remove();
  }, [close, reduce, shown]);

  return <Animated.View accessibilityViewIsModal style={[styles.layer, { opacity: shown }]}>
    <PinnedStatusBar style="light" />
    {kind === 'welcome' ? <Welcome onClose={close} /> : <Cancelled onClose={close} />}
  </Animated.View>;
}

/** İçerik alttan sırayla gelir. `order`: kaçıncı. */
function Step({ order, children }: { order: number; children: ReactNode }) {
  const reduce = useReduceMotion();
  const come = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const animation = Animated.timing(come, { toValue: 1, duration: 520, delay: order * 110, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [come, order, reduce]);
  return <Animated.View style={{ opacity: come, transform: [{ translateY: come.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }] }}>{children}</Animated.View>;
}

function Welcome({ onClose }: { onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const { membership } = usePremium();
  const { me } = useSocial();
  const { profileName } = useDiscovery();
  const [saved, setLook] = useMapLook();
  const [look, choose] = useState<MapLookId>(saved === 'orvian' ? 'gece' : saved);
  const [under, setUnder] = useState<MapLookId>();
  const [picked, setPicked] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const name = (me?.name || profileName || '').trim();
  const { until, trial } = membership;

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(t('Orvian Plus’a hoş geldin'));
    const timer = setTimeout(() => haptics.success(), reduce ? 0 : 620);
    return () => clearTimeout(timer);
  }, [reduce]);

  function pick(id: MapLookId) {
    haptics.selection();
    setPicked(true);
    setLook(id);
    if (id === look) return;
    fade.setValue(reduce ? 1 : 0);
    setUnder(look);
    choose(id);
  }

  const small = height < 720;
  return <View style={styles.fill}>
    {under ? <Image source={lookArt[under].map} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.photo} /> : null}
    <Animated.Image key={look} source={lookArt[look].map} accessible={false} fadeDuration={0} resizeMode="cover" style={[styles.photo, { opacity: fade }]}
      onLoad={() => { if (!reduce) Animated.timing(fade, { toValue: 1, duration: 520, useNativeDriver: true }).start(); }} />
    <LinearGradient pointerEvents="none" colors={[pin('#061228D9'), pin('#0612288C'), pin('#061228E6'), pin('#061228FA')]} locations={[0, 0.34, 0.62, 1]} style={styles.photo} />
    <ScrollView bounces={false} showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.page, small && styles.tight, { paddingTop: top + (small ? 18 : 64), paddingBottom: Math.max(bottom, 14) + 10 }]}>
      <MemberPass name={name || t('Gezgin')} detail={until ? t(trial ? 'Denemen {date} tarihine kadar' : 'Üyeliğin {date} tarihine kadar', { date: longDate(until) }) : t('Üyeliğin etkin')} />
      <View style={styles.words}>
        <Step order={6}><Text accessibilityRole="header" style={styles.title}>{name ? t('Hoş geldin {name}', { name: name.split(/\s+/)[0] }) : t('Hoş geldin')}</Text></Step>
        <Step order={7}><Text style={styles.lead}>{trial && until
          ? t('Ücretsiz denemen başladı, her şey açık. İlk ödeme {date} tarihinde; ondan en az 24 saat önce iptal edersen ücret alınmaz.', { date: longDate(until) })
          : t('Artık her şey açık. Haritanın yeni yüzünü seçerek başla.')}</Text></Step>
        <Step order={8}>
          <Text style={styles.pickTitle}>{t('Haritanın görünümünü seç')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.swatches}>
            {looks.map((id) => { const on = picked && id === look; return <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={t(mapLooks[id].label)} onPress={() => pick(id)} style={styles.swatch}>
              <View style={[styles.ring, on && styles.ringOn]}><Image source={lookArt[id].small} accessible={false} fadeDuration={0} style={styles.swatchArt} /></View>
              <Text numberOfLines={1} style={[styles.swatchText, on && styles.swatchTextOn]}>{t(mapLooks[id].label)}</Text>
            </Pressable>; })}
          </ScrollView>
        </Step>
      </View>
      <Step order={9}><TravelButton title={t('Keşfetmeye başla')} onPress={() => { haptics.selection(); onClose(); }} /></Step>
    </ScrollView>
  </View>;
}

const sparks = Array.from({ length: 16 }, (_, index) => ({ angle: index / 16 * Math.PI * 2 + (index % 2) * 0.16, far: 118 + (index * 37) % 62, size: 5 + (index * 5) % 6, gold: index % 3 !== 1 }));

/** Üyelik kartı: mühür yüzü önde gelir, dönüp kişinin adını gösterir; dönüş bitince üstünden bir ışık geçer. */
function MemberPass({ name, detail }: { name: string; detail: string }) {
  const reduce = useReduceMotion();
  const turn = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const animation = Animated.sequence([
      Animated.timing(turn, { toValue: 1, duration: 1050, delay: 180, easing: Easing.bezier(0.3, 0.9, 0.3, 1), useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(burst, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(shine, { toValue: 1, duration: 950, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [burst, reduce, shine, turn]);
  const flip = (from: string, to: string) => turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const lift = [{ perspective: 1100 }, { scale: turn.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.62, 1.06, 1] }) }];
  // Yüzler dönüşün ortasında yer değiştirir; `backfaceVisibility` Android'de her zaman çalışmıyor.
  const front = turn.interpolate({ inputRange: [0, 0.4, 0.401, 1], outputRange: [0, 0, 1, 1] });
  const back = turn.interpolate({ inputRange: [0, 0.4, 0.401, 1], outputRange: [1, 1, 0, 0] });
  return <View style={styles.pass}>
    <View pointerEvents="none" style={styles.sparks}>
      {sparks.map(({ angle, far, size, gold }, index) => <Animated.View key={index} style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2,
        backgroundColor: gold ? pin('#FFC94D') : pin('#8FC4FF'), opacity: burst.interpolate({ inputRange: [0, 0.08, 0.6, 1], outputRange: [0, 1, 0.9, 0] }),
        transform: [{ translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.cos(angle) * 70, Math.cos(angle) * far * 1.45] }) },
          { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.sin(angle) * 46, Math.sin(angle) * far] }) }] }} />)}
    </View>
    <Animated.View style={[styles.card, { opacity: front, transform: [...lift, { rotateY: flip('-200deg', '0deg') }] }]}>
      <LinearGradient colors={[pin('#0C2350'), pin('#164C9E'), pin('#2A8BE8')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.photo} />
      <Animated.View pointerEvents="none" style={[styles.shine, { transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-240, 420] }) }, { rotate: '18deg' }] }]}>
        <LinearGradient colors={[pin('#FFFFFF00'), pin('#FFFFFF59'), pin('#FFFFFF00')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.photo} />
      </Animated.View>
      <View style={styles.cardTop}><Text style={styles.brand}>Orvian Plus</Text><JellyIcon name="PlusSeal" size={44} autoPlay delay={1300} /></View>
      <View><Text numberOfLines={1} style={styles.name}>{name}</Text><Text style={styles.until}>{detail}</Text></View>
    </Animated.View>
    <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.card, styles.reverse, { opacity: back, transform: [...lift, { rotateY: flip('0deg', '200deg') }] }]}>
      <LinearGradient colors={[pin('#FFD76A'), pin('#F5A623'), pin('#D97E0B')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.photo} />
      <JellyIcon name="PlusSeal" size={104} />
    </Animated.View>
  </View>;
}

function Cancelled({ onClose }: { onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { membership, manage } = usePremium();
  const { until, trial } = membership;
  const [failed, setFailed] = useState(false);
  const left = until ? Math.max(0, Math.ceil((until - Date.now()) / DAY)) : 0;
  // Halka denemede iki haftaya, aylıkta bir aya göre dolar; yıllıkta kalan yılı gösterir.
  const share = useMemo(() => left / Math.max(left, trial ? 14 : left > 31 ? 365 : 31), [left, trial]);
  const date = until ? longDate(until) : '';
  useEffect(() => { AccessibilityInfo.announceForAccessibility(t('Üyeliğin yenilenmeyecek')); }, []);
  return <View style={styles.fill}>
    <Image source={plusPhotos.hero} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.photo} />
    <LinearGradient pointerEvents="none" colors={[pin('#0B152399'), pin('#0B152366'), pin('#0B1523E0'), pin('#0B1523FA')]} locations={[0, 0.28, 0.58, 1]} style={styles.photo} />
    <ScrollView bounces={false} showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.page, { paddingTop: top + (height < 720 ? 24 : 56), paddingBottom: Math.max(bottom, 14) + 10 }]}>
      <View style={styles.dial}>
        <Step order={1}><ProgressDial value={share} size={168} thickness={9} color={pin('#FFC94D')} track={pin('#FFFFFF2E')}>
          <Text style={styles.count}>{left}</Text>
          <Text style={styles.countText}>{tn('gün kaldı', left)}</Text>
        </ProgressDial></Step>
      </View>
      <View style={styles.words}>
        <Step order={2}><Text accessibilityRole="header" style={styles.title}>{t('Üyeliğin yenilenmeyecek')}</Text></Step>
        <Step order={3}><Text style={styles.lead}>{date ? t(trial ? 'Denemeni iptal ettin, ücret alınmayacak. {date} tarihine kadar her şey açık.' : 'Yeniden ücret alınmayacak. {date} tarihine kadar her şey açık.', { date }) : t('Yeniden ücret alınmayacak.')}</Text></Step>
        <Step order={4}><View style={styles.facts}>
          <Fact icon="map" title={t('Gezilerin, araçların ve grupların kalır')} detail={t('Hiçbir kaydın silinmez.')} />
          <Fact icon="navigate" title={t('Harita ve navigasyon hep ücretsiz')} detail={t('Rota, yol uyarıları ve mesajlar da öyle.')} />
        </View></Step>
      </View>
      <Step order={5}>
        {failed ? <Text accessibilityLiveRegion="polite" style={styles.failed}>{t('Üyelik ayarları açılamadı. Mağaza hesabını kontrol et.')}</Text> : null}
        <TravelButton title={t('Tamam')} onPress={() => { haptics.selection(); onClose(); }} />
        <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setFailed(false); void manage().catch(() => setFailed(true)); }} style={styles.again}>
          <Text style={styles.againText}>{t('Yenilemeyi tekrar aç')}</Text>
        </Pressable>
      </Step>
    </ScrollView>
  </View>;
}

function Fact({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  return <View style={styles.fact}>
    <Ionicons name={icon} size={22} color={pin('#FFC94D')} />
    <View style={styles.factWords}><Text style={styles.factTitle}>{title}</Text><Text style={styles.factDetail}>{detail}</Text></View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 60, backgroundColor: pin('#061228') },
  fill: { flex: 1 },
  photo: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: 'auto', height: 'auto' },
  page: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 22, justifyContent: 'space-between', gap: 26 },
  tight: { gap: 14 },
  pass: { height: 212, alignItems: 'center', justifyContent: 'center' },
  sparks: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', width: '100%', maxWidth: 360, height: 212, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', padding: 20, justifyContent: 'space-between', backgroundColor: pin('#0C2350') },
  reverse: { alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#F5A623') },
  shine: { position: 'absolute', top: -80, bottom: -80, width: 110 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: pin('#FFFFFF'), fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  name: { color: pin('#FFFFFF'), fontSize: 27, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6 },
  until: { color: pin('#D9E8FF'), fontSize: 15.5, lineHeight: 21 },
  words: { gap: 12 },
  title: { color: pin('#FFFFFF'), fontSize: 34, lineHeight: 41, fontWeight: '800', letterSpacing: -1 },
  lead: { color: pin('#DCE7F7'), fontSize: 17, lineHeight: 24 },
  pickTitle: { color: pin('#FFFFFF'), fontSize: 17, lineHeight: 23, fontWeight: '700', marginTop: 10, marginBottom: 10 },
  bleed: { marginHorizontal: -22 },
  swatches: { gap: 10, paddingHorizontal: 22 },
  swatch: { width: 70, alignItems: 'center', gap: 5 },
  ring: { padding: 3, borderRadius: 22, borderCurve: 'continuous', borderWidth: 2.5, borderColor: pin('#FFFFFF33') },
  ringOn: { borderColor: pin('#FFC94D') },
  swatchArt: { width: 56, height: 56, borderRadius: 16 },
  swatchText: { color: pin('#C4D3E8'), fontSize: 13, lineHeight: 18, fontWeight: '600' },
  swatchTextOn: { color: pin('#FFFFFF') },
  dial: { alignItems: 'center' },
  count: { color: pin('#FFFFFF'), fontSize: 54, lineHeight: 60, fontWeight: '800', letterSpacing: -2 },
  countText: { color: pin('#DCE7F7'), fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  facts: { gap: 14, marginTop: 8 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  factWords: { flex: 1, minWidth: 0 },
  factTitle: { color: pin('#FFFFFF'), fontSize: 16.5, lineHeight: 22, fontWeight: '700' },
  factDetail: { color: pin('#B9C8DC'), fontSize: 15, lineHeight: 20 },
  failed: { color: pin('#FFD9A8'), fontSize: 15, lineHeight: 20, textAlign: 'center', marginBottom: 8 },
  again: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  againText: { color: pin('#DCE7F7'), fontSize: 16, fontWeight: '600' },
});
