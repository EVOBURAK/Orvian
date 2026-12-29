import { PinnedStyles } from '../../appearance/pinned';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDistance, maneuverDistance, speedUnit } from '../../i18n/routeUnits';
import { NavSymbol } from './NavSymbol';
import { NavGlass } from './NavGlass';
import { navCard, useNavigationPalette } from './navTheme';

import { t, tn, tx } from '../../i18n';
export type RoadNotice = { kind: 'crossing' | 'bump' | 'unpaved'; distance: number; length?: number };
type Props = {
  kmh?: number;
  limit?: number;
  limitEstimated?: boolean;
  camera?: { key: string; distance: number; maxspeed?: number };
  signal?: { key: string; distance: number; more: number };
  /** Hemzemin geçit, kasis, toprak yol başlangıcı. */
  hazard?: RoadNotice;
  driving: boolean;
  compact?: boolean;
};

function hazardLabel({ kind, length = 0 }: RoadNotice) {
  return kind === 'crossing' ? t('Hemzemin geçit') : kind === 'bump' ? t('Kasis') : t('{d} toprak yol', { d: formatDistance(length) });
}

export function speedWarning(kmh?: number, limit?: number, estimated = false) {
  return !estimated && kmh !== undefined && limit !== undefined && limit > 0 && kmh > limit + Math.max(4, limit * 0.06);
}

export const SpeedCluster = memo(function SpeedCluster({ kmh, limit, limitEstimated, camera, signal, hazard, driving, compact }: Props) {
  const nav = useNavigationPalette();
  const speeding = speedWarning(kmh, limit, limitEstimated);
  const near = !limitEstimated && limit !== undefined && kmh !== undefined && !speeding && kmh >= limit - 5;
  const accent = speeding ? nav.red : near ? nav.orange : nav.blue;
  const gaugeScale = Math.max(40, limit ? limit * 1.3 : 140);
  const filled = Math.round(Math.min(1, Math.max(0, (kmh ?? 0) / gaugeScale)) * 25) / 25;
  const speed = kmh === undefined ? undefined : Math.max(0, Math.round(kmh));
  if (!driving && speed === undefined && !camera && !signal && !hazard) return null;

  return <View style={styles.stack} pointerEvents="none">
    {camera ? <View style={[styles.notice, navCard(nav), { borderColor: nav.hairline }]} accessible
      accessibilityLabel={t('Hız kamerası') + ', ' + maneuverDistance(camera.distance)}>
      <NavGlass radius={15} />
      <View style={[styles.noticeIcon, { backgroundColor: nav.redWash }]}><NavSymbol name="camera" size={18} color={nav.red} /></View>
      <View style={styles.noticeBody}>
        <Text style={[styles.noticeLabel, { color: nav.secondary }]}>{t('Hız kamerası')}</Text>
        <Text style={[styles.noticeDistance, { color: nav.label }]}>{maneuverDistance(camera.distance)}</Text>
      </View>
    </View> : null}
    {hazard ? <View style={[styles.notice, navCard(nav), { borderColor: hazard.kind === 'crossing' ? nav.red : nav.hairline }]} accessible
      accessibilityLabel={hazardLabel(hazard) + ', ' + maneuverDistance(hazard.distance)}>
      <NavGlass radius={15} />
      <View style={[styles.noticeIcon, { backgroundColor: hazard.kind === 'crossing' ? nav.redWash : nav.raised }]}>
        <NavSymbol name={hazard.kind} size={18} color={hazard.kind === 'crossing' ? nav.red : nav.orange} /></View>
      <View style={styles.noticeBody}>
        <Text numberOfLines={1} style={[styles.noticeLabel, { color: nav.secondary }]}>{hazardLabel(hazard)}</Text>
        <Text style={[styles.noticeDistance, { color: nav.label }]}>{maneuverDistance(hazard.distance)}</Text>
      </View>
    </View> : null}
    {signal ? <View style={[styles.notice, navCard(nav), { borderColor: nav.hairline }]} accessible
      accessibilityLabel={t('{distance} sonra trafik ışığı', { distance: maneuverDistance(signal.distance) }) + (signal.more ? ', ' + tn('ardından {n} ışık daha', signal.more) : '')}>
      <NavGlass radius={15} />
      <View style={[styles.noticeIcon, { backgroundColor: nav.raised }]}><NavSymbol name="signal" size={18} color={nav.blue} /></View>
      <View style={styles.noticeBody}>
        <Text style={[styles.noticeLabel, { color: nav.secondary }]}>{t('Trafik ışığı')}</Text>
        <Text style={[styles.noticeDistance, { color: nav.label }]}>{maneuverDistance(signal.distance)}</Text>
      </View>
      {signal.more ? <Text style={[styles.noticeExtra, { color: nav.blue, backgroundColor: nav.raised }]}>+{signal.more}</Text> : null}
    </View> : null}
    {driving || speed !== undefined ? <View style={[styles.instrument, compact && styles.compact, navCard(nav), {
      borderColor: speeding ? nav.red : nav.hairline }]}>
      <NavGlass radius={21} />
      <View style={styles.meters}>
        <View style={styles.reading} accessible accessibilityLabel={speed === undefined ? t('Güncel hız bekleniyor')
          : t('Hız saatte {n} kilometre', { n: speed }) + (speeding ? ', ' + t('hız sınırı aşıldı') : '')}>
          <Text allowFontScaling maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit
            style={[styles.speed, compact && styles.speedCompact, { color: speeding ? nav.red : nav.label }]}>{speed ?? '–'}</Text>
          <Text maxFontSizeMultiplier={1.45} style={[styles.unit, { color: nav.secondary }]}>{speedUnit()}</Text>
        </View>
        {limit !== undefined ? <View accessible
          accessibilityLabel={limitEstimated ? t('Tahmini hız sınırı saatte {n} kilometre', { n: limit }) : t('Hız sınırı saatte {n} kilometre', { n: limit })}>
          <View style={[styles.sign, limitEstimated && styles.estimatedSign, { borderColor: limitEstimated ? '#B06C78' : '#C72D45' }]}>
            <Text maxFontSizeMultiplier={1.2} adjustsFontSizeToFit numberOfLines={1}
              style={[styles.limitValue, limit >= 100 && styles.limitValueSmall]}>{limit}</Text>
          </View>
        </View> : null}
      </View>
      {!compact ? <View style={[styles.gauge, { backgroundColor: nav.hairline }]}>
        <View style={{ width: `${filled * 100}%`, height: 4, borderRadius: 2, backgroundColor: accent }} />
      </View> : null}
      {speeding ? <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.35}
        style={[styles.warning, { color: nav.red, backgroundColor: nav.redWash }]}>{t('Sınır aşıldı')}</Text> : null}
    </View> : null}
  </View>;
});

