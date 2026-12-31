import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { dual, pin } from '../../appearance/darkColors';
import { t, tx } from '../../i18n';
import { flow } from '../../i18n/direction';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/*
 * DURAK KARTI (30 Aralık 2026; 1 Ocak 2027'de Apple Haritalar düzeni): başlangıç, duraklar ve varış tek kartta.
 *  - Satıra dokun: o noktayı ara. Sağdaki tutamak: sürükle, sıra değişsin. Başlangıç ve varış da taşınır; iki nokta
 *    varken sürüklemek ikisinin yerini değiştirir.
 *  - Satırı kenara kaydır: "Çıkar" düğmesi açılır, sonuna kadar kaydırınca doğrudan çıkar. Aynı iş arama sayfasında da var.
 *  - Duraklar yalnız bu yolculuğa eklenir; kalıcı plana (Geziler) dokunmaz.
 * Sürüklerken panelin kendi hareketi durdurulur (onDragging); yoksa parmak paneli de çekiyordu.
 */
export type ComposerPoint = { id: string; kind: 'origin' | 'stop' | 'finish'; name: string; icon?: IconName; removable?: boolean };

type Props = {
  /** Başlangıç, duraklar, sonda varış (varsa). */
  points: ComposerPoint[];
  hasDestination: boolean;
  onPoint: (index: number) => void;
  onRemove: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  onAddStop: () => void;
  onDragging: (active: boolean) => void;
};

const ROW = 52;
const REMOVE = 92;

export function RouteComposer({ points, hasDestination, onPoint, onRemove, onReorder, onAddStop, onDragging }: Props) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [swiped, setSwiped] = useState<string | null>(null);
  const target = useRef(0);
  const [slot, setSlot] = useState(0);
  const lift = useRef(new Animated.Value(0)).current;
  const sortable = hasDestination && points.length > 1;
  const begin = useCallback((index: number) => {
    target.current = index;
    lift.setValue(0);
    setSwiped(null);
    setSlot(index);
    setDragging(index);
    onDragging(true);
    haptics.medium();
  }, [lift, onDragging]);
  const move = useCallback((index: number, dy: number) => {
    lift.setValue(Math.max(-index * ROW - 8, Math.min((points.length - 1 - index) * ROW + 8, dy)));
    const next = Math.max(0, Math.min(points.length - 1, Math.round((index * ROW + dy) / ROW)));
    if (next === target.current) return;
    target.current = next;
    setSlot(next);
    haptics.selection();
  }, [lift, points.length]);
  const end = useCallback((index: number) => {
    const to = target.current;
    Animated.timing(lift, { toValue: (to - index) * ROW, duration: 130, useNativeDriver: true }).start(() => {
      setDragging(null);
      lift.setValue(0);
      onDragging(false);
      if (to !== index) onReorder(index, to);
    });
  }, [lift, onDragging, onReorder]);

  return <View style={styles.card}>
    {/* Bağlantı çubukları ve çizgiler yerinde durur; satırlar üstünde taşınır. */}
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {points.map(({ id }, index) => <View key={id} style={[styles.link, { top: (index + 1) * ROW - 7 }]} />)}
      {points.map(({ id }, index) => <View key={id} style={[styles.rule, { top: (index + 1) * ROW }]} />)}
    </View>
    {points.map((point, index) => <PointRow key={point.id} point={point} index={index} count={points.length} sortable={sortable} dragging={dragging} slot={slot} lift={lift}
      open={swiped === point.id} onOpen={(open) => setSwiped(open ? point.id : null)} onPress={onPoint} onRemove={onRemove} onBegin={begin} onMove={move} onEnd={end} />)}
    {hasDestination ? <Pressable key="ekle" accessibilityRole="button" accessibilityLabel={t('Durak ekle')} onPress={onAddStop} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Bubble tone="blue" icon="add" size={24} />
      <Text style={[styles.name, styles.blue]}>{t('Durak ekle')}</Text>
    </Pressable> : <Pressable key="nereye" accessibilityRole="button" accessibilityLabel={t('Nereye') + ', ' + t('konum seçilmedi')} onPress={() => onPoint(points.length)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Bubble tone="blue" icon="search" size={18} />
      <Text style={[styles.name, styles.blue]} numberOfLines={1}>{t('Nereye gidiyorsun?')}</Text>
    </Pressable>}
  </View>;
}

