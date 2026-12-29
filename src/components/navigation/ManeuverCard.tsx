import { pin } from '../../appearance/darkColors';
import { LinearGradient } from 'expo-linear-gradient';
import { navigationTarget, navText } from '../../i18n/navigation';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, PanResponder, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { NavModel, NavProgress, RouteStep } from '../../routing';
import { formatDistance, maneuverDistance } from '../../i18n/routeUnits';
import { isArrivalCue } from '../../routing';
import { haptics } from '../../services/haptics';
import { ManeuverGlyph } from './ManeuverGlyph';
import { NavGlass } from './NavGlass';
import { navCard, navDay, navNight, navShadow, useNavigationPalette } from './navTheme';
import type { NavPalette } from './navTheme';
import { glyphFor, roadClass } from './navFormat';

import { lowerTr } from '../../data/turkishCase';
import { t, tx } from '../../i18n';
type Props = {
  progress: NavProgress | null;
  model?: NavModel | null;
  walking: boolean;
  compact?: boolean;
  onReplay?: () => boolean;
  speaking?: boolean;
  status?: { title: string; detail: string; busy: boolean };
};
const noSteps: RouteStep[] = [];
const immediateTurn = (distance: number, walking: boolean) => distance <= (walking ? 10 : 25);

export function upcomingInstruction(step: RouteStep) {
  if (step.waypoint || step.cue === 'arrival' || (!step.cue && /ulaştın/i.test(step.instruction))) {
    return navigationTarget(step.waypoint);
  }
  return (step.cue && navText(step.cue)) || tx(step.instruction.replace(/\.$/, ''));
}

function visibleKey({ progress, walking, status }: Props) {
  if (status) return [status.title, status.detail, status.busy].join('|');
  if (!progress) return '-';
  const distance = progress.next ? progress.toManeuver : progress.remainingMeters;
  const approach = walking ? 120 : 700;
  return [progress.stepIndex, progress.next && immediateTurn(distance, walking) ? 'now' : maneuverDistance(distance), progress.next
    ? Math.round(Math.max(0, Math.min(1, 1 - distance / approach)) * 40) : 0,
  distance < (walking ? 200 : 1500), distance < (walking ? 250 : 1500), Math.round(progress.along / 50)].join('|');
}

export const ManeuverCard = memo(ManeuverCardView, (a, b) => a.model === b.model && a.walking === b.walking && a.compact === b.compact
  && a.onReplay === b.onReplay && (!a.onReplay || a.speaking === b.speaking)
  && a.progress?.next === b.progress?.next && a.progress?.after === b.progress?.after && visibleKey(a) === visibleKey(b));