const styles = PinnedStyles.create({
  stack: { alignItems: 'flex-start', gap: 6 },
  notice: { minWidth: 145, maxWidth: 164, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 7, borderRadius: 15,
    borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  noticeIcon: { width: 29, height: 29, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  noticeBody: { flex: 1, minWidth: 0 },
  noticeLabel: { fontSize: 11, fontWeight: '700' },
  noticeDistance: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  noticeExtra: { paddingHorizontal: 4, paddingVertical: 2, borderRadius: 5, overflow: 'hidden', fontSize: 11, fontWeight: '800' },
  instrument: { minWidth: 85, maxWidth: 172, paddingVertical: 10, paddingHorizontal: 12, gap: 8, borderRadius: 21, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  compact: { paddingVertical: 5 },
  meters: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  reading: { minWidth: 58, alignItems: 'center', justifyContent: 'center' },
  speed: { minWidth: 55, textAlign: 'center', fontSize: 31, fontWeight: '800', letterSpacing: -1.1,
    fontVariant: ['tabular-nums'], includeFontPadding: false },
  speedCompact: { fontSize: 31 },
  unit: { fontSize: 11, fontWeight: '700' },
  sign: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: '#FFFCFF', borderWidth: 4 },
  estimatedSign: { borderStyle: 'dashed' },
  limitValue: { color: '#211638', fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'], includeFontPadding: false },
  limitValueSmall: { fontSize: 16 },
  gauge: { height: 4, borderRadius: 2, overflow: 'hidden' },
  warning: { textAlign: 'center', fontSize: 11, fontWeight: '800', paddingVertical: 2, paddingHorizontal: 3, borderRadius: 7, overflow: 'hidden' },
});
