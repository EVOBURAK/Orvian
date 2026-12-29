import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, I18nManager, PanResponder, StyleSheet, Text, View } from 'react-native';
import type { IconName } from '../../../icons';
import { haptics } from '../../../services/haptics';
import { Pressable } from '../../Pressable';

export type SwipeAction = { icon: IconName; label: string; color: string; onPress: () => void };
const WIDTH = 78;
/** Satırın altındaki boşluk: düğmeler kartla aynı yükseklikte biter. */
export const ROW_GAP = 5;
const forward = I18nManager.isRTL ? -1 : 1;
/** Aynı anda tek satır açık durur: yenisi açılınca öncekini kapatır. */
let openRow: (() => void) | undefined;
export function closeOpenRow() { const close = openRow; openRow = undefined; close?.(); }

/** Kaydırınca arkasındaki düğmeler görünen satır. */
export function SwipeRow({ actions, children }: { actions: SwipeAction[]; children: ReactNode }) {
  const room = actions.length * WIDTH;
  const [shift] = useState(() => new Animated.Value(0));
  const now = useRef({ open: false, room });
  now.current.room = room;
  const [row] = useState(() => {
    const settle = (open: boolean) => {
      if (open !== now.current.open) haptics.light();
      now.current.open = open;
      if (open) { if (openRow !== close) closeOpenRow(); openRow = close; } else if (openRow === close) openRow = undefined;
      Animated.spring(shift, { toValue: open ? -now.current.room : 0, damping: 24, stiffness: 280, mass: 0.8, useNativeDriver: true }).start();
    };
    const close = () => settle(false);
    const pan = PanResponder.create({
      onMoveShouldSetPanResponder: (_event, move) => now.current.room > 0 && Math.abs(move.dx) > 12 && Math.abs(move.dy) < Math.abs(move.dx) * 0.6 && (now.current.open || move.dx * forward < 0),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, move) => {
        const x = move.dx * forward - (now.current.open ? now.current.room : 0);
        shift.setValue(x > 0 ? 0 : x < -now.current.room ? -now.current.room + (x + now.current.room) * 0.25 : x);
      },
      onPanResponderRelease: (_event, move) => {
        const x = move.dx * forward - (now.current.open ? now.current.room : 0);
        settle(Math.abs(move.vx) > 0.4 ? move.vx * forward < 0 : x < -now.current.room / 2);
      },
      onPanResponderTerminate: () => settle(now.current.open),
    });
    return { pan, close };
  });
  return <View>
    <Animated.View style={[styles.actions, { opacity: shift.interpolate({ inputRange: [-2, 0], outputRange: [1, 0], extrapolate: 'clamp' }) }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {actions.map((action) => <Pressable key={action.label} onPress={() => { row.close(); action.onPress(); }} style={[styles.action, { backgroundColor: action.color }]}>
        <Ionicons name={action.icon} size={21} color="#FFFFFF" />
        <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>{action.label}</Text>
      </Pressable>)}
    </Animated.View>
    <Animated.View {...row.pan.panHandlers} style={{ transform: [{ translateX: Animated.multiply(shift, forward) }] }}>{children}</Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  actions: { position: 'absolute', top: 0, bottom: ROW_GAP, end: 0, flexDirection: 'row' },
  action: { width: WIDTH - 5, marginStart: 5, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4 },
  label: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
