import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Children, isValidElement, useEffect, useRef, useState } from 'react';
import type { ComponentRef, MutableRefObject, PropsWithChildren, ReactNode, Ref } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Animated, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps, StyleProp, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { cardShadow, colors, radius, spacing, springs, type } from '../theme';
import { SpringPressable, useReduceMotion } from './motion';
import { AmbientBackdrop } from './Ambient';
import type { AmbientTone } from './Ambient';
import { Glass } from './Glass';

import { tx } from '../i18n';
type ScreenProps = PropsWithChildren<ScrollViewProps & {
  ref?: Ref<ComponentRef<typeof ScrollView>>;
  /** Ekranın tepesinde, kenardan kenara uzanan kapak alanı. Verilirse üst güvenli alan kapağa bırakılır. */
  hero?: ReactNode;
  /** Cam yüzeylerin arkasındaki renk alanının tonu (ör. Ana menüde hava durumu). */
  ambient?: AmbientTone | false;
  /** Kaydırınca üstte beliren yüzen cam başlık (iOS 26). */
  title?: string;
  /** Başlık bu kadar kaydırınca belirir (varsayılan: kapaklı ekranda 240, diğerlerinde 60). */
  titleAfter?: number;
  /** Yüzen başlığın sağındaki cam düğme. */
  titleAction?: ReactNode;
}>;

/**
 * Liquid Glass ekran kabuğu (iOS 26 dili):
 *  - İçerik durum çubuğunun ALTINDAN akar; üst kenarda "kaydırma kenarı" yumuşak solması belirir (saat okunaklı kalır).
 *  - Büyük başlık kaydırılıp gidince, aynı başlık üstte yüzen küçük bir cam kapsülde belirir.
 *  - Alttaki sekme çubuğu (yerel iOS) aşağı kaydırınca küçülür (TabNavigator: tabBarMinimizeBehavior).
 */
export function Screen({ children, ref, hero, ambient, title, titleAfter, titleAction, onScroll, ...props }: ScreenProps) {
  const { bottom, top } = useSafeAreaInsets();
  const { track, chrome } = useScrollChrome({ title, threshold: titleAfter ?? (hero ? 240 : 60), action: titleAction, overDarkHero: Boolean(hero) });
  const reduce = useReduceMotion();
  // Kaydırma konumu yerel sürücüde: kapak esnemesi JS'e uğramadan çizilir.
  const scrollY = useRef(new Animated.Value(0)).current;
  const [heroHeight, setHeroHeight] = useState(0);
  const latest = useRef({ track, onScroll });
  latest.current = { track, onScroll };
  // Olay bir kez kurulur (her çizimde yeni Animated.event yerel bağlantıyı söküp yeniden kuruyordu).
  const scrollEvent = useRef(Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
    useNativeDriver: true,
    listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => { latest.current.track(event.nativeEvent.contentOffset.y); latest.current.onScroll?.(event); },
  })).current;
  // Aşağı çekince kapak üst kenarına sabit kalarak büyür (Apple Müzik / App Store kapakları gibi).
  const stretch = hero && heroHeight && !reduce ? {
    transform: [
      { translateY: scrollY.interpolate({ inputRange: [-240, 0], outputRange: [-120, 0], extrapolateRight: 'clamp' }) },
      { scale: scrollY.interpolate({ inputRange: [-240, 0], outputRange: [1 + 240 / heroHeight, 1], extrapolateRight: 'clamp' }) },
    ],
  } : null;
  return (
    <SafeAreaView style={ui.screen} edges={['left', 'right']}>
      {ambient === false ? null : <AmbientBackdrop tone={ambient} />}
      <Animated.ScrollView
        {...props}
        ref={ref as never}
        onScroll={scrollEvent}
        scrollEventThrottle={16}
        contentContainerStyle={[{ paddingTop: hero ? 0 : top, paddingBottom: Math.max(bottom, 8) + 96 }, props.contentContainerStyle]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
      >
        {hero ? <Animated.View style={stretch} onLayout={(event) => setHeroHeight(event.nativeEvent.layout.height)}>{hero}</Animated.View> : null}
        <View style={[ui.content, hero ? ui.afterHero : null]}><View style={ui.column}><Stagger>{children}</Stagger></View></View>
      </Animated.ScrollView>
      {chrome}
    </SafeAreaView>
  );
}

/**
 * Ekran ilk açılırken bölümler sırayla yaylanarak yükselir (Figma "3D UI Perspective" hissi). Sonradan beliren
 * bölümler (yüklenince gelen raf, kart) beklemeden kendi girişini yapar. iOS'ta saydamlık yok: Liquid Glass, saydam
 * bir ebeveynde ilk kez çizilirse görünmez kalıyor.
 */
