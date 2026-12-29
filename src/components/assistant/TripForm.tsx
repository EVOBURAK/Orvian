import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../i18n';
import type { IconName } from '../../icons';
import type { Spot } from '../../services/placeNames';
import { hereSpot, type TravelRequest } from '../../services/travelAssistant';
import { Pressable } from '../Pressable';
import { SpotPicker } from '../SpotPicker';
import { TravelButton } from '../TravelUI';
import { tone } from './tone';

export const tools: ReadonlyArray<{ kind: TravelRequest['kind']; title: string; icon: IconName; example: string; tint: string; color: string }> = [
  { kind: 'plan', title: 'Gezi planı', icon: 'calendar-outline', example: 'Örn. İzmir’de 2 gün, günde 4 durak', tint: '#EFE7FF', color: '#6C3BC4' },
  { kind: 'route', title: 'Güzergâh', icon: 'git-compare-outline', example: 'Örn. Manisa’dan İzmir’e', tint: '#DAF3EF', color: '#0B6A61' },
  { kind: 'stay', title: 'Konaklama', icon: 'bed-outline', example: 'Örn. İzmir merkezde otel', tint: '#FCE9DD', color: '#974A20' },
];
const covers = { plan: require('../../../assets/experience/tour-cappadocia.webp'), route: require('../../../assets/experience/tour-bodrum.webp'), stay: require('../../../assets/experience/tour-istanbul.webp') };

function Step({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number) => void }) {
  return <View style={styles.row}>
    <Text style={[styles.name, styles.flex]}>{label}</Text>
    {([-1, 1] as const).map((step) => {
      const off = value + step < 1 || value + step > max;
      return <View key={step} style={styles.row}>
        {step > 0 ? <Text style={styles.count}>{value}</Text> : null}
        <Pressable accessibilityRole="button" disabled={off} accessibilityLabel={label + (step > 0 ? ' +' : ' −') + ', ' + value} onPress={() => onChange(value + step)} style={[styles.step, off && styles.off]}>
          <Ionicons name={step > 0 ? 'add' : 'remove'} size={19} color={tone.accent} />
        </Pressable>
      </View>;
    })}
  </View>;
}

/** Yazmadan seçerek isteme: gezi planı, güzergâh ya da konaklama. */
export function TripForm({ start, picking: first, note, onRun }: { start: TravelRequest; picking?: 'city' | 'from'; note?: string; onRun: (request: TravelRequest) => void }) {
  const [r, set] = useState(start);
  const [picking, pick] = useState(first);
  const [here] = useState(hereSpot);
  const change = (patch: Partial<TravelRequest>) => { set((current) => ({ ...current, ...patch })); pick(undefined); };
  const tool = tools.find((item) => item.kind === r.kind)!;
  return <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.wrap}>
    <View style={styles.cover}>
      <Image source={covers[r.kind]} style={styles.photo} />
      <LinearGradient colors={['transparent', '#1F1039BA']} style={styles.caption}>
        <Ionicons name={tool.icon} color="#FFFFFF" size={26} /><Text style={styles.heading}>{t(tool.title)}</Text>
      </LinearGradient>
    </View>
    <View style={styles.card}>
      {(['from', 'city'] as const).map((key) => key === 'from' && r.kind !== 'route' ? null : <Pressable key={key} accessibilityRole="button" accessibilityState={{ expanded: picking === key }}
        onPress={() => pick(picking === key ? undefined : key)} style={[styles.row, styles.tall]}>
        <Ionicons name={key === 'from' ? 'navigate-outline' : 'location-outline'} color={tone.accent} size={19} />
        <Text style={[styles.meta, styles.flex]}>{t(r.kind !== 'route' ? 'Yer' : key === 'from' ? 'Başlangıç noktası' : 'Varış noktası')}</Text>
        <Text style={[styles.name, styles.value]} numberOfLines={1}>{tx(r[key].name)}</Text><Ionicons name="chevron-down" size={15} color={tone.accent} />
      </Pressable>)}
      {picking ? <SpotPicker key={picking} value={r[picking]} here={picking === 'from' ? here : undefined} onChange={(spot: Spot) => change({ [picking]: spot, named: true })} /> : null}
      {r.kind === 'plan' ? <>
        <Step label={t('Gün sayısı')} value={r.days} max={5} onChange={(days) => change({ days })} />
        <Step label={t('Günlük durak')} value={r.count} max={8} onChange={(count) => change({ count })} />
        <View style={styles.chips}>{(['Karışık', 'Tarih', 'Doğa', 'Müze', 'Manzara'] as const).map((interest) => <Pressable key={interest} accessibilityRole="button"
          accessibilityState={{ selected: r.interest === interest }} onPress={() => change({ interest })} style={[styles.chip, interest === r.interest && styles.selected]}>
          <Text style={styles.action}>{t(interest)}</Text></Pressable>)}</View>
      </> : null}
      {r.kind === 'stay' ? null : <View style={styles.modes}>{(['Araç', 'Yaya'] as const).map((mode) => <Pressable key={mode} accessibilityRole="button" accessibilityState={{ selected: mode === r.mode }}
        onPress={() => change({ mode })} style={[styles.mode, mode === r.mode && styles.selected]}>
        <Ionicons name={mode === 'Araç' ? 'car-outline' : 'walk-outline'} color={tone.accent} size={18} /><Text style={styles.action}>{t(mode)}</Text>
      </Pressable>)}</View>}
    </View>
    {note ? <Text accessibilityLiveRegion="polite" style={styles.note}>{note}</Text> : null}
    <TravelButton icon="sparkles" title={t(r.kind === 'plan' ? 'Plan oluştur' : r.kind === 'stay' ? 'Konaklama bul' : 'Rota hesapla')} onPress={() => onRun(r)} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  wrap: { gap: 13, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 },
  flex: { flex: 1 },
  cover: { height: 150, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden' },
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  caption: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', padding: 18, gap: 10 },
  heading: { color: '#FFFFFF', fontSize: 20, lineHeight: 26, fontWeight: '800' },
  card: { padding: 15, gap: 10, borderRadius: 23, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  tall: { minHeight: 44 },
  name: { color: tone.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  value: { flexShrink: 1 },
  count: { minWidth: 18, color: tone.ink, fontSize: 16, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  meta: { color: tone.muted, fontSize: 14, lineHeight: 19 },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tone.soft },
  off: { opacity: 0.35 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 18, borderCurve: 'continuous', backgroundColor: tone.soft, borderWidth: 1, borderColor: 'transparent' },
  selected: { backgroundColor: '#E7DFFF', borderColor: '#C1ACFA' },
  action: { color: tone.accent, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  modes: { flexDirection: 'row', gap: 7 },
  mode: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 18, borderCurve: 'continuous', backgroundColor: tone.soft, borderWidth: 1, borderColor: 'transparent' },
  note: { color: tone.danger, fontSize: 14, lineHeight: 19, textAlign: 'center' },
});
