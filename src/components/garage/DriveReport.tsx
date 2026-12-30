import { Ionicons } from '@react-native-vector-icons/ionicons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { currentLocale, t, tn } from '../../i18n';
import { formatDistance, formatDuration } from '../../i18n/routeUnits';
import type { IconName } from '../../icons';
import { usePremium } from '../../context/PremiumContext';
import { Alert } from '../../services/appAlert';
import { driveMonth, drivesCsv, monthStart, useDriveLog, type DriveEntry } from '../../services/driveLog';
import { haptics } from '../../services/haptics';
import { plusOnly } from '../../services/plusGate';
import { CountUp } from '../Flourish';
import { PlusBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { TravelButton, TravelPanel, travel } from '../TravelUI';

/*
 * SÜRÜŞ RAPORU (30 Aralık 2026): tamamlanan navigasyonların aylık özeti. Ücretsiz hesapta bu ay, Plus'ta bütün geçmiş ve tablo dosyası.
 * Yakıt ve tutar tahmindir (garajdaki araca göre). Her şey cihazda hesaplanır.
 */
const modeIcon = (mode: string): IconName => mode === 'Yaya' || mode === 'Trekking' ? 'walk-outline' : mode === 'Bisiklet' ? 'bicycle-outline' : 'car-outline';
const whole = (value: number) => Math.round(value).toLocaleString(currentLocale());

export function DriveReport() {
  const { drives, remove, setWork } = useDriveLog();
  const { limited } = usePremium();
  const now = monthStart();
  const [month, setMonth] = useState(now);
  const [day, setDay] = useState<number>();
  const [all, setAll] = useState(false);
  const report = useMemo(() => driveMonth(drives, month), [drives, month]);
  const before = useMemo(() => driveMonth(drives, monthStart(new Date(new Date(month).getFullYear(), new Date(month).getMonth() - 1, 1))), [drives, month]);
  const first = drives.length ? monthStart(new Date(drives.reduce((min, drive) => Math.min(min, drive.startedAt), Infinity))) : now;
  const name = new Date(month).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' });

  function go(step: 1 | -1) {
    const at = new Date(month);
    const next = new Date(at.getFullYear(), at.getMonth() + step, 1).getTime();
    if (next < now && plusOnly(limited, 'report')) return;
    haptics.selection();
    setMonth(next);
    setDay(undefined);
    setAll(false);
  }
  async function exportTable() {
    if (plusOnly(limited, 'report')) return;
    try {
      if (!await Sharing.isAvailableAsync()) throw new Error('Bu cihaz dosya paylaşımını desteklemiyor.');
      const file = new File(Paths.cache, 'Orvian-' + new Date(month).getFullYear() + '-' + String(new Date(month).getMonth() + 1).padStart(2, '0') + '.csv');
      file.create({ overwrite: true });
      file.write(drivesCsv(report.drives, { head: ['Tarih', 'Saat', 'Varış', 'Ulaşım', 'km', 'Dakika', 'Yakıt', 'Birim', 'Tutar (₺)', 'Araç', 'Tür'].map((title) => t(title)),
        work: t('İş'), personal: t('Özel'), mode: (mode) => t(mode) }));
      await Sharing.shareAsync(file.uri, { dialogTitle: t('Sürüş raporunu paylaş'), mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
    } catch (error) {
      Alert.alert(t('Dosya paylaşılamadı'), error instanceof Error ? t(error.message) : t('Tekrar deneyebilirsin.'));
    }
  }
  function openDrive(drive: DriveEntry) {
    haptics.selection();
    Alert.alert(drive.to, [formatDistance(drive.meters), formatDuration((drive.endedAt - drive.startedAt) / 1000), drive.car].filter(Boolean).join(' · '), [
      { text: t(drive.work ? 'Özel yolculuk yap' : 'İş yolculuğu yap'), onPress: () => setWork(drive.id, !drive.work) },
      { text: t('Sil'), style: 'destructive', onPress: () => remove(drive.id) },
      { text: t('Kapat'), style: 'cancel' }]);
  }

  const top = Math.max(...report.days, 1);
  const fuel = Object.entries(report.fuel);
  const change = before.meters > 1_000 && report.meters > 0 ? Math.round((report.meters / before.meters - 1) * 100) : undefined;
  const stats: Array<{ icon: IconName; label: string; value: string }> = [
    { icon: 'flag-outline', label: t('Yolculuk'), value: String(report.count) },
    { icon: 'time-outline', label: t('Yolda'), value: formatDuration(report.seconds) },
    ...(report.speed ? [{ icon: 'speedometer-outline' as const, label: t('Ortalama hız'), value: t('{n} km/sa', { n: report.speed }) }] : []),
    ...fuel.map(([unit, amount]) => ({ icon: unit === 'kWh' ? 'flash-outline' as const : 'water-outline' as const, label: t('Tahmini yakıt'), value: '≈ ' + whole(amount) + ' ' + unit })),
    ...(report.cost ? [{ icon: 'wallet-outline' as const, label: t('Tahmini tutar'), value: '≈ ' + whole(report.cost) + ' ₺' }] : []),
    ...(report.workMeters ? [{ icon: 'briefcase-outline' as const, label: t('İş yolu'), value: formatDistance(report.workMeters) }] : []),
  ];
  const listed = day === undefined ? report.drives : report.drives.filter((drive) => new Date(drive.startedAt).getDate() === day + 1);
  const dayName = (index: number) => { const at = new Date(month); at.setDate(index + 1); return at.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' }); };

  return <View style={styles.stack}>
    <TravelPanel style={styles.card}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Önceki ay')} disabled={month <= first} onPress={() => go(-1)} style={[styles.arrow, month <= first && styles.off]}>
          <Ionicons name="chevron-back" size={20} color={travel.pine} />
          {limited && month > first ? <View style={styles.corner}><PlusBadge size={14} /></View> : null}
        </Pressable>
        <Text accessibilityRole="header" style={styles.month}>{name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Sonraki ay')} disabled={month >= now} onPress={() => go(1)} style={[styles.arrow, month >= now && styles.off]}>
          <Ionicons name="chevron-forward" size={20} color={travel.pine} />
        </Pressable>
      </View>
      <View style={styles.total} accessible accessibilityLabel={formatDistance(report.meters)}>
        <CountUp key={month} value={Math.round(report.meters / 1000)} style={styles.big} />
        <Text style={styles.unit}>km</Text>
      </View>
      {change !== undefined ? <Text style={styles.change}>{t(change >= 0 ? 'Geçen aydan %{n} fazla' : 'Geçen aydan %{n} az', { n: Math.abs(change) })}</Text> : null}
      {report.count ? <>
        <View style={styles.bars}>
          {report.days.map((meters, index) => <Pressable key={index} accessibilityRole="button" disabled={!meters} accessibilityLabel={dayName(index) + ', ' + formatDistance(meters)} accessibilityState={{ selected: day === index }}
            onPress={() => { haptics.selection(); setDay(day === index ? undefined : index); }} style={styles.slot}>
            <View style={[styles.bar, meters ? { height: (8 + 92 * meters / top + '%') as `${number}%` } : styles.none, day !== undefined && day !== index && styles.dim]} />
          </Pressable>)}
        </View>
        <View style={styles.axis}>
          {[1, 8, 15, 22, report.days.length].map((value) => <Text key={value} style={styles.tick}>{value}</Text>)}
        </View>
        <Text style={styles.hint}>{day === undefined ? t('En uzun gün {distance}. Bir çubuğa dokun, o günü gör.', { distance: formatDistance(top) }) : dayName(day) + ' · ' + formatDistance(report.days[day])}</Text>
      </> : <Text style={styles.empty}>{t('Bu ay tamamlanan yolculuk yok. Navigasyonla vardığın yerler burada birikir.')}</Text>}
    </TravelPanel>

    {report.count ? <View style={styles.stats}>
      {stats.map((stat) => <TravelPanel key={stat.label + stat.value} style={styles.stat}>
        <Ionicons name={stat.icon} size={19} color={travel.pine} />
        <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{stat.value}</Text>
        <Text style={styles.statLabel} numberOfLines={1}>{stat.label}</Text>
      </TravelPanel>)}
    </View> : null}

    {listed.length ? <TravelPanel style={styles.list}>
      {(all || day !== undefined ? listed : listed.slice(0, 6)).map((drive, index) => <Pressable key={drive.id} accessibilityRole="button" onPress={() => openDrive(drive)}
        style={({ pressed }) => [styles.drive, index > 0 && styles.rule, pressed && styles.pressed]}>
        <Ionicons name={modeIcon(drive.mode)} size={21} color={travel.pine} />
        <View style={styles.flex}>
          <Text style={styles.driveTitle} numberOfLines={1}>{drive.to}</Text>
          <Text style={styles.driveDetail} numberOfLines={1}>{[new Date(drive.startedAt).toLocaleString(currentLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
            formatDuration((drive.endedAt - drive.startedAt) / 1000), drive.work ? t('İş') : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.driveValue}>{formatDistance(drive.meters)}</Text>
          {drive.cost ? <Text style={styles.driveDetail}>{'≈ ' + whole(drive.cost) + ' ₺'}</Text> : null}
        </View>
      </Pressable>)}
      {day === undefined && listed.length > 6 ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setAll((value) => !value); }} style={styles.more}>
        <Text style={styles.moreText}>{all ? t('Daha az göster') : tn('{n} yolculuk daha', listed.length - 6)}</Text>
      </Pressable> : null}
    </TravelPanel> : null}

    {report.count ? <TravelButton secondary icon="document-text-outline" title={t('Tablo olarak paylaş (CSV)')} onPress={() => { void exportTable(); }} /> : null}
    <Text style={styles.foot}>{t('Rapor bu telefonda hazırlanır, sunucuya gitmez. Yakıt ve tutar garajdaki aracına göre tahmindir.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 14 },
  card: { padding: 16, borderRadius: 28 },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  off: { opacity: 0.3 },
  corner: { position: 'absolute', end: 1, top: 1 },
  month: { flex: 1, textAlign: 'center', fontSize: 18, lineHeight: 24, fontWeight: '800', color: travel.ink },
  total: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6, marginTop: 10 },
  big: { fontSize: 54, lineHeight: 62, fontWeight: '800', letterSpacing: -1.6, color: travel.ink, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 20, fontWeight: '700', color: travel.muted },
  change: { textAlign: 'center', fontSize: 14, fontWeight: '600', color: travel.muted },
  bars: { flexDirection: 'row', height: 104, marginTop: 16, gap: 2, borderBottomWidth: 1, borderColor: travel.line },
  slot: { flex: 1, justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: travel.accent },
  none: { height: 0 },
  dim: { opacity: 0.35 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 },
  tick: { fontSize: 11.5, color: travel.muted, fontVariant: ['tabular-nums'] },
  hint: { marginTop: 8, fontSize: 13.5, lineHeight: 18, color: travel.muted, textAlign: 'center' },
  empty: { marginTop: 8, fontSize: 15, lineHeight: 21, color: travel.muted, textAlign: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: '30%', minWidth: 100, padding: 13, gap: 3, borderRadius: 22 },
  statValue: { fontSize: 18, lineHeight: 23, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12.5, fontWeight: '600', color: travel.muted },
  list: { paddingHorizontal: 15, paddingVertical: 5, borderRadius: 26 },
  drive: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 9 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  driveTitle: { fontSize: 15.5, fontWeight: '700', color: travel.ink },
  driveDetail: { fontSize: 13, lineHeight: 18, color: travel.muted },
  right: { alignItems: 'flex-end' },
  driveValue: { fontSize: 15, fontWeight: '700', color: travel.ink, fontVariant: ['tabular-nums'] },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontSize: 14.5, fontWeight: '700', color: travel.pine },
  foot: { fontSize: 13, lineHeight: 18, color: travel.muted, textAlign: 'center' },
  pressed: { opacity: 0.65 },
});
