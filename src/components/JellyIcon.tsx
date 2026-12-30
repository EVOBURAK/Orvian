import { Ionicons } from '@react-native-vector-icons/ionicons';
import LottieView from 'lottie-react-native';
import { memo, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { jellySource } from '../data/jelly';
import type { JellyName } from '../data/jelly';
import { jellyFor } from '../data/jellyFor';
import type { IconName } from '../icons';
import { useReduceMotion } from './motion';

/** Sıçrama kenara taşar: çizim kutunun bu kadar dışına uzanır (betikteki PAD ile aynı). 0,16'da konum, hediye ve çöp zıplarken üstten kesiliyordu. */
const PAD = 0.36;

/**
 * Dokununca esneyip zıplayan renkli ikon. Durağanken ilk karede bekler, `play` değişince bir kez oynar.
 * `play`: sayı artınca ya da false → true olunca oynar. `delay`: art arda dizilen ikonlar sırayla oynasın (ms).
 */
export const JellyIcon = memo(function JellyIcon({ name, size = 28, play, autoPlay = false, delay = 0, style }: {
  name: JellyName; size?: number; play?: number | boolean; autoPlay?: boolean; delay?: number; style?: StyleProp<ViewStyle>;
}) {
  const view = useRef<LottieView>(null);
  const reduceMotion = useReduceMotion();
  const last = useRef(play);

  useEffect(() => {
    const before = last.current;
    last.current = play;
    if (reduceMotion || play === before || !play) return undefined;
    view.current?.reset();
    view.current?.play();
    return undefined;
  }, [play, reduceMotion]);

  // Yerel `autoPlay` kullanılmaz: iOS çizimi başka bir ikona geri dönüştürünce eski değer kalıyor, duran ikon kendiliğinden zıplıyordu.
  useEffect(() => {
    if (!autoPlay || reduceMotion) return undefined;
    const timer = setTimeout(() => view.current?.play(), delay);
    return () => clearTimeout(timer);
  }, [autoPlay, delay, name, reduceMotion]);

  const canvas = size * (1 + 2 * PAD);
  return <View pointerEvents="none" style={[{ width: size, height: size }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <LottieView ref={view} source={jellySource(name)} autoPlay={false} loop={false} resizeMode="contain"
      style={[styles.canvas, { width: canvas, height: canvas, start: -size * PAD, top: -size * PAD }]} />
  </View>;
});

/** Çizgi simgenin renkli karşılığı varsa onu, yoksa simgenin kendisini çizer. Küçük düğmelerde (geri, kapat, ara) değil, içerik anlatan yerlerde kullanılır. */
export const JellyGlyph = memo(function JellyGlyph({ name, size, color, play, autoPlay }: { name: IconName; size: number; color: string; play?: number | boolean; autoPlay?: boolean }) {
  const jelly = jellyFor(name);
  return jelly ? <JellyIcon name={jelly} size={Math.round(size * 1.24)} play={play} autoPlay={autoPlay} /> : <Ionicons name={name} size={size} color={color} />;
});

/** Kaydet düğmesinin simgesi: kaydedilince renkli yer işareti zıplayarak gelir, kayıtlı değilken ince çizgi durur. */
export const SaveGlyph = memo(function SaveGlyph({ saved, size, color }: { saved: boolean; size: number; color: string }) {
  const before = useRef(saved);
  const fresh = saved && !before.current;
  useEffect(() => { before.current = saved; }, [saved]);
  return saved ? <JellyIcon name="Bookmark" size={size + 3} autoPlay={fresh} style={styles.save} />
    : <Ionicons name="bookmark-outline" size={size} color={color} />;
});

const styles = StyleSheet.create({ save: { margin: -1.5 }, canvas: { position: 'absolute' } });
