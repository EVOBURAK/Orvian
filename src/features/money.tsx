import { Ionicons } from '@react-native-vector-icons/ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { TravelButton, TravelIconButton, TravelPanel, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import { haptics } from '../services/haptics';
import { requestJson } from '../services/request';
import { radius, spacing } from '../theme';
import { newId, useStored } from './storage';
import { Field, Stat, toolStyles, ToolChoice } from './ui';

/* ───────── Kurlar (ECB, Frankfurter) — 6 saat önbellek, çevrimdışı son kur ───────── */

export const currencies = [
  { code: 'TRY', name: 'Türk lirası', symbol: '₺' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'USD', name: 'ABD doları', symbol: '$' },
  { code: 'GBP', name: 'İngiliz sterlini', symbol: '£' },
  { code: 'CHF', name: 'İsviçre frangı', symbol: 'Fr' },
  { code: 'JPY', name: 'Japon yeni', symbol: '¥' },
  { code: 'CAD', name: 'Kanada doları', symbol: 'C$' },
  { code: 'AUD', name: 'Avustralya doları', symbol: 'A$' },
  { code: 'SEK', name: 'İsveç kronu', symbol: 'kr' },
  { code: 'NOK', name: 'Norveç kronu', symbol: 'kr' },
  { code: 'DKK', name: 'Danimarka kronu', symbol: 'kr' },
  { code: 'PLN', name: 'Polonya zlotisi', symbol: 'zł' },
  { code: 'CZK', name: 'Çek korunası', symbol: 'Kč' },
  { code: 'HUF', name: 'Macar forinti', symbol: 'Ft' },
  { code: 'CNY', name: 'Çin yuanı', symbol: '¥' },
] as const;
export type CurrencyCode = typeof currencies[number]['code'];

type Rates = { date: string; fetchedAt: number; perEuro: Record<string, number> };
const RATES_KEY = 'roamly.tool.rates.v1';
let ratesMemory: Rates | null = null;

export async function getRates(force = false): Promise<Rates | null> {
  if (!ratesMemory) {
    try { const raw = await AsyncStorage.getItem(RATES_KEY); if (raw) ratesMemory = JSON.parse(raw) as Rates; } catch { /* yok */ }
  }
  if (!force && ratesMemory && Date.now() - ratesMemory.fetchedAt < 6 * 3600 * 1000) return ratesMemory;
  try {
    const body = await requestJson<{ date: string; rates: Record<string, number> }>('https://api.frankfurter.dev/v1/latest?base=EUR', { headers: { Accept: 'application/json' } }, 10_000);
    ratesMemory = { date: body.date, fetchedAt: Date.now(), perEuro: { ...body.rates, EUR: 1 } };
    AsyncStorage.setItem(RATES_KEY, JSON.stringify(ratesMemory)).catch(() => undefined);
  } catch {
    // Ağ yoksa son bilinen kurla devam.
  }
  return ratesMemory;
}

export function convert(amount: number, from: string, to: string, rates: Rates | null) {
  if (from === to) return amount;
  const a = rates?.perEuro[from];
  const b = rates?.perEuro[to];
  return a && b ? (amount / a) * b : NaN;
}

export function money(value: number, code: string) {
  if (!Number.isFinite(value)) return '—';
  const digits = code === 'JPY' || code === 'HUF' ? 0 : 2;
  return value.toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' ' + (currencies.find((item) => item.code === code)?.symbol ?? code);
}

const parseAmount = (text: string) => Number(text.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, ''));

function useRates() {
  const [rates, setRates] = useState<Rates | null>(ratesMemory);
  const [busy, setBusy] = useState(!ratesMemory);
  const refresh = (force = false) => { setBusy(true); void getRates(force).then((value) => { setRates(value); setBusy(false); }); };
  useEffect(() => { refresh(); }, []);
  return { rates, busy, refresh };
}

function CurrencyPicker({ value, onChange }: { value: string; onChange: (code: CurrencyCode) => void }) {
  return <View style={toolStyles.chips}>
    {currencies.map((item) => <ToolChoice key={item.code} label={item.code} selected={value === item.code} onPress={() => onChange(item.code)} />)}
  </View>;
}

