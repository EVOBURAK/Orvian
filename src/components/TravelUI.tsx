import { TravelOrb, MotionGlyph, type GlyphName } from './OrvianMotion';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import type { ComponentRef, PropsWithChildren, ReactNode, Ref } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { GestureResponderEvent, ScrollViewProps, StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { Glass, useGlassMode } from './Glass';

import { tx } from '../i18n';
/** Liquid Glass içerik kartlarının tonu: yazılar okunur kalsın diye hafif beyaz. */
export const glassTint = '#FFFFFF59';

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
 * Yüzey zemini (2 Aralık 2026, Apple HIG'ye göre düzeltildi).
 * Apple: "Don't use Liquid Glass in the content layer" (liquid-glass.md › Where the material belongs). Bu yüzden
 * VARSAYILAN içerik yüzeyidir: opak beyaz (ya da koyu) + ince çizgi; kartlar, satır grupları, paneller bunu kullanır.
 * Cam yalnız `floating` ile: içeriğin üstünde yüzen kontroller (kaydırınca beliren başlık çubuğu, üst araç çubuğu,
 * fotoğraf üstündeki düğmeler). "Saydamlığı azalt" açıkken cam da opak olur (Glass/useGlassMode).
 */
// memo: haritada başlık, düğmeler, çipler onlarca cam katmanı; ebeveyn her çizildiğinde baştan çiziliyorlardı (9 Aralık).
export const TravelMaterial = memo(function TravelMaterial({ style, radius = 24, dark = false, clear = false, floating = false }: {
  style?: StyleProp<ViewStyle>; radius?: number; dark?: boolean; clear?: boolean; floating?: boolean;
}) {
  const mode = useGlassMode();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  // 11 Aralık 2026 (kullanıcı kararı: "bütün uygulama Liquid Glass"): iOS 26'da içerik kartları da gerçek cam.
  // Hafif beyaz ton okunabilirliği korur. Eski iOS / Android / "Saydamlığı azalt" açıkken eskisi gibi opak yüzey.
  if (!floating && mode === 'liquid') {
    return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.clip, shape, style]}>
      <Glass pointerEvents="none" radius={radius} dark={dark} tint={dark ? undefined : glassTint} style={[StyleSheet.absoluteFill, shape]} />
    </View>;
  }
  if (!floating) {
    return <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, shape, dark ? styles.solidDark : styles.solid, style]} />;
  }
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.clip, shape, style]}>
    {mode !== 'solid' ? <Glass pointerEvents="none" radius={radius} dark={dark} clear={clear} style={[StyleSheet.absoluteFill, shape]} />
      : Platform.OS === 'ios' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? travel.night : travel.surface }]} />
        : <LinearGradient pointerEvents="none" colors={dark ? ['#42345BF5', '#1B112DFA'] : ['#FFFFFFF7', '#F3EEFEDB']}
          start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />}
    {mode !== 'liquid' ? <View style={[StyleSheet.absoluteFill, shape, styles.materialRim, dark && styles.darkRim]} /> : null}
  </View>;
});

export function TravelPanel({ style, dark = false, children }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; dark?: boolean }>) {
  const { borderRadius = 30 } = StyleSheet.flatten(style) ?? {};
  const liquid = useGlassMode() === 'liquid';
  if (liquid) {
    return <View style={[styles.panel, styles.glassSurface, style, styles.glassSurface]}>
      <TravelMaterial radius={typeof borderRadius === 'number' ? borderRadius : 30} dark={dark} />
      {children}
    </View>;
  }
  return <View style={[styles.panel, dark && styles.panelDark, style]}>
    <LinearGradient pointerEvents="none" colors={dark ? ['#3E2F58', travel.night] : ['#FFFFFFF0', '#F2F8F5CC']}
      start={{ x: 0.12, y: 0 }} end={{ x: 0.85, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius, borderCurve: 'continuous' }]} />
    {children}
  </View>;
}

export function TravelTabs<T extends string>({ values, value, onChange, icons, labels, disabled = false }: {
  values: readonly T[]; value: T; onChange: (next: T) => void;
  icons?: Partial<Record<T, IconName>>; labels?: Partial<Record<T, string>>; disabled?: boolean;
}) {
  const liquid = useGlassMode() === 'liquid';
  return <View style={[styles.tabs, liquid && styles.glassSurface]} accessibilityRole="tablist">
    {liquid ? <TravelMaterial radius={27} /> : null}
    {values.map((option) => {
      const selected = value === option;
      const icon = icons?.[option];
      const label = labels?.[option] ?? option;
      return <Pressable key={option} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected, disabled }} disabled={disabled}
        onPress={() => { haptics.selection(); onChange(option); }}
        style={({ pressed }) => [styles.tab, icon && styles.tabWithIcon, selected && styles.activeTab, pressed && styles.tabPressed]}>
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
};

export function TravelScreen({ children, ref, contentWidth, hero, title, titleAction, titleAfter = 160, topColor, onScroll, ...props }: TravelScreenProps) {
  const { bottom, top } = useSafeAreaInsets();
  const [compact, setCompact] = useState(false);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <TravelBackdrop topColor={topColor} />
      <ScrollView {...props} ref={ref} style={[styles.scroll, props.style]}
        onScroll={title ? (event) => {
          const next = event.nativeEvent.contentOffset.y > titleAfter;
          if (compact !== next) setCompact(next);
          onScroll?.(event);
        } : onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[{ paddingBottom: Math.max(bottom, 8) + 96 }, props.contentContainerStyle]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        {hero}
        <View style={[styles.column, contentWidth !== undefined && { maxWidth: contentWidth }]}>{children}</View>
      </ScrollView>
      {compact && title ? <View style={[styles.bar, { top }]}>
        <View style={[styles.barContent, contentWidth !== undefined && { maxWidth: contentWidth - 36 }]}>
          <TravelMaterial radius={27} floating />
          <Text accessibilityRole="header" style={styles.barTitle} numberOfLines={1}>{tx(title)}</Text>
          {titleAction}
        </View>
      </View> : null}
    </SafeAreaView>
  );
}

export function TravelButton({ title, icon, onPress, secondary, busy, disabled, style }: {
  title: string; icon?: IconName; onPress: () => void; secondary?: boolean; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const color = secondary ? travel.ink : travel.inverse;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: Boolean(disabled || busy), busy }}
    disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, style, (pressed || disabled) && styles.pressed]}>
    {/* Ana düğme dolu mor zemin (Apple: ana eylemi zemini renklendirerek vurgula), ikincil opak beyaz + çizgi. */}
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.buttonFill, secondary ? styles.solid : styles.buttonPrimary]} />
    {busy ? <TravelOrb state={icon==="navigate"?"searching":"working"} color={color} /> : icon ? <Ionicons name={icon} size={18} color={color} /> : null}
    <Text style={[styles.buttonText, { color }]}>{tx(title)}</Text>
  </Pressable>;
}