function ManeuverCardView({ progress, model, walking, compact, status, onReplay, speaking }: Props) {
  const nav = useNavigationPalette();
  const styles = cardStyles(nav);
  const [open, setOpen] = useState(false);
  const next = progress?.next;
  const after = progress?.after;
  const distance = progress ? (next ? progress.toManeuver : progress.remainingMeters) : 0;
  const approach = walking ? 120 : 700;
  const now = Boolean(!status && next && !isArrivalCue(next.cue) && !next.waypoint && immediateTurn(distance, walking));
  const fill = !status && next ? Math.max(0, Math.min(1, 1 - distance / approach)) : 0;
  const nextIndex = progress ? progress.stepIndex + 1 : model?.steps.length ?? 0;
  const hasRemaining = Boolean(!status && model && nextIndex < model.steps.length);
  const remaining = useMemo(() => open && hasRemaining && model ? model.steps.slice(nextIndex) : noSteps, [model, nextIndex, hasRemaining, open]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
    onPanResponderRelease: (_, g) => {
      if (g.dy > 28) { haptics.selection(); setOpen(true); } else if (g.dy < -28) { haptics.selection(); setOpen(false); }
    },
  }), []);

  const showAfter = Boolean(!compact && !open && !status && next && after && distance < (walking ? 250 : 1500));
  const firstStart = model?.stepStarts[nextIndex];
  const secondStart = model?.stepStarts[nextIndex + 1];
  const gap = firstStart != null && secondStart != null ? secondStart - firstStart : next?.distanceMeters;
  const afterDistance = showAfter && gap && gap >= 5 ? formatDistance(gap) : '';
  const measure = maneuverDistance(distance);
  const [quantity, unit] = measure.split(' ');
  const heading = status?.title ?? (!progress ? t('Konum bekleniyor') : now ? navText('now') : measure);
  const instruction = next ? upcomingInstruction(next) : navigationTarget();
  const street = !status && next?.road && !lowerTr(instruction).includes(lowerTr(next.road)) ? next.road : undefined;
  const direction = status?.detail ?? (!progress ? t('Rota hazırlanıyor') : instruction);
  const titleIsMeasure = Boolean(!status && progress && !now);
  const sign = !status && next?.toward && next.toward !== street ? next.toward : undefined;
  // Dönel kavşakta çıkış numarası zaten talimatta ve simgede yazıyor; levha yalnız otoyol çıkışları için.
  const exit = !status && next?.exit && !instruction.includes(String(next.exit)) ? next.exit : undefined;
  const signClass = roadClass((next?.road ?? '') + ' ' + (next?.toward ?? ''));
  const signTint = signClass === 'motorway' ? { backgroundColor: nav.greenWash, color: nav.green }
    : { backgroundColor: nav.blueWash, color: signClass === 'highway' ? nav.blue : nav.secondary };
  return <View style={styles.wrap} pointerEvents="box-none">
    <View style={styles.card}>
      <NavGlass radius={30} />
      <View style={styles.head} {...(hasRemaining ? pan.panHandlers : null)}>
        <Pressable accessibilityRole={hasRemaining ? 'button' : 'header'}
          accessibilityLiveRegion={status ? 'polite' : 'none'} accessibilityState={hasRemaining ? { expanded: open } : undefined}
          accessibilityLabel={[heading, direction, street].filter(Boolean).join('. ')}
          accessibilityHint={hasRemaining ? open ? t('Kalan dönüşleri kapat') : t('Kalan dönüşleri göster') : undefined}
          onPress={hasRemaining ? () => { haptics.selection(); setOpen((value) => !value); } : undefined}
          style={({ pressed }) => [styles.main, compact && styles.mainCompact, onReplay && styles.withReplay, pressed && styles.pressed]}>
          <TurnBadge step={next} idle={Boolean(status || !progress)} busy={Boolean(status?.busy)} now={now} compact={Boolean(compact)} />
          <View style={styles.flex}>
            {titleIsMeasure ? <Text style={styles.distance} numberOfLines={1} adjustsFontSizeToFit>
              {quantity}<Text style={styles.unit}>{'\u00A0' + unit}</Text>
            </Text> : null}
            {!titleIsMeasure ? <Text style={now ? styles.now : styles.status} numberOfLines={2} adjustsFontSizeToFit>{tx(heading)}</Text> : null}
            <Text style={styles.instruction} numberOfLines={3} adjustsFontSizeToFit>{tx(direction)}</Text>
            {street ? <Text style={styles.streetName} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.88}>{street}</Text> : null}
            {exit || sign ? <View style={styles.plateRow}>
              {exit ? <View style={styles.exitBadge} accessible accessibilityLabel={t('{n}. çıkış', { n: exit })}>
                <Text style={styles.exitText} numberOfLines={1}>{t('Çıkış {n}', { n: exit })}</Text>
              </View> : null}
              {sign ? <View style={[styles.plate, { backgroundColor: signTint.backgroundColor }]}>
                <Ionicons name="arrow-up-right-box-outline" size={14} color={signTint.color} accessible={false} />
                <Text style={[styles.plateText, { color: signTint.color }]} numberOfLines={1}>{tx(sign)}</Text>
              </View> : null}
            </View> : null}
          </View>
          {hasRemaining ? <View style={onReplay ? styles.expandPlain : styles.expand} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} color={nav.secondary} size={17} />
          </View> : null}
        </Pressable>
        {onReplay ? <ReplayButton key={nextIndex} onReplay={onReplay} speaking={!!speaking} /> : null}
      </View>
      {!status && next && distance < (walking ? 200 : 1500) ? <LaneGuide step={next} /> : null}
      {remaining.length ? <FlatList data={remaining} style={[styles.steps, compact && styles.stepsCompact]} showsVerticalScrollIndicator={false} nestedScrollEnabled
        initialNumToRender={5} maxToRenderPerBatch={6} windowSize={3} keyExtractor={(_, index) => String(nextIndex + index)}
        renderItem={({ item, index }) => <StepRow step={item} distance={formatDistance(Math.max(0,
          (model?.stepStarts[nextIndex + index] ?? 0) - (progress?.along ?? 0)))} />} /> : null}
      {fill > 0 ? <View style={styles.track} pointerEvents="none"><View style={[styles.trackFill, { width: fill * 100 + '%' }]} /></View> : null}
    </View>
    {showAfter && after ? <View style={styles.after} accessible accessibilityLabel={[navText('then'), afterDistance, upcomingInstruction(after)].filter(Boolean).join(' ')}>
      <NavGlass radius={20} />
      <ManeuverGlyph glyph={glyphFor(after)} size={24} color={nav.blue} ghostColor="transparent" />
      <Text style={styles.afterLabel}>{[navText('then'), afterDistance].filter(Boolean).join(' · ')}</Text>
      <Text style={styles.afterRoad} numberOfLines={1}>{after.road || after.toward || upcomingInstruction(after)}</Text>
    </View> : null}
  </View>;
}

