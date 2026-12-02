import { Ionicons } from '@react-native-vector-icons/ionicons';
import { File, Paths } from 'expo-file-system';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePremium } from '../../context/PremiumContext';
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
import { tripPlanText, tripWaypointsGpx } from '../../services/tripExport';
import { colors, spacing } from '../../theme';
import { Glass } from '../Glass';
import { EmptyGlass, GlassButton, GlassCapsule, GlassChips, GlassIconButton, InsetGroup, ListRow, PlaceImage, glass } from '../glass/GlassKit';
import { formatTripDates, photoForTrip } from './TripCover';

/*
 * GEZİ AYRINTISI — sıfırdan, Apple Liquid Glass diliyle (2 Aralık 2026). Görünüm baştan yazıldı; işlevler (gün gün
 * duraklar, sıralama, otomatik plan + geri al, rotayı aç, bavul, notlar, paylaş/GPX, sil) korundu.
 *  - Kapak fotoğrafı, cam şeritte ad · yer · tarih · gün/durak/bavul; köşede cam düzenle/paylaş.
 *  - Cam Plan/Bavul/Notlar çipleri; günler cam kapsül (seçili belirgin, durağı olan günde nokta).
 *  - Duraklar numaralı zaman çizgisi; boş günde "otomatik planla" belirgin cam.
 *  - Bavul: büyük sayaç + ilerleme, cam ekleme alanı, işaretli liste, cam öneri kapsülleri.
 */

