import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Lane, NavModel, NavProgress, RouteStep } from '../../routing';
import { formatDistance, maneuverDistance } from '../../routing';
import { haptics } from '../../services/haptics';
import { colors, radius, spacing } from '../../theme';
import { Rise } from '../motion';
import { ManeuverGlyph } from './ManeuverGlyph';
import { glyphFor, plateColors, roadClass } from './navFormat';

/*
 * MANEVRA KARTI (1 Aralık 2026; Yandex Navigator düzeni).
 *  - Sol üstte dar, parlak mavi kart: dönüş oku + büyük mesafe yan yana, altında gidilecek yolun adı. Harita
 *    ekranın büyük kısmında görünür kalır. Kalan dönüşler açılınca kart tam genişliğe yayılır.
 *  - Bir sonraki manevra yakındaysa kartın altına yapışık koyu mavi "sonra ↱" şeridi.
 * Önceki düzenden kalanlar:
 *  - Solda kavşağın kendisi çizilir (ManeuverGlyph), sağda büyük mesafe + talimat.
 *  - Yol adı ve tabela yönü Türkiye levhası gibi: otoyol yeşil, devlet yolu mavi, sokak beyaz; çıkış numarası sarı.
 *  - Yaklaşma çubuğu kartın altında dolar; manevraya çok az kalınca kart "ŞİMDİ" durumuna geçer (balkabağı).
 *  - Kartı aşağı çek / dokun: kalan bütün dönüşler; yukarı kaydır: kapanır.
 */
type Props = {
  progress: NavProgress | null;
  model?: NavModel | null;
  tone: string;
  walking: boolean;
  /** Konum bekleniyor / GPS zayıf / rota yenileniyor gibi durum başlığı (varsa manevra yerine gösterilir). */
  status?: { title: string; detail: string; busy: boolean };
};

