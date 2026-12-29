import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { IconName } from '../icons';
import { t, tx } from '../i18n';
import { popularSpots, sameSpot, searchSpots, spotArea, type Spot } from '../services/placeNames';
import { Pressable } from './Pressable';

/*
 * YER SEÇİCİ (25 Aralık 2026): asistanın formu yalnız 81 ili listeliyordu. Artık il, ilçe, köy, koy ve gezilecek yerler
 * yazarken internetsiz ad dizininden (services/placeNames.ts) önerilir.
 */
const ICON: Record<Spot['kind'], IconName> = { il: 'business-outline', 'ilçe': 'business-outline', belde: 'home-outline', yer: 'camera-outline', adres: 'location-outline', 'bölge': 'map-outline' };

export function SpotPicker({ value, here, onChange }: { value?: Spot; here?: Spot; onChange: (spot: Spot) => void }) {
  const [query, setQuery] = useState('');
  const text = useDeferredValue(query.trim());
  const spots = useMemo(() => {
    const list = text ? searchSpots(text, 8) : [...(here ? [here] : []), ...popularSpots()];
    return list.filter((spot, index) => list.findIndex((other) => sameSpot(other, spot)) === index);
  }, [here, text]);
  return <View style={s.box}>
    <View style={s.field}>
      <Ionicons name="search" size={17} color="#776F8D" />
      <TextInput value={query} onChangeText={setQuery} placeholder={t('Şehir, ilçe, köy ya da yer ara')} placeholderTextColor="#776F8D" autoCorrect={false}
        accessibilityLabel={t('Şehir, ilçe, köy ya da yer ara')} clearButtonMode="while-editing" maxLength={60} style={s.input}
        returnKeyType="done" onSubmitEditing={() => { if (text && spots[0]) onChange(spots[0]); }} />
    </View>
    {spots.map((spot) => {
      const selected = Boolean(value && sameSpot(spot, value));
      const area = spot.kind === 'il' ? t('Türkiye') : spotArea(spot);
      return <Pressable key={spot.key} accessibilityRole="button" accessibilityLabel={[tx(spot.name), area].filter(Boolean).join(', ')} accessibilityState={{ selected }} onPress={() => { onChange(spot); setQuery(''); }} style={[s.row, selected && s.selected]}>
        <Ionicons name={spot.key === 'konum' ? 'navigate' : ICON[spot.kind]} size={18} color="#5935B1" />
        <View style={s.text}>
          <Text style={s.name} numberOfLines={1}>{tx(spot.name)}</Text>
          {area ? <Text style={s.area} numberOfLines={1}>{area}</Text> : null}
        </View>
        {selected ? <Ionicons name="checkmark" size={18} color="#5935B1" /> : null}
      </Pressable>;
    })}
    {text && !spots.length ? <Text style={s.area}>{t('Bu adda bir yer bulunamadı.')}</Text> : null}
  </View>;
}

const s = StyleSheet.create({
  box: { gap: 3 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, paddingHorizontal: 13, marginBottom: 4, borderRadius: 16, borderCurve: 'continuous', backgroundColor: '#F5F2FC' },
  input: { flex: 1, paddingVertical: 10, fontSize: 15, color: '#21173D' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 48, paddingHorizontal: 11, borderRadius: 14, borderCurve: 'continuous' },
  selected: { backgroundColor: '#EFE9FF' },
  text: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#251A3D' },
  area: { fontSize: 12.5, lineHeight: 17, color: '#685D81' },
});
