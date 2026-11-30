import { Ionicons } from '@react-native-vector-icons/ionicons';
import LottieView from 'lottie-react-native';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { lordiconUrl, lordicons } from '../data/lordicons';
import type { LordiconKey } from '../data/lordicons';
import { colors } from '../theme';

const bundledIcons: Partial<Record<LordiconKey, ComponentProps<typeof LottieView>['source']>> = {
  globe: require('../../assets/animations/lordicon/globe.json'),
  bookmark: require('../../assets/animations/lordicon/bookmark.json'),
  book: require('../../assets/animations/lordicon/book.json'),
  lock: require('../../assets/animations/lordicon/lock.json'),
  avatar: require('../../assets/animations/lordicon/avatar.json'),
  trophy: require('../../assets/animations/lordicon/trophy.json'),
  target: require('../../assets/animations/lordicon/target.json'),
  clock: require('../../assets/animations/lordicon/clock.json'),
  chat: require('../../assets/animations/lordicon/chat.json'),
};
import { useReduceMotion } from './motion';

/**
 * Lordicon animasyonlu ikonları. Seçili animasyonlar uygulamayla gelir, diğerleri CDN'den yüklenir.
 * Yükleme sırasında veya dosya açılamadığında aynı anlamdaki Ionicons ikonu görünür.
 *
 * mode:
 *  - "loop": sürekli oynar (boş durumlar, karşılama)
 *  - "once": göründüğünde bir kez oynar
 *  - "press": `trigger` değeri her değiştiğinde baştan oynar (dokunma geri bildirimi)
 * "Hareketi azalt" açıkken durağan Ionicons ikonu gösterilir.
 */
export function AnimatedIcon({ name, size = 40, mode = 'once', trigger, style, fallbackColor = colors.green }: {
  name: LordiconKey;
  size?: number;
  mode?: 'loop' | 'once' | 'press';
  trigger?: number;
  style?: StyleProp<ViewStyle>;
  fallbackColor?: string;
}) {
  const ref = useRef<LottieView>(null);
  const reduce = useReduceMotion();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready || reduce || mode !== 'press' || trigger === undefined) return;
    ref.current?.reset();
    ref.current?.play();
  }, [trigger, ready, reduce, mode]);

  const box = { width: size, height: size };
  return <View style={[box, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {reduce || !ready || failed ? <View style={[StyleSheet.absoluteFill, styles.center]}>
      <Ionicons name={lordicons[name].fallback} size={size * 0.62} color={fallbackColor} />
    </View> : null}
    {failed || reduce ? null : <LottieView
      ref={ref}
      source={bundledIcons[name] ?? { uri: lordiconUrl(name) }}
      style={[box, !ready && styles.hidden]}
      autoPlay={!reduce && mode !== 'press'}
      loop={!reduce && mode === 'loop'}
      onAnimationLoaded={() => setReady(true)}
      onAnimationFailure={() => setFailed(true)}
      resizeMode="contain"
    />}
  </View>;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  // Yüklenene kadar görünmez; altındaki yedek ikon görünür. (Yalnızca Lottie görünümünün kendisi saydam; camın ebeveyni değil.)
  hidden: { position: 'absolute', opacity: 0 },
});
