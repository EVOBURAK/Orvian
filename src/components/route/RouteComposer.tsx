import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { liquid } from '../liquid';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/*
 * ROTA KURUCU (30 Aralık 2026): başlangıç, duraklar ve varış tek bir dikey çizgide.
 *  - Satıra dokun: o noktayı ara. X: çıkar. Sağdaki tutamak: basılı tutup sürükle, sıra değişsin (sona çekilen durak
 *    varış olur).
 *  - Duraklar yalnız bu yolculuğa eklenir; kalıcı plana (Geziler) dokunmaz.
 * Sürüklerken panelin kendi hareketi durdurulur (onDragging); yoksa parmak paneli de çekiyordu.
 */
export type ComposerPoint = { id: string; name: string; icon?: IconName };

type Props = {
  origin: { name: string; current?: boolean };
  /** Duraklar, sonda varış (varsa). */
  points: ComposerPoint[];
  hasDestination: boolean;
  onOrigin: () => void;
  onResetOrigin: () => void;
  onPoint: (index: number) => void;
  onRemove: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  onAddStop: () => void;
  onSwap: () => void;
  onDragging: (active: boolean) => void;
};

const ROW = 54;

export function RouteComposer({ origin, points, hasDestination, onOrigin, onResetOrigin, onPoint, onRemove, onReorder, onAddStop, onSwap, onDragging }: Props) {
  const [dragging, setDragging] = useState<number | null>(null);
  const target = useRef(0);
  const [slot, setSlot] = useState(0);
  const lift = useRef(new Animated.Value(0)).current;
  const sortable = hasDestination && points.length > 1;
  const begin = useCallback((index: number) => {
    target.current = index;
    lift.setValue(0);
    setSlot(index);
    setDragging(index);
    onDragging(true);
    haptics.medium();
  }, [lift, onDragging]);
  const move = useCallback((index: number, dy: number) => {
    lift.setValue(Math.max(-index * ROW - 10, Math.min((points.length - 1 - index) * ROW + 10, dy)));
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
    <View style={styles.row}>
      <View style={styles.rail}>
        <View style={styles.startDot} />
        <View style={[styles.line, styles.lineDown]} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Nereden') + ', ' + (origin.current ? t('Konumun') : tx(origin.name))} onPress={onOrigin}
        style={({ pressed }) => [styles.name, styles.divider, pressed && styles.pressed]}>
        <Text style={styles.label}>{t('Nereden')}</Text>
        <Text style={styles.value} numberOfLines={1}>{origin.current ? t('Konumun') : tx(origin.name) || t('Konum seç')}</Text>
      </Pressable>
      {!origin.current ? <Tool icon="locate" label={t('Konumumdan başla')} onPress={onResetOrigin} />
        : hasDestination && points.length === 1 ? <Tool icon="swap-vertical" label={t('Başlangıç ve varışı değiştir')} onPress={onSwap} /> : null}
    </View>

    {points.map((point, index) => <PointRow key={point.id} point={point} index={index} last={index === points.length - 1} finish={hasDestination && index === points.length - 1}
      sortable={sortable} dragging={dragging} slot={slot} lift={lift} onPress={onPoint} onRemove={onRemove} onBegin={begin} onMove={move} onEnd={end} />)}

    {!hasDestination ? <View style={styles.row}>
      <View style={styles.rail}>
        <View style={[styles.line, styles.lineUp]} />
        <Ionicons name="location" size={20} color={travel.pine} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Nereye') + ', ' + t('konum seçilmedi')} onPress={() => onPoint(points.length)}
        style={({ pressed }) => [styles.ask, pressed && styles.pressed]}>
        <Ionicons name="search" size={18} color={travel.pine} />
        <Text style={styles.askText} numberOfLines={1}>{t('Nereye gidiyorsun?')}</Text>
      </Pressable>
    </View> : <Pressable accessibilityRole="button" onPress={onAddStop} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
      <View style={styles.addIcon}><Ionicons name="add" size={17} color={travel.pine} /></View>
      <Text style={styles.addText}>{t('Durak ekle')}</Text>
    </Pressable>}
  </View>;
}

function PointRow({ point, index, last, finish, sortable, dragging, slot, lift, onPress, onRemove, onBegin, onMove, onEnd }: {
  point: ComposerPoint; index: number; last: boolean; finish: boolean; sortable: boolean; dragging: number | null; slot: number; lift: Animated.Value;
  onPress: (index: number) => void; onRemove: (index: number) => void;
  onBegin: (index: number) => void; onMove: (index: number, dy: number) => void; onEnd: (index: number) => void;
}) {
  const reduce = useReduceMotion();
  const mine = dragging === index;
  // Sürüklenen satır geçtikçe diğerleri yer açar.
  const shift = dragging === null || mine ? 0 : dragging < index && slot >= index ? -ROW : dragging > index && slot <= index ? ROW : 0;
  const offset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (dragging === null || reduce) { offset.setValue(shift); return; }
    Animated.spring(offset, { toValue: shift, useNativeDriver: true, damping: 24, stiffness: 320, mass: 0.7 }).start();
  }, [dragging, offset, reduce, shift]);
  const latest = useRef({ index, onBegin, onMove, onEnd });
  latest.current = { index, onBegin, onMove, onEnd };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => latest.current.onBegin(latest.current.index),
    onPanResponderMove: (_, gesture) => latest.current.onMove(latest.current.index, gesture.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: () => latest.current.onEnd(latest.current.index),
    onPanResponderTerminate: () => latest.current.onEnd(latest.current.index),
  }), []);
  return <Animated.View style={[styles.row, mine && styles.lifted, { transform: [{ translateY: mine ? lift : offset }] }]}>
    <View style={styles.rail}>
      <View style={[styles.line, styles.lineUp]} />
      {!last ? <View style={[styles.line, styles.lineDown]} /> : null}
      {finish ? <View style={styles.pin}><Ionicons name="location" size={20} color={travel.pine} /></View>
        : <View style={styles.stop}>{point.icon ? <Ionicons name={point.icon} size={11} color={travel.inverse} /> : <Text style={styles.stopText}>{index + 1}</Text>}</View>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={(finish ? t('Nereye') : t('{n}. durak', { n: index + 1 })) + ', ' + tx(point.name)} onPress={() => onPress(index)}
      accessibilityActions={sortable ? [{ name: 'increment', label: t('Aşağı taşı') }, { name: 'decrement', label: t('Yukarı taşı') }] : undefined}
      onAccessibilityAction={({ nativeEvent }) => {
        const to = index + (nativeEvent.actionName === 'increment' ? 1 : -1);
        if (to >= 0) { onBegin(index); onMove(index, (to - index) * ROW); onEnd(index); }
      }}
      style={({ pressed }) => [styles.name, styles.divider, pressed && styles.pressed]}>
      <Text style={styles.label}>{finish ? t('Nereye') : t('{n}. durak', { n: index + 1 })}</Text>
      <Text style={styles.value} numberOfLines={1}>{tx(point.name)}</Text>
    </Pressable>
    <Tool icon="close" label={t('{name} noktasını çıkar', { name: tx(point.name) })} onPress={() => onRemove(index)} faint />
    {sortable ? <View {...pan.panHandlers} accessible={false} style={styles.handle}>
      <Ionicons name="reorder-three" size={24} color={travel.faint} />
    </View> : null}
  </Animated.View>;
}

