import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { TravelPanel, travel } from '../components/TravelUI';
import { spacing } from '../theme';
import { toolStyles, ToolChoice } from './ui';

import { currentLocale, t, tx } from '../i18n';
const unitSets = [
  { id: 'length', label: 'Uzunluk', units: [{ id: 'km', label: 'Kilometre', f: 1000 }, { id: 'mi', label: 'Mil', f: 1609.344 }, { id: 'm', label: 'Metre', f: 1 }, { id: 'ft', label: 'Fit', f: 0.3048 }] },
  { id: 'weight', label: 'Ağırlık', units: [{ id: 'kg', label: 'Kilogram', f: 1 }, { id: 'lb', label: 'Libre', f: 0.45359237 }, { id: 'g', label: 'Gram', f: 0.001 }, { id: 'oz', label: 'Ons', f: 0.028349523 }] },
  { id: 'volume', label: 'Hacim', units: [{ id: 'l', label: 'Litre', f: 1 }, { id: 'gal', label: 'Galon (ABD)', f: 3.785411784 }, { id: 'ml', label: 'Mililitre', f: 0.001 }, { id: 'floz', label: 'Sıvı ons', f: 0.0295735 }] },
  { id: 'speed', label: 'Hız', units: [{ id: 'kmh', label: 'km/sa', f: 1 }, { id: 'mph', label: 'mil/sa', f: 1.609344 }, { id: 'ms', label: 'm/sn', f: 3.6 }, { id: 'kn', label: 'Knot', f: 1.852 }] },
  { id: 'temp', label: 'Sıcaklık', units: [{ id: 'c', label: '°C', f: 1 }, { id: 'f', label: '°F', f: 1 }] },
] as const;

export function UnitsTool() {
  const [setId, setSetId] = useState<typeof unitSets[number]['id']>('length');
  const [value, setValue] = useState('1');
  const [fromIndex, setFromIndex] = useState(0);
  const set = unitSets.find((item) => item.id === setId)!;
  const n = Number(value.replace(',', '.')) || 0;
  const rows = useMemo(() => set.units.map((unit, index) => {
    if (set.id === 'temp') {
      const fromC = fromIndex === 0 ? n : (n - 32) * 5 / 9;
      return { ...unit, result: index === 0 ? fromC : fromC * 9 / 5 + 32 };
    }
    const base = n * set.units[fromIndex].f;
    return { ...unit, result: base / unit.f };
  }), [set, n, fromIndex]);
  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>{unitSets.map((item) => <ToolChoice key={item.id} label={item.label} selected={setId === item.id} onPress={() => { setSetId(item.id); setFromIndex(0); }} />)}</View>
    <TravelPanel style={toolStyles.card}>
      <TextInput accessibilityLabel={t('Değer')} value={value} onChangeText={setValue} keyboardType="decimal-pad" style={styles.bigInput} selectTextOnFocus />
      <View style={toolStyles.chips}>{set.units.map((unit, index) => <ToolChoice key={unit.id} label={unit.label} selected={fromIndex === index} onPress={() => setFromIndex(index)} />)}</View>
    </TravelPanel>
    {rows.map((row, index) => index === fromIndex ? null : <View key={row.id} style={styles.expense}>
      <Text style={[toolStyles.itemTitle, toolStyles.flex]}>{tx(row.label)}</Text>
      <Text style={styles.expenseValue}>{row.result.toLocaleString(currentLocale(), { maximumFractionDigits: 3 })}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  bigInput: { fontSize: 40, fontWeight: '800', color: travel.ink, letterSpacing: -1, paddingVertical: 4, fontVariant: ['tabular-nums'] },
  expense: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  expenseValue: { fontSize: 15, fontWeight: '700', color: travel.ink, fontVariant: ['tabular-nums'] },
});
