import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NavProgress } from '../../routing';
import { formatDistance, formatDuration } from '../../routing';
import { haptics } from '../../services/haptics';
import { serviceMeta, upcoming } from '../../services/roadServices';
import type { RoadService, ServiceKind } from '../../services/roadServices';
import type { RouteTown } from '../../services/routeTowns';
import { colors, radius, spacing } from '../../theme';
import { Glass } from '../Glass';
import { Rise, SpringPressable } from '../motion';
import { clockAfter, distanceParts, durationParts } from './navFormat';

/*
 * YOLCULUK PANELİ (alt, 1 Aralık 2026 sıfırdan). Kapalıyken yalnız varış saati · kalan süre · kalan yol, sıradaki
 * şehir ve Bitir. Yukarı çekince / dokununca açılır:
 *  - Sesli yönlendirme üç kademe: Tam · Yalnız uyarılar (radar, rota, varış) · Sessiz
 *  - Genel bakış, kuzey yukarı, varışı paylaş
 *  - Yol üstü hizmetler (yakıt, lezzet, mola, şarj) ve rotaya durak ekleme
 *  - Geçilecek şehirler ve her birine tahmini varış saati
 *  - Canlı yolculuk istatistiği (geçen süre, kat edilen yol, ortalama hız)
 * "Bitir" yanlışlıkla dokunmaya karşı iki adımlı: ilk dokunuş "Emin misin?" (3 sn), ikincisi bitirir.
 */
export type VoiceLevel = 'full' | 'alerts' | 'off';

type Props = {
  progress: NavProgress | null;
  destination: string;
  tone: string;
  night: boolean;
  driving: boolean;
  trip: { startedAt: number; travelledMeters: number };
  towns: RouteTown[];
  services: RoadService[];
  servicesLoading?: boolean;
  servicesError?: boolean;
  onRetryServices: () => void;
  panel: ServiceKind | null;
  onPanel: (kind: ServiceKind | null) => void;
  onFocusService: (service: RoadService) => void;
  onAddService: (service: RoadService) => void;
  voice: VoiceLevel;
  onVoice: (level: VoiceLevel) => void;
  northUp: boolean;
  onToggleNorthUp: () => void;
  onShareEta: () => void;
  onOverview: () => void;
  onExit: () => void;
};

const driveKinds: ServiceKind[] = ['fuel', 'food', 'rest', 'ev'];
const slowKinds: ServiceKind[] = ['food', 'rest'];