function Tool({ icon, label, onPress, faint }: { icon: IconName; label: string; onPress: () => void; faint?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.tool, !faint && liquid.quiet, !faint && styles.flat, pressed && styles.pressed]}>
    <Ionicons name={icon} size={faint ? 18 : 19} color={faint ? travel.faint : travel.pine} />
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, paddingRight: 6 },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', borderRadius: 18, backgroundColor: travel.surface, marginTop: StyleSheet.hairlineWidth },
  lifted: { zIndex: 5, backgroundColor: travel.subtle, boxShadow: '0px 8px 20px #1C10352E' },
  rail: { width: 46, height: '100%', alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', width: 2.5, backgroundColor: '#D3C1F1' },
  lineUp: { top: -1, height: ROW / 2 - 12 },
  lineDown: { bottom: -1, height: ROW / 2 - 11 },
  startDot: { width: 15, height: 15, borderRadius: 8, borderWidth: 4, borderColor: travel.pine, backgroundColor: travel.surface },
  pin: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  stop: { width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.accent },
  stopText: { color: travel.inverse, fontSize: 11.5, lineHeight: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  name: { flex: 1, minWidth: 0, height: '100%', justifyContent: 'center', gap: 1 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  label: { fontSize: 11.5, lineHeight: 15, fontWeight: '700', color: travel.muted },
  value: { fontSize: 16, lineHeight: 21, fontWeight: '700', letterSpacing: -0.2, color: travel.ink },
  ask: { flex: 1, minWidth: 0, minHeight: 42, marginRight: 6, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, borderRadius: 21, backgroundColor: travel.mint },
  askText: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: travel.pine },
  add: { minHeight: 46, flexDirection: 'row', alignItems: 'center' },
  addIcon: { width: 24, height: 24, marginHorizontal: 11, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  addText: { fontSize: 15, fontWeight: '700', color: travel.pine },
  tool: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  flat: { boxShadow: undefined },
  handle: { width: 40, height: ROW, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.62 },
});
