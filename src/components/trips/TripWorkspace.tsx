import { Ionicons } from '@react-native-vector-icons/ionicons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { usePremium } from '../../context/PremiumContext';
import { tripPlanText, tripWaypointsGpx } from '../../services/tripExport';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { Trip } from '../../context/DiscoveryContext';
import { useUndo } from '../../context/UndoContext';
import type { Place } from '../../data/places';
import { getPlaceCoordinates } from '../../data/places';
import { offlinePlacesIn } from '../../data/turkeyPlaces';
import { locationStatus } from '../../services/coordinateRefine';
import { planDay } from '../../services/dayPlanner';
import { addDays, parseISODate, shortDate, weekday } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { colors, radius, spacing, type } from '../../theme';
import { DiscoveryRow } from '../DiscoveryRow';
import { ActionButton, Choice, IconButton, Segmented, StatusCard, ui } from '../ScreenKit';
import { formatTripDates, photoForTrip } from './TripCover';
import { TripTicket } from './TripTicket';

const packingSuggestions = ['Kimlik / pasaport', 'Şarj aleti', 'Powerbank', 'Güneş kremi', 'Yürüyüş ayakkabısı', 'Yağmurluk', 'İlaçlar', 'Matara', 'Şapka', 'Kulaklık', 'Adaptör', 'Nakit'];
const tabs = [
  { value: 'Plan', label: 'Plan' },
  { value: 'Bavul', label: 'Bavul' },
  { value: 'Notlar', label: 'Notlar' },
] as const;

type Props = {
  trip: Trip;
  all: Map<string, Place>;
  dayIndex: number;
  onDay: (index: number) => void;
  onEdit: () => void;
  onAddPlace: () => void;
  onDelete: () => void;
  onPremium: () => void;
  onRoute: () => void;
  onPlace: (place: Place) => void;
};

