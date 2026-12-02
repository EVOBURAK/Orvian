import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import type { ComponentProps } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NavProgress } from '../../routing';
import { formatDistance, formatDuration } from '../../routing';
import { haptics } from '../../services/haptics';
import { serviceMeta, upcoming } from '../../services/roadServices';
import type { RoadService, ServiceKind } from '../../services/roadServices';
import type { RouteTown } from '../../services/routeTowns';
import { colors, radius, spacing } from '../../theme';
import { Rise, SpringPressable } from '../motion';
import { clockAfter, distanceParts, durationParts } from './navFormat';
import { NavGlass, navSurfaceBackground } from './NavGlass';
import { nav, navShadow } from './navTheme';

/*
 * YOLCULUK PANELİ (alt; Yandex Navigator düzeni, 1 Aralık 2026).
 *   [⑂]  6 km    20:43    10 dk   [✕]      ← özet: genel bakış · kalan yol · varış · kalan süre · bitir
 *        ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬            ← yolculuk ilerlemesi
 *   ⛽   🍴   ☕   ↗   ⚙                       ← araç çubuğu: yol üstü hizmetler, paylaş, ayarlar
 * Özet satırına dokununca / yukarı çekince açılır:
 *  - Sesli yönlendirme üç kademe: Tam · Yalnız uyarılar (radar, rota, varış) · Sessiz
 *  - Genel bakış, kuzey yukarı, varışı paylaş
 *  - Yol üstü hizmetler (yakıt, lezzet, mola, şarj) ve rotaya durak ekleme
 *  - Geçilecek şehirler ve her birine tahmini varış saati
 *  - Canlı yolculuk istatistiği (geçen süre, kat edilen yol, ortalama hız)
 * "Rotayı Bitir" yalnız açılan panelde (paneli açmak bilinçli ilk adım), tek kırmızı ana eylem.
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
  /** Sürüş modu: araç çubuğu gizlenir, yalnız özet satırı kalır (durunca geri gelir). */
  compact?: boolean;
};

const driveKinds: ServiceKind[] = ['fuel', 'food', 'rest', 'ev'];
const slowKinds: ServiceKind[] = ['food', 'rest'];

export function TripSheet(props: Props) {
  const { progress, tone, night, panel } = props;
  const [open, setOpen] = useState(false);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
    onPanResponderRelease: (_, g) => {
      if (g.dy < -24) { haptics.selection(); setOpen(true); } else if (g.dy > 24) { haptics.selection(); setOpen(false); }
    },
  }), []);

  // Navigasyonda harita hep koyu: panel de hep koyu (Apple Haritalar). `night` artık yalnız uyumluluk için.
  void night;
  const ink = nav.label;
  const muted = nav.secondary;
  const line = nav.hairline;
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
    <NavGlass radius={30} />
    <View {...pan.panHandlers}>
      {/* Apple Haritalar alt kartı: tutamak + üç değer (varış · süre · yol). Dokun ya da yukarı çek: seçenekler. */}
      <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setOpen((value) => !value); }} style={styles.headHit}
        accessibilityLabel={progress ? 'Varış ' + clockAfter(remainingSeconds) + ', ' + formatDuration(remainingSeconds) + ', ' + formatDistance(remainingMeters) + ' kaldı. Seçenekleri ' + (open ? 'kapat' : 'aç') : 'Varış hesaplanıyor'}>
        <View style={styles.grabber} />
        <View style={styles.trio}>
          <Value value={progress ? clockAfter(remainingSeconds) : '--:--'} label="varış" />
          <Value value={duration.value} label={duration.unit} />
          <Value value={distance.value} label={distance.unit} />
        </View>
        <View style={styles.progress}><View style={[styles.progressFill, { width: travelled * 100 + '%' }]} /></View>
        <Text style={styles.nextLine} numberOfLines={1}>
          {nextTown && pace ? nextTown.name + ' · ' + formatDistance(nextTown.alongMeters - along) + ' · ' + clockAfter((nextTown.alongMeters - along) * pace) : props.destination}
        </Text>
      </Pressable>
    </View>

    {open ? <Rise><ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
      {/* Tek kırmızı, tek ana eylem. Panel açmak zaten bilinçli bir adım: ikinci onay yok. */}
      <SpringPressable accessibilityRole="button" accessibilityLabel="Rotayı bitir" scaleTo={0.97}
        onPress={() => { haptics.medium(); props.onExit(); }} style={styles.end}>
        <Text style={styles.endText}>Rotayı Bitir</Text>
      </SpringPressable>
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

function Action({ icon, label, active, tone, ink, line, onPress }: {
  icon: ComponentProps<typeof Ionicons>['name']; label: string; active?: boolean; tone?: string; ink: string; line: string; onPress: () => void;
}) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }} scaleTo={0.95}
    onPress={() => { haptics.selection(); onPress(); }} style={[styles.action, { borderColor: line }, active && tone ? { backgroundColor: tone, borderColor: tone } : null]}>
    <Ionicons name={icon} size={20} color={active ? colors.onDark : ink} />
    <Text style={[styles.actionText, { color: active ? colors.onDark : ink }]} numberOfLines={1}>{label}</Text>
  </SpringPressable>;
}

/** Alt karttaki tek değer: büyük rakam, altında küçük ikincil etiket. */
function Value({ value, label }: { value: string; label: string }) {
  return <View style={styles.value}>
    <Text style={styles.valueText} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={styles.valueLabel}>{label}</Text>
  </View>;
}

function Stat({ label, value, ink, muted }: { label: string; value: string; ink: string; muted: string }) {
  return <View style={styles.stat}><Text style={[styles.statValue, { color: ink }]}>{value}</Text><Text style={[styles.statLabel, { color: muted }]}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  // 2 Aralık 2026 (Apple Haritalar dili): koyu, sakin kart; üç değer ortada; renk yalnız ilerleme (mavi) ve bitir (kırmızı).
  sheet: { borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: navSurfaceBackground,
    borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, ...navShadow },
  headHit: { paddingHorizontal: spacing.md, paddingBottom: 12, alignItems: 'center' },
  grabber: { width: 36, height: 5, borderRadius: 3, marginTop: 7, marginBottom: 10, backgroundColor: nav.tertiary },
  trio: { flexDirection: 'row', alignSelf: 'stretch' },
  value: { flex: 1, alignItems: 'center', minWidth: 0 },
  valueText: { fontSize: 26, lineHeight: 31, fontWeight: '700', color: nav.label, letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  valueLabel: { fontSize: 13, fontWeight: '500', color: nav.secondary },
  progress: { alignSelf: 'stretch', height: 4, borderRadius: 2, marginTop: 12, backgroundColor: nav.hairline, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: nav.blue },
  nextLine: { fontSize: 13, fontWeight: '500', marginTop: 8, color: nav.secondary },
  end: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.red, marginTop: 4 },
  endText: { fontSize: 17, fontWeight: '700', color: nav.label },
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
