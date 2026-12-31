import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { dual, pin } from '../../appearance/darkColors';
import { plusDailyAsks } from '../../data/plus';
import { t } from '../../i18n';
import { Pressable } from '../Pressable';

const symbols = {
  itinerary: require('../../../assets/plus/itinerary.png'),
  concierge: require('../../../assets/plus/concierge.png'),
  atlas: require('../../../assets/plus/atlas.png'),
  quiet: require('../../../assets/plus/quiet.png'),
  compare: require('../../../assets/plus/compare.png'),
  look: require('../../../assets/plus/look.png'),
  faq: require('../../../assets/plus/faq.png'),
};
export const paper = dual('#FFFCF7', '#121D2C');
export const ink = dual('#132743', '#FFF4DE');
export const muted = dual('#516076', '#C0CDDF');
export const rule = dual('#E2DFD9', '#344457');

export function PlusIcon({ name }: { name: keyof typeof symbols }) {
  return <View style={styles.symbol}><Image source={symbols[name]} accessible={false} style={styles.glyph} fadeDuration={0} /></View>;
}

export function PlusHero({ inset = 0, height, wide = false }: { inset?: number; height: number; wide?: boolean }) {
  return <View style={[styles.hero, { height, paddingTop: inset }]}>
    <View style={wide ? { position: 'absolute', top: 0, right: 0, width: height * 1.85, height } : StyleSheet.absoluteFill}>
      <Image source={require('../../../assets/plus/dawn.webp')} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.photo} />
      {wide && <LinearGradient pointerEvents="none" colors={[pin('#101D3B'), pin('#101D3B00')]} start={{x:0,y:0}} end={{x:.42,y:0}} style={StyleSheet.absoluteFill} />}
    </View>
    <LinearGradient pointerEvents="none" colors={[pin('#071630DA'), pin('#08143470'), pin('#08143400')]} start={{x:0,y:0}} end={{x:.7,y:0}} style={StyleSheet.absoluteFill} />
    <View style={[styles.lockup, wide && { marginLeft: 0, marginRight: 350, alignSelf: 'center' }]} accessible accessibilityRole="header" accessibilityLabel="Orvian Plus">
      <Text allowFontScaling={false} style={styles.label}>ORVIAN</Text>
      <Text allowFontScaling={false} style={styles.plus}>Plus</Text>
    </View>
  </View>;
}

export function PlusBenefits({ compact = false }: { compact?: boolean }) {
  const perks = [
    ['itinerary', t('Sana özel gün planı')],
    ['concierge', t('Orvian’a sor') + ' · ' + t('Günde {n} soru', { n: plusDailyAsks })],
    ['atlas', t('Çevrimdışı keşif')],
    ['quiet', t('Banner ve sesli reklam yok')],
  ] as const;
  return <View style={[styles.perks, compact && { gap: 3 }]}>{perks.slice(0, compact ? 3 : 4).map(([icon, title]) =>
    <View key={icon} style={styles.benefit}><PlusIcon name={icon} /><Text style={styles.perk}>{title}</Text></View>)}</View>;
}

export function PlusAction({ label, busy, onPress }: { label: string; busy?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={onPress} style={[styles.action, busy && { opacity: .65 }]}>
    <Text style={styles.cta}>{busy ? t('Yükleniyor…') : label}</Text>
    <Ionicons name="arrow-forward" size={20} color={pin('#FFDB93')} />
  </Pressable>;
}

const styles = StyleSheet.create({
  hero: { direction: 'ltr', backgroundColor: pin('#101D3B'), justifyContent: 'center', overflow: 'hidden' },
  photo: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  lockup: { marginLeft: '7%', alignSelf: 'flex-start', alignItems: 'center' },
  label: { color: pin('#FFFFFF'), fontSize: 15, fontWeight: '700', letterSpacing: 4, marginRight: 4 },
  plus: { color: pin('#FFDD9F'), fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif', fontStyle: 'italic', fontSize: 69, lineHeight: 78, letterSpacing: -3, paddingRight: 8 },
  perks: { gap: 8 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  perk: { flex: 1, color: ink, fontSize: 15.5, lineHeight: 21, fontWeight: '600', letterSpacing: -.22 },
  symbol: { backgroundColor: dual('#FAF0DD', '#F5E7CC'), width: 32, height: 32, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  glyph: { width: 23, height: 23 },
  action: { borderRadius: 28, minHeight: 54, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, paddingVertical: 12, paddingHorizontal: 20, backgroundColor: pin('#102844'), borderWidth: 1, borderColor: dual('#102844','#CCAC6E') },
  cta: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '700', color: pin('#FFFFFF'), textAlign: 'center' },
});