export function TripWorkspace({ trip, all, dayIndex, onDay, onEdit, onAddPlace, onDelete, onPremium, onRoute, onPlace }: Props) {
  const { savedPlaceIds, toggleSaved, updateTrip, setPlannedPlaceIds, requestRoutePlan, visitedPlaceIds, registerPlaces } = useDiscovery();
  const { showUndo } = useUndo();
  const { active: premium } = usePremium();
  const exporting = useRef(false);
  const [tab, setTab] = useState<typeof tabs[number]['value']>('Plan');
  const [packingText, setPackingText] = useState('');
  const start = parseISODate(trip.startDate);
  const day = trip.days[dayIndex];
  const selectedDate = start ? addDays(start, dayIndex) : undefined;
  const dayPlaces = (day?.placeIds ?? []).flatMap((id) => { const place = all.get(id); return place ? [place] : []; });
  const packed = trip.packing.filter((item) => item.done).length;
  const progress = trip.packing.length ? packed / trip.packing.length : 0;

  function patch(update: (current: Trip) => Trip) {
    updateTrip(trip.id, update);
  }

  function editDay(update: (value: Trip['days'][number]) => Trip['days'][number]) {
    patch((current) => ({ ...current, days: current.days.map((value, index) => index === dayIndex ? update(value) : value) }));
  }

  function moveUp(placeId: string) {
    editDay((current) => {
      const position = current.placeIds.indexOf(placeId);
      if (position < 1) return current;
      const placeIds = [...current.placeIds];
      [placeIds[position - 1], placeIds[position]] = [placeIds[position], placeIds[position - 1]];
      return { ...current, placeIds };
    });
  }

  function openRoute() {
    const ids = dayPlaces.filter((place) => getPlaceCoordinates(place)).map((place) => place.id);
    if (!ids.length) {
      Alert.alert('Bu gün için durak yok', 'Rotayı planlamak için konumu olan bir yer ekle.');
      return;
    }
    setPlannedPlaceIds(ids);
    requestRoutePlan();
    haptics.success();
    onRoute();
  }

  /**
   * Günleri otomatik planla (services/dayPlanner.ts): gezinin varış noktası çevresinden her güne ~7 saatlik,
   * en kısa sırayla dizilmiş bir program. Önceki günlere giren yer tekrar seçilmez. Geri alınabilir.
   */
  function autoPlan(onlyToday: boolean) {
    const start = trip.destinationPoint
      ?? trip.days.flatMap((value) => value.placeIds).map((id) => all.get(id)).map((place) => place && getPlaceCoordinates(place)).find(Boolean);
    if (!start) {
      Alert.alert('Gezinin yeri belli değil', 'Otomatik plan için geziyi düzenleyip bir varış noktası seç.');
      return;
    }
    const targets = trip.days.flatMap((value, index) => (onlyToday ? index === dayIndex : !value.placeIds.length) ? [index] : []);
    if (!targets.length) return;
    const used = new Set(trip.days.flatMap((value) => value.placeIds));
    const pool = [...all.values(), ...offlinePlacesIn({ ...start, latitudeDelta: 0.9, longitudeDelta: 1.15 }, trip.destination, 3000)];
    const visited = new Set(visitedPlaceIds);
    const plans = new Map<number, string[]>();
    const chosen: Place[] = [];
    for (const index of targets) {
      const plan = planDay(start, pool.filter((place) => !used.has(place.id)), {
        hours: 7, mode: 'Araç', interest: 'Karışık', visited, maxStops: 6,
        approximate: (place) => locationStatus(place) === 'approximate',
      });
      plan.stops.forEach(({ place }) => { used.add(place.id); chosen.push(place); });
      plans.set(index, [...(trip.days[index]?.placeIds ?? []), ...plan.stops.map(({ place }) => place.id)]);
    }
    if (!chosen.length) {
      Alert.alert('Plan çıkmadı', 'Bu bölgede gezilecek yer bulunamadı. Haritada bölgeyi gezip yerleri yükledikten sonra tekrar dene.');
      return;
    }
    const before = trip.days;
    registerPlaces(chosen);
    patch((current) => ({ ...current, days: current.days.map((value, index) => plans.has(index) ? { ...value, placeIds: plans.get(index)! } : value) }));
    haptics.success();
    showUndo(chosen.length + ' durak ' + (targets.length > 1 ? targets.length + ' güne' : 'bu güne') + ' eklendi', () => patch((current) => ({ ...current, days: before })));
  }

  function addPacking(text: string) {
    const clean = text.trim();
    if (!clean) return;
    const id = 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    patch((current) => current.packing.some((item) => item.text.toLocaleLowerCase('tr-TR') === clean.toLocaleLowerCase('tr-TR')) ? current
      : { ...current, packing: [...current.packing, { id, text: clean, done: false }] });
    haptics.light();
    setPackingText('');
  }

  function removePacking(id: string) {
    const index = trip.packing.findIndex((item) => item.id === id);
    const item = trip.packing[index];
    if (!item) return;
    patch((current) => ({ ...current, packing: current.packing.filter((entry) => entry.id !== id) }));
    showUndo('“' + item.text + '” listeden çıkarıldı', () => patch((current) => current.packing.some((entry) => entry.id === id) ? current
      : { ...current, packing: [...current.packing.slice(0, index), item, ...current.packing.slice(index)] }));
  }

  async function shareFile(format: 'txt' | 'gpx') {
    if (!premium) { onPremium(); return; }
    if (exporting.current) return;
    const content = format === 'txt' ? tripPlanText(trip, all) : tripWaypointsGpx(trip, all);
    if (!content) {
      Alert.alert('GPX durakları yok', 'Önce geziye konumu bulunan bir yer ekle.');
      return;
    }
    exporting.current = true;
    try {
      if (!await Sharing.isAvailableAsync()) throw new Error('Bu cihaz dosya paylaşımını desteklemiyor.');
      const id = trip.id.replace(/[^a-zA-Z0-9_-]/g, '-');
      const file = new File(Paths.cache, 'Veyora-gezi-' + id + '.' + format);
      file.create({ overwrite: true });
      file.write(content);
      await Sharing.shareAsync(file.uri, {
        dialogTitle: format === 'txt' ? 'Gezi dosyasını paylaş' : 'GPX duraklarını paylaş',
        mimeType: format === 'txt' ? 'text/plain' : 'application/gpx+xml',
        UTI: format === 'txt' ? 'public.plain-text' : 'com.topografix.gpx',
      });
    } catch (error) {
      Alert.alert('Dosya paylaşılamadı', error instanceof Error ? error.message : 'Tekrar deneyebilirsin.');
    } finally {
      exporting.current = false;
    }
  }

  async function sharePlan() {
    const lines = trip.days.map((value, index) => {
      const names = value.placeIds.flatMap((id) => { const place = all.get(id); return place ? [place.name] : []; });
      return (index + 1) + '. gün · ' + (names.join(' → ') || 'Serbest gün');
    });
    try {
      await Share.share({ message: [trip.title, trip.destination + ' · ' + formatTripDates(trip), ...lines].join('\n') });
    } catch {
      Alert.alert('Plan paylaşılamadı', 'Tekrar deneyebilirsin.');
    }
  }

  return (
    <View style={styles.workspace}>
      <TripTicket trip={trip} photo={photoForTrip(trip)} />
      <View style={styles.toolbar}>
        <View style={ui.flex}>{trip.packing.length ? <Text style={ui.muted}>{packed} / {trip.packing.length} eşya hazır</Text> : null}</View>
        <IconButton icon="create-outline" label="Geziyi düzenle" onPress={onEdit} />
        <IconButton icon="share-outline" label="Gezi planını paylaş" onPress={() => { void sharePlan(); }} />
      </View>
      <Segmented value={tab} onChange={setTab} options={tabs} />
      {tab === 'Plan' && (premium ? <View style={styles.exportActions}>
        <ActionButton secondary icon="document-text-outline" title="Planı dosya olarak paylaş" onPress={() => { void shareFile('txt'); }} />
        <ActionButton secondary icon="location-outline" title="GPX duraklarını paylaş" onPress={() => { void shareFile('gpx'); }} />
      </View> : <ActionButton secondary icon="sparkles-outline" title="Veyora Plus ile dosyaya aktar" onPress={onPremium} />)}

      {tab === 'Plan' ? <View style={styles.section}>
        {trip.days.length ? <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.daySelector}>
            {trip.days.map((_, index) => {
              const date = start ? addDays(start, index) : undefined;
              const selected = index === dayIndex;
              return <Pressable key={index} accessibilityRole="tab" accessibilityState={{ selected }}
                accessibilityLabel={(index + 1) + '. gün' + (date ? ', ' + shortDate(date) : '')}
                onPress={() => { haptics.selection(); onDay(index); }}
                style={[styles.dayChip, selected && styles.selectedDay]}>
                <Text style={[styles.dayChipLabel, selected && styles.onDark]}>{index + 1}. gün</Text>
                {date ? <Text style={[ui.muted, selected && styles.onDark]}>{shortDate(date)}</Text> : null}
              </Pressable>;
            })}
          </ScrollView>
          <View style={styles.dayHead}>
            <View style={ui.flex}>
              <Text accessibilityRole="header" style={styles.heading}>{dayIndex + 1}. gün</Text>
              {selectedDate ? <Text style={ui.muted}>{weekday(selectedDate)} · {shortDate(selectedDate)}</Text> : null}
            </View>
            {dayPlaces.length ? <Pressable accessibilityRole="button" accessibilityLabel="Bu günün rotasını aç" onPress={openRoute}
              style={({ pressed }) => [styles.dayRoute, pressed && ui.pressed]}>
              <Ionicons name="navigate-outline" size={17} color={colors.greenDark} /><Text style={styles.routeText}>Rotayı aç</Text>
            </Pressable> : null}
          </View>
          {dayPlaces.length ? <View style={styles.group}>{dayPlaces.map((place, index) =>
            <View key={place.id} style={[styles.stop, index < dayPlaces.length - 1 && styles.divider]}>
              <View style={ui.flex}>
                <DiscoveryRow place={place} saved={savedPlaceIds.includes(place.id)} visited={visitedPlaceIds.includes(place.id)} last
                  onSave={() => toggleSaved(place.id)} onOpen={() => { if (getPlaceCoordinates(place)) onPlace(place); }} />
              </View>
              {index > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını yukarı taşı'}
                onPress={() => moveUp(place.id)} style={styles.iconHit}>
                <Ionicons name="chevron-up" size={17} color={colors.muted} />
              </Pressable> : null}
              <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını çıkar'}
                onPress={() => editDay((current) => ({ ...current, placeIds: current.placeIds.filter((id) => id !== place.id) }))} style={styles.iconHit}>
                <Ionicons name="close" size={18} color={colors.muted} />
              </Pressable>
            </View>)}</View> : <>
              <Text style={ui.muted}>Bu güne henüz durak eklenmedi.</Text>
              <ActionButton icon="sparkles" title="Bu günü otomatik planla" onPress={() => autoPlan(true)} />
            </>}
          <ActionButton secondary icon="add" title="Durak ekle" onPress={onAddPlace} />
          {trip.days.filter((value) => !value.placeIds.length).length > 1 ? <ActionButton secondary icon="sparkles-outline"
            title={'Boş ' + trip.days.filter((value) => !value.placeIds.length).length + ' günü otomatik doldur'} onPress={() => autoPlan(false)} /> : null}
          <Text style={ui.itemTitle}>Gün notu</Text>
          <TextInput accessibilityLabel={(dayIndex + 1) + '. gün notu'} value={day?.note ?? ''} maxLength={240} multiline
            placeholder="Bilet saati, mola veya hatırlatmak istediğin bir şey" placeholderTextColor={colors.muted}
            onChangeText={(note) => editDay((value) => ({ ...value, note }))} style={styles.dayNote} />
        </> : <StatusCard icon="calendar-outline" title="Geziye gün ekle" action={<ActionButton secondary title="Geziyi düzenle" icon="create-outline" onPress={onEdit} />} />}
      </View> : null}

      {tab === 'Bavul' ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Bavul listesi</Text>
        <Text style={ui.muted}>{packed} / {trip.packing.length} eşya hazır</Text>
        {trip.packing.length ? <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: trip.packing.length, now: packed }}
          style={styles.track}><View style={[styles.progress, { width: Math.round(progress * 100) + '%' }]} /></View> : null}
        <View style={styles.packingInput}>
          <TextInput accessibilityLabel="Eşya adı" value={packingText} onChangeText={setPackingText} placeholder="Eşya ekle"
            placeholderTextColor={colors.muted} maxLength={60} returnKeyType="done" onSubmitEditing={() => addPacking(packingText)}
            style={styles.itemInput} />
          <IconButton icon="add" label="Eşyayı bavula ekle" tone="dark" onPress={() => addPacking(packingText)} />
        </View>
        {trip.packing.length ? <View style={styles.group}>{trip.packing.map((item, index) =>
          <View key={item.id} style={[styles.packingRow, index < trip.packing.length - 1 && styles.divider]}>
            <Pressable accessibilityRole="checkbox" accessibilityLabel={item.text} accessibilityState={{ checked: item.done }}
              onPress={() => {
                haptics.selection();
                patch((current) => ({ ...current, packing: current.packing.map((entry) => entry.id === item.id ? { ...entry, done: !entry.done } : entry) }));
              }} style={styles.check}>
              <Ionicons name={item.done ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={item.done ? colors.green : colors.muted} />
              <Text style={[styles.packText, item.done && styles.checked]}>{item.text}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={item.text + ' eşyasını çıkar'} onPress={() => removePacking(item.id)} style={styles.iconHit}>
              <Ionicons name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>)}</View> : null}
        <View style={styles.suggestions}>
          {packingSuggestions.filter((text) => !trip.packing.some((item) => item.text === text)).map((text) => (
            <Choice key={text} icon="add" label={text} selected={false} onPress={() => addPacking(text)} />
          ))}
        </View>
      </View> : null}

      {tab === 'Notlar' ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Gezi notları</Text>
        <TextInput accessibilityLabel="Gezi notları" value={trip.notes} onChangeText={(notes) => patch((current) => ({ ...current, notes }))}
          multiline maxLength={4000} placeholder="Konaklama, rezervasyon veya hatırlatmalar"
          placeholderTextColor={colors.muted} style={styles.notes} />
        <Text style={ui.muted}>Notların bu cihazda otomatik kaydedilir.</Text>
      </View> : null}

      <Pressable accessibilityRole="button" accessibilityLabel="Geziyi sil" onPress={() => Alert.alert('Gezi silinsin mi?', trip.title, [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Sil', style: 'destructive', onPress: onDelete },
      ])} style={({ pressed }) => [styles.delete, pressed && ui.pressed]}>
        <Ionicons name="trash-outline" size={17} color="#9F3F30" /><Text style={styles.deleteText}>Geziyi sil</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  exportActions: { gap: spacing.xs },
  workspace: { gap: spacing.md },
  toolbar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  section: { gap: spacing.sm },
  heading: { ...type.title, color: colors.ink },
  daySelector: { gap: spacing.xs, paddingBottom: spacing.xxs },
  dayChip: { minWidth: 65, minHeight: 52, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs, alignItems: 'center',
    justifyContent: 'center', borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  selectedDay: { backgroundColor: colors.greenDark, borderColor: colors.greenDark },
  dayChipLabel: { ...type.caption, fontWeight: '700', color: colors.ink },
  onDark: { color: colors.onDark },
  dayHead: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dayRoute: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm,
    borderRadius: radius.pill, backgroundColor: colors.mint },
  routeText: { ...type.caption, color: colors.greenDark, fontWeight: '700' },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  divider: { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
  stop: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.xxs },
  iconHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dayNote: { minHeight: 84, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md,
    backgroundColor: colors.surface, textAlignVertical: 'top', color: colors.ink, ...type.body, padding: spacing.sm },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.paperDeep, overflow: 'hidden' },
  progress: { height: 6, backgroundColor: colors.green },
  packingInput: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  itemInput: { minHeight: 48, flex: 1, paddingHorizontal: spacing.sm, borderRadius: radius.md,
    color: colors.ink, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, fontSize: 16 },
  packingRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: spacing.xs },
  check: { flex: 1, gap: spacing.xs, flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: spacing.xs },
  packText: { ...type.body, flex: 1, color: colors.ink },
  checked: { color: colors.muted, textDecorationLine: 'line-through' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  notes: { ...type.body, minHeight: 210, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, color: colors.ink, textAlignVertical: 'top' },
  delete: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, paddingHorizontal: spacing.xs },
  deleteText: { ...type.caption, color: '#9F3F30', fontWeight: '700' },
});
