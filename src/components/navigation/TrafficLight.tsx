import { PinnedStyles } from '../../appearance/pinned';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

/** Küçük trafik lambası simgesi (Ionicons'ta yok): koyu gövde, kırmızı-sarı-yeşil. `lit` hangisinin parlak olacağı. */
export const TrafficLight = memo(function TrafficLight({ size = 18, lit = 'all' }: { size?: number; lit?: 'red' | 'amber' | 'green' | 'all' }) {
  const lamp = size * 0.27;
  const colors = { red: '#FF4D4D', amber: '#FFC23D', green: '#38D27A' } as const;
  return <View style={[styles.body, { width: size * 0.5, height: size, borderRadius: size * 0.16, paddingVertical: size * 0.06 }]}>
    {(['red', 'amber', 'green'] as const).map((name) => <View key={name} style={{ width: lamp, height: lamp, borderRadius: lamp / 2,
      backgroundColor: colors[name], opacity: lit === 'all' || lit === name ? 1 : 0.28 }} />)}
  </View>;
});

const styles = PinnedStyles.create({
  body: { alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#1B1F27', borderWidth: 1, borderColor: '#FFFFFFCC' },
});
