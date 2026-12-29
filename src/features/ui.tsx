import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import type { TextInputProps } from 'react-native';
import { TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';

import { tx } from '../i18n';
export function Field({ label, multiline, style, ...props }: TextInputProps & { label: string }) {
  return <TextInput {...props} multiline={multiline} placeholder={tx(label)} accessibilityLabel={tx(label)}
    placeholderTextColor={travel.muted} style={[toolStyles.field, multiline && toolStyles.fieldMulti, style]} />;
}

export function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return <TravelPanel style={[toolStyles.stat, accent && toolStyles.statAccent]}>
    <Text style={toolStyles.statValue} numberOfLines={1} adjustsFontSizeToFit>{tx(value)}</Text>
    <Text style={toolStyles.statLabel}>{tx(label)}</Text>
  </TravelPanel>;
}

export function ToolChoice({ label, selected, onPress, icon }: {
  label: string; selected: boolean; onPress: () => void; icon?: IconName;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} accessibilityState={{ selected }}
    onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [toolStyles.choice, selected && toolStyles.choiceSelected, pressed && toolStyles.pressed]}>
    {selected ? <TravelMaterial radius={16} /> : null}
    {icon ? <Ionicons name={icon} size={16} color={selected ? travel.pine : travel.ink} /> : null}
    <Text style={[toolStyles.choiceLabel, selected && toolStyles.choiceLabelSelected]}>{tx(label)}</Text>
  </Pressable>;
}

export const toolStyles = StyleSheet.create({
  stack: { gap: 13, paddingBottom: 18 },
  card: { padding: 14, gap: 11, borderRadius: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  label: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '600', color: travel.ink },
  itemTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: travel.ink },
  muted: { fontSize: 13, lineHeight: 18, color: travel.muted },
  eyebrow: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: travel.muted },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: travel.line },
  field: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFFCC',
    fontSize: 16, color: travel.ink, paddingHorizontal: 12, paddingVertical: 10 },
  fieldMulti: { minHeight: 104, textAlignVertical: 'top' },
  choice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderRadius: 16, borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFFA6', paddingHorizontal: 11, paddingVertical: 6 },
  choiceSelected: { backgroundColor: travel.mint, borderColor: travel.accent },
  choiceLabel: { flexShrink: 1, color: travel.ink, fontSize: 13, fontWeight: '600' },
  choiceLabelSelected: { color: travel.pine, fontWeight: '700' },
  pressed: { opacity: 0.65 },
  statRow: { flexDirection: 'row', gap: 7 },
  stat: { flex: 1, minWidth: 0, minHeight: 72, padding: 9, borderRadius: 18, justifyContent: 'center', gap: 3 },
  statAccent: { borderColor: '#B3A7C7' },
  statValue: { fontSize: 19, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600', color: travel.muted },
});
