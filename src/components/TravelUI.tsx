import { JellyIcon } from './JellyIcon';
import { jellyFor } from '../data/jellyFor';
import { SlidingSelection } from './SlidingSelection';
import { TravelOrb, MotionGlyph, type GlyphName } from './OrvianMotion';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef, useState } from 'react';
import type { ComponentRef, MutableRefObject, PropsWithChildren, ReactNode, Ref } from 'react';
import { Animated, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { GestureResponderEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps, StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { ButtonMaterial, Glass, GlassScope, Surface, SurfaceBackdrop, canFadeGlass, liquidGlass, useInsideSurface } from './Glass';
import { material, shape, springs } from '../theme';
import { useReduceMotion } from './motion';
import { reportTabScroll } from '../navigation/chrome';

import { tx } from '../i18n';

export const travel = {
  // Evo moru (2 Aralık 2026, kullanıcının seçimi; theme.ts ile aynı). Beyaz üstünde (ölçülen): ink 17,9:1 · muted 7,0:1 · faint 5,7:1.
  background: '#F8F5FE',
  surface: '#FFFFFF',
  subtle: '#F2EBFC',
  line: '#E4DCF2',
  ink: '#1C1035',
  muted: '#5E5473',
  faint: '#6B6280',
  inverse: '#FFFFFF',
  pine: '#522AA2',
  night: '#1C1035',
  mint: '#EDE4FB',
  ice: '#F3EEFE',
  accent: '#6B44C9',
};

export function TravelBackdrop({ topColor = travel.mint }: { topColor?: string }) {
  return <LinearGradient pointerEvents="none" colors={[topColor, travel.background, travel.ice]}
    locations={[0, 0.6, 1]} start={{ x: 0.18, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />;
}

/**
 * Bir yüzeyin arka plan malzemesi (kardeş içeriklerin arkasında mutlak katman). Tasarım dili theme.ts'de:
 *  - `floating` YOK: içerik kartı (opak, ince çizgi). Her platformda aynı; iOS 26'da da cam değil (Apple: içerik
 *    katmanında cam yok, listelerde onlarca cam görünümü de kaydırmayı ağırlaştırıyordu).
 *  - `floating`: içeriğin üstünde yüzen denetim → Liquid Glass. Bir camın içindeyse dolgu, içerik kartının ya da
 *    sayfa gövdesinin içindeyse (clear değilse) opak alan olur: cam içinde cam yok.
 * Android'de canlı bulanıklık yalnız `target` verilen yüzen çubuklarda (sekme çubuğu, harita alt çubuğu).
 */
export const TravelMaterial = memo(function TravelMaterial({ style, radius = shape.card, dark = false, clear = false, floating = false }: {
  style?: StyleProp<ViewStyle>; radius?: number; dark?: boolean; clear?: boolean; floating?: boolean;
}) {
  const layer = useInsideSurface();
  if (!floating) return <SurfaceBackdrop radius={radius} dark={dark} style={style} />;
  if (layer === 'glass') return <SurfaceBackdrop tone="fill" radius={radius} dark={dark} style={style} />;
  if (layer === 'content' && !clear) return <SurfaceBackdrop tone="fill" radius={radius} dark={dark} style={style} />;
  return <Glass pointerEvents="none" radius={radius} dark={dark} clear={clear} dim={clear && !dark}
    style={[StyleSheet.absoluteFill, style]}/>;
});

/** İçerik paneli: opak, ince çizgili, yumuşak gölgeli kart. İçindeki cam denetimler kendiliğinden dolguya döner. */
export function TravelPanel({ style, dark = false, children }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; dark?: boolean }>) {
  return <Surface dark={dark} style={[styles.panel, dark && styles.panelDark, style]}>{children}</Surface>;
}

export function TravelTabs<T extends string>({ values, value, onChange, icons, labels, disabled = false }: {
  values: readonly T[]; value: T; onChange: (next: T) => void;
  icons?: Partial<Record<T, IconName>>; labels?: Partial<Record<T, string>>; disabled?: boolean;
}) {
  // Bölümlü seçici içerik katmanındadır (Apple): cam değil, yarı saydam iz + kayan beyaz kapsül.
  return <View style={styles.tabs} accessibilityRole="tablist">
    <SlidingSelection count={values.length} index={values.indexOf(value)} />
    {values.map((option) => {
      const selected = value === option;
      const icon = icons?.[option];
      const label = labels?.[option] ?? option;
      return <Pressable key={option} accessibilityRole="tab" accessibilityLabel={tx(label)} accessibilityState={{ selected, disabled }} disabled={disabled}
        onPress={() => { haptics.selection(); onChange(option); }}
        style={({ pressed }) => [styles.tab, icon && styles.tabWithIcon, pressed && styles.tabPressed]}>
        {icon ? <Ionicons name={icon} size={20} color={selected ? '#5F43D7' : '#6A617B'} /> : null}
        <Text style={[styles.tabText, selected && styles.activeTabText]}>{tx(label)}</Text>
      </Pressable>;
    })}
  </View>;
}

type TravelScreenProps = ScrollViewProps & {
  ref?: Ref<ComponentRef<typeof ScrollView>>;
  contentWidth?: number;
  hero?: ReactNode;
  title?: string;
  titleAfter?: number;
  titleAction?: ReactNode;
  topColor?: string;
  /** Zemini ayrı katman yerine kök görünümde çiz (screenGlow.ts). */
  glow?: ViewStyle;
};

export function TravelScreen({ children, ref, contentWidth, hero, title, titleAction, titleAfter = 160, topColor, glow, onScroll, ...props }: TravelScreenProps) {
  const { bottom } = useSafeAreaInsets();
  const track = useRef<ScrollTracker>(undefined);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, glow]}>
      {glow ? null : <TravelBackdrop topColor={topColor} />}
      <ScrollView {...props} ref={ref} style={[styles.scroll, props.style]}
        onScroll={(event) => { track.current?.(event); onScroll?.(event); }}
        scrollEventThrottle={16}
        contentContainerStyle={[{ paddingBottom: Math.max(bottom, 8) + 96 }, props.contentContainerStyle]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        {hero}
        <View style={[styles.column, contentWidth !== undefined && { maxWidth: contentWidth }]}>{children}</View>
      </ScrollView>
      <TravelScrollChrome trackRef={track} title={title} action={titleAction} threshold={titleAfter}
        topColor={topColor} maxWidth={contentWidth !== undefined ? contentWidth - 36 : undefined} />
    </SafeAreaView>
  );
}

export type ScrollTracker = (event: NativeSyntheticEvent<NativeScrollEvent> | undefined) => void;

/**
 * Kaydırma başlığı (iOS 26 gezinme çubuğu gibi). Sayfa en üstteyken büyük başlık içerikte durur; kaydırınca üst kenar
 * yumuşakça solar, büyük başlık geçilince küçük başlık + eylem yüzen cam şeride geçer. Aşağı kaydırınca alt sekme
 * çubuğu küçülür, yukarı kaydırınca açılır. Durum yalnız bu küçük bileşende: ekran kaydırırken yeniden çizilmez.
 * Ekran kaydırma olayında `trackRef.current?.(event)` çağırır.
 */
export function TravelScrollChrome({ trackRef, title, action, threshold = 120, topColor, maxWidth, tabBar = true }: {
  trackRef: MutableRefObject<ScrollTracker | undefined>; title?: string; action?: ReactNode; threshold?: number;
  topColor?: string; maxWidth?: number; tabBar?: boolean;
}) {
  const { top } = useSafeAreaInsets();
  const [edge, setEdge] = useState(false);
  const [compact, setCompact] = useState(false);
  const live = useRef({ edge: false, compact: false });
  // Olaysız çağrı: liste başa alındı ya da değişti (yeni liste kaydırma olayı göndermez, başlık açık kalıyordu).
  trackRef.current = (event) => {
    const { contentOffset, contentSize, layoutMeasurement } = event?.nativeEvent ?? { contentOffset: { y: 0 }, contentSize: { height: 0 }, layoutMeasurement: { height: 0 } };
    const y = contentOffset.y;
    const nextEdge = y > 4;
    if (nextEdge !== live.current.edge) { live.current.edge = nextEdge; setEdge(nextEdge); }
    // Eşikte titremesin: belirmek için eşiği geç, kaybolmak için 24 pt geri gel.
    const nextCompact = Boolean(title) && (live.current.compact ? y > threshold - 24 : y > threshold);
    if (nextCompact !== live.current.compact) { live.current.compact = nextCompact; setCompact(nextCompact); }
    if (tabBar && event) reportTabScroll(y, contentSize.height - layoutMeasurement.height);
  };
  const tone = topColor ?? travel.mint;
  return <>
    {/* Kaydırma kenarı (Apple): içerik üst kenarda sert kesilmez, yumuşakça solar. Cam taşımadığı için solabilir. */}
    {edge ? <LinearGradient pointerEvents="none" colors={[tone, tone + '00']} style={[styles.scrollEdge, { top }]} /> : null}
    {title ? <TitleStrip visible={compact} title={title} action={action} top={top} maxWidth={maxWidth} /> : null}
  </>;
}

/** Yüzen cam başlık şeridi. İlk gerektiğinde kurulur, sonra yerinde kalır; cam solmaz, ekranın üstünden kayar. */
function TitleStrip({ visible, title, action, top, maxWidth }: { visible: boolean; title: string; action?: ReactNode; top: number; maxWidth?: number }) {
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const [enter] = useState(() => new Animated.Value(visible ? 1 : 0));
  useEffect(() => { if (visible) setMounted(true); }, [visible]);
  useEffect(() => {
    if (!mounted) return;
    if (reduceMotion) { enter.setValue(visible ? 1 : 0); return; }
    const animation = Animated.spring(enter, { toValue: visible ? 1 : 0, useNativeDriver: true, ...springs.slide });
    animation.start();
    return () => animation.stop();
  }, [visible, mounted, reduceMotion, enter]);
  if (!mounted) return null;
  return <Animated.View pointerEvents={visible ? 'box-none' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    style={[styles.bar, { top: top + 2, opacity: canFadeGlass ? enter : 1,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-(top + 80), 0] }) }] }]}>
    <View style={[styles.barContent, maxWidth !== undefined && { maxWidth }]}>
      <TravelMaterial radius={27} floating />
      <Text accessibilityRole="header" style={styles.barTitle} numberOfLines={1}>{tx(title)}</Text>
      <GlassScope>{action}</GlassScope>
    </View>
  </Animated.View>;
}

