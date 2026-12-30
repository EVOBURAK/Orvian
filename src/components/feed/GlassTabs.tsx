import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentRef, ReactNode } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { isRTL } from '../../i18n/direction';
import { DockMaterial } from '../../navigation/DockMaterial';
import { haptics } from '../../services/haptics';
import { springs } from '../../theme';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/*
 * PARMAKLA SÜRÜKLENEN CAM SEÇİCİ (30 Aralık 2026). Alttaki sekme çubuğunun küçüğü: camın üstündeki mercek seçili bölümde durur,
 * yana sürüklenince parmağı izler, her bölümde hafif titreşir, bırakılan bölüm açılır. Bölümler yazı boyuna göre
 * farklı genişliktedir; mercek geçerken genişliğini de değiştirir.
 */
export type GlassTab<T extends string> = { id: T; label: string; /** Yazı yerine çizilecek şey (portre gibi); `label` ekran okuyucuya kalır. */ face?: (on: boolean) => ReactNode };
type Slot = { x: number; width: number };
const HEIGHT = 48, INSET = 4;
const CATCH_UP_MS = 120;
const tone = { ink: travel.ink, on: travel.pine, fill: '#6B44C924', lens: '#FFFFFFB3', rim: '#FFFFFF' };

function GlassTabsBase<T extends string>({ items, value, onChange, style }: {
  items: readonly GlassTab<T>[]; value: T; onChange: (value: T) => void; style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const box = useRef<ComponentRef<typeof View>>(null);
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const [total, setTotal] = useState(0);
  const [hover, setHover] = useState<T>();
  const [x] = useState(() => new Animated.Value(0));
  const [width] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(0));
  const measured = total > 0 && items.every(({ id }) => slots[id]);

  const latest = useRef({ items, value, onChange, slots, total, measured, reduce });
  latest.current = { items, value, onChange, slots, total, measured, reduce };
  const placed = useRef<{ value: T; width: number }>(undefined);
  const dragging = useRef(false);

  // Ölçülen yer ekranın solundan sayılır; sağdan sola düzende mercek sağ kenara bağlı durur, sapma ona göre yazılır.
  const offset = useCallback((slot: Slot) => isRTL ? slot.x + slot.width - latest.current.total : slot.x, []);
  const move = useCallback((slot: Slot, how: 'jump' | 'spring' | number) => {
    const to = offset(slot);
    if (how === 'jump' || latest.current.reduce) { x.setValue(to); width.setValue(slot.width); return; }
    const go = (node: Animated.Value, toValue: number) => typeof how === 'number'
      ? Animated.timing(node, { toValue, duration: how, useNativeDriver: false, isInteraction: false })
      : Animated.spring(node, { toValue, ...springs.slide, useNativeDriver: false, isInteraction: false });
    Animated.parallel([go(x, to), go(width, slot.width)]).start();
  }, [offset, width, x]);

  useLayoutEffect(() => {
    const slot = slots[value];
    if (!measured || !slot || dragging.current) return;
    const before = placed.current;
    placed.current = { value, width: total };
    move(slot, !before || before.width !== total || before.value === value ? 'jump' : 'spring');
  }, [measured, move, slots, total, value]);

  const [pan] = useState(() => {
    let left = 0, startedAt = 0;
    let over: T | undefined;
    const raise = (up: boolean) => {
      if (latest.current.reduce) { lift.setValue(0); return; }
      Animated.spring(lift, { toValue: up ? 1 : 0, ...(up ? springs.press : springs.release), useNativeDriver: true, isInteraction: false }).start();
    };
    /** Bölümler ekrandaki sıraya göre (sağdan sola düzende de soldan başlar). */
    const ordered = () => latest.current.items.map(({ id }) => ({ id, ...latest.current.slots[id] })).sort((a, b) => a.x - b.x);
    function follow(pageX: number) {
      const row = ordered();
      const centres = row.map((slot) => slot.x + slot.width / 2);
      const at = Math.min(Math.max(pageX - left, centres[0]), centres[centres.length - 1]);
      let i = 0;
      while (i < row.length - 2 && at > centres[i + 1]) i += 1;
      const part = Math.min(1, Math.max(0, (at - centres[i]) / Math.max(1, centres[i + 1] - centres[i])));
      const wide = row[i].width + (row[i + 1].width - row[i].width) * part;
      // Mercek seçili bölümden parmağın altına sıçramaz, kısa sürede yetişir.
      const remaining = CATCH_UP_MS - (Date.now() - startedAt);
      move({ x: at - wide / 2, width: wide }, remaining > 16 ? remaining : 'jump');
      const next = row.find((slot) => at < slot.x + slot.width) ?? row[row.length - 1];
      if (next.id === over) return;
      over = next.id;
      setHover(next.id);
      haptics.selection();
    }
    function finish(select: boolean) {
      const now = latest.current;
      const chosen = select && over !== undefined ? over : now.value;
      over = undefined;
      dragging.current = false;
      setHover(undefined);
      raise(false);
      placed.current = { value: chosen, width: now.total };
      move(now.slots[chosen], 'spring');
      if (chosen !== now.value) now.onChange(chosen);
    }
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        box.current?.measureInWindow((at) => { left = at; });
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => latest.current.measured && latest.current.items.length > 1
        && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => { startedAt = Date.now(); dragging.current = true; raise(true); follow(nativeEvent.pageX); },
      onPanResponderMove: ({ nativeEvent }) => follow(nativeEvent.pageX),
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
    });
  });

  const measure = (id: T) => ({ nativeEvent: { layout } }: LayoutChangeEvent) => setSlots((current) => {
    const known = current[id];
    return known && Math.abs(known.x - layout.x) < 0.5 && Math.abs(known.width - layout.width) < 0.5 ? current : { ...current, [id]: { x: layout.x, width: layout.width } };
  });

  return <View style={[styles.capsule, style]}>
    <DockMaterial radius={HEIGHT / 2} />
    <View ref={box} collapsable={false} accessibilityRole="tablist" style={styles.row} {...pan.panHandlers} onLayout={({ nativeEvent }) => setTotal(nativeEvent.layout.width)}>
      {measured ? <Animated.View pointerEvents="none" style={[styles.slot, { width, transform: [{ translateX: x }] }]}>
        <Animated.View style={[styles.lens, { backgroundColor: tone.fill, transform: [{ scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }] }]}>
          <Animated.View style={[styles.lens, styles.shine, { opacity: lift }]} />
        </Animated.View>
      </Animated.View> : null}
      {items.map(({ id, label, face }) => {
        const on = (hover ?? value) === id;
        return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: value === id }} accessibilityLabel={label} onLayout={measure(id)}
          onPress={() => { if (id !== value) onChange(id); }} style={({ pressed }) => [styles.item, face && styles.faceItem, on && !measured && styles.plain, pressed && styles.pressed]}>
          {face ? face(on) : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} maxFontSizeMultiplier={1.2}
            style={[styles.text, on && styles.textOn]}>{label}</Text>}
        </Pressable>;
      })}
    </View>
  </View>;
}
export const GlassTabs = memo(GlassTabsBase) as typeof GlassTabsBase;

