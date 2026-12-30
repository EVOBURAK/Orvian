import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { t } from '../../i18n';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';

// React Native port of Dinggao's Liquid Glass Heart Odometer (MIT, see licenses/dinggao-heart.txt).
// Sample the spring curves once, then drive the entire interaction on the UI thread.
function springStep(t: number, omega: number, zeta: number) {
  if (t <= 0) return 0;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + zeta * omega / wd * Math.sin(wd * t));
}
function springImpulse(t: number, omega: number, zeta: number) {
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return Math.exp(-zeta * omega * t) * Math.sin(wd * t) / wd;
}
function smooth(low: number, high: number, v: number) {
  const x = Math.min(1, Math.max(0, (v - low) / (high - low)));
  return x * x * (3 - 2 * x);
}
const time = Array.from({length: 49}, (_, i) => i / 60);
const rose = '#F12D55';
const particles = Array.from({length: 8}, (_, k) => {
  const angle = k / 8 * Math.PI * 2 + .35;
  const odd = k % 2;
  return {
    color: odd ? '#FF7A95' : rose,
    x: Math.cos(angle) * (odd ? 25 : 31),
    y: Math.sin(angle) * (odd ? 20 : 25),
    size: odd ? 3.5 : 5,
  };
});

function motion(clock: Animated.Value, liked: boolean) {
  const curve = (fn: (t: number) => number) => clock.interpolate({inputRange: time, outputRange: time.map(fn)});
  const direction = liked ? 1 : -1;
  const roll = (t: number) => liked ? springStep(t - .04, 14.5, .6) : springStep(t, 14, .72);
  const burst = (t: number) => 1 - (1 - Math.min(t / .76, 1)) ** 3;
  const opacity = curve(t => 1 - smooth(.45, 1, t / .76));
  const scale = curve(t => Math.max(.1, 1 - t / .76));
  return {
    heart: {transform: [
      {scale: curve(t => 1 + springImpulse(t, 16, .42) * 3.8 * (liked ? 1 : -.25))},
      {translateX: curve(t => springImpulse(t, 17, .40) * 29 * direction)},
      {translateY: curve(t => springImpulse(t, 12, .34) * -23 * direction)},
    ]},
    from: {opacity: curve(t => 1 - smooth(.25, .95, roll(t))),
      transform: [{translateY: curve(t => -direction * 19 * roll(t))}]},
    to: {opacity: curve(t => smooth(.05, .75, roll(t))),
      transform: [{translateY: curve(t => direction * 19 * (1 - roll(t)))}]},
    dots: liked ? particles.map(p => ({
      width: p.size, height: p.size, backgroundColor: p.color, opacity,
      transform: [
        {translateX: curve(t => p.x * (.42 + .58 * burst(t)))},
        {translateY: curve(t => p.y * (.48 + .52 * burst(t)))}, {scale},
      ],
    })) : [],
  };
}

type Props = { liked: boolean; count: string; onPress: () => void };
export const HeartOdometer = memo(function HeartOdometer({liked, count, onPress}: Props) {
  const reduced = useReduceMotion();
  const previous = useRef({liked, count});
  const [animation, setAnimation] = useState<{clock: Animated.Value; old: string; liked: boolean}>();
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = {liked, count};
    if (reduced || before.liked === liked) {
      setAnimation(undefined);
      return;
    }
    const clock = new Animated.Value(0);
    setAnimation({clock, old: before.count, liked});
    const effect = Animated.timing(clock, {toValue: .8, duration: 800, easing: Easing.linear, useNativeDriver: true});
    effect.start(({finished}) => {
      if (finished) setAnimation(current => current?.clock === clock ? undefined : current);
    });
    return () => effect.stop();
  }, [liked, count, reduced]);
  const frame = useMemo(() => animation && motion(animation.clock, animation.liked), [animation]);
  const color = liked ? rose : '#312A46';
  return <Pressable accessibilityRole="button" accessibilityLabel={(liked ? t('Beğeniyi kaldır') : t('Beğen')) + ', ' + count}
    accessibilityState={{selected: liked}} onPress={onPress} style={styles.target}>
    <View style={[styles.glass, liked && styles.liked]} pointerEvents="none">
      <View style={styles.center}>
        {frame?.dots.map((dot, i) => <Animated.View key={i} style={[styles.dot, dot]} />)}
        <Animated.View style={frame?.heart}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={21} color={color} />
        </Animated.View>
      </View>
      <View style={styles.number}>
        {count.split('').map((digit, i) => {
          const index = count.length - i;
          const old = animation?.old[animation.old.length - index];
          const changing = frame && old !== digit;
          return <View key={index} style={styles.column}>
            {changing && old && <Animated.Text maxFontSizeMultiplier={1.4} style={[styles.digit, styles.old, frame.from]}>{old}</Animated.Text>}
            {changing ? <Animated.Text maxFontSizeMultiplier={1.4} style={[styles.digit, {color}, frame.to]}>{digit}</Animated.Text>
              : <Text maxFontSizeMultiplier={1.4} style={[styles.digit, {color}]}>{digit}</Text>}
          </View>;
        })}
      </View>
    </View>
  </Pressable>;
});

const styles = StyleSheet.create({
  target: {minHeight: 46, justifyContent: 'center'},
  glass: {minHeight: 34, paddingHorizontal: 11, gap: 6, flexDirection: 'row', alignItems: 'center',
    borderRadius: 22, backgroundColor: '#F5F3FC', borderWidth: 1, borderColor: dual('#FFFEFF', '#2E3036'),
    boxShadow: '0 1px 4px #27194714, 0 0 0 1px #EDE9F7'},
  liked: {backgroundColor: '#FFEDF1', boxShadow: '0 2px 6px #EA28541A, 0 0 0 1px #FFDFE6'},
  center: {alignItems: 'center', justifyContent: 'center'},
  dot: {position: 'absolute', borderRadius: 4},
  number: {flexDirection: 'row', overflow: 'hidden'},
  column: {alignItems: 'center'},
  digit: {fontWeight: '800', fontSize: 14, lineHeight: 19, fontVariant: ['tabular-nums']},
  old: {position: 'absolute', color: '#675B79'},
});
