import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { t } from '../../../i18n';
import type { IconName } from '../../../icons';
import { haptics } from '../../../services/haptics';
import { reactions } from '../../../services/social/messages';
import { appleSpring } from '../../../theme';
import { SpringPressable, useReduceMotion } from '../../motion';
import { Pressable } from '../../Pressable';
import { TravelMaterial } from '../../TravelUI';
import { useBackLayer } from './back';
import { chat } from './ChatParts';

export type MenuAction = { icon: IconName; label: string; onPress: () => void; danger?: boolean; detail?: string };
const spring = appleSpring(0.34, 0.82);

/** Alttan gelen kart: tepkiler (mesajda), kısa başlık ve yapılabilecekler. Sohbetin ve listedeki satırın seçenekleri de bunu kullanır. */
export function MessageMenu({ preview, picked, onReact, actions, onClosed }: {
  preview: string; picked?: string; onReact?: (emoji: string | undefined) => void; actions: MenuAction[]; onClosed: () => void;
}) {
  const reduce = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const leaving = useRef(false);
  const close = useCallback((then?: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    const done = () => { onClosed(); then?.(); };
    if (reduce) { done(); return; }
    Animated.timing(shown, { toValue: 0, duration: 170, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(done);
  }, [onClosed, reduce, shown]);
  useEffect(() => {
    if (!reduce) Animated.spring(shown, { toValue: 1, ...spring, useNativeDriver: true }).start();
  }, [reduce, shown]);
  useBackLayer(true, close);
  return <View accessibilityViewIsModal style={styles.layer}>
    <Animated.View style={[styles.scrim, { opacity: shown }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} style={StyleSheet.absoluteFill} onPress={() => close()} />
    </Animated.View>
    <Animated.View style={[styles.card, { transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [460, 0] }) }] }]}>
      <TravelMaterial radius={30} floating />
      {onReact ? <View style={styles.reactions}>
        {reactions.map((emoji) => <SpringPressable key={emoji} accessibilityRole="button" accessibilityLabel={t('{emoji} tepkisi', { emoji })} accessibilityState={{ selected: picked === emoji }}
          scaleTo={0.82} onPress={() => { haptics.light(); close(() => onReact(picked === emoji ? undefined : emoji)); }} style={[styles.reaction, picked === emoji && styles.picked]}>
          <Text style={styles.emoji} allowFontScaling={false}>{emoji}</Text>
        </SpringPressable>)}
      </View> : null}
      <Text style={styles.preview} numberOfLines={2}>{preview}</Text>
      {actions.map((action) => <Pressable key={action.label} accessibilityRole="button" onPress={() => close(action.onPress)} style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}>
        <Ionicons name={action.icon} size={21} color={action.danger ? chat.danger : chat.accent} />
        <Text style={[styles.label, action.danger && styles.danger]}>{action.label}</Text>
        {action.detail ? <Text style={styles.detail}>{action.detail}</Text> : null}
      </Pressable>)}
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 6 },
  // Güvenli alanın dışına da taşar: durum çubuğunun ve alt çizginin arkası da kararır.
  scrim: { position: 'absolute', start: 0, end: 0, top: -120, bottom: -120, backgroundColor: '#1C10355C' },
  card: { margin: 12, paddingVertical: 12, borderRadius: 30, borderCurve: 'continuous', boxShadow: '0px 12px 36px #1C10352E' },
  reactions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, paddingBottom: 8 },
  reaction: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  picked: { backgroundColor: '#E6DAFC' },
  emoji: { fontSize: 28, lineHeight: 36 },
  preview: { color: chat.muted, fontSize: 14, lineHeight: 19, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 8 },
  action: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20 },
  actionPressed: { backgroundColor: '#5939BD14' },
  label: { flex: 1, color: chat.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  detail: { color: chat.muted, fontSize: 13, lineHeight: 18 },
  danger: { color: chat.danger },
});
