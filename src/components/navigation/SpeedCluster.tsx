import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { maneuverDistance } from '../../routing';
import { haptics } from '../../services/haptics';
import { colors } from '../../theme';
import { useReduceMotion } from '../motion';
import { TrafficLight } from './TrafficLight';

/*
 * SÜRÜŞ GÖSTERGESİ (1 Aralık 2026, sıfırdan) — sol alt:
 *
 *   [🚦 250 m ━━━━━ +2]     ← ileride trafik ışığı (600 m'den sıfıra küçülen çubuk, ardından kaç ışık daha)
 *   [📷 400 m ━━━  (70)]    ← radar (800 m'den geri sayım, radarın sınırı)
 *   ╭─────────╮  ⭕
 *   │  ⌒⌒⌒⌒⌒  │  70     ← Türkiye tipi hız sınırı levhası (beyaz, kalın kırmızı halka)
 *   │   87    │
 *   ╰─km/sa───╯
 *
 * Gösterge: 270°'lik yay üzerine dizili 27 çizgi; hız arttıkça yanar. Renk sınıra göre: yeşil → sınıra 5 km/sa kala
 * amber → aşınca kırmızı (gösterge ve levha nabız atar, bir kez titreşir). Sınır bilinmiyorsa yay 140 km/sa'ya göre.
 * Bütün hareketler yerel sürücüyle.
 */
type Props = {
  kmh?: number;
  limit?: number;
  camera?: { key: string; distance: number; maxspeed?: number };
  /** Sıradaki trafik ışığı (≤ 600 m kala gösterilir). */
  signal?: { key: string; distance: number; more: number };
  night: boolean;
};

const SIZE = 104;
const TICKS = 27;
const TICK_W = 3;
const TICK_H = 10;
const RADIUS = SIZE / 2 - 8;
const SWEEP = 270;

export const SpeedCluster = memo(function SpeedCluster({ kmh, limit, camera, signal, night }: Props) {
  const reduce = useReduceMotion();
  const speeding = limit !== undefined && kmh !== undefined && kmh > limit + Math.max(4, limit * 0.06);
  const near = limit !== undefined && kmh !== undefined && !speeding && kmh >= limit - 5;
  const pulse = useRef(new Animated.Value(1)).current;
  const warned = useRef(false);
  useEffect(() => {
    if (speeding && !warned.current) { warned.current = true; haptics.warning(); }
    if (!speeding) warned.current = false;
    if (!speeding || reduce) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.08, duration: 420, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 420, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [speeding, reduce, pulse]);
  const cameraKey = camera?.key;
  useEffect(() => { if (cameraKey) haptics.warning(); }, [cameraKey]);
  // Yeni uyarı şeritleri soldan kayarak girer.
  const signalKey = signal?.key;

  if (kmh === undefined && limit === undefined && !camera && !signal) return null;
  const tone = speeding ? '#FF4436' : near ? '#F2A900' : '#3DDC6A';
  const scaleMax = limit ? Math.max(limit * 1.3, 40) : 140;
  const lit = kmh === undefined ? 0 : Math.round(Math.min(1, kmh / scaleMax) * TICKS);
  return <View style={styles.stack} pointerEvents="none">
    {signal ? <Lane key={'s-' + signalKey} reduce={reduce}>
      <View style={[styles.chip, styles.chipDark]} accessible accessibilityLabel={Math.round(signal.distance) + ' metre sonra trafik ışığı' + (signal.more ? ', ardından ' + signal.more + ' ışık daha' : '')}>
        <TrafficLight size={22} lit={signal.distance < 120 ? 'amber' : 'all'} />
        <View style={styles.chipBody}>
          <Text style={styles.chipValue}>{maneuverDistance(signal.distance)}</Text>
          <View style={styles.track}><View style={[styles.fill, { backgroundColor: '#F2A900', width: Math.max(0, Math.min(1, signal.distance / 600)) * 100 + '%' }]} /></View>
        </View>
        {signal.more ? <View style={styles.more}><Text style={styles.moreText}>+{signal.more}</Text></View> : null}
      </View>
    </Lane> : null}
    {camera ? <Lane key={'c-' + cameraKey} reduce={reduce}>
      <View style={[styles.chip, styles.chipRadar]} accessible accessibilityLiveRegion="assertive"
        accessibilityLabel={'Radar, ' + Math.round(camera.distance) + ' metre' + (camera.maxspeed ? ', sınır ' + camera.maxspeed : '')}>
        <View style={styles.radarIcon}><Ionicons name="camera" size={15} color="#D62D20" /></View>
        <View style={styles.chipBody}>
          <Text style={styles.chipValue}>{maneuverDistance(camera.distance)}</Text>
          <View style={styles.track}><View style={[styles.fill, { backgroundColor: colors.onDark, width: Math.max(0, Math.min(1, camera.distance / 800)) * 100 + '%' }]} /></View>
        </View>
        {camera.maxspeed ? <View style={styles.miniSign}><Text style={styles.miniSignText}>{camera.maxspeed}</Text></View> : null}
      </View>
    </Lane> : null}
    <View style={styles.instrument}>
      {kmh !== undefined ? <Animated.View accessible accessibilityLabel={'Hız ' + kmh + ' kilometre' + (speeding ? ', hız sınırını aşıyorsun' : '')}
        style={[styles.gauge, !night && styles.gaugeDay, speeding && styles.gaugeSpeeding, { transform: [{ scale: pulse }] }]}>
        {Array.from({ length: TICKS }, (_, index) => {
          const angle = -SWEEP / 2 + (index * SWEEP) / (TICKS - 1);
          const on = index < lit;
          return <View key={index} style={[styles.tick, {
            backgroundColor: on ? tone : 'rgba(255,255,255,0.16)', height: index % 9 === 0 ? TICK_H + 3 : TICK_H,
            transform: [{ rotate: angle + 'deg' }],
          }]} />;
        })}
        <Text style={[styles.speedValue, speeding && styles.speedValueAlert]}>{kmh}</Text>
        <Text style={styles.speedUnit}>km/sa</Text>
      </Animated.View> : null}
      {limit !== undefined ? <Animated.View accessible accessibilityLabel={'Hız sınırı ' + limit + ' kilometre'}
        style={[styles.sign, kmh === undefined && styles.signAlone, speeding && { transform: [{ scale: pulse }] }]}>
        <Text style={[styles.signValue, limit >= 100 && styles.signValueSmall]}>{limit}</Text>
      </Animated.View> : null}
    </View>
  </View>;
});

/** Uyarı şeridi soldan kayarak (yerel sürücü) girer. */
function Lane({ children, reduce }: { children: ReactNode; reduce: boolean }) {
  const enter = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const animation = Animated.spring(enter, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 7 });
    animation.start();
    return () => animation.stop();
  }, [enter, reduce]);
  return <Animated.View style={{ transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [-160, 0] }) }] }}>{children}</Animated.View>;
}

