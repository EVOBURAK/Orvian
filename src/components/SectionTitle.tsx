import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '../theme';

import { tx } from '../i18n';
export function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{tx(title)}</Text>
      {detail ? <Text style={styles.detail}>{tx(detail)}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: spacing.md, marginTop: spacing.xl },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  detail: { color: colors.muted, fontSize: 12, fontWeight: '600' },
});
