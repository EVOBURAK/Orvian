import { Ionicons } from '@react-native-vector-icons/ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NewTrip, Trip } from '../../context/DiscoveryContext';
import { normalizeSearch } from '../../data/searchCatalog';
import { addDays, dateRange, parseISODate, shortDate, toISODate } from '../../services/dates';
import type { GeoPoint } from '../../services/geocoding';
import { searchLocations } from '../../services/searchIndex';
import { colors, radius, spacing, type } from '../../theme';
import { ActionButton, Choice, IconButton, ui } from '../ScreenKit';
import { SearchResultRow } from '../SearchSheet';

const colorsForTrip = [
  { value: '#2C5047', title: 'Çam yeşili' },
  { value: '#365C8A', title: 'Deniz mavisi' },
  { value: '#A45A41', title: 'Kiremit' },
  { value: '#705683', title: 'Lavanta' },
  { value: '#87672E', title: 'Kumtaşı' },
];

const quickDestinations = [
  { name: 'Kapadokya', point: { latitude: 38.64, longitude: 34.84 } },
  { name: 'İzmir', point: { latitude: 38.42, longitude: 27.14 } },
  { name: 'Roma', point: { latitude: 41.90, longitude: 12.50 } },
];

export function TripEditor({ initial, region, regionPoint, onSave }: {
  initial?: Trip;
  region?: string;
  regionPoint?: GeoPoint;
  onSave: (input: NewTrip) => string | void;
}) {
  const [destination, setDestination] = useState(initial?.destination ?? region ?? '');
  const [point, setPoint] = useState(initial?.destinationPoint ?? (initial ? undefined : regionPoint));
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(() => parseISODate(initial?.startDate ?? '') ?? addDays(new Date(), 1));
  const [calendar, setCalendar] = useState(false);
  const [dayCount, setDayCount] = useState(initial?.days.length || 3);
  const [color, setColor] = useState(initial?.color ?? colorsForTrip[0].value);
  const [error, setError] = useState('');
  const matches = useMemo(() => {
    if (point) return [];
    return searchLocations(destination, 10).filter((item) => item.kind === 'city' || item.kind === 'region').slice(0, 5);
  }, [destination, point]);
  const today = parseISODate(toISODate(new Date()));

  function select(name: string, nextPoint: GeoPoint) {
    setDestination(name);
    setPoint(nextPoint);
    setError('');
    Keyboard.dismiss();
  }

  function save() {
    const clean = destination.trim();
    if (!clean) {
      setError('Bir şehir veya bölge yaz.');
      return;
    }
    const exact = matches.filter((result) => normalizeSearch(result.name) === normalizeSearch(clean));
    const failure = onSave({
      title: title.trim(),
      destination: clean,
      destinationPoint: point ?? (exact.length === 1 ? exact[0].point : undefined),
      startDate: toISODate(date),
      dayCount,
      color,
    });
    if (failure) setError(failure);
  }

  return (
    <View style={styles.form}>
      <View style={styles.group}>
        <Text style={ui.itemTitle}>Varış yeri</Text>
        <TextInput accessibilityLabel="Şehir veya bölge" placeholder="Şehir veya bölge" placeholderTextColor={colors.muted}
          value={destination} style={styles.input} maxLength={60} onChangeText={(value) => {
            setDestination(value);
            setPoint(undefined);
            setError('');
          }} />
        {matches.length ? <View style={styles.options}>
          {matches.map((location, index) => <SearchResultRow key={location.id} title={location.name} detail={location.subtitle}
            icon="location-outline" divided={index < matches.length - 1} onPress={() => select(location.name, location.point)} />)}
        </View> : null}
        {!initial && !destination ? <View style={styles.choices}>
          {quickDestinations.map((item) => <Choice key={item.name} label={item.name} selected={false} onPress={() => select(item.name, item.point)} />)}
        </View> : null}
        <Text style={ui.itemTitle}>Gezi adı</Text>
        <TextInput accessibilityLabel="Gezi adı" placeholder={destination ? destination + ' gezisi' : 'Örneğin bahar gezisi'}
          placeholderTextColor={colors.muted} value={title} style={styles.input} maxLength={60} onChangeText={setTitle} />
      </View>

      <View style={styles.group}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: calendar }} accessibilityLabel={'Başlangıç tarihi, ' + shortDate(date)}
          onPress={() => { Keyboard.dismiss(); setCalendar((open) => !open); }}
          style={({ pressed }) => [styles.calendarRow, pressed && ui.pressed]}>
          <View style={styles.icon}><Ionicons name="calendar-outline" size={19} color={colors.greenDark} /></View>
          <View style={ui.flex}>
            <Text style={ui.itemTitle}>Başlangıç</Text>
            <Text style={ui.muted}>{shortDate(date)} {date.getFullYear()}</Text>
          </View>
          <Ionicons name={calendar ? 'chevron-up' : 'chevron-down'} size={17} color={colors.muted} />
        </Pressable>
        {calendar ? <DateTimePicker value={date} mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'}
          minimumDate={initial ? undefined : today} onDismiss={() => setCalendar(false)}
          onValueChange={(_, value) => { setDate(value); setCalendar(false); }} /> : null}
        <View style={styles.stepper}>
          <View style={ui.flex}><Text style={ui.itemTitle}>{dayCount} gün</Text><Text style={ui.muted}>{dateRange(date, dayCount)}</Text></View>
          <IconButton icon="remove" label="Süreyi bir gün azalt" onPress={() => { setDayCount((count) => Math.max(1, count - 1)); setError(''); }} />
          <IconButton icon="add" label="Süreyi bir gün artır" onPress={() => { setDayCount((count) => Math.min(30, count + 1)); setError(''); }} />
        </View>
      </View>

      <View style={styles.group}>
        <Text style={ui.itemTitle}>Kart rengi</Text>
        <View style={styles.choices}>{colorsForTrip.map((item) => (
          <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={item.title}
            accessibilityState={{ selected: color === item.value }} onPress={() => setColor(item.value)}
            style={[styles.swatch, { backgroundColor: item.value }]}>
            {color === item.value ? <Ionicons name="checkmark" size={20} color={colors.onDark} /> : null}
          </Pressable>
        ))}</View>
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <ActionButton icon="checkmark" title={initial ? 'Değişiklikleri kaydet' : 'Gezi oluştur'} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line, padding: spacing.md, gap: spacing.sm },
  input: { minHeight: 48, paddingHorizontal: spacing.sm, borderRadius: radius.md, backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, color: colors.ink, fontSize: 16 },
  options: { backgroundColor: colors.background, borderRadius: radius.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  calendarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  icon: { width: 37, height: 37, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleMint },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.sm },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  error: { ...type.body, color: '#9F3F30' },
});
