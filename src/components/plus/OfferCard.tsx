import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { plusDailyAsks } from '../../data/plus';
import { t, tn } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { displayFont } from '../../theme';
import { GateCard } from '../account/GateCard';
import { PlusBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { deep, scenes, soft } from './vitrin/look';
import { useTrialDays } from './vitrin/PlusSpot';

/** İkinci açılışta bir kez gelen kart (SecondVisitOffer). Üyelik ekranıyla aynı çizim ve renkler; düğmesi o ekranı açar. */
export function OfferCard({ onClosed, onExplore }: { onClosed: () => void; onExplore: () => void }) {
  const { height } = useWindowDimensions();
  const days = useTrialDays(true);
  const perks: ReadonlyArray<{ icon: IconName; text: string }> = [
    { icon: 'sparkles-outline', text: t('Sana özel gün planı') },
    { icon: 'chatbubble-ellipses-outline', text: t('Orvian’a sor') + ' · ' + t('Günde {n} soru', { n: plusDailyAsks }) },
    { icon: 'car-sport-outline', text: t('Yakıtın, kendi motorun ve günün fiyatıyla.') },
  ];
  return <GateCard title="Orvian Plus" surface={soft.page} onClosed={onClosed} footer={(close) => <>
    <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onExplore(); close(); }} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Text style={styles.actionText}>{days ? tn('{n} gün ücretsiz dene', days) : t('Orvian Plus’ı incele')}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" style={styles.skip} onPress={close}><Text style={styles.skipText}>{t('Şimdi değil')}</Text></Pressable>
  </>}>
    <View style={[styles.hero, { height: Math.min(236, Math.max(150, height * 0.27)) }]}>
      <Image source={scenes.cover} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.art} />
      <LinearGradient pointerEvents="none" colors={[deep.clear, pin('#082D39E6')]} locations={[0.4, 1]} style={styles.fill} />
      <View style={styles.brand}><PlusBadge size={18} /><Text style={styles.brandText}>Orvian Plus</Text></View>
      <Text accessibilityRole="header" style={styles.title}>{t('Yolun en güzel hâli')}</Text>
    </View>
    <View style={styles.perks}>{perks.map(({ icon, text }) => <View key={icon} style={styles.perk}>
      <Ionicons name={icon} size={21} color={soft.blue} /><Text style={styles.perkText}>{text}</Text>
    </View>)}</View>
  </GateCard>;
}

const styles = StyleSheet.create({
  hero: { width: '100%', borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', marginTop: 8, justifyContent: 'space-between', backgroundColor: deep.page },
  /** Çizim 2:3; yatay kartta konu görünsün diye üste yaslanır. */
  art: { position: 'absolute', left: 0, right: 0, top: 0, width: '100%', height: undefined, aspectRatio: 2 / 3, marginTop: '-10%' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  brand: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, margin: 13, paddingStart: 6, paddingEnd: 11, minHeight: 30, borderRadius: 15, backgroundColor: pin('#082D39D9') },
  brandText: { color: deep.ink, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  title: { color: deep.ink, fontFamily: displayFont, fontSize: 27, lineHeight: 33, letterSpacing: -0.3, paddingHorizontal: 16, paddingBottom: 14 },
  perks: { width: '100%', gap: 12, paddingTop: 18, paddingHorizontal: 6 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  perkText: { flex: 1, minWidth: 0, color: soft.ink, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  action: { minHeight: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 10, backgroundColor: deep.gold },
  actionText: { color: deep.onGold, fontSize: 17.5, lineHeight: 23, fontWeight: '800', textAlign: 'center' },
  pressed: { opacity: 0.82 },
  skip: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  skipText: { fontSize: 15.5, lineHeight: 21, fontWeight: '600', color: soft.muted },
});