const shadow = { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 };

const styles = StyleSheet.create({
  stack: { alignItems: 'flex-start', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 132, paddingLeft: 8, paddingRight: 10, paddingVertical: 7, borderRadius: 16, ...shadow },
  chipDark: { backgroundColor: '#141A2CF2' },
  chipRadar: { backgroundColor: '#D62D20' },
  chipBody: { flex: 1, gap: 5 },
  chipValue: { fontSize: 16, fontWeight: '900', color: colors.onDark, fontVariant: ['tabular-nums'] },
  track: { height: 3, borderRadius: 2, backgroundColor: '#FFFFFF33', overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
  more: { minWidth: 26, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26' },
  moreText: { fontSize: 12, fontWeight: '800', color: colors.onDark },
  radarIcon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.onDark },
  miniSign: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  miniSignText: { fontSize: 12, fontWeight: '900', color: '#111111' },
  instrument: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  // Gösterge her zaman koyu cam (haritanın üstünde en iyi okunan); gündüz kenarı biraz daha belirgin.
  gauge: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#141A2CF2', borderWidth: 1, borderColor: '#FFFFFF1F', ...shadow },
  gaugeDay: { borderColor: '#FFFFFF59' },
  gaugeSpeeding: { borderColor: '#FF4436', borderWidth: 2 },
  tick: { position: 'absolute', left: SIZE / 2 - TICK_W / 2, top: SIZE / 2 - RADIUS, width: TICK_W, borderRadius: 2, transformOrigin: `${TICK_W / 2}px ${RADIUS}px` },
  speedValue: { fontSize: 36, lineHeight: 40, fontWeight: '900', color: colors.onDark, fontVariant: ['tabular-nums'], marginTop: 4 },
  speedValueAlert: { color: '#FF6A5E' },
  speedUnit: { fontSize: 10, fontWeight: '800', color: '#FFFFFFA6', letterSpacing: 0.6 },
  // Türkiye hız sınırı levhası: beyaz zemin, kalın kırmızı halka, siyah rakam.
  sign: { width: 58, height: 58, borderRadius: 29, borderWidth: 7, borderColor: '#D62D20', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 4, ...shadow },
  signAlone: { width: 66, height: 66, borderRadius: 33 },
  signValue: { fontSize: 21, fontWeight: '900', color: '#111111', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  signValueSmall: { fontSize: 17 },
});