export function TripSheet(props: Props) {
  const { progress, tone, night, panel } = props;
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(confirmTimer.current), []);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
    onPanResponderRelease: (_, g) => {
      if (g.dy < -24) { haptics.selection(); setOpen(true); } else if (g.dy > 24) { haptics.selection(); setOpen(false); }
    },
  }), []);

  function exit() {
    if (confirming) { clearTimeout(confirmTimer.current); haptics.medium(); props.onExit(); return; }
    haptics.warning();
    setConfirming(true);
    clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(() => setConfirming(false), 3_000);
  }

  const ink = night ? colors.onDark : colors.ink;
  const muted = night ? colors.onDarkMuted : colors.muted;
  const line = night ? 'rgba(255,255,255,0.14)' : colors.line;
  const along = progress?.along ?? 0;
  const remainingMeters = progress?.remainingMeters ?? 0;
  const remainingSeconds = progress?.remainingSeconds ?? 0;
  const pace = remainingMeters > 0 ? remainingSeconds / remainingMeters : 0;
  const ahead = props.towns.filter((town) => town.role === 'via' && town.alongMeters > along + 300);
  const nextTown = ahead[0];
  const travelled = progress ? Math.max(0, Math.min(1, along / Math.max(1, along + remainingMeters))) : 0;
  const elapsed = Math.max(0, (Date.now() - props.trip.startedAt) / 1000);
  const kinds = props.driving ? driveKinds : slowKinds;
  const list = panel && progress ? upcoming(props.services, panel, along, 4) : [];
  const duration = progress ? durationParts(remainingSeconds) : { value: '–', unit: 'dk' };
  const distance = progress ? distanceParts(remainingMeters) : { value: '–', unit: 'km' };

  return <View style={styles.sheet}>
    <Glass dark={night} pointerEvents="none" style={StyleSheet.absoluteFill} />
    <View style={[styles.progress, { backgroundColor: line }]}><View style={[styles.progressFill, { width: travelled * 100 + '%', backgroundColor: tone }]} /></View>
    <View {...pan.panHandlers}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Yolculuk panelini kapat' : 'Yolculuk panelini aç'} onPress={() => { haptics.selection(); setOpen((value) => !value); }}
        style={styles.grabHit}><View style={[styles.grabber, { backgroundColor: line }]} /></Pressable>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setOpen((value) => !value); }} style={styles.headText}
          accessibilityLabel={progress ? 'Varış ' + clockAfter(remainingSeconds) + ', ' + formatDuration(remainingSeconds) + ', ' + formatDistance(remainingMeters) + ' kaldı' : 'Varış hesaplanıyor'}>
          <View style={styles.trio}>
            <Big value={progress ? clockAfter(remainingSeconds) : '--:--'} unit="varış" color={tone} muted={muted} />
            <Big value={duration.value} unit={duration.unit} color={ink} muted={muted} />
            <Big value={distance.value} unit={distance.unit} color={ink} muted={muted} />
          </View>
          <Text style={[styles.nextLine, { color: muted }]} numberOfLines={1}>
            {nextTown && pace ? nextTown.name + ' · ' + formatDistance(nextTown.alongMeters - along) + ' · ' + clockAfter((nextTown.alongMeters - along) * pace) : props.destination}
          </Text>
        </Pressable>
        <SpringPressable accessibilityRole="button" accessibilityLabel={confirming ? 'Navigasyonu bitirmek için tekrar dokun' : 'Navigasyonu bitir'} scaleTo={0.94}
          onPress={exit} style={[styles.exit, confirming && styles.exitConfirm]}>
          <Text style={styles.exitText}>{confirming ? 'Emin misin?' : 'Bitir'}</Text>
        </SpringPressable>
      </View>
    </View>

    {open ? <Rise><ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
      <Text style={[styles.label, { color: muted }]}>SESLİ YÖNLENDİRME</Text>
      <View style={[styles.segment, { backgroundColor: line }]}>
        {([['full', 'Tam', 'volume-high'], ['alerts', 'Yalnız uyarılar', 'warning-outline'], ['off', 'Sessiz', 'volume-mute']] as const).map(([value, label, icon]) => {
          const active = props.voice === value;
          return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { haptics.selection(); props.onVoice(value); }}
            style={[styles.segmentItem, active && { backgroundColor: tone }]}>
            <Ionicons name={icon} size={15} color={active ? colors.onDark : ink} />
            <Text style={[styles.segmentText, { color: active ? colors.onDark : ink }]} numberOfLines={1}>{label}</Text>
          </Pressable>;
        })}
      </View>

      <View style={styles.actions}>
        <Action icon="git-network-outline" label="Genel bakış" ink={ink} line={line} onPress={() => { setOpen(false); props.onOverview(); }} />
        <Action icon={props.northUp ? 'compass' : 'compass-outline'} label={props.northUp ? 'Kuzey yukarı' : 'Gidiş yönü'} active={props.northUp} tone={tone} ink={ink} line={line} onPress={props.onToggleNorthUp} />
        <Action icon="share-social-outline" label="Varışı paylaş" ink={ink} line={line} onPress={props.onShareEta} />
      </View>

      <Text style={[styles.label, { color: muted }]}>YOL ÜSTÜ</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {kinds.map((kind) => {
          const count = props.services.filter((item) => item.kind === kind && item.alongMeters > along).length;
          const active = panel === kind;
          return <Pressable key={kind} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={serviceMeta[kind].label + ', ' + count}
            onPress={() => { haptics.selection(); props.onPanel(active ? null : kind); }}
            style={[styles.chip, { borderColor: line }, active && { backgroundColor: serviceMeta[kind].color, borderColor: serviceMeta[kind].color }]}>
            <Ionicons name={serviceMeta[kind].icon} size={14} color={active ? colors.onDark : serviceMeta[kind].color} />
            <Text style={[styles.chipText, { color: active ? colors.onDark : ink }]}>{serviceMeta[kind].short}{count ? ' ' + count : ''}</Text>
          </Pressable>;
        })}
      </ScrollView>
      {panel ? list.length ? list.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => props.onFocusService(item)} style={[styles.row, { borderColor: line }]}>
        <View style={[styles.rowIcon, { backgroundColor: serviceMeta[panel].color }]}><Ionicons name={serviceMeta[panel].icon} size={15} color={colors.onDark} /></View>
        <View style={styles.flex}>
          <Text style={[styles.rowTitle, { color: ink }]} numberOfLines={1}>{item.name}{item.brand ? ' · ' + item.brand : ''}</Text>
          <Text style={[styles.rowMeta, { color: muted }]} numberOfLines={1}>{formatDistance(Math.max(0, item.alongMeters - along))} sonra · {item.offsetMeters < 120 ? 'yol kenarında' : 'rotadan ' + formatDistance(item.offsetMeters)}{item.local ? ' · yöresel' : ''}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={item.name + ' durağını ekle'} hitSlop={6} onPress={() => { haptics.light(); props.onAddService(item); props.onPanel(null); }}
          style={[styles.add, { backgroundColor: serviceMeta[panel].color }]}><Ionicons name="add" size={18} color={colors.onDark} /></Pressable>
      </Pressable>) : props.servicesError ? <Pressable accessibilityRole="button" onPress={props.onRetryServices} style={[styles.row, { borderColor: line }]}>
        <Ionicons name="refresh-outline" size={18} color={tone} /><Text style={[styles.rowTitle, { color: ink }]}>Yeniden yükle</Text>
      </Pressable> : <Text style={[styles.rowMeta, styles.empty, { color: muted }]}>{props.servicesLoading ? 'Yol üstü hizmetler yükleniyor…'
        : 'Rotanın kalanında kayıtlı ' + serviceMeta[panel].short.toLocaleLowerCase('tr-TR') + ' noktası yok.'}</Text> : null}

      {ahead.length && pace ? <>
        <Text style={[styles.label, { color: muted }]}>YOL ÜSTÜ ŞEHİRLER</Text>
        {ahead.slice(0, 6).map((town) => <View key={town.id} style={[styles.townRow, { borderColor: line }]}>
          <View style={[styles.townDot, { borderColor: tone }]} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: ink }]} numberOfLines={1}>{town.name}</Text>
            {town.province && town.province !== town.name ? <Text style={[styles.rowMeta, { color: muted }]} numberOfLines={1}>{town.province}</Text> : null}
          </View>
          <View style={styles.townRight}>
            <Text style={[styles.townTime, { color: ink }]}>{clockAfter((town.alongMeters - along) * pace)}</Text>
            <Text style={[styles.rowMeta, { color: muted }]}>{formatDistance(town.alongMeters - along)}</Text>
          </View>
        </View>)}
      </> : null}

      <Text style={[styles.label, { color: muted }]}>BU YOLCULUK</Text>
      <View style={[styles.stats, { borderColor: line }]}>
        <Stat label="Geçen süre" value={formatDuration(elapsed)} ink={ink} muted={muted} />
        <Stat label="Kat edilen" value={formatDistance(props.trip.travelledMeters)} ink={ink} muted={muted} />
        <Stat label="Ort. hız" value={elapsed > 60 ? Math.round((props.trip.travelledMeters / elapsed) * 3.6) + ' km/sa' : '–'} ink={ink} muted={muted} />
      </View>
    </ScrollView></Rise> : null}
  </View>;
}

