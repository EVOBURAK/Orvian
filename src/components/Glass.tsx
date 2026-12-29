import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import { cardShadow, material } from '../theme';
import { liquid } from './liquid';
import type { ButtonTone } from './liquid';

/*
 * Orvian Liquid Glass katmanı. Tasarım dilinin kuralları theme.ts'de ("Liquid Glass tasarım dili") yazılı:
 *  - <Glass>: işlev katmanı (içeriğin üstünde yüzen denetimler). iOS 26+ gerçek Liquid Glass, eski iOS bulanık cam,
 *    Android buzlu yüzey, "Saydamlığı azalt"/"Kontrastı artır" açıkken opak.
 *  - <Surface>: içerik katmanı (kart, satır, panel). Cam değil.
 *  - Cam içinde cam yok: <Glass> ve <Surface> çocuklarına hangi katmanda olduklarını bildirir; iç içe cam ya da
 *    içerik kartındaki cam kendiliğinden yarı saydam dolguya döner. Böylece ekranda yalnız en üstteki denetimler
 *    cam olur (Apple: "camı az kullan"), listelerde onlarca cam görünümü kurulmaz.
 */

export type GlassMode = 'liquid' | 'blur' | 'frost' | 'solid';

/**
 * iOS'ta cam, saydamlığı 1'in altında olan bir ebeveynin içinde ilk kez çizilirse görünmez kalır. Camı taşıyan
 * görünümü solarak gösterme: iOS'ta kaydırma/ölçek kullan, solmayı yalnız bu değer doğruyken ekle.
 */
export const canFadeGlass = Platform.OS !== 'ios';

/*
 * Android'de canlı bulanıklık yok: arkadaki ekranın tamamı her karede ikinci kez çiziliyor. Sekme çubuğu yüzünden Keşfet
 * 55 yerine 32 kare/sn kayıyordu, haritada bütün harita iki kez çiziliyordu (25 Aralık 2026, ölçüldü). Buzlu yüzey
 * bunun yerine neredeyse kapalı: altından yazı sızmaz.
 */
function liquidSupported() {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

/** iOS 26+ gerçek Liquid Glass var mı (cihaz ve derleme destekliyor; erişilebilirlik ayarından bağımsız). */
export const liquidGlass = liquidSupported();

type GlassAccess = { mode: GlassMode; contrast: boolean };
const GlassPreference = createContext<GlassAccess | undefined>(undefined);

/**
 * iOS 26+: gerçek Liquid Glass. Daha eski iOS: sistem bulanıklığı. Android: buzlu yüzey.
 * "Saydamlığı azalt" açıkken opak yüzey; "Kontrastı artır" (Android: yüksek kontrastlı metin) açıkken opak yüzey +
 * belirgin kenar (Apple: artırılmış kontrastta dolgu ve kenarlar güçlenir).
 */
function useSystemGlassAccess(enabled: boolean): GlassAccess {
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [increaseContrast, setIncreaseContrast] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    if (Platform.OS === 'ios') {
      AccessibilityInfo.isReduceTransparencyEnabled().then((value) => { if (active) setReduceTransparency(value); }).catch(() => undefined);
      AccessibilityInfo.isDarkerSystemColorsEnabled().then((value) => { if (active) setIncreaseContrast(value); }).catch(() => undefined);
      const transparency = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduceTransparency);
      const contrast = AccessibilityInfo.addEventListener('darkerSystemColorsChanged', setIncreaseContrast);
      return () => { active = false; transparency.remove(); contrast.remove(); };
    }
    if (Platform.OS === 'android') {
      AccessibilityInfo.isHighTextContrastEnabled().then((value) => { if (active) setIncreaseContrast(value); }).catch(() => undefined);
      const contrast = AccessibilityInfo.addEventListener('highTextContrastChanged', setIncreaseContrast);
      return () => { active = false; contrast.remove(); };
    }
    return () => { active = false; };
  }, [enabled]);
  return useMemo<GlassAccess>(() => {
    if (Platform.OS === 'android') return { mode: increaseContrast ? 'solid' : 'frost', contrast: increaseContrast };
    if (Platform.OS !== 'ios') return { mode: 'solid', contrast: false };
    if (reduceTransparency || increaseContrast) return { mode: 'solid', contrast: increaseContrast };
    return { mode: liquidGlass ? 'liquid' : 'blur', contrast: false };
  }, [reduceTransparency, increaseContrast]);
}

