import { Platform, StyleSheet, View } from 'react-native';
import { Glass, useGlassMode } from '../Glass';
import { nav } from './navTheme';

/*
 * NAVİGASYON CAMI (3 Aralık 2026, "bütün uygulamaya Liquid Glass").
 * Manevra kartı, alt yolculuk paneli ve düğme grupları haritanın üstünde yüzen işlev katmanı: iOS 26'da koyu
 * Liquid Glass, üstünde yoğun koyu ton. Ton sürüşte okunurluk için: beyaz yazı arkadaki harita ne olursa olsun
 * yüksek kontrastta kalır (HIG: metinli yüzeyde "regular" cam; parlak zeminde koyultma katmanı).
 * "Saydamlığı azalt" / "Kontrastı artır" açıkken opak yüzey. Android'de cam yok (platform dili): yüzeyin kendi
 * opak rengi kalır (`navSurfaceBackground`), bu bileşen hiçbir şey çizmez.
 */
export const navSurfaceBackground = Platform.OS === 'android' ? nav.surface : 'transparent';

export function NavGlass({ radius }: { radius: number }) {
  const mode = useGlassMode();
  if (Platform.OS === 'android') return null;
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  if (mode === 'solid') return <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, { backgroundColor: nav.surface }]} />;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
    <Glass pointerEvents="none" dark radius={radius} style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, { backgroundColor: nav.glassTint }]} />
  </View>;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
