import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { maneuverDistance } from '../../routing';
import { haptics } from '../../services/haptics';
import { colors } from '../../theme';
import { useReduceMotion } from '../motion';

/*
 * HIZ KÜMESİ (sol alt): hız göstergesi + üstüne iliştirilmiş hız sınırı levhası + radar geri sayımı.
 *  - Sınıra yaklaşınca (≤ sınır) çerçeve amber, aşınca gösterge kırmızı ve yavaşça nabız atar; aşıldığı an bir kez titreşir.
 *  - Radar: kalan mesafe + 800 m'den sıfıra küçülen çubuk; her yeni radarda bir kez titreşir.
 */
type Props = {
  kmh?: number;
  limit?: number;
  camera?: { key: string; distance: number; maxspeed?: number };
  night: boolean;
};

export function SpeedCluster({ kmh, limit, camera, night }: Props) {
  const reduce = useReduceMotion();
  const speeding = limit !== undefined && kmh !== undefined && kmh > limit + Math.max(4, limit * 0.06);
  const near = limit !== undefined && kmh !== undefined && !speeding && kmh >= limit - 3;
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

  if (kmh === undefined && limit === undefined && !camera) return null;
  return <View style={styles.stack} pointerEvents="none">
    {camera ? <View style={styles.camera} accessible accessibilityLiveRegion="assertive"
      accessibilityLabel={'Radar, ' + Math.round(camera.distance) + ' metre' + (camera.maxspeed ? ', sınır ' + camera.maxspeed : '')}>
      <View style={styles.cameraRow}>
        <Ionicons name="camera" size={14} color={colors.onDark} />
        <Text style={styles.cameraText}>{maneuverDistance(camera.distance)}</Text>
      </View>
      <View style={styles.cameraTrack}><View style={[styles.cameraFill, { width: Math.max(0, Math.min(1, camera.distance / 800)) * 100 + '%' }]} /></View>
    </View> : null}
    <View>
      {kmh !== undefined ? <Animated.View accessible accessibilityLabel={'Hız ' + kmh + ' kilometre' + (speeding ? ', hız sınırını aşıyorsun' : '')}
        style={[styles.speed, night && styles.speedNight, near && styles.speedNear, speeding && styles.speeding, { transform: [{ scale: pulse }] }]}>
        <Text style={[styles.speedValue, night && styles.onDark, speeding && styles.onDark]}>{kmh}</Text>
        <Text style={[styles.speedUnit, night && styles.onDarkMuted, speeding && styles.onDark]}>km/sa</Text>
      </Animated.View> : null}
      {limit !== undefined ? <View accessible accessibilityLabel={'Hız sınırı ' + limit + ' kilometre'} style={[styles.limit, kmh === undefined && styles.limitAlone]}>
        <Text style={[styles.limitValue, limit >= 100 && styles.limitSmall]}>{limit}</Text>
      </View> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  stack: { alignItems: 'flex-start', gap: 8 },
  camera: { minWidth: 76, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 7, borderRadius: 12, backgroundColor: '#D62D20', gap: 5,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  cameraRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cameraText: { fontSize: 15, fontWeight: '900', color: colors.onDark, fontVariant: ['tabular-nums'] },
  cameraTrack: { height: 3, borderRadius: 2, backgroundColor: '#FFFFFF4D', overflow: 'hidden' },
  cameraFill: { height: 3, borderRadius: 2, backgroundColor: colors.onDark },
  speed: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 4, borderColor: '#101A2E',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  speedNight: { backgroundColor: '#101A2E', borderColor: '#FFFFFF' },
  speedNear: { borderColor: '#F2A900' },
  speeding: { backgroundColor: '#D62D20', borderColor: '#FFFFFF' },
  speedValue: { fontSize: 28, lineHeight: 30, fontWeight: '900', color: '#101A2E', fontVariant: ['tabular-nums'] },
  speedUnit: { fontSize: 10, fontWeight: '800', color: '#5F6673' },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: colors.onDarkMuted },
  limit: { position: 'absolute', right: -16, top: -12, width: 44, height: 44, borderRadius: 22, borderWidth: 5, borderColor: '#D62D20', backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
  limitAlone: { position: 'relative', right: 0, top: 0, width: 54, height: 54, borderRadius: 27 },
  limitValue: { fontSize: 17, fontWeight: '900', color: '#111111', fontVariant: ['tabular-nums'] },
  limitSmall: { fontSize: 14 },
});
