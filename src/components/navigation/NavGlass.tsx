import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { Platform, StyleSheet, View } from 'react-native';
import { Glass, useGlassMode } from '../Glass';
import { navNight, useNavigationPalette } from './navTheme';

import { LinearGradient } from 'expo-linear-gradient';

const shineDark = [pin('#FFFFFF15'), pin('#FFFFFF04'), pin('#FFFFFF00')] as const;
const shineLight = [pin('#FFFFFFB3'), pin('#FFFFFF40'), pin('#FFFFFF00')] as const;

export const navSurfaceBackground = 'transparent';

// One shared optical treatment. Avoid capturing the moving map on every Android frame.
export function NavGlass({ radius }: { radius: number; material?: 'solid' | 'glass' }) {
  const palette = useNavigationPalette();
  const mode = useGlassMode();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  const dark = palette === navNight;
  const native = Platform.OS === 'ios' && mode !== 'solid';
  const tint = native ? palette.glassTint : mode==='solid' && Platform.OS==='ios' ? palette.surface : palette.panel;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
    {native ? <Glass pointerEvents="none" dark={dark} radius={radius} style={StyleSheet.absoluteFill} /> : null}
    <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
    <LinearGradient start={{x:.12,y:0}} end={{x:.36,y:1}} colors={dark ? shineDark : shineLight} style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, shape, styles.rim, !dark && styles.rimLight]} />
  </View>;
}

const styles = PinnedStyles.create({
  clip: { overflow: 'hidden' },
  rim: { borderWidth: 1, borderColor: '#FFFFFF25', borderTopColor: '#FFFFFF49' },
  rimLight: { borderColor: '#15171C17', borderTopColor: '#FFFFFF' },
});
