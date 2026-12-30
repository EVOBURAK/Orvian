import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { Animated, Dimensions, Pressable as NativePressable, StyleSheet } from 'react-native';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import { springs } from '../theme';
import { useReduceMotion } from './motion';

/* ── Uygulama geneli dokunuş tepkisi (16 Aralık 2026) ──
 * react-native'in Pressable'ı ile aynı API. Bütün ekranlar bunu kullanır; böylece her düğme aynı dili konuşur:
 *  · basınca yayla içe çöker (genişliğe göre ayarlı: küçük düğme belirgin, ekran genişliğinde satır hafif),
 *  · bırakınca yumuşakça yerine oturur,
 *  · küçük düğmeler (simge, çip) dokunulunca bir kez hafifçe sallanır.
 * Dokunulamayan kapsayıcılar, devre dışı düğmeler ve tam ekran arka plan perdeleri oynamaz. "Hareketi azalt" açıksa hiçbiri.
 *
 * Kasma düzeltmesi (16 Aralık 2026): ilk sürüm her Pressable'a onLayout bağlıyordu (listelerde yüzlerce düzen olayı)
 * ve her çizimde yeni dönme interpolasyonu + yeni stil dizisi kuruyordu; Animated bileşeni her ebeveyn çiziminde
 * yerel animasyon düğümlerini baştan bağlıyordu. Artık:
 *  · boyut yalnız basılınca okunur (yeni mimaride eşzamanlı offsetWidth),
 *  · animasyon düğümleri bileşen ömrü boyunca aynı, stil yalnız değişince yeniden kurulur,
 *  · dokunulamayan / hareketsiz Pressable'lar doğrudan yerel Pressable: hiç Animated yükü yok.
 *
 * Geri sekme kasması (16 Aralık 2026): arka plandaki sekmeler dondurulur (freezeOnBlur); dönünce React gizlenen ağacı
 * yeniden açarken her Animated bileşeninin yerel animasyon düğümlerini baştan bağlıyor. Ekranda yüzlerce düğme
 * olunca Geziler'e dönüş 0,5 sn donuyordu. Düğme artık "uykuda": animasyonlu stil yalnız basılınca takılır
 * (armed), hareket bitince (1,5 sn) çıkarılır. Uyuyan düğmenin bağlanacak hiçbir animasyon düğümü yok. */

export type PressMotion = 'auto' | 'wobble' | 'scale' | 'none';

export type MotionPressableProps = ComponentProps<typeof NativePressable> & {
  /** auto: boyuta göre (küçükse sallanır) · wobble: her zaman sallan · scale: yalnız çök/sek · none: hareketsiz. */
  motion?: PressMotion;
  /** Basılınca ulaşılacak ölçek; verilmezse genişlikten hesaplanır. */
  scaleTo?: number;
};

const AnimatedPressable = Animated.createAnimatedComponent(NativePressable);
/** Bu genişlik/yükseklikten küçük düğmeler dokunulunca sallanır. */
const WOBBLE_MAX = 64;
/** Basınca kenarların içeri çekileceği piksel (ölçek = 1 - 2·SQUEEZE / genişlik). */
const SQUEEZE = 3.5;
/** Basma tepkisi bu kadar ms bekler: liste kaydırmaya bir kartın üstünden başlanınca kart "basıldı" sanılıp çökmesin,
 *  ekran boşuna yeniden çizilmesin (kaydırma bu sürede dokunuşu devralır). Kısa dokunuşta tepki yine görünür. */
const PRESS_DELAY_MS = 70;
/** Son hareketten bu kadar sonra animasyonlu stil çıkarılır (yaylar o zamana durmuş olur). */
const DISARM_MS = 1500;

function scaleFor(width: number) {
  if (!width) return 0.96;
  return Math.min(0.985, Math.max(0.9, 1 - (2 * SQUEEZE) / width));
}

type Measurable = {
  offsetWidth?: number; offsetHeight?: number;
  measure?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};
type Size = { width: number; height: number };

/** Boyutu eşzamanlı oku (yeni mimari DOM API'si); yoksa ölçüm bir sonraki dokunuşa yetişir. */
function readSize(node: Measurable | null, into: Size) {
  if (!node) return;
  if (typeof node.offsetWidth === 'number') {
    into.width = node.offsetWidth;
    into.height = node.offsetHeight ?? 0;
    return;
  }
  node.measure?.((_x, _y, width, height) => { into.width = width; into.height = height; });
}

export function Pressable({ motion = 'auto', scaleTo, ...props }: MotionPressableProps) {
  const reduce = useReduceMotion();
  const interactive = Boolean(props.onPress || props.onLongPress);
  // Dokunulamayan kapsayıcı ya da hareketsiz düğme: doğrudan yerel Pressable (en ucuz yol).
  if (!interactive || reduce || motion === 'none') return <NativePressable {...props} />;
  return <MotionPressable motion={motion} scaleTo={scaleTo} {...props} />;
}