const motionButtons:Partial<Record<IconName,GlyphName>>={
  'settings-outline':'Settings','share-outline':'Share','calendar-outline':'Calendar','search-outline':'Search',
  'map-outline':'Map','navigate-outline':'Navigation','camera-outline':'Camera','compass-outline':'Compass',
};
export function TravelIconButton({ icon, label, onPress, selected, size = 44, color = travel.ink, style, dark, clear, floating, bellCount, animate=true }: {
  animate?:boolean;
  bellCount?:number;
  icon: IconName; label: string; onPress: (event: GestureResponderEvent) => void; selected?: boolean; size?: number; color?: string; style?: StyleProp<ViewStyle>;
  dark?: boolean; clear?: boolean;
  /** İçeriğin üstünde yüzüyorsa (fotoğraf üstü, yüzen çubuk) cam; değilse opak. */
  floating?: boolean;
}) {
  const glyph=motionButtons[icon];
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }}
    onPress={onPress} style={({ pressed }) => [styles.iconButton, { width: size, minHeight: size, borderRadius: size / 2 }, (selected || dark) && styles.iconSelected, style,
      pressed && styles.pressed]}>
    <TravelMaterial radius={size / 2} dark={selected || dark} clear={clear} floating={floating} />
    {bellCount!==undefined?<MotionGlyph name="Bell" trigger={bellCount+1} size={21} color={color}/>
      :glyph?<MotionGlyph name={glyph} trigger={animate} repeatMs={glyph==='Settings'?6400:0} size={21} color={selected || dark ? travel.inverse : color}/>
      :<Ionicons name={icon} size={21} color={selected || dark ? travel.inverse : color} />}
  </Pressable>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 27, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#FFFFFFCF' },
  tab: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 8, paddingHorizontal: 6,
    alignItems: 'center', justifyContent: 'center', borderRadius: 23, borderCurve: 'continuous' },
  tabWithIcon: { flexDirection: 'row', gap: 7 },
  activeTab: { backgroundColor: '#ECE3FF' },
  tabText: { color: '#6A617B', fontSize: 14, lineHeight: 19, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  activeTabText: { color: '#4D32C2', fontWeight: '800' },
  tabPressed: { opacity: 0.78 },
  screen: { flex: 1, backgroundColor: travel.background },
  scroll: { flex: 1 },
  clip: { overflow: 'hidden' },
  // İçerik yüzeyi: opak + ince çizgi (cam değil).
  solid: { backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  solidDark: { backgroundColor: travel.night },
  buttonFill: { borderRadius: 25, borderCurve: 'continuous' },
  buttonPrimary: { backgroundColor: travel.pine },
  materialRim: { borderWidth: 1, borderColor: '#FFFFFFBF' },
  darkRim: { borderColor: '#EDE3FF4A' },
  panel: { borderRadius: 30, borderCurve: 'continuous', backgroundColor: '#F6FAF7', borderWidth: 1, borderColor: '#FFFFFFC4',
    boxShadow: '0px 8px 24px #2E234012' },
  panelDark: { borderColor: '#FFFFFF30', backgroundColor: travel.night },
  // Cam yüzeyli kap: kendi zemini ve çizgisi yok (camın arkasını görsün).
  glassSurface: { backgroundColor: 'transparent', borderWidth: 0 },
  column: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 16 },
  bar: { position: 'absolute', left: 16, right: 16 },
  barContent: { width: '100%', maxWidth: 704, minHeight: 54, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingLeft: 18, paddingRight: 5, borderRadius: 27, borderCurve: 'continuous', boxShadow: '0px 6px 20px #23183622' },
  barTitle: { flex: 1, color: travel.ink, fontSize: 17, fontWeight: '700' },
  button: { minHeight: 50, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 25, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    backgroundColor: travel.pine, flexDirection: 'row', gap: 8 },
  secondary: { backgroundColor: '#FFFFFF40' },
  buttonText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: '700' },
  iconButton: { borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  iconSelected: { backgroundColor: '#1A142644' },
  pressed: { opacity: 0.68 },
});
