import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { TravelMaterial, travel } from '../TravelUI';

export function TripTabs<T extends string>({ values, value, onChange }: {
  values: readonly T[]; value: T; onChange: (next: T) => void;
}) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      <TravelMaterial radius={25} />
      {values.map((option) => {
        const selected = value === option;
        return <Pressable key={option} accessibilityRole="tab" accessibilityState={{ selected }}
          onPress={() => { haptics.selection(); onChange(option); }}
          style={({ pressed }) => [styles.tab, selected && styles.activeTab, pressed && styles.pressed]}>
          <Text style={[styles.tabText, selected && styles.activeText]}>{option}</Text>
        </Pressable>;
      })}
    </View>
  );
}

export function TripActionRow({ icon, title, onPress, divided }: { icon: IconName; title: string; onPress: () => void; divided?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => [styles.row, divided && styles.divided, pressed && styles.pressed]}>
      <View style={styles.icon}><Ionicons name={icon} size={21} color={travel.ink} /></View>
      <Text style={styles.rowText}>{title}</Text>
      <Ionicons name="chevron-forward" size={16} color={travel.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.78 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 25 },
  tab: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6,
    alignItems: 'center', justifyContent: 'center', borderRadius: 21, borderWidth: 1, borderColor: 'transparent' },
  activeTab: { backgroundColor: travel.mint, borderColor: '#FFFFFFCC' },
  tabText: { color: travel.muted, fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  activeText: { color: travel.ink, fontWeight: '700' },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: travel.subtle },
  rowText: { flex: 1, color: travel.ink, fontSize: 15, fontWeight: '600' },
});