export function GlassPreferences({ children }: PropsWithChildren) {
  const access = useSystemGlassAccess(true);
  return <GlassPreference.Provider value={access}>{children}</GlassPreference.Provider>;
}

function useGlassAccess(): GlassAccess {
  const shared = useContext(GlassPreference);
  const fallback = useSystemGlassAccess(shared === undefined);
  return shared ?? fallback;
}

export function useGlassMode(): GlassMode {
  return useGlassAccess().mode;
}

/** "Kontrastı artır" açık mı (kenarları ve ikincil yazıyı koyulaştırmak için). */
export function useGlassContrast(): boolean {
  return useGlassAccess().contrast;
}

/** Yüzeyin bulunduğu katman: 'glass' (bir camın içinde), 'content' (içerik kartının içinde), null (serbest). */
type Layer = 'glass' | 'content' | null;
const GlassLayer = createContext<Layer>(null);

/** Çocukları içerik katmanında işaretler: içlerindeki düzenli (clear olmayan) cam, dolguya döner. */
export function ContentLayer({ children }: PropsWithChildren) {
  return <GlassLayer.Provider value="content">{children}</GlassLayer.Provider>;
}

/** Yüzen bir cam yüzeyin içeriğini işaretler (cam, kardeş katman olarak çizildiğinde): içindeki cam dolguya döner. */
export function GlassScope({ children }: PropsWithChildren) {
  return <GlassLayer.Provider value="glass">{children}</GlassLayer.Provider>;
}

/** Bu bileşen bir camın ya da içerik kartının içinde mi? (Kendi camını çizmek yerine dolgu kullanmak için.) */
export function useInsideSurface(): Layer {
  return useContext(GlassLayer);
}

/** iOS 26'da camın altındaki dolu renk: cam kenarı kırar ve parlatır, renk sayesinde yazı her zeminde okunur. */
const liquidBase: Record<ButtonTone, string | undefined> = { primary: '#5B32B1', quiet: undefined, selected: liquid.selected.backgroundColor, dark: undefined, danger: '#B92A36' };

/**
 * Düğmenin zemini (kardeş içeriğin arkasında mutlak katman). iOS 26+: gerçek Liquid Glass; bir camın içindeyse ya da
 * içerik kartındaki ikincil düğmeyse çizilen cam (liquid.ts), böylece cam içinde cam ve listelerde onlarca cam görünümü olmaz.
 * `live={false}`: devre dışı düğme (saydam ebeveynde gerçek cam kaybolur).
 */
export function ButtonMaterial({ radius, tone = 'primary', live = true, style }: { radius: number; tone?: ButtonTone; live?: boolean; style?: StyleProp<ViewStyle> }) {
  const { mode, contrast } = useGlassAccess();
  const layer = useContext(GlassLayer);
  const dark = tone === 'dark';
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  if (mode === 'liquid' && live && layer !== 'glass' && (layer === null || tone === 'primary')) {
    return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, shape, { backgroundColor: liquidBase[tone] }, style]}>
      <GlassView pointerEvents="none" style={[StyleSheet.absoluteFill, shape]} isInteractive={false}
        glassEffectStyle={dark ? 'clear' : 'regular'} tintColor={liquidBase[tone]} colorScheme={dark ? 'dark' : 'light'}/>
    </View>;
  }
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,
    mode === 'solid' ? { backgroundColor: tone === 'quiet' ? material.light.content : dark ? '#1A1230' : liquid[tone].backgroundColor } : liquid[tone],
    mode === 'solid' && (contrast ? (dark ? styles.contrastDark : styles.contrast) : tone === 'quiet' && styles.solid), shape, style]}/>;
}

type GlassProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  /** Camın üzerine hafif renk. */
  tint?: ColorValue;
  /** Dokunma geri bildirimi üstteki Pressable tarafından sağlanır (iOS 26 isInteractive dokunuşu yutuyordu, kapalı). */
  interactive?: boolean;
  /** Koyu zemin üstünde (fotoğraf, harita) açık metin için. */
  dark?: boolean;
  /** Daha şeffaf "clear" cam. Yalnız fotoğraf/medya üstünde. */
  clear?: boolean;
  /** Parlak medya üstündeki clear camın arkasına %35 karartma (Apple). */
  dim?: boolean;
  /** iOS 26 "belirgin cam" (glassProminent): ana düğmeler. Eski iOS'ta da renk koyu kalır ki beyaz yazı okunsun. */
  prominent?: boolean;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  radius?: number;
}>;

// Keep controls in a stable sibling layer, including when accessibility settings change.
// SDK 58 waits for the glass to become visible. Remounting it on a timer interrupted that work.
export function Glass({ style, tint, dark, clear, dim, prominent, pointerEvents, radius, children }: GlassProps) {
  const { mode, contrast } = useGlassAccess();
  const layer = useContext(GlassLayer);
  const shape = { borderRadius: radius ?? StyleSheet.flatten(style)?.borderRadius, borderCurve: 'continuous' as const };
  const tone = dark ? material.dark : material.light;
  // Cam içinde cam yok; içerik kartında da yalnız medya üstündeki clear cam kalır. Gerisi yarı saydam dolgu.
  const flat = layer === 'glass' || (layer === 'content' && !clear);
  // Belirgin cam (ana düğme, seçili çip) her katmanda aynı malzeme: ButtonMaterial.
  if (prominent) return <View pointerEvents={pointerEvents} style={[style, shape]}>
    <ButtonMaterial radius={typeof shape.borderRadius === 'number' ? shape.borderRadius : 999}/>
    <GlassLayer.Provider value="glass">{children}</GlassLayer.Provider>
  </View>;
  if (flat) {
    return <View pointerEvents={pointerEvents} style={[style, shape]}>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, shape, { backgroundColor: tone.fill }, contrast && (dark ? styles.contrastDark : styles.contrast)]}/>
      {children}
    </View>;
  }
  const dimmed = dim && clear && mode !== 'solid';
  return <View pointerEvents={pointerEvents} style={[style, shape]}>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, shape, mode !== 'liquid' && styles.clip]}>
      {dimmed ? <View style={[StyleSheet.absoluteFill, shape, styles.dim]}/> : null}
      {mode === 'liquid' ? (
        <GlassView pointerEvents="none" style={[StyleSheet.absoluteFill, shape]} isInteractive={false}
          glassEffectStyle={clear ? 'clear' : 'regular'} tintColor={tint} colorScheme={dark ? 'dark' : 'light'}/>
      ) : mode === 'blur' ? (
        <BlurView pointerEvents="none" tint={dark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'}
          intensity={clear ? 54 : 84} style={StyleSheet.absoluteFill}/>
      ) : mode === 'frost' ? (
        <LinearGradient colors={dark ? ['#3B2E55E6','#1D142CE0'] : clear ? ['#FFFFFFC7','#F0E7FFAA'] : ['#FFFFFF','#FBF9FF','#EFE7FF']}
          start={{x:.5,y:0}} end={{x:.5,y:1}} style={StyleSheet.absoluteFill}/>
      ) : <View style={[StyleSheet.absoluteFill, dark ? styles.solidDark : styles.solid, contrast && (dark ? styles.contrastDark : styles.contrast)]}/>}
      {mode !== 'liquid' && tint != null && mode !== 'solid' &&
        <View style={[StyleSheet.absoluteFill, {backgroundColor:tint, opacity:0.35}]}/>}
      {mode !== 'solid' && <View style={[StyleSheet.absoluteFill, shape, styles.rim, mode === 'frost' && !clear && styles.rimFrost, dark && styles.rimDark]}/>}
    </View>
    <GlassLayer.Provider value="glass">{children}</GlassLayer.Provider>
  </View>;
}

/**
 * Fotoğraf, video ve kamera üstünde yüzen denetimin zemini (kardeş içeriğin arkasında mutlak katman).
 * iOS 26+: koyu "clear" Liquid Glass ve altında Apple'ın parlak medya için önerdiği karartma. Öbür sistemlerde `fill` renginde
 * düz dolgu: canlı bulanıklık, oynayan videoyu her karede ikinci kez çizdirirdi. `live={false}`: ekran dışındaki sayfa cam kurmaz.
 */
