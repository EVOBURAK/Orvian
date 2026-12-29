import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { PinnedStatusBar, PinnedStyles } from '../../appearance/pinned';
import { cartoonPlaceIcon } from '../../data/cartoonPlaceIcon';
import type { Place } from '../../data/places';
import { provinceArt } from '../../data/provinceMap';
import { currentLocale, t, tArea, tType, tx, upper } from '../../i18n';
import { haptics } from '../../services/haptics';
import { appleSpring, serifBoldFont } from '../../theme';
import { CartoonIcon } from '../CartoonIcon';
import { CountUp } from '../Flourish';
import { MediaGlass } from '../Glass';
import { useReduceMotion } from '../motion';
import { PhotoCredit } from '../PhotoCredit';
import { Pressable } from '../Pressable';
import { ProvinceMap, provinceMapHeight, ProvinceShape } from '../profile/ProvinceMap';
import { isRoundStamp, ProvinceStamp } from '../profile/ProvinceStamp';
import { usePlacePhoto } from '../usePlacePhoto';
import { holdDiscoveryBack } from './backClose';
import { FogVeil } from './FogVeil';

/*
 * KEŞİF ANI (29 Aralık 2026, eski mürekkep rozetinin yerine). Yeni bir yere varınca:
 *  1. Yerin fotoğrafı sis altında gelir, sisi parmağınla dağıtırsın.
 *  2. Açılan fotoğraf kartpostala döner, ilin damgası üstüne çarpar.
 *  3. O ilde ilk yerinse il, Türkiye haritasındaki boş yerine uçup oturur; değilse sayaçların artar.
 * "Hareketi azalt" açıkken ya da ekran okuyucuda sis yoktur, kart hazır gelir.
 */
export type Discovery = {
  id: number; place: Place; date: string;
  /** Türkiye'deki il; yurt dışı şehirde yalnız ad vardır. */
  city?: { name: string; plate?: number }; newCity: boolean;
  /** Bu yer dahil: toplam keşif ve bu ildeki. */ total: number; inCity: number;
  /** Bu ilden önce açık olan iller. */ provinces: number[];
  onUndo?: () => void;
};

const night = '#0B1322';
const mapInk = { locked: pin('#2B384F'), open: pin('#7F95BA'), selected: pin('#FF9A4D') };

