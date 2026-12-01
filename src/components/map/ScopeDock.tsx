import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { haptics } from '../../services/haptics';
import { colors, radius, spacing, springs } from '../../theme';
import { Glass } from '../Glass';
import { useReduceMotion } from '../motion';
import { Segmented } from '../ScreenKit';

export type MapScope = 'Keşif' | 'Rota';

/**
 * Haritanın üst köşesindeki bölüm seçici (1 Aralık 2026). iOS 26 sekme çubuğu gibi davranır: harita kaydırılınca
 * "Keşif | Rota" kapsülü sola, tek yuvarlak düğmeye (seçili bölümün simgesi) toplanır; düğmeye basınca kapsül o
 * düğmeden yaylı bir animasyonla açılır. Arama düğmesi hep sağda kalır.
 *
 * Animasyon yalnız ölçekle (yerel sürücü): iOS'ta opaklığı 1'in altında olan bir ebeveyn içinde ilk kez çizilen cam
 * görünmez kalıyor, bu yüzden solma yok. Kapanan parça animasyon bitince ağaçtan çıkar.
 */
export const ScopeDock = memo(function ScopeDock({ scope, compact, onScope, onExpand, onSearch, onDayPlan }: {
  scope: MapScope; compact: boolean; onScope: (scope: MapScope) => void; onExpand: () => void; onSearch: () => void; onDayPlan: () => void;
}) {
  const reduce = useReduceMotion();
  const open = useRef(new Animated.Value(compact ? 0 : 1)).current;
  const [pill, setPill] = useState(!compact);
  const [button, setButton] = useState(compact);

  useEffect(() => {
    if (compact) setButton(true); else setPill(true);
    const done = () => { if (compact) setPill(false); else setButton(false); };
    if (reduce) { open.setValue(compact ? 0 : 1); done(); return undefined; }
    const animation = Animated.spring(open, { toValue: compact ? 0 : 1, useNativeDriver: true, ...springs.slide });
    animation.start(({ finished }) => { if (finished) done(); });
    return () => animation.stop();
  }, [compact, open, reduce]);

  const pillScale = open.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
  const buttonScale = open.interpolate({ inputRange: [0, 1], outputRange: [1, 0.3] });
  const sideScale = open.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });

  return <View pointerEvents="box-none" style={styles.row}>
    <View pointerEvents="box-none" style={styles.slot}>
      {pill ? <Animated.View pointerEvents={compact ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, styles.origin, { transform: [{ scale: pillScale }] }]}>
        <Glass interactive style={styles.pill}>
          <Segmented transparent value={scope} onChange={onScope} options={options} />
        </Glass>
      </Animated.View> : null}
      {button ? <Animated.View pointerEvents={compact ? 'auto' : 'none'} style={[styles.buttonWrap, styles.origin, { transform: [{ scale: buttonScale }] }]}>
        <Glass interactive style={styles.round}>
          <Pressable accessibilityRole="button" accessibilityLabel={scope + ' bölümü. Bölüm seçiciyi aç'} hitSlop={6}
            onPress={() => { haptics.selection(); onExpand(); }} style={styles.hit}>
            <Ionicons name={scope === 'Keşif' ? 'compass' : 'navigate'} size={22} color={colors.green} />
          </Pressable>
        </Glass>
      </Animated.View> : null}
    </View>
    {pill && scope === 'Keşif' ? <Animated.View pointerEvents={compact ? 'none' : 'auto'} style={{ transform: [{ scale: sideScale }] }}>
      <Glass interactive style={styles.round}>
        <Pressable accessibilityRole="button" accessibilityLabel="Bugün ne gezeyim? Gün planı oluştur" onPress={() => { haptics.selection(); onDayPlan(); }} style={styles.hit}>
          <Ionicons name="sparkles" size={20} color={colors.green} />
        </Pressable>
      </Glass>
    </Animated.View> : null}
    {scope === 'Keşif' ? <Glass interactive style={styles.round}>
      <Pressable accessibilityRole="button" accessibilityLabel="Haritada ara" onPress={() => { haptics.selection(); onSearch(); }} style={styles.hit}>
        <Ionicons name="search" size={20} color={colors.ink} />
      </Pressable>
    </Glass> : null}
  </View>;
});

const options = [
  { value: 'Keşif', label: 'Keşif', icon: 'compass-outline' },
  { value: 'Rota', label: 'Rota', icon: 'navigate-outline' },
] as const;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, height: 48 },
  slot: { flex: 1, height: 48 },
  origin: { transformOrigin: 'left center' },
  pill: { flex: 1, borderRadius: radius.pill, justifyContent: 'center' },
  buttonWrap: { position: 'absolute', left: 0, top: 0 },
  round: { width: 48, height: 48, borderRadius: 24 },
  hit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
