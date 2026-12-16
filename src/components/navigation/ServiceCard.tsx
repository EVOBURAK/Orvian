import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { formatDistance } from '../../i18n/routeUnits';
import { haptics } from '../../services/haptics';
import { serviceMeta } from '../../services/roadServices';
import type { RoadService } from '../../services/roadServices';
import { colors, radius, spacing } from '../../theme';
import { Rise, SpringPressable } from '../motion';

import { t, tx } from '../../i18n';
/**
 * YOL ÜSTÜ HİZMET KARTI (1 Aralık 2026): haritada ya da panelde bir benzinliğe, lokantaya, mola yerine veya şarj
 * noktasına dokununca açılır (eskiden harita yalnız oraya kayıyordu, hiçbir seçenek yoktu).
 *  - Ne olduğu: marka/ad, tür, "12 km ileride · yoldan 300 m", yakıt türleri, açılış saatleri, mutfak.
 *  - Ne yapılır: Durak ekle (navigasyonda rota hemen yeniden hesaplanır), Buraya git (planlamada varış olur),
 *    telefonu varsa Ara.
 */
export function ServiceCard({ service, added, along, night, onAdd, onDestination, onClose }: {
  service: RoadService; added: boolean; along?: number; night: boolean;
  onAdd: () => void; onDestination?: () => void; onClose: () => void;
}) {
  const meta = serviceMeta[service.kind];
  const ahead = along === undefined ? undefined : service.alongMeters - along;
  const where = [
    ahead === undefined ? undefined : ahead < -50 ? 'Geride kaldı' : ahead < 150 ? 'Şimdi yanında' : formatDistance(ahead) + ' ileride',
    service.offsetMeters > 60 ? 'yoldan ' + formatDistance(service.offsetMeters) : 'yol kenarında',
  ].filter(Boolean).join(' · ');
  const facts = [
    service.fuels?.length ? service.fuels.join(', ') : undefined,
    service.cuisine ? service.cuisine + (service.local ? ' · yöresel' : '') : service.local ? 'Yöresel lezzet' : undefined,
    service.openingHours ? (service.openingHours === '24/7' ? '7/24 açık' : service.openingHours) : undefined,
  ].filter(Boolean) as string[];
  const title = service.brand && service.brand !== service.name ? service.brand : service.name;
  const subtitle = service.brand && service.brand !== service.name ? service.name : meta.label;

  return <Rise><View style={[styles.card, night && styles.cardNight]} accessibilityLiveRegion="polite">
    <View style={styles.head}>
      <View style={[styles.icon, { backgroundColor: meta.color }]}><Ionicons name={meta.icon} size={22} color={colors.onDark} /></View>
      <View style={styles.flex}>
        <Text style={[styles.title, night && styles.onDark]} numberOfLines={1}>{tx(title)}</Text>
        <Text style={[styles.sub, night && styles.onDarkMuted]} numberOfLines={1}>{tx(subtitle)}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kartı kapat')} hitSlop={10} onPress={onClose} style={[styles.close, night && styles.closeNight]}>
        <Ionicons name="close" size={18} color={night ? colors.onDarkMuted : colors.muted} />
      </Pressable>
    </View>
    <View style={styles.whereRow}>
      <Ionicons name="navigate-circle" size={16} color={night ? '#FFFFFF' : '#151515'} />
      <Text style={[styles.where, night && styles.onDark]} numberOfLines={1}>{tx(where)}</Text>
    </View>
    {facts.length ? <View style={styles.facts}>{facts.map((fact) => <Text key={fact} style={[styles.fact, night && styles.factNight]} numberOfLines={1}>{tx(fact)}</Text>)}</View> : null}
    <View style={styles.actions}>
      <SpringPressable accessibilityRole="button" accessibilityState={{ selected: added }} disabled={added}
        onPress={() => { haptics.success(); onAdd(); }} style={[styles.primary, added && styles.primaryDone]}>
        <Ionicons name={added ? 'checkmark' : 'add'} size={18} color={colors.onDark} />
        <Text style={styles.primaryText}>{added ? 'Durak eklendi' : 'Durak ekle'}</Text>
      </SpringPressable>
      {onDestination ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onDestination(); }} style={[styles.secondary, night && styles.secondaryNight]}>
        <Ionicons name="flag" size={16} color={night ? colors.onDark : colors.ink} />
        <Text style={[styles.secondaryText, night && styles.onDark]}>{t('Buraya git')}</Text>
      </Pressable> : null}
      {service.phone ? <Pressable accessibilityRole="button" accessibilityLabel={'Ara: ' + service.phone}
        onPress={() => { void Linking.openURL('tel:' + service.phone!.replace(/[^\d+]/g, '')).catch(() => undefined); }} style={[styles.round, night && styles.secondaryNight]}>
        <Ionicons name="call" size={17} color={night ? colors.onDark : colors.ink} />
      </Pressable> : null}
    </View>
  </View></Rise>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: colors.onDarkMuted },
  card: { padding: spacing.md, gap: 10, borderRadius: radius.xl, backgroundColor: colors.surface,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  cardNight: { backgroundColor: '#101011F5' },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 1 },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperDeep },
  closeNight: { backgroundColor: '#FFFFFF1A' },
  whereRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  where: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, fontSize: 12, fontWeight: '600', color: colors.ink, backgroundColor: colors.paperDeep },
  factNight: { color: colors.onDark, backgroundColor: '#FFFFFF14' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  primary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, borderRadius: 16, backgroundColor: '#19191B' },
  primaryDone: { backgroundColor: '#414144' },
  primaryText: { fontSize: 16, fontWeight: '800', color: colors.onDark },
  secondary: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.paperDeep },
  secondaryNight: { backgroundColor: '#FFFFFF1A' },
  secondaryText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  round: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperDeep },
});
