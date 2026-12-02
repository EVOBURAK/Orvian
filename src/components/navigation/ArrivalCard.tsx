import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDistance, formatDuration } from '../../routing';
import { haptics } from '../../services/haptics';
import { colors, radius, spacing, type } from '../../theme';
import { Glass } from '../Glass';
import { Rise, SpringPressable } from '../motion';

/*
 * VARIŞ (1 Aralık 2026): üstte büyük "Vardın" kartı, altta yolculuk özeti ve eylemler:
 * gittim olarak işaretle (pasaport damgası), çevreyi keşfet (haritada Keşif'e geçer), bitir.
 */
type Props = {
  destination: string;
  tone: string;
  night: boolean;
  trip: { startedAt: number; travelledMeters: number };
  visited?: boolean;
  /** Kısa bilgi satırı (ör. araçla varınca "Park yerin kaydedildi"). */
  note?: string;
  onMarkVisited?: () => void;
  onExplore?: () => void;
  onExit: () => void;
};

export function ArrivalBanner({ destination }: { destination: string }) {
  return <Rise><View style={styles.banner} accessibilityLiveRegion="polite" accessible accessibilityLabel={'Vardın: ' + destination}>
    <View style={styles.flag}><Ionicons name="flag" size={34} color={colors.onDark} /></View>
    <View style={styles.flex}>
      <Text style={styles.bannerTitle}>Vardın</Text>
      <Text style={styles.bannerText} numberOfLines={2}>{destination}</Text>
    </View>
  </View></Rise>;
}

export function ArrivalCard({ tone, night, trip, visited, note, onMarkVisited, onExplore, onExit }: Props) {
  // Süre varış anında donar: eskiden her çizimde Date.now() alınıyor, beklerken ortalama hız düşüyordu.
  const [arrivedAt] = useState(() => Date.now());
  const elapsed = Math.max(0, (arrivedAt - trip.startedAt) / 1000);
  const ink = night ? colors.onDark : colors.ink;
  const muted = night ? colors.onDarkMuted : colors.muted;
  return <Rise><View style={styles.card}>
    <Glass dark={night} pointerEvents="none" style={StyleSheet.absoluteFill} />
    <Text style={[styles.title, { color: ink }]}>Yolculuk özeti</Text>
    <View style={styles.stats}>
      <Stat label="Süre" value={formatDuration(elapsed)} ink={ink} muted={muted} />
      <Stat label="Yol" value={formatDistance(trip.travelledMeters)} ink={ink} muted={muted} />
      <Stat label="Ort. hız" value={elapsed > 60 ? Math.round((trip.travelledMeters / elapsed) * 3.6) + ' km/sa' : '–'} ink={ink} muted={muted} />
    </View>
    {note ? <View style={styles.note}>
      <View style={[styles.noteBadge, { backgroundColor: tone }]}><Text style={styles.noteBadgeText}>P</Text></View>
      <Text style={[styles.noteText, { color: muted }]}>{note}</Text>
    </View> : null}
    <View style={styles.actions}>
      {onMarkVisited ? <Pressable accessibilityRole="button" accessibilityLabel={visited ? 'Gittim olarak işaretlendi' : 'Gittim olarak işaretle'} onPress={() => { haptics.selection(); onMarkVisited(); }}
        style={[styles.secondary, { borderColor: visited ? tone : night ? 'rgba(255,255,255,0.25)' : colors.line }]}>
        <Ionicons name={visited ? 'checkmark-circle' : 'flag-outline'} size={18} color={night ? colors.onDark : tone} />
        <Text style={[styles.secondaryText, { color: night ? colors.onDark : tone }]} numberOfLines={1}>{visited ? 'İşaretlendi' : 'Gittim'}</Text>
      </Pressable> : null}
      {onExplore ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onExplore(); }}
        style={[styles.secondary, { borderColor: night ? 'rgba(255,255,255,0.25)' : colors.line }]}>
        <Ionicons name="compass-outline" size={18} color={night ? colors.onDark : tone} />
        <Text style={[styles.secondaryText, { color: night ? colors.onDark : tone }]} numberOfLines={1}>Çevreyi keşfet</Text>
      </Pressable> : null}
    </View>
    <SpringPressable accessibilityRole="button" onPress={() => { haptics.medium(); onExit(); }} style={[styles.exit, { backgroundColor: tone }]}>
      <Text style={styles.exitText}>Bitir</Text>
    </SpringPressable>
  </View></Rise>;
}

function Stat({ label, value, ink, muted }: { label: string; value: string; ink: string; muted: string }) {
  return <View style={styles.stat}><Text style={[styles.statValue, { color: ink }]}>{value}</Text><Text style={[styles.statLabel, { color: muted }]}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteBadge: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  noteBadgeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  noteText: { flex: 1, fontSize: 14, lineHeight: 19 },
  flex: { flex: 1, minWidth: 0 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.xl, backgroundColor: '#0B7A3E',
    shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  flag: { width: 72, height: 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  bannerTitle: { ...type.display, color: colors.onDark },
  bannerText: { fontSize: 17, fontWeight: '600', color: colors.onDark, marginTop: 2 },
  card: { borderRadius: radius.xl, overflow: 'hidden', padding: spacing.md, gap: spacing.sm },
  title: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.xs },
  secondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, paddingHorizontal: 8, borderRadius: radius.pill, borderWidth: 1.5 },
  secondaryText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  exit: { minHeight: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  exitText: { fontSize: 17, fontWeight: '800', color: colors.onDark },
});
