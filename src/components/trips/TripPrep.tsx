import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { useAuth } from '../../context/AuthContext';
import { useDiscovery, type Trip } from '../../context/DiscoveryContext';
import { places } from '../../data/places';
import { newId, useStored } from '../../features/storage';
import { currentLocale, t, tn } from '../../i18n';
import { blankBudget, moneyInput, packingHints, tripBudget } from '../../services/tripPrep';
import { PlusBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { travel } from '../TravelUI';
import { JellyIcon } from '../JellyIcon';

const ink = travel.ink, muted = travel.muted, paper = travel.surface, rule = travel.line;

export function TripPrep({ onClose }: { onClose: () => void }) {
  const { trips } = useDiscovery();
  const [selected, select] = useState<string>();
  const [packing, setPacking] = useState(true);
  const trip = trips.find(item => item.id === selected) ?? trips[0];
  return <Sheet visible title={t('Gezi hazırlığı')} titleIcon={<PlusBadge size={24} />} onClose={onClose} appearance="minimal" avoidKeyboard>
    {trip && <View style={s.layout}>
      <ScrollView keyboardShouldPersistTaps="handled" horizontal contentContainerStyle={s.rail} showsHorizontalScrollIndicator={false}>
        {trips.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: trip.id === item.id }}
          onPress={() => select(item.id)} style={[s.chip, trip.id === item.id && s.selected]}>
          <Text numberOfLines={1} style={[s.label, { maxWidth: 218 }, trip.id === item.id && s.on]}>{item.title}</Text>
        </Pressable>)}
      </ScrollView>
      <View style={s.row}>
        {[true, false].map(isPacking => <Pressable key={String(isPacking)} accessibilityRole="tab" accessibilityState={{ selected: isPacking === packing }}
          onPress={() => setPacking(isPacking)} style={[s.tab, isPacking === packing && s.active]}>
          <JellyIcon name={isPacking ? 'Briefcase' : 'Wallet'} size={28} />
          <Text style={[s.label, s.flex]}>{t(isPacking ? 'Akıllı bavul listesi' : 'Gezi bütçesi')}</Text>
        </Pressable>)}
      </View>
      <Text style={s.meta}>{trip.destination} · {tn('{n} gün', trip.days.length)}</Text>
      {packing ? <Packing key={trip.id} trip={trip} /> : <BudgetCard key={trip.id} trip={trip} />}
    </View>}
  </Sheet>;
}

function Packing({ trip }: { trip: Trip }) {
  const { userPlaces, catalogPlaces, updateTrip } = useDiscovery();
  const [draft, setDraft] = useState('');
  const done = trip.packing.filter(item => item.done).length;
  const hiking = useMemo(() => {
    const ids = new Set(trip.days.flatMap(day => day.placeIds));
    return [userPlaces, catalogPlaces, places].some(list => list.some(p => ids.has(p.id) && (p.category === 'Doğa' || p.category === 'Yürüyüş')));
  }, [trip.days, userPlaces, catalogPlaces]);
  const norm = (value: string) => value.trim().toLocaleLowerCase(currentLocale());
  const exists = (text: string) => trip.packing.some(item => norm(item.text) === norm(text));
  const hints = packingHints(trip.startDate, trip.days.length, hiking).map(key => t(key)).filter(text => !exists(text));
  const add = (value: string) => {
    const text = value.trim();
    if (!text || exists(text)) return;
    const item = { id: newId(), text, done: false };
    updateTrip(trip.id, current => current.packing.some(p => norm(p.text) === norm(text))
      ? current : { ...current, packing: [...current.packing, item] });
  };
  const save = () => { add(draft); setDraft(''); };
  return <View style={s.card}>
    <View style={s.row}>
      <Text style={[s.title, s.flex]}>{t('Akıllı bavul listesi')}</Text>
      <Text style={s.label}>{done} / {trip.packing.length}</Text>
    </View>
    <View style={s.track}><View style={[s.bar, { width: `${done * 100 / Math.max(1, trip.packing.length)}%` }]} /></View>
    {hints.length > 0 && <View style={s.wrap}>{hints.map(text => <Pressable key={text} accessibilityRole="button" accessibilityLabel={t('Ekle') + ' ' + text} onPress={() => add(text)} style={s.hint}>
      <Ionicons name="add" size={17} color={travel.pine} /><Text style={[s.label, { flexShrink: 1 }]}>{text}</Text>
    </Pressable>)}</View>}
    <View style={s.row}>
      <TextInput maxLength={80} value={draft} style={[s.input, s.flex]} onChangeText={setDraft} placeholder={t('Yeni öğe')} placeholderTextColor={travel.muted}
        accessibilityLabel={t('Yeni öğe')} onSubmitEditing={save} returnKeyType="done" />
      <Pressable accessibilityRole="button" disabled={!draft.trim() || exists(draft)} onPress={save} style={[s.chip, s.selected, (!draft.trim() || exists(draft)) && { opacity: .5 }]}>
        <Text style={[s.label, s.on]}>{t('Ekle')}</Text>
      </Pressable>
    </View>
    {trip.packing.map(item => <View key={item.id} style={s.row}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.done }} style={[s.row, s.flex, s.touch]}
        onPress={() => updateTrip(trip.id, current => ({ ...current, packing: current.packing.map(p => p.id === item.id ? { ...p, done: !p.done } : p) }))}>
        <Ionicons name={item.done ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={travel.pine} />
        <Text style={[s.label, s.flex, item.done && s.done]}>{item.text}</Text>
      </Pressable>
      <Pressable style={s.button} accessibilityRole="button" accessibilityLabel={t('Sil') + ' ' + item.text}
        onPress={() => updateTrip(trip.id, current => ({ ...current, packing: current.packing.filter(p => p.id !== item.id) }))}>
        <Ionicons name="trash-outline" size={18} color={travel.muted} />
      </Pressable>
    </View>)}
  </View>;
}

