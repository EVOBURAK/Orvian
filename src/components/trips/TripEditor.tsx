import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { NewTrip, Trip } from '../../context/DiscoveryContext';
import { normalizeSearch } from '../../data/searchCatalog';
import { isInTurkey } from '../../data/turkeyBorder';
import { dateRange } from '../../i18n/dates';
import { parseISODate, toISODate } from '../../services/dates';
import type { GeoPoint } from '../../services/geocoding';
import { searchLocations } from '../../services/searchIndex';
import { TravelButton, TravelIconButton, TravelPanel, travel } from '../TravelUI';
import { RangeCalendar } from './RangeCalendar';

import { t, tx, tn, tParts, tType } from '../../i18n';

/** Var olan gezinin yeri, adı ve tarihi. Yeni gezi: TripCreator. */
export function TripEditor({ initial, onSave }: {
  initial: Trip;
  onSave: (input: NewTrip) => string | void;
}) {
  const [destination, setDestination] = useState(initial.destination);
  const [point, setPoint] = useState(initial.destinationPoint);
  const [title, setTitle] = useState(initial.title);
  const [date, setDate] = useState(() => parseISODate(initial.startDate) ?? new Date());
  const [calendar, setCalendar] = useState(false);
  const [dayCount, setDayCount] = useState(initial.days.length || 1);
  const [error, setError] = useState('');
  const matches = useMemo(() => {
    if (point) return [];
    return searchLocations(destination, 10).filter((item) => item.kind === 'city' || item.kind === 'region').slice(0, 5);
  }, [destination, point]);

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
    const exact = matches.filter((result) => normalizeSearch(result.name) === normalizeSearch(clean));
    Keyboard.dismiss();
    const failure = onSave({
      title: title.trim(),
      destination: clean,
      destinationPoint: point ?? (exact.length === 1 ? exact[0].point : undefined),
      startDate: toISODate(date),
      dayCount,
      color: initial.color,
    });
    if (failure) setError(failure);
  }

  return (
    <View style={styles.form}>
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
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{t('Gezi adı')} <Text style={styles.meta}>{t('· İsteğe bağlı')}</Text></Text>
          <TextInput accessibilityLabel={t('Gezi adı')} placeholder={destination ? t('{city} gezisi', { city: destination }) : t('Örneğin bahar gezisi')}
            placeholderTextColor={travel.muted} value={title} style={styles.input} maxLength={60} onChangeText={setTitle} />
        </View>
      </TravelPanel>

      <TravelPanel style={styles.schedule}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: calendar }} accessibilityLabel={t('Tarih') + ', ' + dateRange(date, dayCount, true)}
          onPress={() => { Keyboard.dismiss(); setCalendar((open) => !open); }}
          style={({ pressed }) => [styles.scheduleRow, pressed && styles.pressed]}>
          <View style={styles.dateIcon}><Ionicons name="calendar-outline" size={20} color={travel.ink} /></View>
          <View style={styles.flex}>
            <Text style={styles.label}>{dateRange(date, dayCount, true)}</Text>
            <Text style={styles.meta}>{tn('{n} gün', dayCount)}</Text>
          </View>
          <Ionicons name={calendar ? 'chevron-up' : 'chevron-down'} size={17} color={travel.muted} />
        </Pressable>
        {calendar ? <RangeCalendar start={date} dayCount={dayCount} onChange={(value, days) => { setDate(value); setDayCount(days); setError(''); }} /> : null}
        <View style={[styles.scheduleRow, styles.stepper]}>
          <View style={styles.flex}><Text style={styles.label}>{t('Süre')}</Text><Text style={styles.meta}>{tn('{n} gün', dayCount)}</Text></View>
          <TravelIconButton icon="remove" label={t('Süreyi bir gün azalt')}
            onPress={() => { setDayCount((count) => Math.max(1, count - 1)); setError(''); }} />
          <TravelIconButton icon="add" label={t('Süreyi bir gün artır')}
            onPress={() => { setDayCount((count) => Math.min(30, count + 1)); setError(''); }} />
        </View>
      </TravelPanel>

      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{tx(error)}</Text> : null}
      <TravelButton title={t('Değişiklikleri kaydet')} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 15 },
  fields: { padding: 13, gap: 13, borderRadius: 24 },
  field: { gap: 7 },
  label: { fontSize: 15, fontWeight: '700', color: travel.ink },
  meta: { fontSize: 13, lineHeight: 18, fontWeight: '400', color: travel.muted },
  input: { minHeight: 50, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFFFFFBB',
    borderWidth: 1, borderColor: travel.line, color: travel.ink, fontSize: 16 },
  results: { paddingHorizontal: 10, borderWidth: 1, borderColor: travel.line, borderRadius: 14, backgroundColor: '#FFFFFFBB' },
  result: { minHeight: 49, paddingVertical: 7, gap: 8, flexDirection: 'row', alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  schedule: { borderRadius: 24, paddingHorizontal: 13, paddingVertical: 3 },
  dateIcon: { width: 39, height: 39, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  scheduleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 61, paddingVertical: 7 },
  flex: { flex: 1, minWidth: 0, gap: 3 },
  stepper: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  error: { color: travel.ink, fontSize: 14, fontWeight: '700', padding: 12, borderRadius: 14, backgroundColor: travel.subtle },
  pressed: { opacity: 0.6 },
});
