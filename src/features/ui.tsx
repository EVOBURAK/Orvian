import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { Glass } from '../components/Glass';
import { colors, radius, spacing, type } from '../theme';

/** Araçlarda ortak giriş alanı: cam zemin, etiket yer tutucu. */
export function Field({ label, multiline, style, ...props }: TextInputProps & { label: string }) {
  return <View style={[toolStyles.field, multiline && toolStyles.fieldMulti]}>
    <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
    <TextInput {...props} multiline={multiline} placeholder={label} accessibilityLabel={label} placeholderTextColor={colors.muted}
      style={[toolStyles.input, multiline && toolStyles.inputMulti, style]} />
  </View>;
}

export function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return <View style={[toolStyles.stat, accent && toolStyles.statAccent]}>
    {accent ? null : <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />}
    <Text style={[toolStyles.statValue, accent && toolStyles.onDark]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={[toolStyles.statLabel, accent && toolStyles.onDarkMuted]}>{label}</Text>
  </View>;
}

export const toolStyles = StyleSheet.create({
  stack: { gap: spacing.sm, paddingBottom: spacing.lg },
  card: { padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  label: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  eyebrow: { ...type.eyebrow, color: colors.green },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  field: { minHeight: 48, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'center' },
  fieldMulti: { minHeight: 110 },
  input: { fontSize: 16, color: colors.ink, paddingHorizontal: spacing.md, paddingVertical: 12 },
  inputMulti: { minHeight: 110, textAlignVertical: 'top' },
  statRow: { flexDirection: 'row', gap: spacing.xs },
  stat: { flex: 1, minHeight: 78, padding: spacing.sm, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'center' },
  statAccent: { backgroundColor: colors.greenDark },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 2 },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: colors.onDarkMuted },
});