function Stagger({ children }: { children: ReactNode }) {
  const born = useRef(Date.now()).current;
  let order = 0;
  return <>{Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    const index = order++;
    return <StaggerItem delay={Date.now() - born < 700 ? Math.min(index, 7) * 55 : 0}>{child}</StaggerItem>;
  })}</>;
}

function StaggerItem({ children, delay }: { children: ReactNode; delay: number }) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const animation = Animated.spring(progress, { toValue: 1, delay, useNativeDriver: true, isInteraction: false, stiffness: 170, damping: 19, mass: 1 });
    animation.start();
    return () => animation.stop();
    // Yalnız ilk görünüşte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (reduce) return <>{children}</>;
  const transform = [
    { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) },
    { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
  ];
  return <Animated.View style={Platform.OS === 'ios' ? { transform } : { transform, opacity: progress }}>{children}</Animated.View>;
}

/**
 * Kaydırılan her ekran için iOS 26 üst kenarı: kaydırma kenarı solması + yüzen cam başlık.
 * `track(y)` kaydırma konumuyla çağrılır; `chrome` ekranın EN ÜSTÜNE (kaydırılan içeriğin üstüne) yerleştirilir.
 */
export function useScrollChrome({ title, threshold, action, overDarkHero }: { title?: string; threshold: number; action?: ReactNode; overDarkHero?: boolean }) {
  const { top } = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [edge, setEdge] = useState(false);
  const [showTitle, setShowTitle] = useState(false);
  const live = useRef({ edge: false, title: false });
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) { fade.setValue(edge ? 1 : 0); return; }
    Animated.timing(fade, { toValue: edge ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  }, [edge, fade, reduceMotion]);

  function track(y: number) {
    const nextEdge = y > 4;
    if (nextEdge !== live.current.edge) { live.current.edge = nextEdge; setEdge(nextEdge); }
    if (!title) return;
    // Eşikte titremesin: belirmek için eşiği geç, kaybolmak için 24 pt geri gel.
    const nextTitle = live.current.title ? y > threshold - 24 : y > threshold;
    if (nextTitle !== live.current.title) { live.current.title = nextTitle; setShowTitle(nextTitle); }
  }

  const chrome = <>
    {/* Kaydırma kenarı: içerik durum çubuğunun altında yumuşakça solar, saat ve pil okunaklı kalır. */}
    <Animated.View pointerEvents="none" style={[ui.scrollEdge, { height: top + 30, opacity: fade }]}>
      <LinearGradient colors={[colors.background, colors.background + 'E6', colors.background + '00']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
    </Animated.View>
    {title && showTitle ? <FloatingTitle title={title} top={top} action={action} /> : null}
    {/* Koyu kapak fotoğrafı geçildikten sonra saat/pil açık zeminde: durum çubuğu koyu yazıya döner. */}
    {overDarkHero && showTitle ? <StatusBar style="dark" /> : null}
  </>;
  return { track, chrome };
}

/**
 * useScrollChrome'un bileşen hâli (1 Aralık 2026). Kanca ekranın içinde çağrılınca kaydırma eşiği her geçildiğinde
 * BÜTÜN ekran (ör. Akış'taki liste) yeniden çiziliyordu; burada durum yalnız bu küçük bileşende kalır.
 * Ekran kaydırma olayında `trackRef.current?.(y)` çağırır.
 */
export function ScrollChrome({ trackRef, ...options }: Parameters<typeof useScrollChrome>[0] & { trackRef: MutableRefObject<((y: number) => void) | undefined> }) {
  const { track, chrome } = useScrollChrome(options);
  trackRef.current = track;
  return chrome;
}

/** Üstte yüzen cam başlık kapsülü. Cam, opaklık animasyonu altında kurulamadığı için yalnızca kayarak gelir. */
function FloatingTitle({ title, top, action }: { title: string; top: number; action?: ReactNode }) {
  const reduceMotion = useReduceMotion();
  const enter = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (!reduceMotion) Animated.spring(enter, { toValue: 1, useNativeDriver: true, ...springs.press }).start();
  }, [enter, reduceMotion]);
  return (
    <View pointerEvents="box-none" style={[ui.floatingBar, { top: top + 4 }]}>
      <Animated.View style={{ transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) },
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
        <Glass style={ui.floatingTitle}>
          <Text accessibilityRole="header" style={ui.floatingTitleText} numberOfLines={1}>{tx(title)}</Text>
        </Glass>
      </Animated.View>
      {action ? <Animated.View style={[ui.floatingAction, { transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}>{action}</Animated.View> : null}
    </View>
  );
}

/** Liquid Glass kart: iOS 26'da gerçek cam, eski iOS'ta bulanık cam, Android/erişilebilirlikte opak yüzey. */
export function GlassCard({ style, tint, interactive, children }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tint?: string; interactive?: boolean }>) {
  return <Glass tint={tint} interactive={interactive} style={[ui.glassCard, style]}>{children}</Glass>;
}

