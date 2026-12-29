import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent, ImageSourcePropType } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { haptics } from '../../services/haptics';

/*
 * PARMAKLA DAĞILAN SİS (29 Aralık 2026). Fotoğrafı birbirine binen yumuşak öbekler kaplar; parmağın geçtiği yerdekiler
 * açılıp söner. Yarısı açılınca (ya da kimse dokunmazsa birkaç saniye sonra) kalanı kendiliğinden dağılır.
 * Her öbek yerel sürücüyle oynar: silerken JS yalnız hangi öbeğin gideceğine karar verir.
 */
const fog: ImageSourcePropType[] = [require('../../../assets/experience/fog-1.webp'), require('../../../assets/experience/fog-2.webp')];
const COLS = 5;
const ROWS = 7;
const ENOUGH = 0.5;
const IDLE_MS = 5_000;
/** Yol gösteren elin çizdiği iz (0-1). */
const TRAIL = [[0.22, 0.62], [0.4, 0.52], [0.58, 0.5], [0.76, 0.42]] as const;

type Cell = { x: number; y: number; size: number; turn: string; image: ImageSourcePropType; gone: Animated.Value };

function buildCells(width: number, height: number): Cell[] {
  const [w, h] = [width / COLS, height / ROWS];
  const size = Math.max(w, h) * 3;
  const cells: Cell[] = [];
  for (let row = 0; row < ROWS; row += 1) for (let col = 0; col < COLS; col += 1) {
    const seed = row * COLS + col;
    // Izgara belli olmasın diye her öbek biraz kayık ve dönük; hep aynı biçimde (rastgele değil).
    cells.push({ x: (col + 0.5 + Math.sin(seed * 2.7) * 0.16) * w, y: (row + 0.5 + Math.cos(seed * 1.9) * 0.16) * h, size,
      turn: (seed * 77) % 360 + 'deg', image: fog[seed % 2], gone: new Animated.Value(0) });
  }
  return cells;
}

export const FogVeil = memo(function FogVeil({ width, height, still, onCleared }: {
  width: number; height: number;
  /** Aşağı kaydırınca kapanan sayfada silme hareketi sayfayı sürükler: sis kısa sürede kendiliğinden dağılır. */ still?: boolean;
  onCleared: () => void;
}) {
  const cells = useMemo(() => buildCells(width, height), [width, height]);
  const lifted = useRef(new Set<number>());
  const finished = useRef(false);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tick = useRef(0);
  const [drift] = useState(() => new Animated.Value(0));
  const [hand] = useState(() => new Animated.Value(0));
  const [touched, setTouched] = useState(false);
  const cleared = useRef(onCleared);
  cleared.current = onCleared;

  const lift = useCallback((index: number, delay = 0) => {
    if (lifted.current.has(index)) return false;
    lifted.current.add(index);
    Animated.timing(cells[index].gone, { toValue: 1, delay, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    return true;
  }, [cells]);

  const finish = useCallback((x: number, y: number) => {
    if (finished.current) return;
    finished.current = true;
    clearTimeout(idle.current);
    let longest = 0;
    cells.forEach((cell, index) => {
      const delay = Math.hypot(cell.x - x, cell.y - y) * 0.9;
      if (lift(index, delay)) longest = Math.max(longest, delay);
    });
    setTimeout(() => cleared.current(), longest + 330);
  }, [cells, lift]);

  const wipe = useCallback((x: number, y: number, radius = width * 0.19) => {
    let some = false;
    cells.forEach((cell, index) => { if (Math.hypot(cell.x - x, cell.y - y) < radius && lift(index)) some = true; });
    return some;
  }, [cells, lift, width]);

  const wait = useCallback((ms: number) => {
    clearTimeout(idle.current);
    idle.current = setTimeout(() => finish(width / 2, height / 2), ms);
  }, [finish, width, height]);

  useEffect(() => {
    wait(still ? 1_300 : IDLE_MS + 1_500);
    const sway = Animated.loop(Animated.sequence([1, 0].map((toValue) =>
      Animated.timing(drift, { toValue, duration: 2_600, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }))));
    sway.start();
    return () => { sway.stop(); clearTimeout(idle.current); };
  }, [drift, still, wait]);

  // El bir kez geçer ve izini açar: ne yapılacağı yazı okumadan anlaşılır.
  useEffect(() => {
    if (still || touched) return undefined;
    const timers = TRAIL.map(([x, y], index) => setTimeout(() => wipe(x * width, y * height, width * 0.13), 1_050 + index * 210));
    const pass = Animated.timing(hand, { toValue: 1, delay: 700, duration: 1_500, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false });
    pass.start();
    return () => { timers.forEach(clearTimeout); pass.stop(); };
  }, [hand, height, still, touched, width, wipe]);

  const last = useRef<{ x: number; y: number } | null>(null);
  const move = (event: GestureResponderEvent) => {
    if (finished.current) return;
    const { locationX: x, locationY: y } = event.nativeEvent;
    // Hızlı geçişte arada kalan yerler de açılsın.
    const from = last.current ?? { x, y };
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (width * 0.12)));
    let some = false;
    for (let step = 1; step <= steps; step += 1) if (wipe(from.x + (x - from.x) * step / steps, from.y + (y - from.y) * step / steps)) some = true;
    last.current = { x, y };
    if (some && Date.now() - tick.current > 70) { tick.current = Date.now(); haptics.selection(); }
    if (lifted.current.size >= cells.length * ENOUGH) finish(x, y); else wait(IDLE_MS);
  };

  return <View style={[styles.veil, { width, height }]} pointerEvents="box-only" accessible={false}
    onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
    onResponderGrant={(event) => { last.current = null; setTouched(true); move(event); }} onResponderMove={move} onResponderRelease={() => { last.current = null; }}>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.02, width * 0.02] }) }] }]}>
      {cells.map((cell, index) => {
        // Kalan sis ortadan dışarı doğru açılır.
        const [awayX, awayY] = [(cell.x - width / 2) * 0.45, (cell.y - height / 2) * 0.35 - 10];
        return <Animated.Image key={index} source={cell.image} fadeDuration={0} accessible={false}
          style={{ position: 'absolute', left: cell.x - cell.size / 2, top: cell.y - cell.size / 2, width: cell.size, height: cell.size,
            opacity: cell.gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
            transform: [{ translateX: cell.gone.interpolate({ inputRange: [0, 1], outputRange: [0, awayX] }) },
              { translateY: cell.gone.interpolate({ inputRange: [0, 1], outputRange: [0, awayY] }) },
              { scale: cell.gone.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }, { rotate: cell.turn }] }} />;
      })}
    </Animated.View>
    {still || touched ? null : <Animated.View style={[styles.hand, {
      opacity: hand.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateX: hand.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0.18, 0.22, 0.76, 0.8].map((at) => at * width - 24) }) },
        { translateY: hand.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0.64, 0.62, 0.42, 0.41].map((at) => at * height - 14) }) }, { rotate: '-14deg' }] }]}>
      <Ionicons name="hand-left" size={46} color={pin('#FFFFFF')} style={styles.handIcon} />
    </Animated.View>}
  </View>;
});

const styles = StyleSheet.create({
  // Sağdan sola dillerde `left` yer değiştirmesin: parmağın yeri ekrana göre.
  veil: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', direction: 'ltr' },
  hand: { position: 'absolute', left: 0, top: 0 },
  handIcon: { textShadowColor: '#0B132299', textShadowRadius: 10, textShadowOffset: { width: 0, height: 2 } },
});
