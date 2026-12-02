import { Ionicons } from '@react-native-vector-icons/ionicons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { Trip } from '../../context/DiscoveryContext';
import { useUndo } from '../../context/UndoContext';
import type { Place } from '../../data/places';
import { getPlaceCoordinates } from '../../data/places';
import { offlinePlacesIn } from '../../data/turkeyPlaces';
import { provincePlateAt } from '../../data/provinceLocation';
import { findProvince, provinces } from '../../data/provinces';
import { locationStatus } from '../../services/coordinateRefine';
import { planDay } from '../../services/dayPlanner';
import { addDays, countdownLabel, parseISODate, shortDate, weekday } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { tripPlanText, tripWaypointsGpx } from '../../services/tripExport';
import { TravelButton, TravelIconButton, TravelMaterial, TravelPanel, travel } from '../TravelUI';
import { TripActionRow, TripTabs } from './TripControls';
import { formatTripDates, tripStopCount } from './TripCover';

const packingSuggestions = ['Kimlik / pasaport', 'Şarj aleti', 'Powerbank', 'Güneş kremi', 'Yürüyüş ayakkabısı', 'Yağmurluk', 'İlaçlar', 'Matara', 'Şapka', 'Kulaklık', 'Adaptör', 'Nakit'];
const tabs = ['Plan', 'Bavul', 'Notlar'] as const;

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
  /** Gezinin ili haritada (dışı gri); `stays`: otel listesi ve karşılaştırmayla aç. */
  onExploreCity: (plate: number, stays: boolean) => void;
};

/** Gezinin ili: seçilen yerin konumundan, yoksa adından ("İzmir", "İzmir, Türkiye"). */
function tripProvince(trip: Trip) {
  const plate = trip.destinationPoint ? provincePlateAt(trip.destinationPoint) : undefined;
  if (plate) return provinces.find((item) => item.plate === plate);
  return findProvince(trip.destination.split(',')[0] ?? '');
}

