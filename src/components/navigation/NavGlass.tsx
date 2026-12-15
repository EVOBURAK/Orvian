import { Platform, StyleSheet, View } from 'react-native';
import { Glass, useGlassMode } from '../Glass';
import { useNavigationPalette } from './navTheme';

import { LinearGradient } from 'expo-linear-gradient';

export const navSurfaceBackground = 'transparent';

// One shared optical treatment. Avoid capturing the moving map on every Android frame.
export function NavGlass({ radius }: { radius: number; material?: 'solid' | 'glass' }) {
  const palette = useNavigationPalette();
  const mode = useGlassMode();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  const native = Platform.OS === 'ios' && mode !== 'solid';
  const tint = native ? palette.glassTint : mode==='solid' && Platform.OS==='ios' ? palette.surface : '#080809EB';
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
    {native ? <Glass pointerEvents="none" dark radius={radius} style={StyleSheet.absoluteFill} /> : null}
    <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
    <LinearGradient start={{x:.12,y:0}} end={{x:.36,y:1}} colors={['#FFFFFF15','#FFFFFF04','#FFFFFF00']} style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, shape, styles.rim]} />
  </View>;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  rim: { borderWidth: 1, borderColor: '#FFFFFF25', borderTopColor:'#FFFFFF49' },
});