const bubbles = { blue: ['#4C97FF', '#1E62E0'], coral: ['#F79A56', '#E2631A'], navy: ['#3F5E9E', '#16305F'], gray: ['#9AA3B5', '#69738A'] } as const;
type Tone = keyof typeof bubbles;

function Bubble({ tone, icon, text, size = 17 }: { tone: Tone; icon?: IconName; text?: string; size?: number }) {
  return <View style={styles.rail}>
    <LinearGradient colors={[pin(bubbles[tone][0]), pin(bubbles[tone][1])]} style={styles.bubble}>
      {icon ? <Ionicons name={icon} size={size} color={pin('#FFFFFF')} /> : <Text style={styles.bubbleText}>{text}</Text>}
    </LinearGradient>
  </View>;
}

function PointRow({ point, index, count, sortable, dragging, slot, lift, open, onOpen, onPress, onRemove, onBegin, onMove, onEnd }: {
  point: ComposerPoint; index: number; count: number; sortable: boolean; dragging: number | null; slot: number; lift: Animated.Value; open: boolean;
  onOpen: (open: boolean) => void; onPress: (index: number) => void; onRemove: (index: number) => void;
  onBegin: (index: number) => void; onMove: (index: number, dy: number) => void; onEnd: (index: number) => void;
}) {
  const reduce = useReduceMotion();
  const mine = dragging === index;
  const removable = point.removable !== false;
  // Sürüklenen satır geçtikçe diğerleri yer açar.
  const shift = dragging === null || mine ? 0 : dragging < index && slot >= index ? -ROW : dragging > index && slot <= index ? ROW : 0;
  const offset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (dragging === null || reduce) { offset.setValue(shift); return; }
    Animated.spring(offset, { toValue: shift, useNativeDriver: true, damping: 24, stiffness: 320, mass: 0.7 }).start();
  }, [dragging, offset, reduce, shift]);
  // Kenara kaydırma: 0 kapalı, 1 "Çıkar" düğmesi açık.
  const reveal = useRef(new Animated.Value(0)).current;
  const width = useRef(320);
  useEffect(() => {
    if (reduce) { reveal.setValue(open ? 1 : 0); return; }
    Animated.spring(reveal, { toValue: open ? 1 : 0, useNativeDriver: true, damping: 26, stiffness: 300, mass: 0.8 }).start();
  }, [open, reduce, reveal]);
  const latest = useRef({ index, open, removable, onOpen, onRemove, onBegin, onMove, onEnd });
  latest.current = { index, open, removable, onOpen, onRemove, onBegin, onMove, onEnd };
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => latest.current.onBegin(latest.current.index),
    onPanResponderMove: (_, gesture) => latest.current.onMove(latest.current.index, gesture.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: () => latest.current.onEnd(latest.current.index),
    onPanResponderTerminate: () => latest.current.onEnd(latest.current.index),
  }), []);
  const swipe = useMemo(() => {
    const share = (dx: number) => (latest.current.open ? 1 : 0) - dx * flow / REMOVE;
    const settle = (open: boolean) => {
      latest.current.onOpen(open);
      Animated.spring(reveal, { toValue: open ? 1 : 0, useNativeDriver: true, damping: 26, stiffness: 300, mass: 0.8 }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => latest.current.removable && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.4 && (latest.current.open || dx * flow < 0),
      onPanResponderMove: (_, { dx }) => reveal.setValue(Math.max(0, Math.min(width.current / REMOVE, share(dx)))),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, { dx, vx }) => {
        if (share(dx) * REMOVE > width.current * 0.62) { latest.current.onOpen(false); latest.current.onRemove(latest.current.index); return; }
        settle(share(dx) - vx * flow * 0.6 > 0.5);
      },
      onPanResponderTerminate: () => settle(latest.current.open),
    });
  }, [reveal]);
  const label = point.kind === 'origin' ? t('Nereden') : point.kind === 'finish' ? t('Nereye') : t('{n}. durak', { n: index });
  return <Animated.View onLayout={({ nativeEvent }) => { width.current = nativeEvent.layout.width; }}
    style={[styles.row, mine && styles.lifted, { transform: [{ translateY: mine ? lift : offset }] }]}>
    <Animated.View {...swipe.panHandlers} style={[styles.body, { transform: [{ translateX: Animated.multiply(reveal, -REMOVE * flow) }] }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + tx(point.name)}
        accessibilityActions={[...(sortable && index > 0 ? [{ name: 'decrement', label: t('Yukarı taşı') }] : []), ...(sortable && index < count - 1 ? [{ name: 'increment', label: t('Aşağı taşı') }] : []),
          ...(removable ? [{ name: 'delete', label: t('Çıkar') }] : [])]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'delete') { onRemove(index); return; }
          onBegin(index); onMove(index, (nativeEvent.actionName === 'increment' ? 1 : -1) * ROW); onEnd(index);
        }}
        onPress={() => { if (open) onOpen(false); else onPress(index); }} style={({ pressed }) => [styles.press, pressed && styles.pressed]}>
        {point.kind === 'origin' ? <Bubble tone="blue" icon={point.icon ?? 'navigate'} /> : point.kind === 'finish' ? <Bubble tone="navy" icon={point.icon ?? 'flag'} />
          : point.icon ? <Bubble tone="gray" icon={point.icon} /> : <Bubble tone="coral" text={String(index)} />}
        <Text style={styles.name} numberOfLines={1}>{tx(point.name)}</Text>
      </Pressable>
      {sortable ? <View {...drag.panHandlers} accessible={false} style={styles.handle}>
        {[0, 1, 2].map((bar) => <View key={bar} style={styles.bar} />)}
      </View> : null}
    </Animated.View>
    {removable ? <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.remove, { transform: [{ translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [(REMOVE + 6) * flow, 0], extrapolateRight: 'clamp' }) }] }]}>
      <Pressable onPress={() => { onOpen(false); onRemove(index); }} style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}>
        <Text style={styles.removeText} numberOfLines={1}>{t('Çıkar')}</Text>
      </Pressable>
    </Animated.View> : null}
  </Animated.View>;
}