export function ManeuverCard({ progress, model, tone, walking, status }: Props) {
  const [open, setOpen] = useState(false);
  const next = progress?.next;
  const distance = progress ? (next ? progress.toManeuver : progress.remainingMeters) : 0;
  const approach = walking ? 120 : 700;
  const nowAt = walking ? 25 : 120;
  const now = Boolean(!status && next && distance <= nowAt);
  const fill = !status && next ? Math.max(0, Math.min(1, 1 - distance / approach)) : 0;
  const remaining = useMemo(() => (model && progress ? model.steps.map((step, index) => ({ step, index, at: (model.stepStarts[index] ?? 0) - progress.along }))
    .filter(({ index }) => index > progress.stepIndex) : []), [model, progress]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
    onPanResponderRelease: (_, g) => {
      if (g.dy > 28) { haptics.selection(); setOpen(true); } else if (g.dy < -28) { haptics.selection(); setOpen(false); }
    },
  }), []);
  const background = now ? colors.coral : NAV_BLUE;
  const glyph = glyphFor(next ?? undefined);
  const title = status ? status.title : now ? 'Şimdi' : maneuverDistance(distance);
  const detail = status ? status.detail : next?.instruction ?? 'Varışa kadar devam et.';
  const plateText = next?.road;
  const plate = plateColors[roadClass((next?.road ?? '') + ' ' + (next?.toward ?? ''))];
  const after = progress?.after;
  const showAfter = Boolean(!status && after && next && distance < (walking ? 250 : 1500));

  // Kartın alt satırı Yandex'teki gibi gidilecek yolun adı; yol adı yoksa talimat.
  const street = status ? status.detail : next?.road || next?.toward || detail;
  return <View style={styles.wrap} pointerEvents="box-none">
    <Rise key={'step-' + (progress?.stepIndex ?? -1) + (status ? '-s' : '')}>
      <View style={[styles.card, open && styles.cardOpen, { backgroundColor: background }]} {...(remaining.length ? pan.panHandlers : null)}>
        <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" disabled={!remaining.length}
          accessibilityLabel={title + '. ' + detail + (remaining.length ? '. Kalan dönüşleri göster' : '')}
          onPress={() => { haptics.selection(); setOpen((value) => !value); }} style={styles.main}>
          <View style={styles.headline}>
            {status?.busy ? <ActivityIndicator color={colors.onDark} size="large" />
              : <ManeuverGlyph glyph={status ? { kind: 'icon', icon: 'navigate' } : glyph} size={68} color={colors.onDark} ghostColor="rgba(255,255,255,0.3)" />}
            <Text style={[styles.distance, now && styles.distanceNow]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
          </View>
          <Text style={styles.instruction} numberOfLines={2}>{street}</Text>
        </Pressable>
        {!status && (plateText || next?.toward) ? <View style={styles.plateRow}>
          {next?.exit ? <View style={styles.exitBadge}><Text style={styles.exitText}>{next.exit}</Text></View> : null}
          <View style={[styles.plate, { backgroundColor: plate.background, borderColor: plate.border }]}>
            {next?.toward ? <Ionicons name="arrow-up" size={13} color={plate.text} style={{ transform: [{ rotate: (glyph.kind === 'turn' ? Math.max(-90, Math.min(90, glyph.angle)) : 0) + 'deg' }] }} /> : null}
            <Text style={[styles.plateText, { color: plate.text }]} numberOfLines={1}>{next?.toward ?? plateText}</Text>
            {next?.toward && plateText ? <Text style={[styles.plateRoad, { color: plate.text }]} numberOfLines={1}>{plateText}</Text> : null}
          </View>
        </View> : null}
        {!status && next && distance < (walking ? 200 : 1500) ? <LaneGuide step={next} /> : null}
        {open && remaining.length ? <ScrollView style={styles.steps} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          {remaining.map(({ step, index, at }) => <StepRow key={index} step={step} distance={formatDistance(Math.max(0, at))} tone={tone} />)}
        </ScrollView> : null}
        <View style={styles.track}><View style={[styles.trackFill, { width: fill * 100 + '%', backgroundColor: colors.onDark }]} /></View>
        {showAfter && after ? <View style={[styles.after, now && styles.afterNow]} accessibilityLabel={'Sonra ' + after.instruction}>
          <Text style={styles.afterLabel}>sonra</Text>
          <ManeuverGlyph glyph={glyphFor(after)} size={34} color={colors.onDark} ghostColor="transparent" />
        </View> : null}
      </View>
    </Rise>
  </View>;
}

function StepRow({ step, distance, tone }: { step: RouteStep; distance: string; tone: string }) {
  return <View style={styles.stepRow}>
    <View style={[styles.stepGlyph, { backgroundColor: tone }]}>
      <ManeuverGlyph glyph={glyphFor(step)} size={26} color={colors.onDark} ghostColor="transparent" />
    </View>
    <View style={styles.flex}>
      <Text style={styles.stepTitle} numberOfLines={2}>{step.instruction}</Text>
      {step.road || step.toward ? <Text style={styles.stepRoad} numberOfLines={1}>{[step.road, step.toward ? step.toward + ' yönü' : ''].filter(Boolean).join(' · ')}</Text> : null}
    </View>
    <Text style={styles.stepDistance}>{distance}</Text>
  </View>;
}

const laneAngles: Record<string, number> = {
  straight: 0, 'slight left': -40, left: -90, 'sharp left': -135, 'slight right': 40, right: 90, 'sharp right': 135,
  uturn: -180, 'merge to left': -25, 'merge to right': 25, none: 0,
};