const styles = StyleSheet.create({
  capsule: { height: HEIGHT, padding: INSET, borderRadius: HEIGHT / 2, borderCurve: 'continuous', boxShadow: '0px 6px 18px #1C10351F' },
  row: { flex: 1, flexDirection: 'row' },
  slot: { position: 'absolute', start: 0, top: 0, bottom: 0 },
  lens: { ...StyleSheet.absoluteFill, borderRadius: HEIGHT / 2 - INSET, borderCurve: 'continuous' },
  shine: { backgroundColor: tone.lens, borderWidth: 1, borderColor: tone.rim, boxShadow: '0px 4px 14px #1C10352E' },
  item: { flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: HEIGHT / 2 - INSET, borderCurve: 'continuous' },
  faceItem: { flexGrow: 0, flexShrink: 0, minWidth: 48, paddingHorizontal: 6 },
  plain: { backgroundColor: tone.fill },
  // Kalınlık değişince bölümün genişliği oynamasın: seçili yazı da aynı kalınlıkta, yalnız rengi değişir.
  text: { color: tone.ink, fontSize: 15, lineHeight: 20, fontWeight: '700', letterSpacing: -0.2, textAlign: 'center' },
  textOn: { color: tone.on },
  pressed: { opacity: 0.7 },
});
