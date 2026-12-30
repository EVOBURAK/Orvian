import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../i18n';
import { formatDistance, formatDuration } from '../../i18n/routeUnits';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/*
 * YOL SEÇENEKLERİ (30 Aralık 2026): eskiden yana kayan küçük kartlardı, üçüncü yol ekranın dışında kalıyordu. Şimdi alt
 * alta: süre ve mesafe aynı hizada okunur, farkı yaratan bilgi (ücretli, toprak, yürüyüş) rozet olarak yanında durur.
 */
export type RouteChoice = {
  id: string;
  label: string;
  seconds: number;
  meters: number;
  /** En iyi yolla arasındaki fark ("+4 dk"); ilk yolda boş. */
  delta?: string;
  recommended?: string;
  toll?: boolean;
  unpaved?: number;
  walk?: number;
};

export function RouteChoices({ items, active, onSelect, busy }: { items: RouteChoice[]; active: number; onSelect: (index: number) => void; busy?: boolean }) {
  const quickest = Math.min(...items.map((item) => item.seconds));
  const shortest = Math.min(...items.map((item) => item.meters));
  return <View style={styles.list} accessibilityRole="radiogroup">
    {items.map((item, index) => {
      const selected = index === active;
      const badges: Array<{ icon: IconName; text: string; tone: 'good' | 'warn' | 'plain' }> = [];
      if (item.recommended) badges.push({ icon: 'sparkles', text: tx(item.recommended), tone: 'good' });
      else if (items.length > 1 && item.seconds === quickest) badges.push({ icon: 'flash', text: t('En hızlı'), tone: 'plain' });
      if (items.length > 1 && item.meters === shortest) badges.push({ icon: 'git-commit-outline', text: t('En kısa'), tone: 'plain' });
      if (item.toll) badges.push({ icon: 'card', text: t('Ücretli'), tone: 'warn' });
      else if (item.toll === false) badges.push({ icon: 'checkmark', text: t('Ücretsiz'), tone: 'plain' });
      if (item.unpaved) badges.push({ icon: 'trail-sign', text: t('{d} toprak yol', { d: formatDistance(item.unpaved) }), tone: 'warn' });
      if (item.walk) badges.push({ icon: 'walk', text: t('son {d} yürüyerek', { d: formatDistance(item.walk) }), tone: 'warn' });
      return <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
        accessibilityLabel={[tx(item.label), formatDuration(item.seconds), formatDistance(item.meters), ...badges.map((badge) => badge.text)].join(', ')}
        onPress={() => { if (selected) return; haptics.selection(); onSelect(index); }}
        style={({ pressed }) => [styles.row, index > 0 && styles.divider, selected && styles.rowOn, pressed && styles.pressed]}>
        <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
        <View style={styles.flex}>
          <View style={styles.head}>
            <Text style={styles.time}>{formatDuration(item.seconds)}</Text>
            {item.delta ? <Text style={styles.delta}>{item.delta}</Text> : null}
            <Text style={styles.distance}>{formatDistance(item.meters)}</Text>
          </View>
          <Text style={styles.label} numberOfLines={1}>{tx(item.label)}</Text>
          {badges.length ? <View style={styles.badges}>{badges.map((badge) => <View key={badge.icon} style={[styles.badge, badge.tone === 'good' && styles.badgeGood, badge.tone === 'warn' && styles.badgeWarn]}>
            <Ionicons name={badge.icon} size={12} color={badge.tone === 'warn' ? '#9A4A12' : badge.tone === 'good' ? travel.pine : travel.muted} />
            <Text style={[styles.badgeText, badge.tone === 'good' && styles.badgeTextGood, badge.tone === 'warn' && styles.badgeTextWarn]} numberOfLines={1}>{badge.text}</Text>
          </View>)}</View> : null}
        </View>
      </Pressable>;
    })}
    {busy ? <View style={[styles.row, styles.divider, styles.busy]}>
      <View style={styles.radio} />
      <Text accessibilityLiveRegion="polite" style={styles.label}>{t('Alternatif yollar aranıyor…')}</Text>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  list: { borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  rowOn: { backgroundColor: travel.subtle },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  busy: { minHeight: 46, opacity: 0.7 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#CBBDE2', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: travel.pine },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: travel.pine },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 7 },
  time: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4, color: travel.ink, fontVariant: ['tabular-nums'] },
  delta: { fontSize: 13, fontWeight: '700', color: travel.muted },
  distance: { marginLeft: 'auto', fontSize: 14, fontWeight: '700', color: travel.muted, fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, lineHeight: 18, color: travel.muted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9, backgroundColor: travel.ice, maxWidth: '100%' },
  badgeGood: { backgroundColor: travel.mint },
  badgeWarn: { backgroundColor: '#FCEFE3' },
  badgeText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '700', color: travel.muted },
  badgeTextGood: { color: travel.pine },
  badgeTextWarn: { color: '#9A4A12' },
  pressed: { opacity: 0.65 },
});
