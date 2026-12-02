import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Lane, NavModel, NavProgress, RouteStep } from '../../routing';
import { formatDistance, isArrivalCue, maneuverDistance } from '../../routing';
import { haptics } from '../../services/haptics';
import { colors, radius, spacing } from '../../theme';
import { Rise } from '../motion';
import { ManeuverGlyph } from './ManeuverGlyph';
import { NavGlass, navSurfaceBackground } from './NavGlass';
import { nav, navShadow } from './navTheme';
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
  const background = navSurfaceBackground;
  const glyph = glyphFor(next ?? undefined);
  const title = status ? status.title : now ? 'Şimdi' : maneuverDistance(distance);
  const detail = status ? status.detail : next?.instruction ?? 'Varışa kadar devam et.';
  const plateText = next?.road;
  const plate = plateColors[roadClass((next?.road ?? '') + ' ' + (next?.toward ?? ''))];
  const after = progress?.after;
  const showAfter = Boolean(!status && after && next && distance < (walking ? 250 : 1500));

  // Kartın alt satırı Yandex'teki gibi gidilecek yolun adı; yol adı yoksa talimat.
  // Varış adımının talimatı geçmiş zamanda ("Varış noktasına ulaştın"); 1,2 km kala kartta böyle yazıyordu (2 Aralık).
  const arrivalStep = Boolean(next && (isArrivalCue(next.cue) || /ulaştın/i.test(next.instruction)));
  const street = status ? status.detail : arrivalStep ? 'Varış noktası' : next?.road || next?.toward || detail.replace(/\.$/, '');
  return <View style={styles.wrap} pointerEvents="box-none">
    <Rise key={'step-' + (progress?.stepIndex ?? -1) + (status ? '-s' : '')}>
      <View style={[styles.card, open && styles.cardOpen, { backgroundColor: background }]} {...(remaining.length ? pan.panHandlers : null)}>
        <NavGlass radius={28} />
        <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" disabled={!remaining.length}
          accessibilityLabel={title + '. ' + detail + (remaining.length ? '. Kalan dönüşleri göster' : '')}
          onPress={() => { haptics.selection(); setOpen((value) => !value); }} style={styles.main}>
          {/* Apple Haritalar düzeni: solda iri ok, sağda mesafe ve gidilecek yolun adı. */}
          <View style={styles.headline}>
            <View style={styles.glyphBox}>
              {status?.busy ? <ActivityIndicator color={nav.label} size="large" />
                : <ManeuverGlyph glyph={status ? { kind: 'icon', icon: 'navigate' } : glyph} size={60} color={nav.label} ghostColor={nav.tertiary} />}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.distance, now && styles.distanceNow]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
              <Text style={styles.instruction} numberOfLines={2}>{street}</Text>
            </View>
          </View>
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
        {fill > 0 ? <View style={styles.track}><View style={[styles.trackFill, { width: fill * 100 + '%' }]} /></View> : null}
      </View>
    </Rise>
    {/* "Sonra": kartın altında ayrı, küçük hap (Apple Haritalar gibi). */}
    {showAfter && after ? <View style={styles.after} accessibilityLabel={'Sonra ' + after.instruction}>
      <NavGlass radius={20} />
      <Text style={styles.afterLabel}>Sonra</Text>
      <ManeuverGlyph glyph={glyphFor(after)} size={24} color={nav.label} ghostColor="transparent" />
    </View> : null}
  </View>;
}

function StepRow({ step, distance, tone }: { step: RouteStep; distance: string; tone: string }) {
  return <View style={styles.stepRow}>
    <View style={styles.stepGlyph}>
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

/** Navigasyonun vurgu mavisi (iOS systemBlue; bkz. navTheme). Dışarıdan kullananlar için korunur. */
export const NAV_BLUE = nav.blue;

const styles = StyleSheet.create({
  // 2 Aralık 2026 (kullanıcı isteği): kart tam genişlik ve büyük; sağdaki düğmeler aşağı indiği için üst serbest.
  // 2 Aralık 2026 (Apple Haritalar dili): koyu, sakin kart; ince kenar; tek renk yazı. Hiyerarşi boyut ve kalınlıkla.
  wrap: { alignItems: 'stretch', gap: 6 },
  card: { alignSelf: 'stretch', borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  cardOpen: { alignSelf: 'stretch' },
  main: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14 },
  headline: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  glyphBox: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  distance: { fontSize: 40, lineHeight: 46, fontWeight: '700', color: nav.label, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  distanceNow: { color: nav.blue },
  instruction: { fontSize: 22, lineHeight: 27, fontWeight: '600', color: nav.label },
  plateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  plate: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7, borderWidth: 1.5 },
  plateText: { flexShrink: 1, fontSize: 17, fontWeight: '800' },
  plateRoad: { fontSize: 12, fontWeight: '700', opacity: 0.8, flexShrink: 2 },
  exitBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: '#F2C200' },
  exitText: { fontSize: 13, fontWeight: '900', color: '#111111' },
  // Şeritler: uygun şerit beyaz ok + açık zemin, diğerleri soluk (renk değil parlaklık anlatır).
  lanes: { flexDirection: 'row', alignSelf: 'center', gap: 4, marginBottom: 10, padding: 4, borderRadius: 12, backgroundColor: nav.raised },
  lane: { width: 36, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  laneValid: { backgroundColor: 'rgba(255,255,255,0.18)' },
  keep: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 4, marginBottom: 10, padding: 4, paddingRight: 12, borderRadius: 12, backgroundColor: nav.raised },
  keepLane: { width: 28, height: 32, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  keepText: { marginLeft: 6, fontSize: 15, fontWeight: '600', color: nav.label },
  steps: { maxHeight: 300, marginHorizontal: spacing.md, marginTop: 4 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)' },
  stepGlyph: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.raised },
  flex: { flex: 1, minWidth: 0 },
  stepTitle: { fontSize: 16, fontWeight: '600', color: nav.label },
  stepRoad: { fontSize: 13, color: nav.secondary, marginTop: 1 },
  stepDistance: { fontSize: 16, fontWeight: '600', color: nav.label, fontVariant: ['tabular-nums'] },
  // Yaklaşma çubuğu: kartın alt kenarında ince mavi çizgi (yalnız manevraya yaklaşırken).
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: nav.hairline },
  trackFill: { height: 3, backgroundColor: nav.blue },
  after: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 40, paddingLeft: 14, paddingRight: 12,
    borderRadius: 20, backgroundColor: navSurfaceBackground, borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  afterLabel: { fontSize: 17, fontWeight: '600', color: nav.secondary },
});