function Big({ value, unit, color, muted }: { value: string; unit: string; color: string; muted: string }) {
  return <View style={styles.big}>
    <Text style={[styles.bigValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={[styles.bigUnit, { color: muted }]}>{unit}</Text>
  </View>;
}

function Action({ icon, label, active, tone, ink, line, onPress }: {
  icon: ComponentProps<typeof Ionicons>['name']; label: string; active?: boolean; tone?: string; ink: string; line: string; onPress: () => void;
}) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }} scaleTo={0.95}
    onPress={() => { haptics.selection(); onPress(); }} style={[styles.action, { borderColor: line }, active && tone ? { backgroundColor: tone, borderColor: tone } : null]}>
    <Ionicons name={icon} size={20} color={active ? colors.onDark : ink} />
    <Text style={[styles.actionText, { color: active ? colors.onDark : ink }]} numberOfLines={1}>{label}</Text>
  </SpringPressable>;
}

function Stat({ label, value, ink, muted }: { label: string; value: string; ink: string; muted: string }) {
  return <View style={styles.stat}><Text style={[styles.statValue, { color: ink }]}>{value}</Text><Text style={[styles.statLabel, { color: muted }]}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  sheet: { borderRadius: radius.xl, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: -2 }, elevation: 10 },
  progress: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  progressFill: { height: 4 },
  grabHit: { alignItems: 'center', paddingTop: 8, paddingBottom: 2 },
  grabber: { width: 38, height: 5, borderRadius: 3 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  headText: { flex: 1, minWidth: 0 },
  trio: { flexDirection: 'row', alignItems: 'flex-end' },
  big: { flex: 1, minWidth: 0 },
  bigValue: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  bigUnit: { fontSize: 12, fontWeight: '700', marginTop: -2 },
  nextLine: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  exit: { minHeight: 50, minWidth: 92, paddingHorizontal: 18, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.coral },
  exitConfirm: { backgroundColor: '#D62D20' },
  exitText: { fontSize: 16, fontWeight: '800', color: colors.onDark },
  body: { maxHeight: 430 },
  bodyContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.xs },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginTop: spacing.sm },
  segment: { flexDirection: 'row', borderRadius: radius.pill, padding: 3, gap: 3 },
  segmentItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 38, borderRadius: radius.pill, paddingHorizontal: 6 },
  segmentText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  actions: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  action: { flex: 1, alignItems: 'center', gap: 5, paddingVertical: 12, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  actionText: { fontSize: 12, fontWeight: '700' },
  chips: { gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowMeta: { fontSize: 13, marginTop: 1 },
  empty: { paddingVertical: spacing.xs },
  add: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  townRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  townDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, backgroundColor: '#FFFFFF' },
  townRight: { alignItems: 'flex-end' },
  townTime: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600', marginTop: 1 },
});