/* 1 ─ Döviz çevirici */
export function CurrencyTool() {
  const { rates, busy, refresh } = useRates();
  const [state, setState] = useStored('currency', { amount: '100', from: 'EUR' as CurrencyCode, to: 'TRY' as CurrencyCode });
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const amount = parseAmount(state.amount) || 0;
  const result = convert(amount, state.from, state.to, rates);
  const unit = convert(1, state.from, state.to, rates);
  const from = currencies.find((item) => item.code === state.from)!;
  const to = currencies.find((item) => item.code === state.to)!;
  return <View style={toolStyles.stack}>
    <TravelPanel style={toolStyles.card}>
      <Pressable accessibilityRole="button" onPress={() => setPicking(picking === 'from' ? null : 'from')} style={toolStyles.row}>
        <Text style={styles.currencySymbol}>{from.symbol}</Text><Text style={toolStyles.label}>{from.name}</Text><Ionicons name="chevron-down" size={16} color={travel.muted} />
      </Pressable>
      <TextInput accessibilityLabel="Tutar" value={state.amount} onChangeText={(amount) => setState({ ...state, amount })} keyboardType="decimal-pad"
        style={styles.bigInput} selectTextOnFocus />
      <View style={styles.swapRow}>
        <View style={toolStyles.rule} />
        <TravelIconButton icon="swap-vertical" label="Para birimlerini değiştir" onPress={() => { haptics.selection(); setState({ ...state, from: state.to, to: state.from }); }} />
        <View style={toolStyles.rule} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => setPicking(picking === 'to' ? null : 'to')} style={toolStyles.row}>
        <Text style={styles.currencySymbol}>{to.symbol}</Text><Text style={toolStyles.label}>{to.name}</Text><Ionicons name="chevron-down" size={16} color={travel.muted} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={styles.result}>{busy && !rates ? '…' : money(result, state.to)}</Text>
    </TravelPanel>
    {picking ? <CurrencyPicker value={picking === 'from' ? state.from : state.to} onChange={(code) => { setState({ ...state, [picking]: code }); setPicking(null); }} /> : null}
    <View style={toolStyles.row}>
      {busy ? <ActivityIndicator color={travel.ink} /> : <Ionicons name="information-circle-outline" size={16} color={travel.muted} />}
      <Text style={[toolStyles.muted, toolStyles.flex]}>{rates ? '1 ' + state.from + ' = ' + money(unit, state.to) + ' · ' + rates.date + ' Avrupa Merkez Bankası kuru' : 'Kurlar alınamadı. İnternet bağlantını kontrol et.'}</Text>
      <TravelIconButton icon="refresh" label="Kurları yenile" onPress={() => refresh(true)} />
    </View>
    <View style={toolStyles.chips}>{[10, 50, 100, 500, 1000].map((preset) => <ToolChoice key={preset} label={String(preset)} selected={amount === preset} onPress={() => setState({ ...state, amount: String(preset) })} />)}</View>
  </View>;
}

/* 2 ─ Gezi bütçesi ve harcamalar */
const expenseCategories = [
  { id: 'food', label: 'Yemek', icon: 'restaurant-outline' },
  { id: 'stay', label: 'Konaklama', icon: 'bed-outline' },
  { id: 'transport', label: 'Ulaşım', icon: 'car-outline' },
  { id: 'tickets', label: 'Bilet & müze', icon: 'ticket-outline' },
  { id: 'shopping', label: 'Alışveriş', icon: 'bag-handle-outline' },
  { id: 'other', label: 'Diğer', icon: 'ellipsis-horizontal-circle-outline' },
] as const;
type Expense = { id: string; title: string; amount: number; currency: CurrencyCode; category: typeof expenseCategories[number]['id']; tripId?: string; date: string };

