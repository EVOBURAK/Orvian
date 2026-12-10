import { Platform, StyleSheet, View } from 'react-native';
import { Glass, useGlassMode } from '../Glass';
import { navNight, useNavigationPalette } from './navTheme';

export const navSurfaceBackground = 'transparent';

/** Manevra ve süre metni opak. Yalnız yüzen araç düğmeleri cam kullanır. */
export function NavGlass({ radius, material = 'solid' }: { radius: number; material?: 'solid' | 'glass' }) {
  const palette = useNavigationPalette();
  if (material === 'solid' || Platform.OS === 'android') return <View pointerEvents="none"
    style={[StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'continuous', backgroundColor: palette.surface }]} />;
  return <FloatingGlass radius={radius} />;
}

function FloatingGlass({ radius }: { radius: number }) {
  const palette = useNavigationPalette();
  const mode = useGlassMode();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  if (mode === 'solid') return <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, { backgroundColor: palette.surface }]} />;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
    <Glass pointerEvents="none" dark={palette === navNight} radius={radius} style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.glassTint }]} />
  </View>;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
