import { memo, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, I18nManager, StyleSheet, View } from 'react-native';
import { useReduceMotion } from './motion';
import { journal } from './TravelCanvas';

type Props = { index: number; count: number; rail?: boolean };

/** The highlight is a sibling of the buttons. Tab contents and hit targets never move. */
export const SlidingSelection = memo(function SlidingSelection({index, count, rail = false}: Props) {
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const gap = rail ? 0 : 4;
  const stride = (width + gap) / Math.max(count, 1);
  const slot = Math.max(0, stride - gap);
  const mark = rail ? Math.min(42, slot * 0.5) : slot;
  const offset = (I18nManager.isRTL ? -1 : 1) * (index * stride + (slot - mark) / 2);
  const x = useRef(new Animated.Value(0)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const previous = useRef({width, count, index});

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = {width, count, index};
    if (reduce || !width || last.width !== width || last.count !== count ||
        last.index === index || last.index < 0 || index < 0) {
      x.setValue(offset);
      stretch.setValue(1);
      return;
    }
    const native = {useNativeDriver: true, isInteraction: false};
    const flight = Animated.parallel([
      Animated.timing(x, {...native, toValue: offset, duration: 235, easing: Easing.out(Easing.cubic)}),
      Animated.sequence([
        Animated.timing(stretch, {...native, toValue: rail ? 1.52 : 1.035, duration: 82}),
        Animated.timing(stretch, {...native, toValue: 1, duration: 155}),
      ]),
    ]);
    flight.start();
    return () => flight.stop();
  }, [count, index, offset, rail, reduce, stretch, width, x]);

  return <View pointerEvents="none" accessible={false} style={rail ? styles.track : styles.inset}
    onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {width > 0 && index >= 0 && index < count && <Animated.View
      style={[rail ? styles.mark : styles.pill, {width: mark, transform: [{translateX: x}, {scaleX: stretch}]}]}>
      {rail && <View style={styles.glint}/>}
    </Animated.View>}
  </View>;
});

const styles = StyleSheet.create({
  inset: {position: 'absolute', top: 4, bottom: 4, left: 4, right: 4},
  track: {position: 'absolute', bottom: -1.5, left: 0, right: 0, height: 4},
  pill: {height: '100%', borderRadius: 23, borderCurve: 'continuous', backgroundColor: '#ECE3FF',
    borderWidth: 1, borderColor: '#E5D8FF'},
  mark: {height: 4, borderRadius: 3, backgroundColor: journal.accent, alignItems: 'center',
    boxShadow: '0 2px 7px #6A43CF42'},
  glint: {height: 1, width: '50%', backgroundColor: '#BCA1FF', borderRadius: 1},
});