/** Dönüş simgesi: yalnız dönüş değişince çizilir (eskiden mesafe her değiştiğinde vektör çizim baştan kuruluyordu). */
const TurnBadge = memo(function TurnBadge({ step, idle, busy, now, compact }: {
  step?: RouteStep; idle: boolean; busy: boolean; now: boolean; compact: boolean;
}) {
  const styles = cardStyles(useNavigationPalette());
  return <LinearGradient colors={now ? [pin('#656568'), pin('#232325')] : [pin('#39393C'), pin('#131314')]}
    start={{x:0,y:0}} end={{x:1,y:1}} style={[styles.glyphBox, compact && styles.glyphCompact]}>
    {busy ? <ActivityIndicator color="#FFFFFF" size="small" />
      : <ManeuverGlyph glyph={idle ? { kind:'icon', icon:'navigate' } : glyphFor(step)}
          size={compact ? 38 : 54} color="#FFFFFF" ghostColor="#ACACB2" />}
  </LinearGradient>;
});

function ReplayButton({ onReplay, speaking }: { onReplay: () => boolean; speaking: boolean }) {
  const nav = useNavigationPalette();
  const styles = cardStyles(nav);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!unavailable) return;
    const timer = setTimeout(() => setUnavailable(false), 2400);
    return () => clearTimeout(timer);
  }, [unavailable]);
  const label = t('Yönlendirmeyi tekrar dinle');
  const hint = t('Ses hazır değil');
  return <View style={styles.replayWrap}>
    <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} accessibilityState={{ disabled: speaking }}
      disabled={speaking} onPress={() => { haptics.selection(); setUnavailable(!onReplay()); }}
      style={({ pressed }) => [styles.replay, pressed && styles.pressed]}>
      <Ionicons name={speaking ? 'volume-high' : 'volume-medium-outline'} size={23} color={nav.label} />
    </Pressable>
    {unavailable && !speaking ? <Text accessibilityLiveRegion="polite" style={styles.replayHint}>{hint}</Text> : null}
  </View>;
}

const StepRow = memo(function StepRow({ step, distance }: { step: RouteStep; distance: string }) {
  const nav = useNavigationPalette();
  const styles = cardStyles(nav);
  return <View style={styles.stepRow}>
    <View style={styles.stepGlyph}><ManeuverGlyph glyph={glyphFor(step)} size={28} color={nav.blue} ghostColor="transparent" /></View>
    <View style={styles.flex}>
      <Text style={styles.stepTitle} numberOfLines={2}>{upcomingInstruction(step)}</Text>
      {step.road || step.toward ? <Text style={styles.stepRoad} numberOfLines={1}>
        {[step.road, step.toward ? step.toward : ''].filter(Boolean).join(' · ')}
      </Text> : null}
    </View>
    <Text style={styles.stepDistance}>{tx(distance)}</Text>
  </View>;
});

const laneAngles: Record<string, number> = {
  straight: 0, 'slight left': -40, left: -90, 'sharp left': -135, 'slight right': 40, right: 90, 'sharp right': 135,
  uturn: -180, 'merge to left': -25, 'merge to right': 25, none: 0,
};

const LaneGuide = memo(function LaneGuide({ step }: { step: RouteStep }) {
  const nav = useNavigationPalette();
  const styles = cardStyles(nav);
  if (step.lanes?.length) {
    const label = t('Şeritler: {list}', { list: step.lanes.map((lane, index) => t(lane.valid ? '{n}. şerit uygun' : '{n}. şerit değil', { n: index + 1 })).join(', ') });
    return <View style={[styles.laneRow, { direction: 'ltr' }]} accessible accessibilityLabel={tx(label)}>
      {step.lanes.map((lane, index) => {
        const indication = lane.indications.find((value) => value !== 'none');
        const color = lane.valid ? nav.blue : nav.tertiary;
        return <View key={index} style={[styles.lane, lane.valid && styles.laneValid]}>
          {indication === 'uturn' ? <ManeuverGlyph glyph={{ kind: 'icon', icon: 'return-down-back' }} size={21} color={color} ghostColor="transparent" />
            : <ManeuverGlyph glyph={{ kind: 'turn', angle: indication ? laneAngles[indication] ?? 0 : 0 }} size={21} color={color} ghostColor="transparent" />}
        </View>;
      })}
    </View>;
  }
  if (!step.keepSide) return null;
  const left = step.keepSide === 'left';
  const label = left ? t('Sol şeritte kal') : t('Sağ şeritte kal');
  return <View style={styles.laneRow} accessible accessibilityLabel={tx(label)}>
    <View style={[styles.lane, styles.laneValid]}>
      <ManeuverGlyph glyph={{ kind: 'turn', angle: left ? -28 : 28 }} size={21} color={nav.blue} ghostColor="transparent" />
    </View>
    <Text style={styles.keepText}>{tx(label)}</Text>
  </View>;
});

