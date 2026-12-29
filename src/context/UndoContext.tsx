import { Ionicons } from '@react-native-vector-icons/ionicons';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ButtonMaterial } from '../components/Glass';
import { useReduceMotion } from '../components/motion';
import { TravelMaterial, travel } from '../components/TravelUI';
import { haptics } from '../services/haptics';
import { spacing, springs } from '../theme';

import { t, tx } from '../i18n';
type UndoEntry = { id: number; message: string; undo: () => void };
type UndoContextValue = { showUndo: (message: string, undo: () => void) => void };

const UndoContext = createContext<UndoContextValue>({ showUndo: () => undefined });
const VISIBLE_MS = 5000;

/**
 * Onay penceresi yerine "Geri al": silme hemen olur, birkaç saniye geri alınabilir.
 * Apple'ın "kolay geri alma, seyrek onay" ilkesi.
 */
export function UndoProvider({ children }: PropsWithChildren) {
  const { bottom } = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [entry, setEntry] = useState<UndoEntry | null>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const animation = reduce
      ? Animated.timing(progress, { toValue: 0, duration: 160, useNativeDriver: true })
      : Animated.spring(progress, { toValue: 0, useNativeDriver: true, ...springs.release });
    animation.start(({ finished }) => { if (finished) setEntry(null); });
  }, [progress, reduce]);

  const showUndo = useCallback((message: string, undo: () => void) => {
    counter.current += 1;
    setEntry({ id: counter.current, message, undo });
    AccessibilityInfo.announceForAccessibility(t('{message}. Geri almak için düğmeye dokun.', { message: tx(message) }));
    const animation = reduce
      ? Animated.timing(progress, { toValue: 1, duration: 160, useNativeDriver: true })
      : Animated.spring(progress, { toValue: 1, useNativeDriver: true, ...springs.enter });
    animation.start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(hide, VISIBLE_MS);
  }, [hide, progress, reduce]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Değer sabit: her çizimde yeni nesne, bütün "Geri al" kullanıcılarını (harita dahil) yeniden çizdiriyordu.
  const value = useMemo(() => ({ showUndo }), [showUndo]);

  const translateY = reduce ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] });

  return (
    <UndoContext.Provider value={value}>
      {children}
      {entry ? <Animated.View pointerEvents="box-none" style={[styles.anchor, { bottom: Math.max(bottom, 8) + 84,
        // iOS'ta cam, saydam bir ebeveynde çizilmez: solma yerine alttan kayarak gelir.
        ...(Platform.OS === 'ios' ? {} : { opacity: progress }), transform: [{ translateY: Platform.OS === 'ios' && !reduce ? progress.interpolate({ inputRange: [0, 1], outputRange: [140, 0] }) : translateY }] }]}>
        <View style={styles.toast}>
          <TravelMaterial radius={29} floating />
          <View style={styles.row} accessibilityLiveRegion="polite">
            <View style={styles.badge}><Ionicons name="checkmark" size={18} color={travel.pine} /></View>
            <Text style={styles.message} numberOfLines={2}>{tx(entry.message)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Geri al')} hitSlop={10}
              onPress={() => { haptics.success(); entry.undo(); hide(); }} style={({ pressed }) => [styles.undo, pressed && styles.pressed]}>
              <ButtonMaterial radius={21} live={false} />
              <Ionicons name="arrow-undo" size={15} color="#FFFFFF" />
              <Text style={styles.undoText}>{t('Geri al')}</Text>
            </Pressable>
          </View>
        </View>
      </Animated.View> : null}
    </UndoContext.Provider>
  );
}

export function useUndo() {
  return useContext(UndoContext);
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: spacing.md, right: spacing.md, alignItems: 'center' },
  toast: { width: '100%', maxWidth: 500, borderRadius: 29, borderCurve: 'continuous' },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 12, paddingRight: 8 },
  message: { flex: 1, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, paddingHorizontal: 16, borderRadius: 21 },
  undoText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
