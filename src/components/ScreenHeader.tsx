import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { IconName } from '../icons';
import { colors, spacing } from '../theme';

import { tx } from '../i18n';
type Props = {
  eyebrow: string;
  title: string;
  actionIcon?: IconName;
  onAction?: () => void;
};

export function ScreenHeader({ eyebrow, title, actionIcon, onAction }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <Text style={styles.eyebrow}>{eyebrow.toLocaleUpperCase('tr-TR')}</Text>
        <Text style={styles.title}>{tx(title)}</Text>
      </View>
      {actionIcon ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.action}>
          <Ionicons name={actionIcon} size={20} color={colors.ink} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  copy: { flex: 1 },
  eyebrow: { color: colors.green, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 4 },
  title: { color: colors.ink, fontSize: 25, lineHeight: 30, fontWeight: '700', letterSpacing: -0.5 },
  action: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