export function TravelButton({ title, icon, onPress, secondary, busy, disabled, style }: {
  title: string; icon?: IconName; onPress: () => void; secondary?: boolean; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const color = secondary ? travel.ink : travel.inverse;
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} accessibilityState={{ disabled: Boolean(disabled || busy), busy }}
    disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, style, (disabled || (pressed && !liquidGlass)) && styles.pressed]}>
    {/* Ana düğme marka moru cam, ikincil açık cam: beyaz kartta da lavanta zeminde de seçilir, ana düğmeyle yarışmaz. */}
    <ButtonMaterial radius={25} tone={secondary ? 'quiet' : 'primary'} live={!disabled} />
    {busy ? <TravelOrb state={icon==="navigate"?"searching":"working"} color={color} /> : icon ? <Ionicons name={icon} size={18} color={color} /> : null}
    <Text style={[styles.buttonText, { color }]}>{tx(title)}</Text>
  </Pressable>;
}

/** Açık düğmede renkli ikona dönen simgeler; geri, kapat, ara, ekle gibi işlemler çizgi kalır. */
const colorButtons = new Set<IconName>(['settings-outline', 'notifications-outline', 'calendar-outline', 'map-outline', 'navigate-outline', 'camera-outline', 'compass-outline', 'call-outline', 'trash-outline']);
const motionButtons:Partial<Record<IconName,GlyphName>>={
  'settings-outline':'Settings','share-outline':'Share','calendar-outline':'Calendar','search-outline':'Search',
  'map-outline':'Map','navigate-outline':'Navigation','camera-outline':'Camera','compass-outline':'Compass',
};
export function TravelIconButton({ icon, label, onPress, selected, size = 44, color = travel.ink, style, dark, clear, floating, bellCount, animate=true }: {
  animate?:boolean;
  bellCount?:number;
  icon: IconName; label: string; onPress: (event: GestureResponderEvent) => void; selected?: boolean; size?: number; color?: string; style?: StyleProp<ViewStyle>;
  /** Koyu düğme: fotoğraf, video ya da koyu harita üstünde; açık simge. Kendiliğinden yüzen (clear) camdır. */
  dark?: boolean; clear?: boolean;
  /** İçeriğin üstünde yüzüyorsa (harita, fotoğraf, yüzen çubuk) cam; değilse kart içi yarı saydam dolgu. */
  floating?: boolean;
}) {
  const glyph=motionButtons[icon];
  const inverse = selected || dark;
  const jelly = !inverse && color === travel.ink && colorButtons.has(icon) ? jellyFor(icon) : undefined;
  const [taps, setTaps] = useState(0);
  return <Pressable accessibilityRole="button" onPressIn={jelly ? () => setTaps((count) => count + 1) : undefined} accessibilityLabel={tx(label)} accessibilityState={selected === undefined ? undefined : { selected }}
    onPress={onPress} style={({ pressed }) => [styles.iconButton, { width: size, minHeight: size, borderRadius: size / 2 }, style,
      // Cam düğme iOS'ta basınca solmaz (saydam ebeveynde cam bozulur); yaylı çökme zaten geri bildirim veriyor.
      pressed && canFadeGlass && styles.pressed]}>
    {/* Seçili: marka moru cam. Koyu/yüzen: arkasını gösteren cam. Diğerleri: açık cam düğme. */}
    {floating && !selected || dark && !selected ? <TravelMaterial radius={size / 2} dark={dark} clear={clear || dark} floating />
      : <ButtonMaterial radius={size / 2} tone={selected ? 'primary' : 'quiet'} />}
    {jelly?<JellyIcon name={jelly} size={26} play={taps+(bellCount??0)}/>:bellCount!==undefined?<MotionGlyph name="Bell" trigger={bellCount+1} size={21} color={color}/>
      :glyph?<MotionGlyph name={glyph} trigger={animate} repeatMs={glyph==='Settings'?6400:0} size={21} color={inverse ? travel.inverse : color}/>
      :<Ionicons name={icon} size={21} color={inverse ? travel.inverse : color} />}
  </Pressable>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 27, borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth, borderColor: material.light.contentLine, backgroundColor: '#FFFFFFCF' },
  tab: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6,
    alignItems: 'center', justifyContent: 'center', borderRadius: 23, borderCurve: 'continuous' },
  tabWithIcon: { flexDirection: 'row', gap: 7 },
  tabText: { color: '#6A617B', fontSize: 14, lineHeight: 19, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  activeTabText: { color: '#4D32C2', fontWeight: '800' },
  tabPressed: { opacity: 0.78 },
  screen: { flex: 1, backgroundColor: travel.background },
  scroll: { flex: 1 },
  // Zemin ve çizgi Surface'ten (theme.ts material); burada yalnız biçim ve yumuşak gölge.
  panel: { borderRadius: shape.panel, borderCurve: 'continuous', boxShadow: '0px 8px 24px #2E234012' },
  panelDark: { boxShadow: '0px 10px 28px #1C10353D' },
  scrollEdge: { position: 'absolute', left: 0, right: 0, height: 22 },
  column: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 16 },
  bar: { position: 'absolute', left: 16, right: 16 },
  barContent: { width: '100%', maxWidth: 704, minHeight: 54, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingLeft: 18, paddingRight: 5, borderRadius: 27, borderCurve: 'continuous', boxShadow: '0px 6px 20px #23183622' },
  barTitle: { flex: 1, color: travel.ink, fontSize: 17, fontWeight: '700' },
  button: { minHeight: 50, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 25, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    flexDirection: 'row', gap: 8 },
  buttonText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: '700' },
  iconButton: { borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.68 },
});