export function DiscoveryMoment({ found, still, onDone }: { found: Discovery; still?: boolean; onDone: () => void }) {
  const { place, city, newCity } = found;
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { source, credit } = usePlacePhoto(place);
  const [broken, setBroken] = useState(false);
  const photo = broken ? undefined : source;
  const [open, setOpen] = useState(reduce);
  const [layer] = useState(() => new Animated.Value(0));
  const [press] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const [recoil] = useState(() => new Animated.Value(0));
  const [ring] = useState(() => new Animated.Value(0));
  const [info] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const leaving = useRef(false);

  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(layer, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onDone);
  }, [layer, onDone]);

  useEffect(() => {
    Animated.timing(layer, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    const release = holdDiscoveryBack(close);
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => { release(); back.remove(); };
  }, [close, layer]);

  useEffect(() => {
    if (!open) return undefined;
    if (reduce) { haptics.success(); return undefined; }
    // Damga ağır iner; çarptığı anda kart geri teper, halka yayılır, telefon titrer.
    const impact = setTimeout(() => {
      haptics.success();
      Animated.sequence([
        Animated.timing(recoil, { toValue: 1, duration: 70, useNativeDriver: true }),
        Animated.spring(recoil, { toValue: 0, stiffness: 320, damping: 11, mass: 0.8, useNativeDriver: true }),
      ]).start();
      Animated.timing(ring, { toValue: 1, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, 330);
    Animated.timing(press, { toValue: 1, delay: 120, duration: 230, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start();
    Animated.spring(info, { toValue: 1, delay: 560, ...appleSpring(0.5, 0.86), useNativeDriver: true }).start();
    return () => clearTimeout(impact);
  }, [open, reduce, press, recoil, ring, info]);

  const plate = city?.plate && provinceArt[city.plate] ? city.plate : undefined;
  const withMap = newCity && plate !== undefined;
  const mapWidth = Math.min(width - 72, 320, height * 0.42);
  // Kart, altındaki harita ya da sayaçlar ve düğme sığacak kadar büyür (küçük telefonda da kaydırma yok: sis sürükleniyor).
  const under = (withMap ? provinceMapHeight(mapWidth) + 84 : 104) + 78 + (found.onUndo ? 40 : 0);
  const cardHeight = Math.max(230, Math.min(500, height - top - bottom - 96 - under));
  const cardWidth = Math.min(width - 48, 360, cardHeight * 0.82);
  const strip = Math.max(74, Math.min(92, cardHeight * 0.2));
  const [photoWidth, photoHeight] = [cardWidth - 20, cardHeight - strip - 10];
  const stampSize = Math.min(128, cardWidth * 0.4);
  const name = tx(place.name);
  const kind = tType(place.typeLabel || place.category);
  const area = tArea(place.district || place.region);

  return <Animated.View accessibilityViewIsModal style={[styles.layer, { opacity: layer }]}>
    <PinnedStatusBar style="light" />
    {photo ? <Image source={photo} blurRadius={24} resizeMode="cover" fadeDuration={0} accessible={false} style={styles.backdrop} /> : null}
    <View style={[StyleSheet.absoluteFill, styles.shade]} />

    <View style={[styles.head, { marginTop: top + 10 }]}>
      <View style={styles.flex}>
        <Text style={styles.kicker} maxFontSizeMultiplier={1.3}>{upper(t('Yeni keşif'))}</Text>
        <Text style={styles.hint} numberOfLines={2} maxFontSizeMultiplier={1.3}>{open ? [kind, area].filter(Boolean).join(' · ') : t(still ? 'Sis dağılıyor' : 'Parmağınla sisi dağıt')}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} hitSlop={8} onPress={close} style={styles.close}>
        <MediaGlass radius={22} /><Ionicons name="close" size={22} color={pin('#FFFFFF')} />
      </Pressable>
    </View>

    <View style={styles.stage}>
      <Animated.View style={{ width: cardWidth, height: cardHeight, transform: [
        { scale: recoil.interpolate({ inputRange: [0, 1], outputRange: [1, 0.955] }) }, { rotate: recoil.interpolate({ inputRange: [-1, 1], outputRange: ['2deg', '-2deg'] }) }] }}>
        <View style={[styles.card, { width: cardWidth, height: cardHeight }]}>
          <View style={[styles.photo, { width: photoWidth, height: photoHeight }]}>
            {photo ? <Image source={photo} resizeMode="cover" fadeDuration={0} accessible={false} onError={() => setBroken(true)} style={{ width: photoWidth, height: photoHeight }} />
              : <>
                {/* Fotoğrafı olmayan yer: ilin silueti üstünde yerin simgesi. */}
                <LinearGradient colors={[pin('#2F6FB0'), pin('#6FB3C9'), pin('#F3C48B')]} style={StyleSheet.absoluteFill} />
                {plate === undefined ? null : <View style={styles.shape}><ProvinceShape plate={plate} size={photoWidth * 0.92} color={pin('#FFFFFF38')} /></View>}
                <CartoonIcon name={cartoonPlaceIcon(place)} size={Math.min(150, photoHeight * 0.46)} />
              </>}
            {photo && credit && open ? <View style={styles.credit}><PhotoCredit photo={credit} onDark short /></View> : null}
            {open && reduce ? null : <FogVeil width={photoWidth} height={photoHeight} still={still} onCleared={() => setOpen(true)} />}
          </View>
          <View style={[styles.strip, { height: strip, paddingEnd: stampSize * 0.82 }]}>
            <Animated.Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.1}
              style={[styles.name, cardWidth < 280 && styles.nameSmall, { opacity: info }]}>{name}</Animated.Text>
            <Text style={styles.date} numberOfLines={1} maxFontSizeMultiplier={1.1}>{found.date}</Text>
          </View>
        </View>
        <Animated.View pointerEvents="none" style={[styles.ring, { width: stampSize, height: stampSize, borderRadius: stampSize, end: -8, bottom: 6,
          opacity: ring.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.85, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 2.1] }) }] }]} />
        <Animated.View pointerEvents="none" style={[styles.seal, { width: stampSize, height: stampSize, borderRadius: stampSize / 2,
          opacity: press.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }), transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [2.6, 1] }) }] }]}>
          {plate !== undefined && city ? <ProvinceStamp plate={plate} name={city.name} size={stampSize * (isRoundStamp(plate) ? 0.94 : 0.8)} />
            : <View style={styles.plain}>
              <Ionicons name="compass" size={stampSize * 0.34} color={pin('#A5432D')} />
              <Text style={styles.plainText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} allowFontScaling={false}>{upper(tx(city?.name ?? '') || t('GİTTİM'))}</Text>
            </View>}
        </Animated.View>
      </Animated.View>
    </View>

    <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={[styles.foot, { minHeight: under, paddingBottom: Math.max(bottom, 14), opacity: info,
        transform: [{ translateY: info.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }] }]}>
      {withMap && city ? <>
        <Text style={styles.line} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t('{name} haritana eklendi', { name: tx(city.name) })}</Text>
        <MapLanding open={found.provinces} plate={plate} width={mapWidth} play={open} still={reduce} />
        <Text style={styles.of} maxFontSizeMultiplier={1.3}>{open ? <CountUp value={found.provinces.length + 1} style={styles.ofCount} /> : null} {t('/ 81 il')}</Text>
      </> : <View style={styles.tiles}>
        <Tile value={found.total} label={t('Toplam keşif')} play={open} />
        {city ? <Tile value={found.inCity} label={tx(city.name)} play={open} /> : null}
      </View>}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Devam et')} onPress={() => { haptics.light(); close(); }} style={styles.button}>
        <Text style={styles.buttonText} maxFontSizeMultiplier={1.3}>{t('Devam et')}</Text>
      </Pressable>
      {found.onUndo ? <Pressable accessibilityRole="button" accessibilityLabel={t('Geri al')} onPress={() => { found.onUndo?.(); close(); }} style={styles.undo}>
        <Text style={styles.undoText} maxFontSizeMultiplier={1.3}>{t('Geri al')}</Text>
      </Pressable> : null}
    </Animated.View>
  </Animated.View>;
}