/** Büyük, tırnaklı sayfa başlığı. İsteğe bağlı küçük üst etiket. */
export function PageTitle({ title, eyebrow, action }: { title: string; eyebrow?: string; action?: ReactNode }) {
  return (
    <View style={ui.pageTitle}>
      <View style={ui.flex}>
        {eyebrow ? <Text style={ui.eyebrow}>{eyebrow.toLocaleUpperCase('tr-TR')}</Text> : null}
        <Text accessibilityRole="header" accessibilityLanguage="tr-TR" style={ui.display}>{tx(title)}</Text>
      </View>
      {action}
    </View>
  );
}

export function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return <View style={ui.headingRow}><Text accessibilityRole="header" style={ui.section}>{tx(title)}</Text>{action}</View>;
}

export function IconButton({ icon, label, onPress, selected, tone = 'light' }: {
  icon: IconName; label: string; onPress: () => void; selected?: boolean; tone?: 'light' | 'dark' | 'glass';
}) {
  const color = tone === 'dark' ? colors.onDark : selected ? colors.green : colors.ink;
  return (
    <SpringPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }}
      hitSlop={4} scaleTo={0.9} onPress={() => { if (selected !== undefined) haptics.light(); onPress(); }}
      style={[ui.iconButton, tone === 'dark' && ui.darkIcon, selected && ui.selectedIcon]}>
      {tone !== 'dark' && !selected ? <Glass interactive pointerEvents="none" style={StyleSheet.absoluteFill} /> : null}
      <Ionicons name={icon} size={20} color={color} />
    </SpringPressable>
  );
}

export function ActionButton({ title, icon, onPress, secondary, busy, disabled }: {
  title: string; icon: IconName; onPress: () => void; secondary?: boolean; busy?: boolean; disabled?: boolean;
}) {
  const tint = secondary ? colors.greenDark : colors.onDark;
  return (
    <SpringPressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: Boolean(busy || disabled), busy: Boolean(busy) }}
      onPress={onPress} disabled={busy || disabled} style={[ui.action, ui.glassAction, secondary && ui.secondaryAction, (busy || disabled) && ui.busy]}>
      {/* iOS 26 "belirgin cam" (glassProminent): ana düğme renkli Liquid Glass, ikincil düğme açık renkli cam. */}
      <Glass interactive prominent={!secondary} tint={secondary ? colors.mint : colors.greenDark} pointerEvents="none" style={StyleSheet.absoluteFill} />
      {busy ? <ActivityIndicator color={tint} /> : <Ionicons name={icon} size={18} color={tint} />}
      <Text style={[ui.actionText, secondary && ui.secondaryText]}>{tx(title)}</Text>
    </SpringPressable>
  );
}

export function Choice({ label, selected, onPress, icon }: { label: string; selected: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <SpringPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} scaleTo={0.94}
      onPress={() => { haptics.selection(); onPress(); }} style={[ui.choice, selected && ui.choiceSelected]}>
      <Glass interactive prominent={selected} tint={selected ? colors.greenDark : undefined} pointerEvents="none" style={StyleSheet.absoluteFill} />
      {icon ? <Ionicons name={icon} size={16} color={selected ? colors.onDark : colors.muted} /> : null}
      <Text style={[ui.choiceLabel, selected && ui.choiceLabelSelected]}>{tx(label)}</Text>
    </SpringPressable>
  );
}

/** Boş, yükleniyor veya hata durumları: kartsız, sakin ve yönlendirici. */
export function StatusCard({ icon, title, detail, action }: { icon: IconName; title: string; detail?: string; action?: ReactNode }) {
  return (
    <View style={ui.status}>
      <View style={ui.statusIcon}><Ionicons name={icon} size={24} color={colors.green} /></View>
      <Text style={[ui.statusTitle, ui.center]}>{tx(title)}</Text>
      {detail ? <Text style={[ui.muted, ui.center]}>{tx(detail)}</Text> : null}
      {action}
    </View>
  );
}