export function MediaGlass({ radius, fill = '#160F2A8C', live = true }: { radius: number; fill?: string; live?: boolean }) {
  const { mode, contrast } = useGlassAccess();
  if (mode === 'liquid' && live) return <Glass pointerEvents="none" dark clear dim radius={radius} style={StyleSheet.absoluteFill}/>;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.continuous,
    { borderRadius: radius, backgroundColor: mode === 'solid' ? '#1A1230' : fill }, contrast && styles.contrastDark]}/>;
}

type SurfaceProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  /** content: opak içerik kartı · fill: kart/cam içindeki ikincil dolgu (düğme, alan) · raised: gölgeli içerik kartı. */
  tone?: 'content' | 'fill' | 'raised';
  dark?: boolean;
  radius?: number;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
}>;

/**
 * İçerik katmanı yüzeyi (kart, satır, panel). Cam değil: her platformda ve her erişilebilirlik ayarında aynı görünür.
 * İçindeki <Glass> kendiliğinden dolguya döner.
 */
export function Surface({ style, tone = 'content', dark, radius, pointerEvents, children }: SurfaceProps) {
  const contrast = useGlassContrast();
  const shape = radius === undefined ? null : { borderRadius: radius };
  return <View pointerEvents={pointerEvents} style={[surfaceStyle(tone, dark, contrast), style, shape, styles.continuous]}>
    <ContentLayer>{children}</ContentLayer>
  </View>;
}

/** Surface'in arka plan hâli: kardeş içeriklerin arkasına mutlak katman olarak (TravelMaterial gibi). */
export function SurfaceBackdrop({ tone = 'content', dark, radius, style }: Omit<SurfaceProps, 'children' | 'pointerEvents'>) {
  const contrast = useGlassContrast();
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFill, surfaceStyle(tone, dark, contrast), { borderRadius: radius }, styles.continuous, style]}/>;
}

function surfaceStyle(tone: NonNullable<SurfaceProps['tone']>, dark: boolean | undefined, contrast: boolean): StyleProp<ViewStyle> {
  if (tone === 'fill') return [{ backgroundColor: dark ? material.dark.fill : material.light.fill }, contrast && (dark ? styles.contrastDark : styles.contrast)];
  return [dark ? styles.contentDark : styles.content, tone === 'raised' && styles.raised, contrast && (dark ? styles.contrastDark : styles.contrast)];
}

/** Yakın cam yüzeyleri iOS 26'da birbirine eritir. Diğer sürümlerde sıradan kapsayıcı. */
export function GlassGroup({ spacing = 12, style, children }: PropsWithChildren<{ spacing?: number; style?: StyleProp<ViewStyle> }>) {
  const mode = useGlassMode();
  if (mode === 'liquid') return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style}>{children}</View>;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  continuous: { borderCurve: 'continuous' },
  dim: { backgroundColor: material.dim },
  rim: { borderWidth: 1, borderColor: material.light.rim, borderTopColor: material.light.rimTop },
  /** Android'in opak camı beyaz sayfada da seçilsin: üstte ışık, altta lavanta kenar. */
  rimFrost: { borderColor: '#E1D5F7', borderTopColor: '#FFFFFF' },
  rimDark: { borderColor: material.dark.rim, borderTopColor: material.dark.rimTop },
  solid: { backgroundColor: material.light.content, borderWidth: StyleSheet.hairlineWidth, borderColor: material.light.contentLine },
  solidDark: { backgroundColor: material.dark.content, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF66' },
  content: { backgroundColor: material.light.content, borderWidth: StyleSheet.hairlineWidth, borderColor: material.light.contentLine },
  contentDark: { backgroundColor: material.dark.content, borderWidth: StyleSheet.hairlineWidth, borderColor: material.dark.contentLine },
  raised: { ...cardShadow, shadowOpacity: 0.08 },
  contrast: { borderWidth: material.contrast.width, borderColor: material.contrast.line },
  contrastDark: { borderWidth: material.contrast.width, borderColor: material.contrast.lineDark },
});