export function TripWorkspace({ trip, all, dayIndex, onDay, onEdit, onAddPlace, onDelete, onPremium, onRoute, onPlace, onExploreCity }: Props) {
  const { updateTrip, setPlannedPlaceIds, requestRoutePlan, visitedPlaceIds, registerPlaces } = useDiscovery();
  const { showUndo } = useUndo();
  const { active: premium } = usePremium();
  const exporting = useRef(false);
  const [tab, setTab] = useState<typeof tabs[number]>('Plan');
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
      const file = new File(Paths.cache, 'Veroya-gezi-' + id + '.' + format);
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

  const emptyDays = trip.days.filter((value) => !value.placeIds.length).length;
  const city = tripProvince(trip);
  const destination = trip.title !== trip.destination ? trip.destination : undefined;
  const tripStatus = start ? countdownLabel(start, Math.max(1, trip.days.length)) : undefined;
  const availableSuggestions = packingSuggestions.filter((text) => !trip.packing.some((item) => item.text === text));

  return (
    <View style={styles.workspace}>
      <TravelPanel style={styles.summary}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.title}>{trip.title}</Text>
          <Text style={styles.meta}>{[destination, formatTripDates(trip)].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.status}>{[tripStatus, trip.days.length + ' gün', tripStopCount(trip) + ' durak'].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={styles.toolbar}>
          <TravelMaterial />
          <Pressable accessibilityRole="button" accessibilityLabel="Geziyi düzenle" onPress={onEdit}
            style={({ pressed }) => [styles.toolbarButton, pressed && styles.pressed]}>
            <Ionicons name="create-outline" size={20} color={travel.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Gezi planını paylaş" onPress={() => { void sharePlan(); }}
            style={({ pressed }) => [styles.toolbarButton, pressed && styles.pressed]}>
            <Ionicons name="share-outline" size={20} color={travel.ink} />
          </Pressable>
        </View>
      </TravelPanel>
      {city ? <View style={styles.cityActions}>
        <TravelButton icon="map" title={city.name + ' haritası'} style={styles.cityButton}
          onPress={() => { haptics.light(); onExploreCity(city.plate, false); }} />
        <TravelButton icon="bed-outline" title="Konaklama" secondary style={styles.cityButton}
          onPress={() => { haptics.light(); onExploreCity(city.plate, true); }} />
      </View> : null}
      <TripTabs values={tabs} value={tab} onChange={setTab} />

      {tab === 'Plan' ? <View style={styles.section}>
        {trip.days.length ? <>
          <View style={styles.daySelector}>
            <TravelMaterial />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.days}>
              {trip.days.map((value, index) => {
                const date = start ? addDays(start, index) : undefined;
                const selected = index === dayIndex;
                return <Pressable key={index} accessibilityRole="tab" accessibilityState={{ selected }}
                  accessibilityLabel={(index + 1) + '. gün' + (date ? ', ' + shortDate(date) : '') + ', ' + value.placeIds.length + ' durak'}
                  onPress={() => { haptics.selection(); onDay(index); }}
                  style={({ pressed }) => [styles.day, selected && styles.selectedDay, pressed && styles.pressed]}>
                  <Text style={[styles.dayLabel, selected && styles.daySelectedText]}>{index + 1}. gün</Text>
                  <Text style={[styles.dayDate, selected && styles.daySelectedText]}>{date ? shortDate(date) : value.placeIds.length + ' durak'}</Text>
                </Pressable>;
              })}
            </ScrollView>
          </View>

          <TravelPanel style={styles.dayPlan}>
            <View style={styles.dayHead}>
              <View style={styles.flex}>
                <Text accessibilityRole="header" style={styles.heading}>{dayIndex + 1}. gün</Text>
                <Text style={styles.meta}>{selectedDate ? weekday(selectedDate) + ' · ' : ''}{dayPlaces.length} durak</Text>
              </View>
              {dayPlaces.length ? <TravelButton icon="navigate-outline" title="Rotayı aç" onPress={openRoute} /> : null}
            </View>

            {dayPlaces.length ? <View style={styles.list}>{dayPlaces.map((place, index) => {
              const point = getPlaceCoordinates(place);
              const visited = visitedPlaceIds.includes(place.id);
              return <View key={place.id} style={[styles.stop, index < dayPlaces.length - 1 && styles.divided]}>
                <Text accessible={false} style={styles.stopIndex}>{index + 1}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={place.name + (visited ? ', ziyaret edildi' : '') + (point ? ', haritada aç' : '')}
                  accessibilityState={{ disabled: !point }} disabled={!point} onPress={() => onPlace(place)}
                  style={({ pressed }) => [styles.stopBody, pressed && styles.pressed]}>
                  <View style={styles.flex}>
                    <Text style={styles.stopTitle}>{place.name}</Text>
                    <Text style={styles.meta}>{[place.typeLabel ?? place.category, place.district].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {visited ? <Ionicons name="checkmark-circle-outline" size={17} color={travel.ink} /> : null}
                </Pressable>
                {index > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını yukarı taşı'}
                  onPress={() => moveUp(place.id)} style={({ pressed }) => [styles.smallAction, pressed && styles.pressed]}>
                  <Ionicons name="chevron-up" size={18} color={travel.ink} />
                </Pressable> : null}
                <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını çıkar'}
                  onPress={() => editDay((current) => ({ ...current, placeIds: current.placeIds.filter((id) => id !== place.id) }))}
                  style={({ pressed }) => [styles.smallAction, pressed && styles.pressed]}>
                  <Ionicons name="close" size={19} color={travel.ink} />
                </Pressable>
              </View>;
            })}</View> : <View style={styles.emptyDay}>
              <Text style={styles.meta}>Bu güne henüz durak eklenmedi.</Text>
              <TravelButton secondary title="Bu günü otomatik planla" onPress={() => autoPlan(true)} />
            </View>}

            <View style={styles.planActions}>
              <TravelButton secondary icon="add" title="Durak ekle" onPress={onAddPlace} style={styles.planAction} />
              {emptyDays > 1 ? <TravelButton secondary title={emptyDays + ' boş günü doldur'} onPress={() => autoPlan(false)} style={styles.planAction} /> : null}
            </View>
          </TravelPanel>

          <TravelPanel style={styles.noteGroup}>
            <Text style={styles.label}>Gün notu</Text>
            <TextInput accessibilityLabel={(dayIndex + 1) + '. gün notu'} value={day?.note ?? ''} maxLength={240} multiline
              placeholder="Bilet saati, mola veya hatırlatma" placeholderTextColor={travel.muted}
              onChangeText={(note) => editDay((value) => ({ ...value, note }))} style={styles.note} />
          </TravelPanel>
        </> : <TravelButton secondary title="Geziyi düzenle" onPress={onEdit} />}

        <TravelPanel style={styles.actionGroup}>
          {premium ? <>
            <TripActionRow icon="document-text-outline" title="Planı dosya olarak paylaş" divided onPress={() => { void shareFile('txt'); }} />
            <TripActionRow icon="location-outline" title="GPX duraklarını paylaş" onPress={() => { void shareFile('gpx'); }} />
          </> : <TripActionRow icon="download-outline" title="Veroya Plus ile dosyaya aktar" onPress={onPremium} />}
        </TravelPanel>
      </View> : null}

      {tab === 'Bavul' ? <View style={styles.section}>
        <TravelPanel style={styles.noteGroup}>
          <Text accessibilityRole="header" style={styles.heading}>Bavul listesi</Text>
          <Text style={styles.meta}>{packed} / {trip.packing.length} eşya hazır</Text>
          {trip.packing.length ? <View accessible accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: trip.packing.length, now: packed }} style={styles.track}>
            <View style={[styles.fill, { width: Math.round(progress * 100) + '%' }]} />
          </View> : null}
        </TravelPanel>
        <View style={styles.inputRow}>
          <TextInput accessibilityLabel="Eşya adı" value={packingText} onChangeText={setPackingText} placeholder="Eşya ekle"
            placeholderTextColor={travel.muted} maxLength={60} returnKeyType="done" onSubmitEditing={() => addPacking(packingText)}
            style={styles.input} />
          <TravelIconButton icon="add" label="Eşyayı bavula ekle" onPress={() => addPacking(packingText)} />
        </View>
        {trip.packing.length ? <TravelPanel style={styles.actionGroup}>{trip.packing.map((item, index) =>
          <View key={item.id} style={[styles.packingRow, index < trip.packing.length - 1 && styles.divided]}>
            <Pressable accessibilityRole="checkbox" accessibilityLabel={item.text} accessibilityState={{ checked: item.done }}
              onPress={() => { haptics.selection(); patch((current) => ({ ...current, packing: current.packing.map((entry) => entry.id === item.id ? { ...entry, done: !entry.done } : entry) })); }}
              style={({ pressed }) => [styles.check, pressed && styles.pressed]}>
              <Ionicons name={item.done ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={item.done ? travel.ink : travel.faint} />
              <Text style={[styles.packingText, item.done && styles.checked]}>{item.text}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={item.text + ' eşyasını çıkar'} onPress={() => removePacking(item.id)}
              style={({ pressed }) => [styles.smallAction, pressed && styles.pressed]}>
              <Ionicons name="close" size={18} color={travel.ink} />
            </Pressable>
          </View>)}</TravelPanel> : null}
        {availableSuggestions.length ? <View style={styles.section}>
          <Text style={styles.label}>Öneriler</Text>
          <View style={styles.suggestions}>{availableSuggestions.map((text) => (
            <TravelButton key={text} secondary icon="add" title={text} onPress={() => addPacking(text)} />
          ))}</View>
        </View> : null}
      </View> : null}

      {tab === 'Notlar' ? <TravelPanel style={styles.noteGroup}>
        <Text style={styles.label}>Gezi notları</Text>
        <TextInput accessibilityLabel="Gezi notları" value={trip.notes} onChangeText={(notes) => patch((current) => ({ ...current, notes }))}
          multiline maxLength={4000} placeholder="Konaklama, rezervasyon veya hatırlatmalar"
          placeholderTextColor={travel.muted} style={[styles.note, styles.tripNote]} />
        <Text style={styles.meta}>Notların bu cihazda otomatik kaydedilir.</Text>
      </TravelPanel> : null}

      <TravelPanel style={styles.actionGroup}>
        <TripActionRow icon="trash-outline" title="Geziyi sil" onPress={() => Alert.alert('Gezi silinsin mi?', trip.title, [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Sil', style: 'destructive', onPress: onDelete },
        ])} />
      </TravelPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  workspace: { gap: 15 },
  section: { gap: 10 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 27, padding: 14 },
  cityActions: { flexDirection: 'row', gap: 8 },
  cityButton: { flex: 1 },
  status: { marginTop: 3, color: travel.ink, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  toolbar: { flexDirection: 'row', borderRadius: 24, padding: 1 },
  toolbarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: travel.ink, fontSize: 26, lineHeight: 30, fontWeight: '800', letterSpacing: -0.6 },
  heading: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '800' },
  label: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  meta: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.6 },
  daySelector: { borderRadius: 24, overflow: 'hidden' },
  days: { gap: 5, padding: 4 },
  day: { minWidth: 68, minHeight: 53, paddingHorizontal: 10, paddingVertical: 6, justifyContent: 'center', alignItems: 'center',
    gap: 2, borderWidth: 1, borderColor: 'transparent', borderRadius: 20 },
  selectedDay: { backgroundColor: travel.mint, borderColor: '#FFFFFFD9' },
  daySelectedText: { color: travel.ink },
  dayLabel: { color: travel.ink, fontWeight: '700', fontSize: 14 },
  dayDate: { color: travel.muted, fontSize: 12 },
  dayPlan: { borderRadius: 25, padding: 12, gap: 11 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionGroup: { borderRadius: 23, paddingHorizontal: 12, paddingVertical: 2 },
  noteGroup: { borderRadius: 23, padding: 12, gap: 8 },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  stop: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 61, paddingVertical: 6 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  stopIndex: { width: 22, color: travel.muted, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center' },
  stopBody: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center' },
  stopTitle: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  smallAction: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  emptyDay: { gap: 8, backgroundColor: travel.subtle, borderRadius: 17, padding: 10 },
  planActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  planAction: { flexGrow: 1 },
  note: { minHeight: 84, padding: 11, color: travel.ink, fontSize: 16, lineHeight: 22, textAlignVertical: 'top',
    borderWidth: 1, borderColor: travel.line, borderRadius: 14, backgroundColor: '#FFFFFFB3' },
  tripNote: { minHeight: 176 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: travel.line },
  fill: { height: 4, borderRadius: 2, backgroundColor: travel.ink },
  inputRow: { flexDirection: 'row', gap: 7, alignItems: 'center' },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 10, color: travel.ink, fontSize: 16,
    backgroundColor: '#FFFFFFB3', borderWidth: 1, borderColor: travel.line, borderRadius: 16 },
  packingRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 52 },
  check: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8 },
  packingText: { flex: 1, color: travel.ink, fontSize: 15 },
  checked: { color: travel.muted, textDecorationLine: 'line-through' },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