export function BudgetTool() {
  const { trips } = useDiscovery();
  const { rates } = useRates();
  const [data, setData] = useStored('budget', { expenses: [] as Expense[], limit: 15000, home: 'TRY' as CurrencyCode });
  const [tripId, setTripId] = useState<string | undefined>(trips[0]?.id);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TRY');
  const [category, setCategory] = useState<Expense['category']>('food');
  const list = data.expenses.filter((item) => (tripId ? item.tripId === tripId : !item.tripId));
  const inHome = (item: Expense) => convert(item.amount, item.currency, data.home, rates);
  const total = list.reduce((sum, item) => sum + (inHome(item) || 0), 0);
  const byCategory = expenseCategories.map((cat) => ({ ...cat, value: list.filter((item) => item.category === cat.id).reduce((sum, item) => sum + (inHome(item) || 0), 0) }))
    .filter((cat) => cat.value > 0).sort((a, b) => b.value - a.value);
  const ratio = data.limit > 0 ? Math.min(1, total / data.limit) : 0;

  function add() {
    const value = parseAmount(amount);
    if (!value) return;
    haptics.light();
    setData({ ...data, expenses: [{ id: newId(), title: title.trim() || expenseCategories.find((cat) => cat.id === category)!.label, amount: value, currency, category, tripId, date: new Date().toISOString() }, ...data.expenses] });
    setTitle(''); setAmount('');
  }

  return <View style={toolStyles.stack}>
    {trips.length ? <View style={toolStyles.chips}>
      {trips.map((trip) => <ToolChoice key={trip.id} label={trip.title} selected={tripId === trip.id} onPress={() => setTripId(trip.id)} />)}
      <ToolChoice label="Gezi dışı" selected={!tripId} onPress={() => setTripId(undefined)} />
    </View> : null}
    <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>HARCANAN</Text>
      <Text style={styles.result}>{money(total, data.home)}</Text>
      <View accessible accessibilityRole="progressbar" accessibilityLabel="Bütçe kullanımı"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }} style={styles.track}><View style={[styles.fill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: ratio > 0.9 ? '#8A611D' : travel.ink }]} /></View>
      <View style={toolStyles.row}>
        <Text style={[toolStyles.muted, toolStyles.flex]}>Bütçe: {money(data.limit, data.home)} · Kalan {money(Math.max(0, data.limit - total), data.home)}</Text>
      </View>
      <Field label="Bütçe" value={String(data.limit)} onChangeText={(text) => setData({ ...data, limit: parseAmount(text) || 0 })} keyboardType="number-pad" />
      {byCategory.map((cat) => <View key={cat.id} style={styles.catRow}>
        <Ionicons name={cat.icon} size={16} color={travel.muted} />
        <Text style={styles.catLabel}>{cat.label}</Text>
        <View style={styles.catTrack}><View style={[styles.catFill, { width: `${Math.round((cat.value / Math.max(1, total)) * 100)}%`, backgroundColor: travel.ink }]} /></View>
        <Text style={styles.catValue}>{money(cat.value, data.home)}</Text>
      </View>)}
    </TravelPanel>
    <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>HARCAMA EKLE</Text>
      <View style={toolStyles.chips}>{expenseCategories.map((cat) => <ToolChoice key={cat.id} icon={cat.icon} label={cat.label} selected={category === cat.id} onPress={() => setCategory(cat.id)} />)}</View>
      <Field label="Açıklama (isteğe bağlı)" value={title} onChangeText={setTitle} />
      <View style={toolStyles.row}>
        <View style={toolStyles.flex}><Field label="Tutar" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" /></View>
        <View style={styles.codes}>{(['TRY', 'EUR', 'USD'] as CurrencyCode[]).map((code) => <ToolChoice key={code} label={code} selected={currency === code} onPress={() => setCurrency(code)} />)}</View>
      </View>
      <TravelButton title="Ekle" icon="add" onPress={add} />
    </TravelPanel>
    {list.slice(0, 30).map((item) => {
      const cat = expenseCategories.find((entry) => entry.id === item.category)!;
      return <View key={item.id} style={styles.expense}>
        <View style={[styles.expenseIcon, { backgroundColor: travel.subtle }]}><Ionicons name={cat.icon} size={16} color={travel.muted} /></View>
        <View style={toolStyles.flex}><Text style={toolStyles.itemTitle} numberOfLines={1}>{item.title}</Text><Text style={toolStyles.muted}>{new Date(item.date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</Text></View>
        <Text style={styles.expenseValue}>{money(item.amount, item.currency)}</Text>
        <TravelIconButton icon="trash-outline" label="Harcamayı sil" onPress={() => setData({ ...data, expenses: data.expenses.filter((entry) => entry.id !== item.id) })} />
      </View>;
    })}
  </View>;
}

/* 3 ─ Hesap bölüşme ve bahşiş */
export function SplitTool() {
  const [state, setState] = useStored('split', { bill: '', people: 2, tip: 10, round: false });
  const bill = parseAmount(state.bill) || 0;
  const tip = bill * (state.tip / 100);
  const total = bill + tip;
  const raw = state.people > 0 ? total / state.people : 0;
  const each = state.round ? Math.ceil(raw / 5) * 5 : raw;
  return <View style={toolStyles.stack}>
    <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>HESAP</Text>
      <TextInput accessibilityLabel="Hesap tutarı" value={state.bill} placeholder="0" placeholderTextColor={travel.muted} onChangeText={(text) => setState({ ...state, bill: text })} keyboardType="decimal-pad" style={styles.bigInput} />
      <Text style={toolStyles.eyebrow}>KİŞİ SAYISI</Text>
      <View style={toolStyles.row}>
        <TravelIconButton icon="remove" label="Bir kişi azalt" onPress={() => setState({ ...state, people: Math.max(1, state.people - 1) })} />
        <Text style={styles.count}>{state.people}</Text>
        <TravelIconButton icon="add" label="Bir kişi ekle" onPress={() => setState({ ...state, people: Math.min(50, state.people + 1) })} />
      </View>
      <Text style={toolStyles.eyebrow}>BAHŞİŞ</Text>
      <View style={toolStyles.chips}>{[0, 5, 10, 15, 20].map((value) => <ToolChoice key={value} label={'%' + value} selected={state.tip === value} onPress={() => setState({ ...state, tip: value })} />)}</View>
      <ToolChoice icon="arrow-up-circle-outline" label="5 ₺'ye yukarı yuvarla" selected={state.round} onPress={() => setState({ ...state, round: !state.round })} />
    </TravelPanel>
    <View style={toolStyles.statRow}>
      <Stat label="Kişi başı" value={money(each, 'TRY')} accent />
      <Stat label="Bahşiş" value={money(tip, 'TRY')} />
      <Stat label="Toplam" value={money(total, 'TRY')} />
    </View>
    <Text style={toolStyles.muted}>Türkiye’de restoranlarda bahşiş genelde %5–10 civarındadır; servis ücreti hesaba eklenmişse ayrıca gerekmez.</Text>
  </View>;
}

/* 20 ─ Birim çevirici */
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
      <TextInput accessibilityLabel="Değer" value={value} onChangeText={setValue} keyboardType="decimal-pad" style={styles.bigInput} selectTextOnFocus />
      <View style={toolStyles.chips}>{set.units.map((unit, index) => <ToolChoice key={unit.id} label={unit.label} selected={fromIndex === index} onPress={() => setFromIndex(index)} />)}</View>
    </TravelPanel>
    {rows.map((row, index) => index === fromIndex ? null : <View key={row.id} style={styles.expense}>
      <Text style={[toolStyles.itemTitle, toolStyles.flex]}>{row.label}</Text>
      <Text style={styles.expenseValue}>{row.result.toLocaleString('tr-TR', { maximumFractionDigits: 3 })}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  currencySymbol: { fontSize: 18, color: travel.ink, fontWeight: '700' },
  bigInput: { fontSize: 40, fontWeight: '800', color: travel.ink, letterSpacing: -1, paddingVertical: 4, fontVariant: ['tabular-nums'] },
  swapRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  result: { fontSize: 32, fontWeight: '800', color: travel.ink, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  track: { height: 10, borderRadius: 5, backgroundColor: travel.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  catLabel: { width: 92, fontSize: 13, color: travel.ink, fontWeight: '600' },
  catTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: travel.line, overflow: 'hidden' },
  catFill: { height: 6, borderRadius: 3 },
  catValue: { width: 96, textAlign: 'right', fontSize: 13, color: travel.muted, fontVariant: ['tabular-nums'] },
  codes: { flexDirection: 'row', gap: 4 },
  expense: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  expenseIcon: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  expenseValue: { fontSize: 15, fontWeight: '700', color: travel.ink, fontVariant: ['tabular-nums'] },
  count: { minWidth: 40, textAlign: 'center', fontSize: 28, fontWeight: '800', color: travel.ink },
});
