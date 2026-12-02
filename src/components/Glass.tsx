import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import { colors } from '../theme';

export type GlassMode = 'liquid' | 'blur' | 'solid';

function liquidSupported() {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

const LIQUID = liquidSupported();
const GlassPreference = createContext<GlassMode | undefined>(undefined);

/**
 * iOS 26+: gerçek Liquid Glass. Daha eski iOS: sistem bulanıklığı.
 * Android, "Saydamlığı azalt" veya "Kontrastı artır" açıkken: opak yüzey.
 */
function useSystemGlassMode(enabled: boolean): GlassMode {
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [increaseContrast, setIncreaseContrast] = useState(false);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'ios') return;
    let active = true;
    AccessibilityInfo.isReduceTransparencyEnabled().then((value) => { if (active) setReduceTransparency(value); }).catch(() => undefined);
    AccessibilityInfo.isDarkerSystemColorsEnabled().then((value) => { if (active) setIncreaseContrast(value); }).catch(() => undefined);
    const transparency = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduceTransparency);
    const contrast = AccessibilityInfo.addEventListener('darkerSystemColorsChanged', setIncreaseContrast);
    return () => { active = false; transparency.remove(); contrast.remove(); };
  }, [enabled]);
  // "Saydamlığı azalt" veya "Kontrastı artır" açıksa cam yerine net kenarlı opak yüzey.
  if (Platform.OS !== 'ios' || reduceTransparency || increaseContrast) return 'solid';
  return LIQUID ? 'liquid' : 'blur';
}

export function GlassPreferences({ children }: PropsWithChildren) {
  const mode = useSystemGlassMode(true);
  return <GlassPreference.Provider value={mode}>{children}</GlassPreference.Provider>;
}

export function useGlassMode(): GlassMode {
  const shared = useContext(GlassPreference);
  const fallback = useSystemGlassMode(shared === undefined);
  return shared ?? fallback;
}

type GlassProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  /** Camın üzerine hafif renk. */
  tint?: ColorValue;
  /** Dokununca cam parlar ve esner (yalnızca Liquid Glass). */
  interactive?: boolean;
  /** Koyu zemin üstünde (fotoğraf, harita) açık metin için. */
  dark?: boolean;
  /** Daha şeffaf "clear" cam. Görsellerin üstünde iyi durur. */
  clear?: boolean;
  /** iOS 26 "belirgin cam" (glassProminent): ana düğmeler. Eski iOS'ta da renk koyu kalır ki beyaz yazı okunsun. */
  prominent?: boolean;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  radius?: number;
}>;

/**
 * iOS, cam efektini görünüm ilk çizildiğinde kurar; o an bir üst görünüm saydamlık animasyonunun
 * ortasındaysa (sekme/sayfa geçişi) cam hiç görünmez ve öyle kalır. Güvenlik ağı olarak cam,
 * belirdikten kısa süre sonra bir kez yeniden kurulur.
 */
function useSettledKey(enabled: boolean) {
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setTimeout(() => setKey(1), 450);
    return () => clearTimeout(timer);
  }, [enabled]);
  return key;
}

export function Glass({ style, tint, interactive, dark, clear, prominent, pointerEvents, radius, children }: GlassProps) {
  const mode = useGlassMode();
  // Yalnızca içi boş (arka plan katmanı) camlar: içerik yeniden kurulmasın, animasyonlar tekrar oynamasın.
  const settled = useSettledKey(mode === 'liquid' && children == null);
  if (mode === 'liquid') {
    // "Etkileşimli" cam (isInteractive) iOS 26'da dokunuşları camın kendisi yakalar; içindeki düğmelere
    // dokunuş ulaşmayabiliyor (haritadaki kontroller çalışmıyordu). Bu yüzden kapalı: düğmeler kendi yaylı
    // basma geri bildirimini veriyor. `interactive` prop'u uyumluluk için kabul edilir ama kullanılmaz.
    void interactive;
    const shape = radius === undefined ? undefined : { borderRadius: radius, borderCurve: 'continuous' as const };
    const glass = <GlassView key={settled} pointerEvents={pointerEvents} style={[styles.base, pointerEvents === 'none' ? StyleSheet.absoluteFill : style, shape]}
      glassEffectStyle={clear ? 'clear' : 'regular'} tintColor={tint} isInteractive={false} colorScheme={dark ? 'dark' : 'light'}>{children}</GlassView>;
    // Yalnızca arka plan katmanı olan camlar, dokunuşu kesinlikle geçiren düz bir görünümün içinde.
    return pointerEvents === 'none' ? <View pointerEvents="none" style={[styles.base, style]}>{glass}</View> : glass;
  }
  if (mode === 'blur') {
    return <View pointerEvents={pointerEvents} style={[styles.base, styles.rim, dark && styles.rimDark, style]}>
      <BlurView pointerEvents="none" tint={dark ? 'systemThinMaterialDark' : 'systemChromeMaterialLight'} intensity={dark ? 60 : 80} style={StyleSheet.absoluteFill} />
      {tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: prominent ? 0.92 : 0.35 }]} /> : null}
      {children}
    </View>;
  }
  return <View pointerEvents={pointerEvents} style={[styles.base, styles.clip, dark ? styles.solidDark : styles.solid, style, tint ? { backgroundColor: tint } : null]}>{children}</View>;
}

/** Yakın cam yüzeyleri iOS 26'da birbirine eritir. Diğer sürümlerde sıradan kapsayıcı. */
export function GlassGroup({ spacing = 12, style, children }: PropsWithChildren<{ spacing?: number; style?: StyleProp<ViewStyle> }>) {
  const mode = useGlassMode();
  if (mode === 'liquid') return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style}>{children}</View>;
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden' },
  clip: { overflow: 'hidden' },
  rim: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF99' },
  rimDark: { borderColor: '#FFFFFF40' },
  solid: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  solidDark: { backgroundColor: '#14306B', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF66' },
});
