import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Scout } from '../../components/AnimatedArtwork';
import { Pressable } from '../../components/Pressable';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';

/** Yıl sonu: 15 Aralık – 15 Ocak arası özetlenen yıl; başka zaman yok. */
export function recapSeason(now = new Date()): number | undefined {
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  return day >= 1215 ? now.getFullYear() : day <= 115 ? now.getFullYear() - 1 : undefined;
}

/** Profil'deki mevsimlik kart; hikâye ilk dokunuşta yüklenir. */
export const RecapCard = memo(function RecapCard({ year }: { year: number }) {
  const [open, setOpen] = useState(false);
  const Story = open ? (require('./YearRecap') as typeof import('./YearRecap')).YearRecapStory : undefined;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('{year} özetin hazır', { year }) + ', ' + t('Hikâyeyi izle')} onPress={() => { haptics.medium(); setOpen(true); }} style={({ pressed }) => [s.card, pressed && s.pressed]}>
      <LinearGradient pointerEvents="none" colors={['#2B1463', '#5F38C6', '#B0567E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={s.copy}>
        <Text style={s.title}>{t('{year} özetin hazır', { year })}</Text>
        <Text style={s.text}>{t('Gezdiğin yerler, yaptığın yol ve gezgin karakterin.')}</Text>
        <View style={s.action}><Ionicons name="play" size={13} color="#2B1463" /><Text style={s.actionText}>{t('Hikâyeyi izle')}</Text></View>
      </View>
      <Scout scene="journal" size={104} active={false} />
    </Pressable>
    {Story ? <Story year={year} onClose={() => setOpen(false)} /> : null}
  </>;
});

const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', paddingLeft: 18, paddingRight: 8, paddingVertical: 15 },
  copy: { flex: 1, minWidth: 0, gap: 6 },
  title: { color: '#FFFFFF', fontSize: 21, lineHeight: 26, fontWeight: '800', letterSpacing: -.4 },
  text: { color: '#FFFFFFE6', fontSize: 14, lineHeight: 19, fontWeight: '500' },
  action: { alignSelf: 'flex-start', minHeight: 36, marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#FFFFFF' },
  actionText: { color: '#2B1463', fontSize: 14, fontWeight: '800' },
  pressed: { opacity: .82 },
});
