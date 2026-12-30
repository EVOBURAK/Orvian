import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Text, TextInput, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { getPlaceCoordinates } from '../../data/places';
import type { Place } from '../../data/places';
import { t, tArea, tType, tx } from '../../i18n';
import { getLocationInTurkey } from '../../services/currentLocation';
import { searchAddresses } from '../../services/geocoding';
import type { LocationResult } from '../../services/geocoding';
import { searchPlaces } from '../../services/searchIndex';
import { Pressable } from '../Pressable';

export type StoryPlace = { name: string; latitude: number; longitude: number };
type Row = StoryPlace & { id: string; note: string };

const placeRow = (place: Place): Row[] => {
  const point = getPlaceCoordinates(place);
  return point ? [{ id: place.id, name: tx(place.name), note: [tType(place.typeLabel ?? place.category), tArea(place.district)].filter(Boolean).join(' · '), ...point }] : [];
};

/** Hikâyeye konum: önce çevrendeki yerler, yazınca uygulamanın yerleri ve adres araması. Konumun yalnız seçtiğin yerinki paylaşılır. */
export function StoryPlacePicker({ onPick, onClear }: { onPick: (place: StoryPlace) => void; onClear?: () => void }) {
  const [query, setQuery] = useState('');
  const [live, setLive] = useState<LocationResult[]>([]);
  const [searching, setSearching] = useState(false);
  const here = useMemo(() => getLocationInTurkey(), []);
  const text = query.trim();
  const near = useMemo(() => {
    if (!here) return [];
    const { catalogPlace, catalogTop } = require('../../data/turkeyPlaces') as typeof import('../../data/turkeyPlaces');
    return catalogTop({ point: here, meters: 4_000 }, 14).flatMap((index) => { const place = catalogPlace(index); return place ? placeRow(place) : []; });
  }, [here]);
  const known = useMemo(() => text.length < 2 ? [] : searchPlaces(text, [], undefined, 10, here ?? undefined).flatMap(placeRow), [here, text]);
  useEffect(() => {
    setLive([]);
    setSearching(text.length >= 3);
    if (text.length < 3) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchAddresses(text, here ?? undefined, controller.signal).then((rows) => { if (!controller.signal.aborted) setLive(rows); }).catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [here, text]);
  const rows = useMemo(() => {
    if (text.length < 2) return near;
    const names = new Set(known.map((row) => row.name.toLocaleLowerCase('tr-TR')));
    return [...known, ...live.filter((row) => !names.has(row.name.toLocaleLowerCase('tr-TR'))).slice(0, 8).map((row) => ({ id: row.id, name: row.name, note: row.area ?? row.country ?? '', ...row.point }))];
  }, [known, live, near, text]);
  return <View style={styles.box}>
    <View style={styles.search}>
      <Ionicons name="search" size={19} color="#B9C5DA" />
      <TextInput autoFocus={!near.length} value={query} onChangeText={setQuery} placeholder={t('Yer ya da adres ara')} placeholderTextColor={pin('#8FA1BF')} accessibilityLabel={t('Yer ya da adres ara')}
        autoCorrect={false} returnKeyType="search" keyboardAppearance="dark" selectionColor={pin('#38B6F2')} style={styles.input} />
      {searching ? <ActivityIndicator color="#B9C5DA" /> : query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')} hitSlop={12} onPress={() => setQuery('')}><Ionicons name="close-circle" size={21} color="#8FA1BF" /></Pressable> : null}
    </View>
    <FlatList data={rows} keyExtractor={(row) => row.id} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}
      ListHeaderComponent={text.length < 2 ? <>
        {onClear ? <Pressable accessibilityRole="button" onPress={onClear} style={styles.clear}><Ionicons name="close-circle-outline" size={20} color={pin('#FF8A98')} /><Text style={styles.clearText}>{t('Konumu kaldır')}</Text></Pressable> : null}
        {near.length ? <Text style={styles.section}>{t('Çevrendeki yerler')}</Text> : null}
      </> : undefined}
      ListEmptyComponent={<Text style={styles.empty}>{text.length < 2 ? t('Bulunduğun ya da gezdiğin yerin adını yaz.') : searching ? t('Aranıyor…') : t('Sonuç bulunamadı')}</Text>}
      ListFooterComponent={live.length ? <Text accessibilityRole="link" style={styles.credit} onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}>© OpenStreetMap</Text> : undefined}
      renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => onPick({ name: item.name, latitude: item.latitude, longitude: item.longitude })} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.pin}><Ionicons name="location" size={18} color="#FFFFFF" /></View>
        <View style={styles.copy}><Text numberOfLines={1} style={styles.name}>{item.name}</Text>{item.note ? <Text numberOfLines={1} style={styles.note}>{item.note}</Text> : null}</View>
      </Pressable>} />
  </View>;
}

const styles = PinnedStyles.create({
  box: { flex: 1 },
  search: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, paddingHorizontal: 15, borderRadius: 24, backgroundColor: '#22304A' },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: '#FFFFFF', fontSize: 16.5 },
  list: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24 },
  section: { color: '#B9C5DA', fontSize: 14, lineHeight: 19, fontWeight: '700', paddingVertical: 6 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pin: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1D7FE0' },
  copy: { flex: 1, minWidth: 0 },
  name: { color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, fontWeight: '700' },
  note: { color: '#B9C5DA', fontSize: 14, lineHeight: 19 },
  clear: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9 },
  clearText: { color: '#FF8A98', fontSize: 16, fontWeight: '700' },
  empty: { color: '#B9C5DA', fontSize: 16, lineHeight: 22, paddingVertical: 22, textAlign: 'center' },
  credit: { color: '#8FA1BF', fontSize: 12.5, paddingTop: 12 },
  pressed: { opacity: 0.6 },
});
