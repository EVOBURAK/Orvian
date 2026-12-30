import { Ionicons } from '@react-native-vector-icons/ionicons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { groupName, isMember, type Group } from '../../services/social/groups';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/** Paylaşımı kim görecek: herkes, arkadaşlar ya da üyesi olduğun bir grup (`group:<kimlik>`). */
export type Audience = 'public' | 'friends' | `group:${string}`;

export function AudiencePicker({ value, groups, onChange }: { value: Audience; groups: readonly Group[]; onChange: (value: Audience) => void }) {
  const options: { id: Audience; label: string; icon: IconName }[] = [
    { id: 'public', label: t('Herkes'), icon: 'earth-outline' }, { id: 'friends', label: t('Arkadaşlar'), icon: 'people-outline' },
    ...groups.filter(isMember).map((group) => ({ id: `group:${group.id}` as const, label: groupName(group), icon: 'people-circle-outline' as const })),
  ];
  return <View style={styles.box}>
    <Text style={styles.label}>{t('Kimler görsün?')}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.row} accessibilityRole="radiogroup">
      {options.map(({ id, label, icon }) => {
        const selected = value === id;
        return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={label} onPress={() => { haptics.selection(); onChange(id); }}
          style={({ pressed }) => [styles.chip, selected ? liquid.primary : liquid.quiet, pressed && styles.pressed]}>
          <Ionicons name={icon} size={17} color={selected ? '#FFFFFF' : travel.pine} />
          <Text style={[styles.text, selected && styles.on]} numberOfLines={1}>{label}</Text>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  box: { gap: 9 },
  label: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  bleed: { marginHorizontal: -20 },
  row: { gap: 8, paddingHorizontal: 20, paddingBottom: 6 },
  chip: { maxWidth: 230, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, borderRadius: 22 },
  text: { flexShrink: 1, color: travel.pine, fontSize: 15, fontWeight: '700' },
  on: { color: '#FFFFFF' },
  pressed: { opacity: 0.7 },
});