function MotionPressable({ motion = 'auto', scaleTo, style, children, onPressIn, onPressOut, onPress, ref, unstable_pressDelay = PRESS_DELAY_MS, ...props }: MotionPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const tilt = useRef(new Animated.Value(0)).current;
  const rotate = useRef(tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-5deg', '5deg'] })).current;
  const size = useRef<Size>({ width: 0, height: 0 });
  const node = useRef<Measurable | null>(null);
  const [pressed, setPressed] = useState(false);
  // 0: uykuda. Her uyandırma yeni bir sayı verir: aynı değere ayarlamak çizim doğurmaz, bekleyen hareket hiç başlamazdı.
  const [arming, setArming] = useState(0);
  const armed = arming > 0;
  const armings = useRef(0);
  /** Düğümler takılı mı. Ağır bir çizimin ardından gelen "bırakma" eski çizimin işleyicisiyle çağrılabiliyor; durum
   *  yerine buna bakılır (30 Aralık 2026: sekme değişince düğme küçülmüş kalıyordu). */
  const attached = useRef(false);
  const queued = useRef<Array<() => void>>([]);
  const disarmTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = !props.disabled;
  // Yalnız basılı hâli kullanan stil/içerik varsa yeniden çiz (her dokunuşta gereksiz çizim olmasın).
  const tracksPressed = typeof style === 'function' || typeof children === 'function';
  useEffect(() => { if (!live) { scale.setValue(1); tilt.setValue(0); } }, [live, scale, tilt]);
  useEffect(() => () => clearTimeout(disarmTimer.current), []);
  // Animasyonlu stil takıldıktan sonra (çocuk Animated bileşen düğümleri bağladı) bekleyen hareketleri başlat.
  useLayoutEffect(() => {
    attached.current = arming > 0;
    if (!arming || !queued.current.length) return;
    const list = queued.current;
    queued.current = [];
    list.forEach((run) => run());
  }, [arming]);
  const animate = (run: () => void) => {
    clearTimeout(disarmTimer.current);
    if (attached.current) run();
    else { queued.current.push(run); setArming(armings.current += 1); }
  };
  const scheduleDisarm = () => {
    clearTimeout(disarmTimer.current);
    disarmTimer.current = setTimeout(() => {
      scale.stopAnimation(); tilt.stopAnimation();
      scale.setValue(1); tilt.setValue(0);
      // Önce son değer ekrana işler, düğümler ondan sonra çıkarılır; aynı anda yapılırsa düğme son ölçeğinde donuyor.
      disarmTimer.current = setTimeout(() => { attached.current = false; setArming(0); }, 60);
    }, DISARM_MS);
  };

  const setRef = useCallback((value: unknown) => {
    node.current = value as Measurable | null;
    const forward = ref as ((instance: unknown) => void) | { current: unknown } | null | undefined;
    if (typeof forward === 'function') forward(value);
    else if (forward) forward.current = value;
  }, [ref]);

  // Tam ekran perde (sayfa arkası, menü dışı): oynarsa kenarları görünür.
  const backdrop = () => {
    const screen = Dimensions.get('window');
    return size.current.width >= screen.width * 0.98 && size.current.height >= screen.height * 0.5;
  };
  const handleIn = (event: GestureResponderEvent) => {
    readSize(node.current, size.current);
    if (tracksPressed) setPressed(true);
    if (live && !backdrop()) {
      const target = scaleTo ?? scaleFor(size.current.width);
      animate(() => Animated.spring(scale, { toValue: target, useNativeDriver: true, isInteraction: false, ...springs.press }).start());
    }
    onPressIn?.(event);
  };
  const handleOut = (event: GestureResponderEvent) => {
    if (tracksPressed) setPressed(false);
    if (live && !backdrop()) {
      animate(() => Animated.spring(scale, { toValue: 1, useNativeDriver: true, isInteraction: false, ...springs.release }).start());
      scheduleDisarm();
    }
    onPressOut?.(event);
  };
  const handlePress = (event: GestureResponderEvent) => {
    const { width, height } = size.current;
    const small = width > 0 && width <= WOBBLE_MAX && height <= WOBBLE_MAX;
    if (live && (motion === 'wobble' || (motion === 'auto' && small))) {
      // Sıfırdan hızla başlayan sönümlü yay: kısa, giderek azalan sallanma.
      animate(() => {
        tilt.stopAnimation();
        tilt.setValue(0);
        Animated.spring(tilt, { toValue: 0, velocity: 10, useNativeDriver: true, isInteraction: false, ...springs.wobble }).start();
      });
      scheduleDisarm();
    }
    onPress?.(event);
  };

  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  // Stil değişmedikçe aynı animasyonlu stil: Animated bileşeni düğümleri yeniden bağlamaz.
  const animatedStyle = useMemo<StyleProp<ViewStyle>>(() => {
    if (!armed) return resolved;
    // Düğmenin kendi transform'u (konumlandırma) korunur, dokunuş hareketi onun ardına eklenir.
    const flat = StyleSheet.flatten(resolved) as ViewStyle | undefined;
    const own = Array.isArray(flat?.transform) ? flat.transform : [];
    return [flat, { transform: [...own, { scale }, { rotate }] as unknown as ViewStyle['transform'] }];
  }, [armed, resolved, scale, rotate]);
  return (
    <AnimatedPressable
      {...props}
      ref={setRef as never}
      unstable_pressDelay={unstable_pressDelay}
      style={animatedStyle}
      onPressIn={handleIn}
      onPressOut={handleOut}
      onPress={onPress ? handlePress : undefined}
    >
      {typeof children === 'function' ? children({ pressed }) : children}
    </AnimatedPressable>
  );
}
