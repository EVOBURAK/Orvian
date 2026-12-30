import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { I18nManager, StyleSheet, Text, View } from 'react-native';
import { currentLocale, t } from '../../i18n';
import { longDate, weekdayName } from '../../i18n/dates';
import { addDays, toISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

const DAY = 86_400_000;
const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const between = (from: Date, to: Date) => Math.round((midnight(to).getTime() - midnight(from).getTime()) / DAY);

/**
 * Gidiş ve dönüş aynı takvimde: ilk dokunuş gidişi, ikincisi dönüşü seçer. Telefonun kendi tarih penceresi tek gün
 * seçtiriyordu; süre ayrıca artı/eksiyle ayarlanıyordu.
 */
export function RangeCalendar({ start, dayCount, minimum, onChange, maxDays = 30 }: {
  start: Date; dayCount: number; minimum?: Date; maxDays?: number; onChange: (start: Date, dayCount: number) => void;
}) {
  const [month, setMonth] = useState(() => new Date(start.getFullYear(), start.getMonth(), 1));
  const [seen, setSeen] = useState(start.getTime());
  // Hızlı seçim başka aya gidince takvim de oraya gelir.
  if (seen !== start.getTime()) {
    setSeen(start.getTime());
    setMonth(new Date(start.getFullYear(), start.getMonth(), 1));
  }
  const [choosingEnd, setChoosingEnd] = useState(false);
  const cells = useMemo(() => {
    const lead = (month.getDay() + 6) % 7;
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, index) =>
      index >= lead && index < lead + count ? new Date(month.getFullYear(), month.getMonth(), index - lead + 1) : undefined);
  }, [month]);
  const title = new Intl.DateTimeFormat(currentLocale(), { month: 'long', year: 'numeric' }).format(month);
  const first = minimum ? midnight(minimum) : undefined;
  const canGoBack = !first || month > new Date(first.getFullYear(), first.getMonth(), 1);

  function press(date: Date) {
    haptics.selection();
    const offset = between(start, date);
    if (choosingEnd && offset >= 0 && offset < maxDays) {
      setChoosingEnd(false);
      onChange(start, offset + 1);
    } else {
      setSeen(date.getTime());
      setChoosingEnd(true);
      onChange(date, 1);
    }
  }
  const step = (by: number) => { haptics.selection(); setMonth((value) => new Date(value.getFullYear(), value.getMonth() + by, 1)); };

  return <View style={styles.calendar}>
    <View style={styles.head}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Önceki ay')} accessibilityState={{ disabled: !canGoBack }} disabled={!canGoBack}
        onPress={() => step(-1)} style={({ pressed }) => [styles.arrow, (!canGoBack || pressed) && styles.dim]}>
        <Ionicons name={I18nManager.isRTL ? 'chevron-forward' : 'chevron-back'} size={19} color={travel.ink} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={styles.month}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Sonraki ay')} onPress={() => step(1)} style={({ pressed }) => [styles.arrow, pressed && styles.dim]}>
        <Ionicons name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'} size={19} color={travel.ink} />
      </Pressable>
    </View>
    <View style={styles.week}>
      {[1, 2, 3, 4, 5, 6, 0].map((day) => <Text key={day} numberOfLines={1} style={styles.weekday}>{weekdayName(day)}</Text>)}
    </View>
    {Array.from({ length: cells.length / 7 }, (_, row) => <View key={row} style={styles.week}>
      {cells.slice(row * 7, row * 7 + 7).map((date, column) => {
        if (!date) return <View key={column} style={styles.cell} />;
        const at = between(start, date);
        const inside = at >= 0 && at < dayCount;
        const edge = at === 0 || at === dayCount - 1;
        const disabled = Boolean(first && date < first);
        return <Pressable key={toISODate(date)} accessibilityRole="button" disabled={disabled}
          accessibilityState={{ selected: inside, disabled }} accessibilityLabel={longDate(date)} onPress={() => press(date)} style={styles.cell}>
          {inside && dayCount > 1 ? <View pointerEvents="none" style={[styles.band, at === 0 && styles.bandStart, at === dayCount - 1 && styles.bandEnd]} /> : null}
          <View style={[styles.day, inside && edge && styles.dayOn]}>
            <Text style={[styles.dayText, disabled && styles.dayOff, inside && edge && styles.dayTextOn]}>{date.getDate()}</Text>
          </View>
        </Pressable>;
      })}
    </View>)}
    <Text style={styles.hint}>{t(choosingEnd ? 'Şimdi dönüş gününe dokun' : 'Gidiş gününe, sonra dönüş gününe dokun')}</Text>
  </View>;
}

/** Gelecek hafta sonu (cumartesi); `weeks`: kaç hafta sonrası. */
export function weekend(from: Date, weeks = 0) {
  const day = midnight(from);
  return addDays(day, (6 - day.getDay() + 7) % 7 + weeks * 7);
}

const styles = StyleSheet.create({
  calendar: { gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 4 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.35 },
  month: { color: travel.ink, fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: travel.faint, fontSize: 12, fontWeight: '600', paddingBottom: 4 },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', top: 4, bottom: 4, start: 0, end: 0, backgroundColor: travel.mint },
  bandStart: { start: '50%' },
  bandEnd: { end: '50%' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: travel.accent },
  dayText: { color: travel.ink, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dayTextOn: { color: '#FFFFFF', fontWeight: '800' },
  dayOff: { color: travel.faint, opacity: 0.45 },
  hint: { color: travel.muted, fontSize: 12, lineHeight: 17, textAlign: 'center', paddingTop: 6 },
});
