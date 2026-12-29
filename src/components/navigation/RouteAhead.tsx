import { PinnedStyles } from '../../appearance/pinned';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { NavModel } from '../../routing';
import { serviceMeta } from '../../services/roadServices';
import type { RoadService } from '../../services/roadServices';
import type { RouteTown } from '../../services/routeTowns';
import { localDistanceUnit } from '../../i18n/routeUnits';
import { colors } from '../../theme';
import { TrafficLight } from './TrafficLight';

import { tx, t } from '../../i18n';
/*
 * ÖNÜNDEKİ YOL — sağ kenarda dikey şerit (yeni, 1 Aralık 2026). Alt uç = şu an, üst uç = ileride (araçta 25 km,
 * bisiklette 8 km, yürürken 2 km; varış daha yakınsa varış). Üzerinde sırayla: dönüşler (beyaz çentik), radarlar
 * (kırmızı), yol üstü hizmetler (renkli; dokununca haritada gösterilir), ara duraklar, geçilecek şehirler ve varış.
 * Üst üste binen işaretlerden önemli olan kalır (radar > durak > varış > hizmet > şehir).
 */
export type AheadCamera = { key: string; along: number; maxspeed?: number; point?: { latitude: number; longitude: number } };
export type AheadSignal = { key: string; along: number };

type Props = {
  along: number;
  remaining: number;
  mode: 'drive' | 'bike' | 'walk';
  model?: NavModel | null;
  stepIndex: number;
  cameras: AheadCamera[];
  /** Trafik ışıkları (OSM). */
  signals?: AheadSignal[];
  services: RoadService[];
  towns: RouteTown[];
  tone: string;
  height: number;
  onService: (service: RoadService) => void;
};

type Mark =
  | { type: 'camera'; at: number; key: string; maxspeed?: number }
  | { type: 'signal'; at: number; key: string }
  | { type: 'stop'; at: number; key: string }
  | { type: 'finish'; at: number; key: string }
  | { type: 'service'; at: number; key: string; service: RoadService }
  | { type: 'town'; at: number; key: string; name: string }
  | { type: 'turn'; at: number; key: string };

const priority: Record<Mark['type'], number> = { camera: 0, stop: 1, finish: 2, signal: 3, service: 4, town: 5, turn: 6 };
const noSignals: AheadSignal[] = [];
const windows = { drive: 25_000, bike: 8_000, walk: 2_000 };

