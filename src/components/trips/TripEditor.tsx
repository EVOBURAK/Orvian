import { Ionicons } from '@react-native-vector-icons/ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { NewTrip, Trip } from '../../context/DiscoveryContext';
import { normalizeSearch } from '../../data/searchCatalog';
import { isInTurkey } from '../../data/turkeyBorder';
import { dateRange, shortDate } from '../../i18n/dates';
import { addDays, parseISODate, todayISO, toISODate } from '../../services/dates';
import type { GeoPoint } from '../../services/geocoding';
import { searchLocations } from '../../services/searchIndex';
import { TravelButton, TravelIconButton, TravelPanel, travel } from '../TravelUI';

import { t, tx, tn, tParts, tType } from '../../i18n';
const quickDestinations = [
  { name: 'Kapadokya', point: { latitude: 38.64, longitude: 34.84 } },
  { name: 'İzmir', point: { latitude: 38.42, longitude: 27.14 } },
  { name: 'Roma', point: { latitude: 41.90, longitude: 12.50 } },
];

export function TripEditor({ initial, region, regionPoint, firstStopName, onSave }: {
  initial?: Trip;
  region?: string;
  regionPoint?: GeoPoint;
  firstStopName?: string;
  onSave: (input: NewTrip) => string | void;
}) {
  const [destination, setDestination] = useState(initial?.destination ?? region ?? '');
  const [point, setPoint] = useState(initial?.destinationPoint ?? (initial ? undefined : regionPoint));
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(() => parseISODate(initial?.startDate ?? '') ?? addDays(new Date(), 1));
  const [calendar, setCalendar] = useState(false);
  const [dayCount, setDayCount] = useState(initial?.days.length || 3);
  const [error, setError] = useState('');
  const matches = useMemo(() => {
    if (point) return [];
    return searchLocations(destination, 10).filter((item) => item.kind === 'city' || item.kind === 'region').slice(0, 5);
  }, [destination, point]);
  const today = parseISODate(todayISO());

  function select(name: string, nextPoint: GeoPoint) {
    setDestination(name);
    setPoint(nextPoint);
    setError('');
    Keyboard.dismiss();
  }

  function save() {
    const clean = destination.trim();
    if (!clean) {
      setError(t('Bir şehir veya bölge yaz.'));
      return;
    }
    const startDate = toISODate(date);
    if (!initial && startDate < todayISO()) {
      setError(t('Başlangıç tarihi bugün veya daha sonra olmalı.'));
      return;
    }
    const exact = matches.filter((result) => normalizeSearch(result.name) === normalizeSearch(clean));
    Keyboard.dismiss();
    const failure = onSave({
      title: title.trim(),
      destination: clean,
      destinationPoint: point ?? (exact.length === 1 ? exact[0].point : undefined),
      startDate,
      dayCount,
      color: initial?.color ?? travel.ink,
    });
    if (failure) setError(failure);
  }

  return (
    <View style={styles.form}>
      {firstStopName ? <View style={styles.firstStop}>
        <Ionicons name="location-outline" size={20} color={travel.pine} />
        <View style={styles.flex}>
          <Text style={styles.meta}>{t('İlk durak')}</Text>
          <Text style={styles.label}>{tx(firstStopName)}</Text>
        </View>
      </View> : null}
      <TravelPanel style={styles.fields}>
        <View style={styles.field}>
          <Text style={styles.label}>{t('Varış yeri')}</Text>
          <TextInput accessibilityLabel={t('Şehir veya bölge')} placeholder={t('Şehir veya bölge')} placeholderTextColor={travel.muted}
            value={destination} style={styles.input} maxLength={60} onChangeText={(value) => {
              setDestination(value);
              setPoint(undefined);
              setError('');
            }} />
          {matches.length ? <View style={styles.results}>
            {matches.map((location) => <Pressable key={location.id} accessibilityRole="button"
              accessibilityLabel={[tx(location.name), tParts(location.subtitle)].filter(Boolean).join(', ')}
              onPress={() => select(location.name, location.point)}
              style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
              <Ionicons name="location-outline" size={17} color={travel.ink} />
              <View style={styles.flex}>
                <Text style={styles.label}>{location.kind === 'region' ? tType(location.name) : tx(location.name)}</Text>
                {location.subtitle ? <Text style={styles.meta}>{tParts(location.subtitle)}</Text> : null}
              </View>
            </Pressable>)}
          </View> : null}
          {point && !isInTurkey(point) ? <Text style={styles.meta}>
            {t('Orvian haritası şimdilik Türkiye’yi kapsıyor. Planın burada durur, duraklar telefonunun harita uygulamasında açılır.')}</Text> : null}
          {!initial && !destination ? <View style={styles.suggestions}>
            {quickDestinations.map((item) => <Pressable key={item.name} accessibilityRole="button"
              onPress={() => select(item.name, item.point)} style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}>
              <Text style={styles.label}>{tx(item.name)}</Text>
            </Pressable>)}
          </View> : null}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t('Gezi adı')} <Text style={styles.meta}>{t('· İsteğe bağlı')}</Text></Text>
          <TextInput accessibilityLabel={t('Gezi adı')} placeholder={destination ? t('{city} gezisi', { city: destination }) : t('Örneğin bahar gezisi')}
            placeholderTextColor={travel.muted} value={title} style={styles.input} maxLength={60} onChangeText={setTitle} />
        </View>
      </TravelPanel>

      <TravelPanel style={styles.schedule}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: calendar }} accessibilityLabel={t('Başlangıç tarihi') + ', ' + shortDate(date)}
          onPress={() => { Keyboard.dismiss(); setCalendar((open) => !open); }}
          style={({ pressed }) => [styles.scheduleRow, pressed && styles.pressed]}>
          <View style={styles.dateIcon}><Ionicons name="calendar-outline" size={20} color={travel.ink} /></View>
          <View style={styles.flex}>
            <Text style={styles.label}>{t('Başlangıç tarihi')}</Text>
            <Text style={styles.meta}>{dateRange(date, 1, true)}</Text>
          </View>
          <Ionicons name={calendar ? 'chevron-up' : 'chevron-down'} size={17} color={travel.muted} />
        </Pressable>
        {calendar ? <DateTimePicker value={date} mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'}
          minimumDate={initial ? undefined : today} onDismiss={() => setCalendar(false)} accentColor={travel.ink}
          onValueChange={(_, value) => { setDate(value); setCalendar(false); setError(''); }} /> : null}
        <View style={[styles.scheduleRow, styles.stepper]}>
          <View style={styles.flex}><Text style={styles.label}>{tn('{n} gün', dayCount)}</Text><Text style={styles.meta}>{dateRange(date, dayCount)}</Text></View>
          <TravelIconButton icon="remove" label={t('Süreyi bir gün azalt')}
            onPress={() => { setDayCount((count) => Math.max(1, count - 1)); setError(''); }} />
          <TravelIconButton icon="add" label={t('Süreyi bir gün artır')}
            onPress={() => { setDayCount((count) => Math.min(30, count + 1)); setError(''); }} />
        </View>
      </TravelPanel>

      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{tx(error)}</Text> : null}
      <TravelButton title={initial ? t('Değişiklikleri kaydet') : t('Gezi oluştur')} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 15 },
  firstStop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 13,
    borderRadius: 16, borderCurve: 'continuous', backgroundColor: travel.mint },
  fields: { padding: 13, gap: 13, borderRadius: 24 },
  field: { gap: 7 },
  label: { fontSize: 15, fontWeight: '700', color: travel.ink },
  meta: { fontSize: 13, lineHeight: 18, fontWeight: '400', color: travel.muted },
  input: { minHeight: 50, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFFFFFBB',
    borderWidth: 1, borderColor: travel.line, color: travel.ink, fontSize: 16 },
  results: { paddingHorizontal: 10, borderWidth: 1, borderColor: travel.line, borderRadius: 14, backgroundColor: '#FFFFFFBB' },
  result: { minHeight: 49, paddingVertical: 7, gap: 8, flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  suggestion: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 15, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.ice },
  schedule: { borderRadius: 24, paddingHorizontal: 13, paddingVertical: 3 },
  dateIcon: { width: 39, height: 39, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  scheduleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 61, paddingVertical: 7 },
  flex: { flex: 1, minWidth: 0, gap: 3 },
  stepper: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  error: { color: travel.ink, fontSize: 14, fontWeight: '700', padding: 12, borderRadius: 14, backgroundColor: travel.subtle },
  pressed: { opacity: 0.6 },
});
