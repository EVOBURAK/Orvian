import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { maneuverDistance } from '../../routing';
import { NavSymbol } from './NavSymbol';
import { navShadow, useNavigationPalette } from './navTheme';

type Props = {
  kmh?: number;
  limit?: number;
  limitEstimated?: boolean;
  camera?: { key: string; distance: number; maxspeed?: number };
  signal?: { key: string; distance: number; more: number };
  driving: boolean;
  compact?: boolean;
};

const bars = [5, 6, 7, 8, 9, 10, 11, 12];

export function speedWarning(kmh?: number, limit?: number, estimated = false) {
  return !estimated && kmh !== undefined && limit !== undefined && limit > 0 && kmh > limit + Math.max(4, limit * 0.06);
}

export const SpeedCluster = memo(function SpeedCluster({ kmh, limit, limitEstimated, camera, signal, driving, compact }: Props) {
  const nav = useNavigationPalette();
  const speeding = speedWarning(kmh, limit, limitEstimated);
  const near = !limitEstimated && limit !== undefined && kmh !== undefined && !speeding && kmh >= limit - 5;
  const accent = speeding ? nav.red : near ? nav.orange : nav.blue;
  const gaugeScale = Math.max(40, limit ? limit * 1.3 : 140);
  const filled = Math.round(Math.min(1, Math.max(0, (kmh ?? 0) / gaugeScale)) * bars.length);
  const speed = kmh === undefined ? undefined : Math.max(0, Math.round(kmh));
  if (!driving && speed === undefined && !camera && !signal) return null;

  return <View style={styles.stack} pointerEvents="none">
    {camera ? <View style={[styles.notice, { backgroundColor: nav.surface, borderColor: nav.hairline }]} accessible
      accessibilityLabel={'Hız kamerası, ' + maneuverDistance(camera.distance) + (camera.maxspeed ? ', kamera sınırı saatte ' + camera.maxspeed + ' kilometre' : '')}>
      <View style={[styles.noticeIcon, { backgroundColor: nav.redWash }]}><NavSymbol name="camera" size={18} color={nav.red} /></View>
      <View style={styles.noticeBody}>
        <Text style={[styles.noticeLabel, { color: nav.secondary }]}>Hız kamerası</Text>
        <Text style={[styles.noticeDistance, { color: nav.label }]}>{maneuverDistance(camera.distance)}</Text>
      </View>
      {camera.maxspeed ? <Text style={[styles.noticeExtra, { color: nav.red, backgroundColor: nav.redWash }]}>{camera.maxspeed}</Text> : null}
    </View> : null}
    {signal ? <View style={[styles.notice, { backgroundColor: nav.surface, borderColor: nav.hairline }]} accessible
      accessibilityLabel={maneuverDistance(signal.distance) + ' sonra trafik ışığı' + (signal.more ? ', ardından ' + signal.more + ' ışık daha' : '')}>
      <View style={[styles.noticeIcon, { backgroundColor: nav.raised }]}><NavSymbol name="signal" size={18} color={nav.blue} /></View>
      <View style={styles.noticeBody}>
        <Text style={[styles.noticeLabel, { color: nav.secondary }]}>Trafik ışığı</Text>
        <Text style={[styles.noticeDistance, { color: nav.label }]}>{maneuverDistance(signal.distance)}</Text>
      </View>
      {signal.more ? <Text style={[styles.noticeExtra, { color: nav.blue, backgroundColor: nav.raised }]}>+{signal.more}</Text> : null}
    </View> : null}
    {driving || speed !== undefined ? <View style={[styles.instrument, compact && styles.compact, { backgroundColor: nav.surface,
      borderColor: speeding ? nav.red : nav.hairline }]}>
      <View style={styles.meters}>
        <View style={styles.reading} accessible accessibilityLabel={speed === undefined ? 'Güncel hız bekleniyor'
          : 'Hız saatte ' + speed + ' kilometre' + (speeding ? ', hız sınırı aşıldı' : '')}>
          <Text allowFontScaling maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit
            style={[styles.speed, compact && styles.speedCompact, { color: speeding ? nav.red : nav.label }]}>{speed ?? '–'}</Text>
          <Text maxFontSizeMultiplier={1.45} style={[styles.unit, { color: nav.secondary }]}>km/sa</Text>
        </View>
        {limit !== undefined ? <View style={[styles.limit, { borderLeftColor: nav.hairline }]} accessible
          accessibilityLabel={(limitEstimated ? 'Tahmini hız sınırı saatte ' : 'Hız sınırı saatte ') + limit + ' kilometre'}>
          <View style={[styles.sign, limitEstimated && styles.estimatedSign, { borderColor: limitEstimated ? '#B06C78' : '#C72D45' }]}>
            <Text maxFontSizeMultiplier={1.2} adjustsFontSizeToFit numberOfLines={1}
              style={[styles.limitValue, limit >= 100 && styles.limitValueSmall]}>{limit}</Text>
          </View>
          <Text maxFontSizeMultiplier={1.25} style={[styles.limitLabel, { color: nav.secondary }]}>{limitEstimated ? 'Tahmini' : 'Sınır'}</Text>
        </View> : null}
      </View>
      {!compact && speed !== undefined ? <View style={styles.gauge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {bars.map((height, index) => <View key={height} style={[styles.bar, { height, backgroundColor: index < filled ? accent : nav.hairline }]} />)}
      </View> : null}
      {speeding ? <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.35}
        style={[styles.warning, { color: nav.red, backgroundColor: nav.redWash }]}>Sınır aşıldı</Text> : null}
    </View> : null}
  </View>;
});

const styles = StyleSheet.create({
  stack: { alignItems: 'flex-start', gap: 6 },
  notice: { minWidth: 145, maxWidth: 164, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 7, borderRadius: 15,
    borderCurve: 'continuous', borderWidth: 1, ...navShadow },
  noticeIcon: { width: 29, height: 29, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  noticeBody: { flex: 1, minWidth: 0 },
  noticeLabel: { fontSize: 11, fontWeight: '700' },
  noticeDistance: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  noticeExtra: { paddingHorizontal: 4, paddingVertical: 2, borderRadius: 5, overflow: 'hidden', fontSize: 11, fontWeight: '800' },
  instrument: { minWidth: 85, maxWidth: 162, padding: 8, gap: 5, borderRadius: 21, borderCurve: 'continuous', borderWidth: 1, ...navShadow },
  compact: { paddingVertical: 5 },
  meters: { flexDirection: 'row', alignItems: 'center' },
  reading: { minWidth: 62, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  speed: { minWidth: 55, textAlign: 'center', fontSize: 38, fontWeight: '800', letterSpacing: -1.1,
    fontVariant: ['tabular-nums'], includeFontPadding: false },
  speedCompact: { fontSize: 31 },
  unit: { fontSize: 11, fontWeight: '700' },
  limit: { alignItems: 'center', justifyContent: 'center', gap: 2, marginLeft: 5, paddingLeft: 8, borderLeftWidth: 1 },
  sign: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#FFFCFF', borderWidth: 3 },
  estimatedSign: { borderStyle: 'dashed' },
  limitValue: { color: '#211638', fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'], includeFontPadding: false },
  limitValueSmall: { fontSize: 15 },
  limitLabel: { fontSize: 10, fontWeight: '700' },
  gauge: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingHorizontal: 3 },
  bar: { flex: 1, borderRadius: 2 },
  warning: { textAlign: 'center', fontSize: 11, fontWeight: '800', paddingVertical: 2, paddingHorizontal: 3, borderRadius: 7, overflow: 'hidden' },
});