const packingSuggestions = ['Kimlik / pasaport', 'Şarj aleti', 'Powerbank', 'Güneş kremi', 'Yürüyüş ayakkabısı', 'Yağmurluk', 'İlaçlar', 'Matara', 'Şapka', 'Kulaklık', 'Adaptör', 'Nakit'];
const tabs = [
  { id: 'Plan', label: 'Plan', icon: 'map-outline' },
  { id: 'Bavul', label: 'Bavul', icon: 'bag-handle-outline' },
  { id: 'Notlar', label: 'Notlar', icon: 'create-outline' },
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
  const [tab, setTab] = useState<typeof tabs[number]['id']>('Plan');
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

  const photo = photoForTrip(trip);
  const emptyDays = trip.days.filter((value) => !value.placeIds.length).length;
  return (
    <View style={styles.workspace}>
      {/* Kapak: fotoğraf, cam şeritte ad · yer · tarih; köşede cam düzenle/paylaş */}
      <View style={styles.cover}>
        <LinearGradient colors={[trip.color || colors.green, '#161A17']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        {photo ? <Image source={photo.source} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} /> : null}
        <LinearGradient pointerEvents="none" colors={['#00000040', '#00000000', '#00000059']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.coverTop}>
          <GlassIconButton icon="create-outline" label="Geziyi düzenle" size={40} color={colors.onDark} onPress={onEdit} />
          <GlassIconButton icon="share-outline" label="Gezi planını paylaş" size={40} color={colors.onDark} onPress={() => { void sharePlan(); }} />
        </View>
        <Glass clear dark pointerEvents="none" style={styles.coverCaption}>
          <Text style={styles.coverMeta} numberOfLines={1}>{(trip.destination + ' · ' + formatTripDates(trip)).toLocaleUpperCase('tr-TR')}</Text>
          <Text style={styles.coverTitle} numberOfLines={2}>{trip.title}</Text>
          <Text style={styles.coverSub}>{trip.days.length} gün · {trip.days.reduce((sum, value) => sum + value.placeIds.length, 0)} durak{trip.packing.length ? ' · ' + packed + '/' + trip.packing.length + ' bavul' : ''}</Text>
        </Glass>
      </View>

      <GlassChips items={tabs} value={tab} onChange={setTab} />

      {tab === 'Plan' ? <View style={styles.section}>
        {trip.days.length ? <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.days}>
            {trip.days.map((value, index) => {
              const date = start ? addDays(start, index) : undefined;
              const selected = index === dayIndex;
              return <Glass key={index} interactive prominent={selected} tint={selected ? colors.green : undefined} style={styles.day}>
                <Pressable accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={(index + 1) + '. gün' + (date ? ', ' + shortDate(date) : '') + ', ' + value.placeIds.length + ' durak'}
                  onPress={() => { haptics.selection(); onDay(index); }} style={styles.dayHit}>
                  <Text style={[styles.dayLabel, selected && styles.onDark]}>{index + 1}. gün</Text>
                  <Text style={[styles.dayDate, selected && styles.onDarkMuted]}>{date ? shortDate(date) : value.placeIds.length + ' durak'}</Text>
                  {value.placeIds.length ? <View style={[styles.dayDot, selected && styles.dayDotOn]} /> : null}
                </Pressable>
              </Glass>;
            })}
          </ScrollView>

          <View style={styles.dayHead}>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.heading}>{dayIndex + 1}. gün</Text>
              <Text style={styles.muted}>{selectedDate ? weekday(selectedDate) + ' · ' + shortDate(selectedDate) + ' · ' : ''}{dayPlaces.length} durak</Text>
            </View>
            {dayPlaces.length ? <GlassCapsule icon="navigate" text="Rotayı aç" prominent onPress={openRoute} /> : null}
          </View>

          {dayPlaces.length ? <View style={styles.group}>{dayPlaces.map((place, index) =>
            <View key={place.id} style={styles.stop}>
              <View style={styles.rail}>
                <View style={styles.number}><Text style={styles.numberText}>{index + 1}</Text></View>
                {index < dayPlaces.length - 1 ? <View style={styles.railLine} /> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', haritada aç'} onPress={() => { if (getPlaceCoordinates(place)) onPlace(place); }}
                style={({ pressed }) => [styles.stopBody, index < dayPlaces.length - 1 && styles.divider, pressed && styles.pressed]}>
                <PlaceImage place={place} style={styles.stopThumb} iconSize={30} />
                <View style={styles.flex}>
                  <Text style={styles.stopTitle} numberOfLines={1}>{place.name}</Text>
                  <Text style={styles.muted} numberOfLines={1}>{[place.typeLabel ?? place.category, place.district].filter(Boolean).join(' · ')}</Text>
                </View>
                {visitedPlaceIds.includes(place.id) ? <Ionicons name="checkmark-circle" size={18} color={colors.green} /> : null}
                {index > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını yukarı taşı'} hitSlop={6} onPress={() => moveUp(place.id)} style={styles.iconHit}>
                  <Ionicons name="chevron-up" size={18} color={colors.muted} />
                </Pressable> : null}
                <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' durağını çıkar'} hitSlop={6}
                  onPress={() => editDay((current) => ({ ...current, placeIds: current.placeIds.filter((id) => id !== place.id) }))} style={styles.iconHit}>
                  <Ionicons name="remove-circle-outline" size={19} color="#E5484D" />
                </Pressable>
              </Pressable>
            </View>)}</View>
            : <EmptyGlass icon="sparkles-outline" title="Bu gün henüz boş" body="Gezinin çevresinden ~7 saatlik, en kısa sırayla dizilmiş bir program çıkarabilirim."
              action={<GlassButton title="Bu günü otomatik planla" icon="sparkles" onPress={() => autoPlan(true)} style={styles.stretch} />} />}

          <View style={styles.row2}>
            <GlassButton secondary icon="add" title="Durak ekle" onPress={onAddPlace} style={styles.flex} />
            {emptyDays > 1 ? <GlassButton secondary icon="sparkles-outline" title={emptyDays + ' boş günü doldur'} onPress={() => autoPlan(false)} style={styles.flex} /> : null}
          </View>

          <InsetGroup title="Gün notu">
            <TextInput accessibilityLabel={(dayIndex + 1) + '. gün notu'} value={day?.note ?? ''} maxLength={240} multiline
              placeholder="Bilet saati, mola veya hatırlatmak istediğin bir şey" placeholderTextColor={colors.muted}
              onChangeText={(note) => editDay((value) => ({ ...value, note }))} style={styles.note} />
          </InsetGroup>

          <InsetGroup title="Paylaş ve aktar" footer={premium ? undefined : 'Dosya ve GPX aktarımı Veyora Plus ile.'}>
            <ListRow icon="share-social" color="#3E7CB1" title="Planı mesajla paylaş" subtitle="Gün gün duraklar" onPress={() => { void sharePlan(); }} />
            {premium ? <>
              <ListRow icon="document-text" color="#6B6F69" title="Planı dosya olarak paylaş" onPress={() => { void shareFile('txt'); }} />
              <ListRow icon="location" color={colors.green} title="GPX duraklarını paylaş" subtitle="Garmin, Komoot, OsmAnd" onPress={() => { void shareFile('gpx'); }} last />
            </> : <ListRow icon="sparkles" color="#C98A00" title="Veyora Plus ile dosyaya aktar" onPress={onPremium} last />}
          </InsetGroup>
        </> : <EmptyGlass icon="calendar-outline" title="Geziye gün ekle" action={<GlassButton secondary title="Geziyi düzenle" icon="create-outline" onPress={onEdit} />} />}
      </View> : null}

      {tab === 'Bavul' ? <View style={styles.section}>
        <Glass style={styles.packCard}>
          <View style={styles.packHead}>
            <View style={styles.flex}>
              <Text style={styles.packCount}>{packed}<Text style={styles.packTotal}> / {trip.packing.length}</Text></Text>
              <Text style={styles.muted}>eşya hazır</Text>
            </View>
            <Ionicons name={progress === 1 && trip.packing.length ? 'checkmark-circle' : 'bag-handle-outline'} size={34} color={colors.green} />
          </View>
          <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: Math.max(1, trip.packing.length), now: packed }} style={styles.track}>
            <View style={[styles.fill, { width: Math.round(progress * 100) + '%' }]} />
          </View>
        </Glass>
        <Glass style={styles.inputGlass}>
          <View style={styles.inputRow}>
            <TextInput accessibilityLabel="Eşya adı" value={packingText} onChangeText={setPackingText} placeholder="Eşya ekle"
              placeholderTextColor={colors.muted} maxLength={60} returnKeyType="done" onSubmitEditing={() => addPacking(packingText)} style={styles.input} />
            <GlassIconButton icon="add" label="Eşyayı bavula ekle" size={38} prominent onPress={() => addPacking(packingText)} />
          </View>
        </Glass>
        {trip.packing.length ? <View style={styles.group}>{trip.packing.map((item, index) =>
          <View key={item.id} style={[styles.packRow, index < trip.packing.length - 1 && styles.divider]}>
            <Pressable accessibilityRole="checkbox" accessibilityLabel={item.text} accessibilityState={{ checked: item.done }}
              onPress={() => { haptics.selection(); patch((current) => ({ ...current, packing: current.packing.map((entry) => entry.id === item.id ? { ...entry, done: !entry.done } : entry) })); }}
              style={styles.check}>
              <Ionicons name={item.done ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={item.done ? colors.green : '#C4C4C7'} />
              <Text style={[styles.packText, item.done && styles.checked]}>{item.text}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={item.text + ' eşyasını çıkar'} onPress={() => removePacking(item.id)} style={styles.iconHit}>
              <Ionicons name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>)}</View> : null}
        <Text style={styles.suggestTitle}>ÖNERİLER</Text>
        <View style={styles.suggestions}>
          {packingSuggestions.filter((text) => !trip.packing.some((item) => item.text === text)).map((text) => (
            <GlassCapsule key={text} icon="add" text={text} onPress={() => addPacking(text)} />
          ))}
        </View>
      </View> : null}

      {tab === 'Notlar' ? <View style={styles.section}>
        <InsetGroup title="Gezi notları" footer="Notların bu cihazda otomatik kaydedilir.">
          <TextInput accessibilityLabel="Gezi notları" value={trip.notes} onChangeText={(notes) => patch((current) => ({ ...current, notes }))}
            multiline maxLength={4000} placeholder="Konaklama, rezervasyon veya hatırlatmalar" placeholderTextColor={colors.muted} style={styles.notes} />
        </InsetGroup>
      </View> : null}

      <InsetGroup>
        <ListRow icon="trash" destructive title="Geziyi sil" onPress={() => Alert.alert('Gezi silinsin mi?', trip.title, [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Sil', style: 'destructive', onPress: onDelete },
        ])} last />
      </InsetGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stretch: { alignSelf: 'stretch', marginTop: 6 },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: colors.onDarkMuted },
  muted: { fontSize: 14, color: colors.muted },
  pressed: { opacity: 0.7 },
  bleed: { marginHorizontal: -spacing.md, flexGrow: 0 },
  workspace: { gap: 16 },
  cover: { height: 230, borderRadius: glass.card, overflow: 'hidden', justifyContent: 'space-between' },
  coverTop: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, padding: 12 },
  coverCaption: { margin: 10, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12, gap: 2 },
  coverMeta: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: '#FFFFFFD9' },
  coverTitle: { fontSize: 24, lineHeight: 28, fontWeight: '800', letterSpacing: -0.6, color: colors.onDark },
  coverSub: { fontSize: 13, fontWeight: '600', color: '#FFFFFFE6' },
  section: { gap: 12 },
  days: { gap: 8, paddingHorizontal: spacing.md, paddingVertical: 2 },
  day: { minWidth: 72, height: 62, borderRadius: 18 },
  dayHit: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, gap: 1 },
  dayLabel: { fontSize: 15, fontWeight: '800', color: colors.ink },
  dayDate: { fontSize: 12, fontWeight: '600', color: colors.muted },
  dayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.green, marginTop: 2 },
  dayDotOn: { backgroundColor: colors.onDark },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  heading: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, color: colors.ink },
  group: { borderRadius: glass.group, backgroundColor: colors.surface, overflow: 'hidden' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  stop: { flexDirection: 'row' },
  rail: { width: 44, alignItems: 'center', paddingTop: 22 },
  number: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green },
  numberText: { fontSize: 13, fontWeight: '800', color: colors.onDark },
  railLine: { flex: 1, width: 2, backgroundColor: colors.green + '4D', marginTop: 4 },
  stopBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingRight: 6 },
  stopThumb: { width: 48, height: 48, borderRadius: 12 },
  stopTitle: { fontSize: 16, fontWeight: '600', color: colors.ink },
  iconHit: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  row2: { flexDirection: 'row', gap: 8 },
  note: { minHeight: 84, padding: 14, fontSize: 16, color: colors.ink, textAlignVertical: 'top' },
  packCard: { borderRadius: glass.tile, padding: 16, gap: 12 },
  packHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  packCount: { fontSize: 34, fontWeight: '800', letterSpacing: -1, color: colors.ink, fontVariant: ['tabular-nums'] },
  packTotal: { fontSize: 20, fontWeight: '700', color: colors.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: '#00000014', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.green },
  inputGlass: { height: 52, borderRadius: 26 },
  inputRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 18, paddingRight: 7 },
  input: { flex: 1, fontSize: 17, color: colors.ink, minHeight: 46 },
  packRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingLeft: 14 },
  check: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 },
  packText: { flex: 1, fontSize: 17, color: colors.ink },
  checked: { color: colors.muted, textDecorationLine: 'line-through' },
  suggestTitle: { fontSize: 13, fontWeight: '500', color: colors.muted, marginLeft: 4, letterSpacing: 0.3, marginTop: 4 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notes: { minHeight: 220, padding: 14, fontSize: 16, lineHeight: 22, color: colors.ink, textAlignVertical: 'top' },
});