export const RouteAhead = memo(function RouteAhead({ along, remaining, mode, model, stepIndex, cameras, signals = noSignals, services, towns, tone, height, onService }: Props) {
  const span = Math.max(200, Math.min(windows[mode], remaining));
  // Konum her saniye değişir; işaretler 50 m'lik adımla yeniden dizilir (gereksiz yeniden hesap olmasın).
  const step = Math.round(along / 50);
  const marks = useMemo(() => {
    const here = step * 50;
    const list: Mark[] = [];
    const inside = (at: number) => at > 0 && at <= span;
    for (const camera of cameras) { const at = camera.along - here; if (inside(at)) list.push({ type: 'camera', at, key: camera.key, maxspeed: camera.maxspeed }); }
    for (const light of signals) { const at = light.along - here; if (inside(at)) list.push({ type: 'signal', at, key: light.key }); }
    if (model) {
      model.steps.forEach((item, index) => {
        if (index <= stepIndex) return;
        const at = (model.stepStarts[index] ?? 0) - here;
        if (!inside(at)) return;
        if (item.waypoint) list.push({ type: 'stop', at, key: 'w' + index });
        else if (item.cue !== 'continue') list.push({ type: 'turn', at, key: 't' + index });
      });
    }
    for (const service of services) {
      if (service.offsetMeters > 600) continue;
      const at = service.alongMeters - here;
      if (inside(at)) list.push({ type: 'service', at, key: service.id, service });
    }
    for (const town of towns) {
      if (town.role !== 'via') continue;
      const at = town.alongMeters - here;
      if (inside(at)) list.push({ type: 'town', at, key: town.id, name: town.name });
    }
    if (remaining <= span) list.push({ type: 'finish', at: remaining, key: 'finish' });
    // Çakışanlardan önemlisi kalır.
    const placed: Mark[] = [];
    for (const mark of list.sort((a, b) => priority[a.type] - priority[b.type])) {
      const gap = mark.type === 'turn' ? 6 : 18;
      if (placed.some((other) => Math.abs(other.at - mark.at) / span * height < gap && (mark.type !== 'turn' || other.type !== 'turn'))) continue;
      placed.push(mark);
    }
    return placed;
  }, [step, span, cameras, signals, model, stepIndex, services, towns, remaining, height]);

  const y = (at: number) => height - (at / span) * height;
  const label = span >= 1000 ? Math.round(span / 1000) + ' ' + localDistanceUnit('km') : Math.round(span / 10) * 10 + ' ' + localDistanceUnit('m');

  return <View style={[styles.wrap, { height: height + 34 }]} pointerEvents="box-none" accessibilityLabel={t('Önündeki {distance}: {list}', { distance: label,
    list: marks.filter((mark) => mark.type !== 'turn').map((mark) => mark.type === 'camera' ? t('radar') : mark.type === 'signal' ? t('trafik ışığı') : mark.type === 'town' ? mark.name : mark.type === 'service' ? t(serviceMeta[mark.service.kind].short) : mark.type === 'stop' ? t('durak') : t('varış')).join(', ') })}>
    <Text style={styles.top}>{tx(label)}</Text>
    <View style={[styles.track, { height }]}>
      <View style={[styles.fill, { backgroundColor: tone }]} />
      {marks.map((mark) => {
        const top = y(mark.at);
        if (mark.type === 'turn') return <View key={mark.key} pointerEvents="none" style={[styles.tick, { top: top - 1 }]} />;
        if (mark.type === 'signal') return <View key={mark.key} pointerEvents="none" style={[styles.signal, { top: top - 9 }]}><TrafficLight size={18} /></View>;
        if (mark.type === 'town') return <View key={mark.key} pointerEvents="none" style={[styles.townRow, { top: top - 9 }]}>
          <Text style={styles.townText} numberOfLines={1}>{tx(mark.name)}</Text>
          <View style={styles.townDot} />
        </View>;
        if (mark.type === 'service') {
          const meta = serviceMeta[mark.service.kind];
          return <Pressable key={mark.key} accessibilityRole="button" accessibilityLabel={t(meta.short) + ': ' + mark.service.name} hitSlop={6}
            onPress={() => onService(mark.service)} style={[styles.mark, { top: top - 11, backgroundColor: meta.color }]}>
            <Ionicons name={meta.icon} size={12} color={colors.onDark} />
          </Pressable>;
        }
        const camera = mark.type === 'camera';
        return <View key={mark.key} pointerEvents="none" style={[styles.mark, { top: top - 11, backgroundColor: camera ? '#D62D20' : mark.type === 'stop' ? colors.coral : '#111112' }]}>
          <Ionicons name={camera ? 'camera' : mark.type === 'stop' ? 'ellipse' : 'flag'} size={camera ? 12 : 11} color={colors.onDark} />
        </View>;
      })}
      <View style={[styles.me, { borderColor: tone }]} />
    </View>
  </View>;
});

const styles = PinnedStyles.create({
  wrap: { width: 30, alignItems: 'center' },
  top: { fontSize: 10, fontWeight: '800', color: colors.onDark, backgroundColor: '#101011E6', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, overflow: 'hidden', marginBottom: 6 },
  track: { width: 10, borderRadius: 5, backgroundColor: '#101A2EB3', borderWidth: 1.5, borderColor: '#FFFFFFB3' },
  fill: { position: 'absolute', left: 1, right: 1, top: 1, bottom: 1, borderRadius: 4, opacity: 0.55 },
  tick: { position: 'absolute', left: -1, right: -1, height: 2, backgroundColor: '#FFFFFF' },
  signal: { position: 'absolute', left: -1 },
  mark: { position: 'absolute', left: -7, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#FFFFFF' },
  townRow: { position: 'absolute', right: 2, flexDirection: 'row', alignItems: 'center', gap: 4 },
  townText: { maxWidth: 96, fontSize: 11, fontWeight: '800', color: colors.onDark, backgroundColor: '#101011E6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  townDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF', marginRight: -1 },
  me: { position: 'absolute', bottom: -9, left: -6, width: 19, height: 19, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 4 },
});
