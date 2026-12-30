import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { PinnedStyles } from '../../appearance/pinned';
import { tn } from '../../i18n';
import type { StoryPoll } from '../../services/social/stories';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';

/** Hikâyenin altındaki anket. Oy verince (ya da hikâye seninse) yüzdeler dolar. */
export function StoryPollCard({ poll, onVote, width }: { poll: StoryPoll; onVote?: (choice: number) => void; width: number }) {
  const total = poll.counts?.reduce((sum, count) => sum + count, 0) ?? 0;
  const top = poll.counts ? Math.max(...poll.counts) : 0;
  return <View style={[styles.card, { width }]}>
    <Text style={styles.question} maxFontSizeMultiplier={1.3}>{poll.question}</Text>
    {poll.options.map((option, index) => <Option key={index} label={option} chosen={poll.choice === index} share={poll.counts ? (total ? poll.counts[index] / total : 0) : undefined}
      leading={Boolean(top) && poll.counts?.[index] === top} onPress={onVote && poll.choice === null && !poll.counts ? () => onVote(index) : undefined} />)}
    {poll.counts ? <Text style={styles.total}>{tn('{n} oy', total)}</Text> : null}
  </View>;
}

function Option({ label, share, chosen, leading, onPress }: { label: string; share?: number; chosen: boolean; leading: boolean; onPress?: () => void }) {
  const reduce = useReduceMotion();
  const fill = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (share === undefined) { fill.setValue(0); return undefined; }
    if (reduce) { fill.setValue(share); return undefined; }
    const grow = Animated.timing(fill, { toValue: share, duration: 420, useNativeDriver: false, isInteraction: false });
    grow.start();
    return () => grow.stop();
  }, [fill, reduce, share]);
  const percent = share === undefined ? undefined : Math.round(share * 100);
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: chosen, disabled: !onPress }} disabled={!onPress} onPress={onPress}
    accessibilityLabel={label + (percent === undefined ? '' : ', %' + percent)} style={({ pressed }) => [styles.option, chosen && styles.chosen, pressed && styles.pressed]}>
    {share === undefined ? null : <View style={StyleSheet.absoluteFill}><Animated.View style={[styles.fill, leading && styles.leading, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} /></View>}
    <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, percent === undefined && styles.centre]}>{label}</Text>
    {percent === undefined ? null : <Text style={styles.percent}>%{percent}</Text>}
  </Pressable>;
}

const styles = PinnedStyles.create({
  card: { padding: 14, gap: 8, borderRadius: 22, borderCurve: 'continuous', backgroundColor: '#FFFFFF', boxShadow: '0px 10px 30px #00000055' },
  question: { color: '#14213D', fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3, textAlign: 'center', paddingBottom: 4 },
  option: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 15, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#EEF3FA', borderWidth: 1.5, borderColor: '#EEF3FA' },
  chosen: { borderColor: '#1D7FE0' },
  fill: { flex: 1, backgroundColor: '#D5E3F5' },
  leading: { backgroundColor: '#A9CFF8' },
  label: { flex: 1, color: '#14213D', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  centre: { textAlign: 'center' },
  percent: { color: '#14213D', fontSize: 15, fontWeight: '800' },
  total: { color: '#5D6A82', fontSize: 13, lineHeight: 17, fontWeight: '600', textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
