import { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { t, tx, upper } from '../../i18n';
import { ProvinceShape } from './ProvinceMap';

const frames: { source: ImageSourcePropType; inner: number }[] = [
  { source: require('../../../assets/passport/stamps/round.webp'), inner: 0.7 },
  { source: require('../../../assets/passport/stamps/octagon.webp'), inner: 0.78 },
  { source: require('../../../assets/passport/stamps/seal.webp'), inner: 0.68 },
  { source: require('../../../assets/passport/stamps/plate.webp'), inner: 0.78 },
  { source: require('../../../assets/passport/stamps/hexagon.webp'), inner: 0.68 },
];
/** Çerçevesi daire mi? Köşeli damga yuvarlak zemine sığsın diye biraz küçük basılır. */
export const isRoundStamp = (plate: number) => [0, 2].includes((plate * 3) % frames.length);
const inks = ['#A5432D', '#2D5487', '#5B3FBA', '#27654E', '#86550F', '#8B2F5E'];
const tilts = ['-7deg', '4deg', '-3deg', '8deg', '-5deg', '2deg', '6deg'];

/** İl damgası: ilin kendi çerçevesi, mürekkebi ve silueti. Aynı il her yerde aynı damgayı taşır. */
export const ProvinceStamp = memo(function ProvinceStamp({ plate, name, size }: { plate: number; name: string; size: number }) {
  const frame = frames[(plate * 3) % frames.length];
  const ink = pin(inks[plate % inks.length]);
  const title = upper(tx(name));
  return <View accessible accessibilityLabel={t('{name} damgası', { name: tx(name) })} style={[styles.stamp, { width: size, height: size, transform: [{ rotate: tilts[plate % tilts.length] }] }]}>
    <Image source={frame.source} style={{ position: 'absolute', width: size, height: size, tintColor: ink }} fadeDuration={0} accessible={false} />
    <ProvinceShape plate={plate} size={size * 0.34} color={ink} />
    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
      style={[styles.name, { width: size * frame.inner, color: ink, fontSize: size * 0.125, lineHeight: size * 0.155, marginTop: size * 0.02 }]}>{title}</Text>
    <Text allowFontScaling={false} style={[styles.plate, { color: ink, fontSize: size * 0.085, lineHeight: size * 0.11 }]}>TR · {String(plate).padStart(2, '0')}</Text>
  </View>;
});

/** Damganın boş yeri: kesik çizgili halka, ilin soluk silueti ve plakası. */
export const EmptyStamp = memo(function EmptyStamp({ plate, name, size, ink }: { plate: number; name: string; size: number; ink: string }) {
  const color = pin(ink + '70');
  return <View accessible accessibilityLabel={tx(name) + ', ' + t('kilitli')} style={[styles.stamp, { width: size, height: size }]}>
    <View style={[StyleSheet.absoluteFill, { margin: size * 0.05, borderRadius: size, borderWidth: 1.2, borderStyle: 'dashed', borderColor: pin(ink + '59') }]} />
    <ProvinceShape plate={plate} size={size * 0.34} color={pin(ink + '30')} />
    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
      style={[styles.empty, { width: size * 0.74, color, fontSize: size * 0.12, lineHeight: size * 0.155, marginTop: size * 0.02 }]}>{tx(name)}</Text>
  </View>;
});

const styles = PinnedStyles.create({
  stamp: { alignItems: 'center', justifyContent: 'center' },
  name: { fontWeight: '900', letterSpacing: 0.3, textAlign: 'center' },
  plate: { fontWeight: '800', letterSpacing: 0.5, opacity: 0.85 },
  empty: { fontWeight: '700', textAlign: 'center' },
});