function BudgetCard({ trip }: { trip: Trip }) {
  const { account } = useAuth();
  const [data, set, loaded] = useStored('budget.' + account?.id + '.' + trip.id, blankBudget);
  const { left, daily } = tripBudget(data, trip.days.length);
  const money = (value: number) => value.toLocaleString(currentLocale(), { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 });
  if (!loaded) return <Text style={s.meta}>{t('Yükleniyor…')}</Text>;
  return <View style={s.card}>
    <Text style={s.meta}>{t('Günlük kişi başı')}</Text>
    <Text style={s.amount}>{money(daily)}</Text>
    <Text style={[s.label, left < 0 && { color: dual('#AE2926', '#FFAC9C') }]}>{t('Kalan')} · {money(left)}</Text>
    {([['total', 'Gezi bütçesi'], ['transport', 'Ulaşım'], ['stays', 'Konaklama']] as const).map(([key, title]) =>
      <View key={key} style={s.row}>
        <Text style={[s.flex, s.label]}>{t(title)} (₺)</Text>
        <TextInput keyboardType="decimal-pad" style={[s.input, s.flex, { textAlign: 'right' }]} accessibilityLabel={t(title) + ' TRY'} value={data[key]}
          placeholder="0" placeholderTextColor={travel.muted} onChangeText={raw => {
            const value = moneyInput(raw);
            if (value !== undefined) set(prev => ({ ...prev, [key]: value }));
          }} />
      </View>)}
    <View style={s.row}>
      <Text style={[s.label, s.flex]}>{t('Toplam kişi')}</Text>
      <Pressable style={s.button} accessibilityRole="button" accessibilityLabel={t('Toplam kişi') + ' −'} disabled={data.people <= 1}
        onPress={() => set(prev => ({ ...prev, people: Math.max(1, prev.people - 1) }))}><Ionicons name="remove-circle-outline" color={travel.pine} size={26} /></Pressable>
      <Text style={s.title}>{data.people}</Text>
      <Pressable style={s.button} accessibilityRole="button" accessibilityLabel={t('Toplam kişi') + ' +'} disabled={data.people >= 99}
        onPress={() => set(prev => ({ ...prev, people: Math.min(99, prev.people + 1) }))}><Ionicons name="add-circle-outline" color={travel.pine} size={26} /></Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  layout: { gap: 14, paddingTop: 8 },
  flex: { flex: 1 },
  rail: { gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 24, backgroundColor: travel.surface },
  selected: { backgroundColor: travel.pine },
  on: { color: travel.inverse },
  tab: { backgroundColor: travel.surface, borderWidth: 1, borderColor: rule, borderRadius: 17, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, minHeight: 62 },
  active: { borderColor: travel.pine, backgroundColor: paper },
  title: { fontWeight: '800', fontSize: 19, color: ink },
  label: { fontSize: 14, fontWeight: '600', color: ink },
  meta: { color: muted, fontSize: 14, fontWeight: '500' },
  amount: { color: ink, fontSize: 30, fontWeight: '800', letterSpacing: -.6, fontVariant: ['tabular-nums'] },
  input: { color: ink, fontSize: 16, minHeight: 48, backgroundColor: travel.surface, borderColor: rule, borderWidth: 1, borderRadius: 15, paddingHorizontal: 12 },
  track: { height: 6, backgroundColor: rule, borderRadius: 4 },
  bar: { height: 6, backgroundColor: travel.pine, borderRadius: 4 },
  card: { borderRadius: 24, backgroundColor: paper, borderColor: rule, borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { flexDirection: 'row', alignItems: 'center', backgroundColor: travel.mint, paddingHorizontal: 10, borderRadius: 18, minHeight: 44, gap: 4, maxWidth: '100%' },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  touch: { minHeight: 44 },
  done: { textDecorationLine: 'line-through', color: muted },
});