function Tile({ value, label, play }: { value: number; label: string; play: boolean }) {
  return <View style={styles.tile} accessible accessibilityLabel={label + ', ' + value.toLocaleString(currentLocale())}>
    {play ? <CountUp value={value} style={styles.tileValue} /> : <Text style={styles.tileValue}> </Text>}
    <Text style={styles.tileLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
  </View>;
}

/** İlin silueti karttan kopup Türkiye haritasındaki boş yerine oturur. */
function MapLanding({ open, plate, width, play, still }: { open: readonly number[]; plate: number; width: number; play: boolean; still: boolean }) {
  const [land] = useState(() => new Animated.Value(still ? 1 : 0));
  const height = provinceMapHeight(width);
  const { source, box } = provinceArt[plate];
  useEffect(() => {
    if (!play || still) return undefined;
    Animated.spring(land, { toValue: 1, delay: 900, ...appleSpring(0.7, 0.72), useNativeDriver: true }).start();
    const settle = setTimeout(() => haptics.medium(), 1_330);
    return () => clearTimeout(settle);
  }, [land, play, still]);
  return <View style={[styles.map, { width, height }]} accessible={false}>
    <ProvinceMap open={open} width={width} ink={mapInk} />
    <Animated.Image source={source} resizeMode="stretch" fadeDuration={0} accessible={false} style={{ position: 'absolute',
      left: box[0] * width, top: box[1] * height, width: box[2] * width, height: box[3] * height, tintColor: mapInk.selected,
      opacity: land.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }),
      transform: [{ translateY: land.interpolate({ inputRange: [0, 1], outputRange: [-150, 0] }) }, { scale: land.interpolate({ inputRange: [0, 1], outputRange: [4, 1] }) }] }} />
  </View>;
}

const styles = PinnedStyles.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000, backgroundColor: night, overflow: 'hidden' },
  backdrop: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto', transform: [{ scale: 1.15 }] },
  shade: { backgroundColor: '#0B1322D9' },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, minHeight: 58 },
  kicker: { color: '#FFC07E', fontSize: 13, lineHeight: 17, fontWeight: '900', letterSpacing: 2.2 },
  hint: { color: '#FFFFFF', fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.3, marginTop: 2 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 22, borderCurve: 'continuous', backgroundColor: '#FBF7EF', padding: 10, paddingBottom: 0, boxShadow: '0px 18px 44px #00000073' },
  photo: { borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#34507C', alignItems: 'center', justifyContent: 'center' },
  shape: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  credit: { position: 'absolute', start: 8, bottom: 6, maxWidth: '58%', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: '#0B132299' },
  strip: { justifyContent: 'center', paddingStart: 8, gap: 2 },
  name: { fontFamily: serifBoldFont, color: '#1D2636', fontSize: 21, lineHeight: 26 },
  nameSmall: { fontSize: 16.5, lineHeight: 20 },
  date: { color: '#6F6A60', fontSize: 12.5, lineHeight: 16, fontWeight: '700' },
  ring: { position: 'absolute', borderWidth: 3, borderColor: '#FFFFFF' },
  seal: { position: 'absolute', end: -8, bottom: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF7', boxShadow: '0px 5px 14px #00000045' },
  plain: { width: '86%', height: '86%', borderRadius: 99, borderWidth: 2.5, borderColor: '#A5432D', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, transform: [{ rotate: '-8deg' }] },
  plainText: { color: '#A5432D', fontSize: 13, lineHeight: 17, fontWeight: '900', letterSpacing: 0.6 },
  foot: { alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 24 },
  line: { color: '#FFFFFF', fontSize: 18, lineHeight: 24, fontWeight: '800', textAlign: 'center', marginBottom: 6 },
  map: { direction: 'ltr' },
  of: { color: '#B4C2DA', fontSize: 15, lineHeight: 24, fontWeight: '700', marginTop: 4, marginBottom: 12 },
  ofCount: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', fontVariant: ['tabular-nums'] },
  tiles: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 16 },
  tile: { minWidth: 118, flexShrink: 1, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, borderCurve: 'continuous', backgroundColor: '#FFFFFF1C' },
  tileValue: { color: '#FFFFFF', fontSize: 30, lineHeight: 36, fontWeight: '900', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  tileLabel: { color: '#C9D4E8', fontSize: 13.5, lineHeight: 18, fontWeight: '700' },
  button: { alignSelf: 'stretch', maxWidth: 420, minHeight: 52, borderRadius: 26, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  buttonText: { color: '#14203A', fontSize: 17, lineHeight: 22, fontWeight: '800' },
  undo: { minHeight: 40, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  undoText: { color: '#C9D4E8', fontSize: 15, lineHeight: 20, fontWeight: '700' },
});
