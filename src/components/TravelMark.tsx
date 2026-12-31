import { memo, useEffect, useRef } from 'react';
import { Animated, Image } from 'react-native';
import { useMotionReady, useReduceMotion } from './motion';

// Static references keep all the drawings available offline in Metro.
export const travelMarks = {
  aile: require('../../assets/orvian/marks/aile.png'),
  ask: require('../../assets/orvian/marks/ask.png'),
  bisiklet: require('../../assets/orvian/marks/bisiklet.png'),
  compare: require('../../assets/orvian/marks/compare.png'),
  compose: require('../../assets/orvian/marks/compose.png'),
  dag: require('../../assets/orvian/marks/dag.png'),
  deniz: require('../../assets/orvian/marks/deniz.png'),
  diger: require('../../assets/orvian/marks/diger.png'),
  faq: require('../../assets/orvian/marks/faq.png'),
  foto: require('../../assets/orvian/marks/foto.png'),
  grid: require('../../assets/orvian/marks/grid.png'),
  groups: require('../../assets/orvian/marks/groups.png'),
  history: require('../../assets/orvian/marks/history.png'),
  kamp: require('../../assets/orvian/marks/kamp.png'),
  karavan: require('../../assets/orvian/marks/karavan.png'),
  kis: require('../../assets/orvian/marks/kis.png'),
  lezzet: require('../../assets/orvian/marks/lezzet.png'),
  local: require('../../assets/orvian/marks/local.png'),
  look: require('../../assets/orvian/marks/look.png'),
  meet: require('../../assets/orvian/marks/meet.png'),
  motosiklet: require('../../assets/orvian/marks/motosiklet.png'),
  offline: require('../../assets/orvian/marks/offline.png'),
  open: require('../../assets/orvian/marks/open.png'),
  plan: require('../../assets/orvian/marks/plan.png'),
  plus: require('../../assets/orvian/marks/plus.png'),
  popular: require('../../assets/orvian/marks/popular.png'),
  route: require('../../assets/orvian/marks/route.png'),
  stay: require('../../assets/orvian/marks/stay.png'),
  tarih: require('../../assets/orvian/marks/tarih.png'),
  yuruyus: require('../../assets/orvian/marks/yuruyus.png'),
} as const;

type Mark = { name: keyof typeof travelMarks; size: number; delay?: number };

// Only prominent marks animate once. List rows are simple native Images.
function Arrival({ name, size, delay }: Mark) {
  const reduce = useReduceMotion();
  const ready = useMotionReady();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!ready) return;
    if (reduce) { progress.setValue(1); return; }
    const motion = Animated.spring(progress, {
      toValue: 1, stiffness: 230, damping: 13, mass: .64,
      delay, useNativeDriver: true, isInteraction: false,
    });
    motion.start();
    return () => motion.stop();
  }, [delay, progress, ready, reduce]);
  if (!ready || reduce) return <Image source={travelMarks[name]} accessible={false} fadeDuration={0} style={{ width: size, height: size }} />;
  return <Animated.Image source={travelMarks[name]} accessible={false} fadeDuration={0} style={{
    width: size, height: size, transform: [
      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [.8, 1] }) },
      { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: [name === 'plus' ? '-32deg' : '-9deg', '0deg'] }) },
    ],
  }} />;
}

export const TravelMark = memo(function TravelMark(props: Mark) {
  if (props.delay != null) return <Arrival {...props} />;
  return <Image source={travelMarks[props.name]} accessible={false} fadeDuration={0} style={{ width: props.size, height: props.size }} />;
});
