import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { t, tn, tx } from '../../i18n';
import { ltr } from '../../i18n/direction';
import { haptics } from '../../services/haptics';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { ProvinceMap } from './ProvinceMap';

const PAD = 18;
const TOTAL = 81;
/** 81 il yolculuğunun durakları; 81 il sayfası da bunları kullanır. */
export const journeyStages = [
  { title: 'Kâşif', from: 0, scene: 'wave', icon: 'compass' },
  { title: 'Fotoğrafçı', from: 3, scene: 'camera', icon: 'camera' },
  { title: 'Dağcı', from: 10, scene: 'summit', icon: 'trail-sign' },
  { title: 'Pilot', from: 25, scene: 'flight', icon: 'airplane' },
  { title: 'Usta gezgin', from: 81, scene: 'shield', icon: 'trophy' },
] as const;
export const stageAt = (count: number) => journeyStages.filter((stage) => stage.from <= count).length - 1;

/**
 * "Türkiye'de ziyaretlerin" (29 Aralık 2026'da yeniden çizildi): gerçek il haritası, açtığın iller boyanır. Dokununca
 * 81 il sayfası açılır; bulunduğun ilin kilidi orada açılır.
 */
export const TravelMap = memo(function TravelMap({ provinces, width, onOpen }: {
  /** Son açılan başta. */ provinces: readonly { plate: number; name: string }[]; width: number; onOpen: () => void;
}) {
  const plates = useMemo(() => provinces.map((item) => item.plate), [provinces]);
  const count = provinces.length;
  const stage = stageAt(count);
  const [now, next] = [journeyStages[stage], journeyStages[stage + 1]];
  const fill = next ? (count - now.from) / (next.from - now.from) : 1;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Türkiye’de ziyaretlerin') + ', ' + count + ' ' + t('/ 81 il')}
    onPress={() => { haptics.selection(); onOpen(); }} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.top}>
      <View style={styles.flex}>
        <Text style={styles.title}>{t('Türkiye’de ziyaretlerin')}</Text>
        <Text style={styles.count}>{count}<Text style={styles.of}> {t('/ 81 il')}</Text></Text>
      </View>
      <View style={styles.stage}>
        <Ionicons name={now.icon} size={16} color={travel.pine} />
        <Text style={styles.stageText}>{t(now.title)}</Text>
      </View>
    </View>
    <View style={styles.map}><ProvinceMap open={plates} width={width - PAD * 2 + 12} /></View>
    <View style={styles.rail}><View style={[styles.railFill, { width: `${Math.max(count ? 4 : 0, fill * 100)}%` }]} /></View>
    <Text style={styles.next}>{next ? tn('{n} il sonra {title}', next.from - count, { title: t(next.title) }) : t('{n} / {total} il', { n: TOTAL, total: TOTAL })}</Text>
    {count ? <View style={styles.recent}>
      {provinces.slice(0, 3).map((item) => <View key={item.plate} style={styles.pill}>
        <Ionicons name="lock-open" size={12} color={travel.pine} /><Text style={styles.pillText} numberOfLines={1}>{tx(item.name)}</Text>
      </View>)}
      {count > 3 ? <Text style={styles.more}>{ltr('+' + (count - 3))}</Text> : null}
    </View> : null}
    <View style={styles.action}>
      <Ionicons name={count ? 'map' : 'lock-open'} size={17} color={travel.pine} />
      <Text style={styles.actionText}>{t(count ? 'İlleri ve kilitleri gör' : 'İlk ilinin kilidini aç')}</Text>
    </View>
  </Pressable>;
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.86 },
  card: { borderRadius: 30, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line, padding: PAD, boxShadow: '0px 10px 30px #1C103514' },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { color: travel.muted, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  count: { color: travel.ink, fontSize: 50, lineHeight: 57, fontWeight: '900', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  of: { color: travel.muted, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  stage: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: travel.mint },
  stageText: { color: travel.pine, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  map: { alignItems: 'center', marginTop: 8, marginBottom: 14, marginHorizontal: -6 },
  rail: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: dual('#E9E3F6', '#2E2449') },
  railFill: { height: 8, borderRadius: 4, backgroundColor: travel.pine },
  next: { color: travel.muted, fontSize: 14, lineHeight: 19, fontWeight: '600', marginTop: 7 },
  recent: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 13 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingHorizontal: 11, borderRadius: 15, backgroundColor: travel.mint, maxWidth: 150 },
  pillText: { flexShrink: 1, color: travel.ink, fontSize: 13.5, lineHeight: 18, fontWeight: '700' },
  more: { color: travel.muted, fontSize: 14, fontWeight: '800', paddingHorizontal: 3 },
  action: { ...liquid.quiet, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: 25, borderCurve: 'continuous', marginTop: 16, paddingHorizontal: 14 },
  actionText: { flexShrink: 1, color: travel.pine, fontSize: 16, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
});
