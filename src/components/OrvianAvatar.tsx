import { useIsFocused } from '@react-navigation/native';
import { memo, useLayoutEffect, useMemo, useState } from 'react';
import { Animated, Easing, PixelRatio, Platform, View } from 'react-native';
import { useAppForeground } from '../services/appForeground';
import { useReduceMotion } from './motion';

/*
 * ORVIAN'IN YÜZÜ (30 Aralık 2026): Van kedisi; bir gözü mavi, bir gözü kehribar, boynunda pusulalı fular. 3B model ve
 * kareler `scripts/build-orvian-cat.mjs` ile üretilir (4 poz × 24 kare). Pozlar: sakin, merakla dinler, göz kırpar, düşünür.
 */
const poses = { idle: 0, wide: 1, wink: 2, thinking: 3 };
const frames = 24, columns = 12;
const atlas = require('../../assets/orvian/cat.webp');
/** Tam boy hâli: karşılama ve boş ekranlar. */
export const orvianHello = require('../../assets/orvian/cat-hello.webp');

type Props = { pose?: keyof typeof poses; size?: number; active?: boolean };

export const OrvianAvatar = memo(function OrvianAvatar({ active = true, ...rest }: Props) {
  return <OrvianFace {...rest} active={useIsFocused() && active} />;
});

/** Gezinme bağlamı olmayan yerler (tanıtım) için: ekranın önde olup olmadığını çağıran söyler. */
export const OrvianFace = memo(function OrvianFace({ pose = 'idle', size = 40, active = true }: Props) {
  const foreground = useAppForeground();
  const reduce = useReduceMotion();
  const side = PixelRatio.roundToNearestPixel(size);
  const [frame] = useState(() => new Animated.Value(0));
  const { translateX, translateY } = useMemo(() => {
    const inputRange = [], x = [], y = [];
    // Snap each frame to physical pixels to keep neighbouring poses out of view.
    for (let i = 0; i < frames; i++) {
      inputRange.push(i, i + .9999);
      const left = -(i % columns) * side, top = -Math.floor(i / columns) * side;
      x.push(left, left);
      y.push(top, top);
    }
    return {
      translateX: frame.interpolate({inputRange, outputRange:x, extrapolate:'clamp'}),
      translateY: frame.interpolate({inputRange, outputRange:y, extrapolate:'clamp'}),
    };
  }, [frame, side]);
  useLayoutEffect(() => {
    frame.setValue(0);
    if (!active || reduce || !foreground) return;
    const waiting = pose === 'thinking';
    const once = Animated.timing(frame, { toValue: frames, duration: waiting ? 2200 : 1700,
      easing: Easing.linear, isInteraction: false, useNativeDriver: Platform.OS !== 'web' });
    const animation = waiting ? Animated.loop(once) : once;
    animation.start();
    return () => animation.stop();
  }, [pose, active, reduce, foreground, frame]);
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    style={{ width: side, height: side, overflow: 'hidden', direction: 'ltr' }}>
    <Animated.Image accessible={false} source={atlas} resizeMode="stretch" fadeDuration={0}
      style={{width: side * columns, height: side * frames / columns * Object.keys(poses).length,
        position:'absolute', left:0, top:-poses[pose]*side*(frames/columns), transform:[{translateX},{translateY}]}}/>
  </View>;
});