/** Şerit rehberi: OSM turn:lanes varsa şerit okları; yoksa (Türkiye'de çoğu yer) "sağ/sol şeritte kal". */
function LaneGuide({ step }: { step: RouteStep }) {
  if (step.lanes?.length) {
    return <View style={styles.lanes} accessible accessibilityLabel={'Şeritler: ' + step.lanes.map((lane: Lane, index: number) => (index + 1) + '. şerit ' + (lane.valid ? 'uygun' : 'değil')).join(', ')}>
      {step.lanes.map((lane: Lane, index: number) => <View key={index} style={[styles.lane, lane.valid && styles.laneValid]}>
        <Ionicons name="arrow-up" size={20} color={lane.valid ? colors.onDark : 'rgba(255,255,255,0.35)'}
          style={{ transform: [{ rotate: (laneAngles[lane.indications[0]] ?? 0) + 'deg' }] }} />
      </View>)}
    </View>;
  }
  if (!step.keepSide) return null;
  const left = step.keepSide === 'left';
  return <View style={styles.keep} accessible accessibilityLabel={left ? 'Sol şeritte kal' : 'Sağ şeritte kal'}>
    {[0, 1, 2].map((index) => {
      const valid = left ? index === 0 : index === 2;
      return <View key={index} style={[styles.keepLane, valid && styles.laneValid]}>
        <Ionicons name="arrow-up" size={16} color={valid ? colors.onDark : 'rgba(255,255,255,0.3)'} style={valid ? { transform: [{ rotate: (left ? -30 : 30) + 'deg' }] } : undefined} />
      </View>;
    })}
    <Text style={styles.keepText}>{left ? 'Sol şeritte kal' : 'Sağ şeritte kal'}</Text>
  </View>;
}

/** Yandex Navigator'daki manevra kartının parlak mavisi (gündüz ve gece aynı; haritadan hemen ayrılır). */
export const NAV_BLUE = '#2D6BFF';

const styles = StyleSheet.create({
  // 2 Aralık 2026 (kullanıcı isteği): kart tam genişlik ve büyük; sağdaki düğmeler aşağı indiği için üst serbest.
  wrap: { alignItems: 'stretch' },
  card: { alignSelf: 'stretch', borderRadius: 28, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, elevation: 10 },
  cardOpen: { alignSelf: 'stretch' },
  main: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12, gap: 6 },
  headline: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  distance: { flexShrink: 1, fontSize: 56, lineHeight: 62, fontWeight: '800', color: colors.onDark, letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  distanceNow: { fontSize: 46, textTransform: 'uppercase', letterSpacing: 0.5 },
  instruction: { fontSize: 24, lineHeight: 30, fontWeight: '600', color: colors.onDark },
  plateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  plate: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7, borderWidth: 1.5 },
  plateText: { flexShrink: 1, fontSize: 17, fontWeight: '800' },
  plateRoad: { fontSize: 12, fontWeight: '700', opacity: 0.8, flexShrink: 2 },
  exitBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F2C200' },
  exitText: { fontSize: 13, fontWeight: '900', color: '#111111' },
  lanes: { flexDirection: 'row', alignSelf: 'center', gap: 4, marginBottom: 4, padding: 4, borderRadius: radius.sm, backgroundColor: 'rgba(0,0,0,0.28)' },
  lane: { width: 34, height: 36, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
  laneValid: { backgroundColor: '#1F4FB8' },
  keep: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 4, marginBottom: 4, padding: 4, paddingRight: 12, borderRadius: radius.sm, backgroundColor: 'rgba(0,0,0,0.28)' },
  keepLane: { width: 26, height: 30, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
  keepText: { marginLeft: 6, fontSize: 13, fontWeight: '800', color: colors.onDark },
  steps: { maxHeight: 300, marginHorizontal: spacing.md, marginTop: 4 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)' },
  stepGlyph: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  stepTitle: { fontSize: 15, fontWeight: '600', color: colors.onDark },
  stepRoad: { fontSize: 13, color: colors.onDarkMuted, marginTop: 1 },
  stepDistance: { fontSize: 15, fontWeight: '800', color: colors.onDark, fontVariant: ['tabular-nums'] },
  track: { height: 3, marginHorizontal: spacing.md, marginBottom: 10, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  trackFill: { height: 3, borderRadius: 2 },
  // Kartın altına yapışık koyu şerit: "sonra ↱"
  after: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md, paddingVertical: 10, backgroundColor: 'rgba(0,0,0,0.2)' },
  afterNow: { backgroundColor: 'rgba(0,0,0,0.16)' },
  afterLabel: { fontSize: 24, fontWeight: '600', color: colors.onDark },
});
