import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { plusLooks } from '../../data/plus';
import { plusOnly } from '../../services/plusGate';
import { PlusCorner } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { t } from '../../i18n';

/** Sıra saklanan kapak numarasıdır: yeni kapak yalnız sona eklenir. */
export const profileCovers = [
  { title: 'Kapadokya', image: require('../../../assets/experience/orvian-discover-cappadocia.webp') },
  { title: 'İstanbul', image: require('../../../assets/experience/entry-istanbul.webp') },
  { title: 'Bafa Gölü', image: require('../../../assets/experience/entry-bafa.webp') },
  { title: 'Ege', image: require('../../../assets/experience/veyora-road-trip.webp') },
  { title: 'Likya Yolu', image: require('../../../assets/experience/orvian-entry-lycian.webp') },
  { title: 'Kıyı', image: require('../../../assets/experience/veroya-feed-aegean.webp') },
  { title: 'Bodrum', image: require('../../../assets/experience/tour-bodrum.webp') },
  { title: 'Orman', image: require('../../../assets/experience/cover-trail.jpg') },
];

/** Kapsayıcısını doldurur. `bar`: üstünde durum çubuğu ve düğmeler var, üst kenar koyulaşır. */
export function ProfileCover({ index, accent, bar = false }: { index: number; accent: string; bar?: boolean }) {
  const cover = profileCovers[index] ?? profileCovers[0];
  return <View style={styles.fill}>
    <Image style={styles.image} source={cover.image} resizeMode="cover" fadeDuration={0} accessible={false} />
    <LinearGradient pointerEvents="none" colors={[accent + '00', accent + '59']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
    {bar ? <LinearGradient pointerEvents="none" colors={['#160C2E80', '#160C2E00']} style={styles.top} /> : null}
  </View>;
}

export function CoverChoices({ index, accent, onChange }: { index: number; accent: string; onChange: (index: number) => void }) {
  const { limited } = usePremium();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.options}
    accessibilityRole="radiogroup" accessibilityLabel={t('Kapak')}>{profileCovers.map((item, i) => {
      const selected = index === i;
      return <Pressable key={item.title} accessibilityLabel={t(item.title)} accessibilityRole="radio" accessibilityState={{ checked: selected }}
        onPress={() => { if (selected || !plusOnly(plusLooks.profileCover(i))) onChange(i); }} style={({ pressed }) => [styles.choice, pressed && styles.pressed]}>
        <View style={[styles.ring, selected && { borderColor: accent }]}>
          <View style={styles.thumb}>
            <Image source={item.image} style={styles.image} resizeMode="cover" resizeMethod="resize" fadeDuration={0} accessible={false} />
          </View>
          {selected ? <View style={[styles.check, { backgroundColor: accent }]}><Ionicons name="checkmark" size={13} color="#FFFFFF" /></View>
            : limited && plusLooks.profileCover(i) ? <PlusCorner /> : null}
        </View>
        <Text style={[styles.choiceName, selected && styles.choiceOn]} numberOfLines={1}>{t(item.title)}</Text>
      </Pressable>;
    })}</ScrollView>;
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: '#DBCFFA' },
  // 'auto': gömülü resmin kendi boyunu siler, dört kenara yapışır; boy hiç verilmezse resim kendi boyunda çiziliyor.
  image: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  top: { position: 'absolute', top: 0, start: 0, end: 0, height: 118 },
  strip: { marginHorizontal: -16 },
  options: { gap: 6, paddingHorizontal: 14 },
  choice: { width: 104, gap: 5 },
  ring: { borderWidth: 2.5, borderColor: 'transparent', borderRadius: 20, borderCurve: 'continuous', padding: 2.5 },
  thumb: { height: 68, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#DBCFFA' },
  check: { position: 'absolute', end: 0, top: 0, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  choiceName: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: travel.muted, textAlign: 'center' },
  choiceOn: { color: travel.ink, fontWeight: '800' },
  pressed: { opacity: 0.7 },
});