const RAIL = 58;
const styles = StyleSheet.create({
  card: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: dual('#FFFFFFB8', '#FFFFFF14') },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center' },
  body: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center' },
  press: { flex: 1, minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center' },
  lifted: { zIndex: 5, borderRadius: 20, borderCurve: 'continuous', backgroundColor: dual('#FFFFFF', '#3A4256'), boxShadow: '0px 6px 18px #1C10353D' },
  rail: { width: RAIL, height: '100%', alignItems: 'center', justifyContent: 'center' },
  bubble: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bubbleText: { color: pin('#FFFFFF'), fontSize: 15, lineHeight: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  link: { position: 'absolute', start: RAIL / 2 - 2, width: 4, height: 14, borderRadius: 2, backgroundColor: dual('#1C103526', '#FFFFFF40') },
  rule: { position: 'absolute', start: RAIL, end: 16, height: StyleSheet.hairlineWidth, backgroundColor: dual('#1C103524', '#FFFFFF2B') },
  name: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 23, fontWeight: '500', letterSpacing: -0.2, color: travel.ink },
  blue: { color: dual('#1F5FD0', '#7DB2FF') },
  handle: { width: 54, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 4 },
  bar: { width: 21, height: 1.75, borderRadius: 1, backgroundColor: dual('#1C103552', '#FFFFFF66') },
  remove: { position: 'absolute', end: 6, top: 6, bottom: 6, width: REMOVE - 6 },
  removeButton: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: 20, borderCurve: 'continuous', backgroundColor: pin('#D92D3A') },
  removeText: { color: pin('#FFFFFF'), fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.62 },
});
