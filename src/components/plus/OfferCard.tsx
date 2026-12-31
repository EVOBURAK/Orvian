import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { t } from '../../i18n';
import { GateCard } from '../account/GateCard';
import { Pressable } from '../Pressable';
import { muted, paper, PlusAction, PlusBenefits, PlusHero } from './PlusIdentity';

export function OfferCard({ onClosed, onExplore }: { onClosed: () => void; onExplore: () => void }) {
  const { width, height } = useWindowDimensions();
  return <GateCard title="Orvian Plus" surface={paper} onClosed={onClosed} footer={(close) => <>
    <PlusAction label={t('Orvian Plus’ı incele')} onPress={() => { onExplore(); close(); }} />
    <Pressable accessibilityRole="button" style={styles.skip} onPress={close}><Text style={styles.text}>{t('Şimdi değil')}</Text></Pressable>
  </>}>
    <View style={styles.hero}><PlusHero height={Math.min(220, width * .45, Math.max(138, height * .25))} /></View>
    <View style={styles.body}><PlusBenefits /></View>
  </GateCard>;
}
const styles = StyleSheet.create({
  hero: { width: '100%', borderRadius: 22, overflow: 'hidden', marginTop: 8 },
  body: { width: '100%', paddingTop: 18, paddingHorizontal: 4 },
  skip: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  text: { fontSize: 15, fontWeight: '600', color: muted },
});