export const ui = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg - 4, paddingTop: spacing.sm },
  afterHero: { paddingTop: 0 },
  column: { width: '100%', maxWidth: 690, alignSelf: 'center' },
  pageTitle: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.xs, marginBottom: spacing.xxs },
  eyebrow: { ...type.eyebrow, color: colors.green, marginBottom: spacing.xxs },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  display: { ...type.display, color: colors.ink },
  section: { ...type.title, flex: 1, color: colors.ink },
  itemTitle: { ...type.headline, color: colors.ink },
  muted: { ...type.caption, color: colors.muted },
  // Buzlu cam görünümlü kart: renkli ortam zemini hafifçe içinden görünür.
  // Fildişi kart: hafif saydam, ince beyaz kenar, kobalt tonlu yumuşak derinlik.
  card: { backgroundColor: '#FFFFFFE0', borderRadius: radius.lg, borderWidth: 1, borderColor: '#FFFFFF', ...cardShadow },
  // Figma "List": 30 köşe yarıçapı, beyaz %60 kenar (cam iOS 26'da gerçek Liquid Glass, eski iOS'ta bulanık cam).
  glassCard: { borderRadius: 30, borderWidth: 1, borderColor: '#FFFFFF99' },
  iconButton: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  darkIcon: { backgroundColor: colors.greenDark, borderColor: colors.greenDark },
  glassIcon: { backgroundColor: '#FFFCF6E6', borderColor: '#FFFFFF80' },
  selectedIcon: { backgroundColor: colors.mint, borderColor: colors.mint },
  action: { minHeight: 50, borderRadius: radius.pill, paddingHorizontal: spacing.lg - 4, paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, backgroundColor: colors.greenDark },
  actionText: { flexShrink: 1, color: colors.onDark, fontSize: 15, fontWeight: '600' },
  secondaryAction: { backgroundColor: 'transparent', overflow: 'hidden' },
  glassAction: Platform.OS === 'ios' ? { backgroundColor: 'transparent', overflow: 'hidden' } : {},
  scrollEdge: { position: 'absolute', top: 0, left: 0, right: 0 },
  floatingBar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  floatingTitle: { minHeight: 38, maxWidth: 260, paddingHorizontal: 18, borderRadius: radius.pill, justifyContent: 'center' },
  floatingTitleText: { fontSize: 16, fontWeight: '700', color: colors.ink, letterSpacing: -0.2 },
  floatingAction: { position: 'absolute', right: spacing.md },
  secondaryText: { color: colors.greenDark },
  busy: { opacity: 0.85 },
  choice: { minHeight: 38, paddingHorizontal: 14, paddingVertical: spacing.xs, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
  // Seçili çip renkli camdır; Android / "Saydamlığı azalt" açıkken cam opak yüzeye döner, bu zemin de onun yedeği.
  choiceSelected: Platform.OS === 'ios' ? {} : { backgroundColor: colors.greenDark },
  choiceLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  choiceLabelSelected: { color: colors.onDark },
  status: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, gap: spacing.xs },
  statusIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xxs, transform: [{ rotate: '-6deg' }] },
  statusTitle: { ...type.title, fontSize: 19, lineHeight: 24, color: colors.ink },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.72 },
});

/** iOS tarzı bölümlü seçici: seçili kapsül yayla kayar. */
export function Segmented<T extends string>({ options, value, onChange, transparent }: {
  options: ReadonlyArray<{ value: T; label: string; icon?: IconName }>; value: T; onChange: (value: T) => void;
  /** Cam bir yüzeyin içinde kullanılırken arka planı kaldırır. */
  transparent?: boolean;
}) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const [width, setWidth] = useState(0);
  const position = useRef(new Animated.Value(index)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) { position.setValue(index); return; }
    Animated.spring(position, { toValue: index, useNativeDriver: true, ...springs.slide }).start();
  }, [index, reduce, position]);
  const segment = width ? (width - 8) / options.length : 0;
  const translateX = options.length > 1 ? position.interpolate({ inputRange: options.map((_, i) => i), outputRange: options.map((_, i) => i * segment) }) : 0;
  return (
    <View accessibilityRole="tablist" style={[segmentedStyles.track, transparent && segmentedStyles.transparent]} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {transparent ? null : <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />}
      {segment ? <Animated.View pointerEvents="none" style={[segmentedStyles.thumb, { width: segment, transform: [{ translateX }] }]} /> : null}
      {options.map((option) => {
        const selected = option.value === value;
        return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={option.label}
          onPress={() => { if (!selected) { haptics.selection(); onChange(option.value); } }} style={segmentedStyles.segment}>
          {option.icon ? <Ionicons name={option.icon} size={16} color={selected ? colors.ink : colors.muted} /> : null}
          <Text style={[segmentedStyles.label, selected && segmentedStyles.labelSelected]} numberOfLines={1}>{tx(option.label)}</Text>
        </Pressable>;
      })}
    </View>
  );
}

const segmentedStyles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 4, borderRadius: radius.pill, overflow: 'hidden' },
  transparent: { backgroundColor: 'transparent' },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: radius.pill, backgroundColor: colors.surface, ...cardShadow, shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  segment: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  labelSelected: { color: colors.ink, fontWeight: '700' },
});
