import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { JellyGlyph } from '../JellyIcon';
import { Pressable } from '../Pressable';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { travel } from '../TravelUI';

import { tx } from '../../i18n';
import { PlusBadge } from '../PlusBadge';
export { TravelTabs as TripTabs } from '../TravelUI';

export function TripActionRow({ icon, title, onPress, divided, plus }: { icon: IconName; title: string; onPress: () => void; divided?: boolean; /** Yalnız Orvian Plus'ta. */ plus?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} onPress={onPress}
      style={({ pressed }) => [styles.row, divided && styles.divided, pressed && styles.pressed]}>
      <View style={styles.icon}><JellyGlyph name={icon} size={21} color={travel.ink} /></View>
      <Text style={styles.rowText}>{tx(title)}</Text>
      {plus ? <PlusBadge size={18} /> : null}
      <Ionicons name="chevron-forward" size={16} color={travel.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.78 },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: travel.subtle },
  rowText: { flex: 1, color: travel.ink, fontSize: 15, fontWeight: '600' },
});