function makeStyles(nav: NavPalette) { return StyleSheet.create({
  wrap: { alignItems: 'stretch', gap: 7 },
  card: { borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden',
    borderWidth: 1, borderColor: nav.hairline, ...navCard(nav) },
  head: { flexDirection: 'row', alignItems: 'center' },
  expandPlain: { width: 24, alignItems: 'center' },
  replayWrap: { alignItems: 'center', marginStart: 6, marginEnd: 14, maxWidth: 62 },
  replay: { width: 44, height: 44, borderRadius: 22, backgroundColor: nav.raised, alignItems: 'center', justifyContent: 'center' },
  replayHint: { fontSize: 11, color: nav.secondary, textAlign: 'center', marginTop: 2 },
  withReplay: { paddingEnd: 0 },
  main: { flex: 1, minHeight: 87, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, paddingTop: 13, paddingBottom: 15 },
  mainCompact: { minHeight: 72, gap: 9, padding: 8 },
  pressed: { backgroundColor: nav.pressed },
  glyphBox: { width: 77, height: 77, padding: 5, borderRadius: 39, borderCurve: 'continuous', backgroundColor: nav.blueWash,
    alignItems: 'center', justifyContent: 'center' },
  glyphBoxNow: { backgroundColor: nav.blue },
  glyphCompact: { width: 54,height:54,borderRadius:27 },
  distance: { fontSize: 34, fontWeight: '800', color: nav.label, letterSpacing: -1.1, fontVariant: ['tabular-nums'], includeFontPadding: false },
  distanceCompact: { fontSize: 30 },
  unit: { fontSize: 20, fontWeight: '700', color: nav.blue, letterSpacing: -0.25 },
  now: { color: nav.blue, fontSize: 29, letterSpacing: -0.7, fontWeight: '900', includeFontPadding: false },
  status: { color: nav.label, fontSize: 21, fontWeight: '800', includeFontPadding: false },
  instruction: { color: nav.label, fontSize: 18, fontWeight: '700', letterSpacing: -0.55, marginTop: 1, includeFontPadding: false },
  streetName: { color: nav.secondary, fontSize: 14, fontWeight: '600', marginTop: 3, includeFontPadding: false },
  expand: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.raised },
  plateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  plate: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },
  plateText: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  exitBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: nav.orangeWash },
  exitText: { fontSize: 13, fontWeight: '800', color: nav.orange },
  laneRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, marginHorizontal: 14, marginBottom: 14,
    padding: 3, borderRadius: 11, backgroundColor: nav.raised },
  lane: { flexShrink: 1, width: 33, height: 31, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  laneValid: { backgroundColor: nav.surface, borderWidth: 1, borderColor: nav.blue },
  keepText: { flexShrink: 1, marginHorizontal: 6, fontSize: 14, fontWeight: '700', color: nav.blue },
  steps: { maxHeight: 210, marginHorizontal: 14, marginBottom: 12 },
  stepsCompact: { maxHeight: 119 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline },
  stepGlyph: { width: 39, height: 39, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.blueWash },
  flex: { flex: 1, minWidth: 0 },
  stepTitle: { fontSize: 15, fontWeight: '700', color: nav.label },
  stepRoad: { fontSize: 13, color: nav.secondary, marginTop: 1 },
  stepDistance: { fontSize: 14, fontWeight: '700', color: nav.secondary, fontVariant: ['tabular-nums'] },
  // Köşelerin yuvarlağına değmesin diye içeride durur.
  track: { position: 'absolute', left: 30, right: 30, bottom: 5, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: nav.blueWash },
  trackFill: { height: 3, borderRadius: 2, backgroundColor: nav.blue },
  after: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%', minHeight: 40,
    paddingStart: 14, paddingEnd: 16, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: nav.hairline },
  afterLabel: { fontSize: 13, fontWeight: '800', color: nav.blue },
  afterRoad: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: nav.label },
}); }

const dayStyles = makeStyles(navDay);
const nightStyles = makeStyles(navNight);
const cardStyles = (nav: NavPalette) => nav === navNight ? nightStyles : dayStyles;
