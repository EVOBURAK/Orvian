import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useMemo, useState } from 'react';
import { Alert, Image, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { ActionButton, Choice, GlassCard, IconButton, ui } from '../components/ScreenKit';
import { useDiscovery } from '../context/DiscoveryContext';
import { haptics } from '../services/haptics';
import { deletePhoto, storePhoto } from '../services/localPhotos';
import { colors, radius, spacing } from '../theme';
import { useHerePoint } from './daylight';
import { newId, useStored } from './storage';
import { Field, toolStyles } from './ui';

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

/* 10 ─ Seyahat günlüğü */
const moods = [
  { id: 'great', label: 'Harika', emoji: '🤩' }, { id: 'good', label: 'Güzel', emoji: '😊' }, { id: 'calm', label: 'Huzurlu', emoji: '😌' },
  { id: 'tired', label: 'Yorgun', emoji: '🥱' }, { id: 'meh', label: 'Fena değil', emoji: '😐' },
] as const;
type Entry = { id: string; date: string; title: string; text: string; mood: typeof moods[number]['id']; place: string; photoUri?: string };

export function JournalTool() {
  const here = useHerePoint();
  const [entries, setEntries] = useStored<Entry[]>('journal', []);
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [mood, setMood] = useState<Entry['mood']>('good');
  const [photo, setPhoto] = useState<string>();

  async function pick() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.75 });
      if (!result.canceled && result.assets[0]?.uri) setPhoto(result.assets[0].uri);
    } catch {
      Alert.alert('Fotoğraflar açılamadı', 'Ayarlar’dan fotoğraf iznini kontrol et.');
    }
  }

  function save() {
    if (!text.trim() && !title.trim()) return;
    let stored: string | undefined;
    try { stored = photo ? storePhoto(photo) : undefined; } catch { stored = undefined; }
    haptics.success();
    setEntries([{ id: newId(), date: new Date().toISOString(), title: title.trim() || 'Bugün', text: text.trim(), mood, place: here.label, photoUri: stored }, ...entries]);
    setTitle(''); setText(''); setPhoto(undefined); setWriting(false);
  }

  return <View style={toolStyles.stack}>
    {writing ? <GlassCard style={toolStyles.card}>
      <View style={toolStyles.chips}>{moods.map((item) => <Choice key={item.id} label={item.emoji + ' ' + item.label} selected={mood === item.id} onPress={() => setMood(item.id)} />)}</View>
      <Field label="Başlık" value={title} onChangeText={setTitle} />
      <Field label="Bugün neler gördün, ne hissettin?" value={text} onChangeText={setText} multiline />
      {photo ? <Image source={{ uri: photo }} style={styles.photo} /> : null}
      <View style={toolStyles.row}>
        <IconButton icon="image-outline" label="Fotoğraf ekle" onPress={() => { void pick(); }} />
        <Text style={[ui.muted, ui.flex]}>📍 {here.label}</Text>
      </View>
      <ActionButton title="Günlüğe kaydet" icon="checkmark" onPress={save} />
    </GlassCard> : <ActionButton title="Yeni sayfa yaz" icon="create-outline" onPress={() => setWriting(true)} />}
    {entries.length ? null : <Text style={ui.muted}>Gezilerinden kısa notlar ve fotoğraflar biriktir. Hepsi bu cihazda kalır.</Text>}
    {entries.map((entry) => <GlassCard key={entry.id} style={toolStyles.card}>
      {entry.photoUri ? <Image source={{ uri: entry.photoUri }} style={styles.photo} /> : null}
      <View style={toolStyles.row}>
        <Text style={styles.emoji}>{moods.find((item) => item.id === entry.mood)?.emoji}</Text>
        <View style={ui.flex}><Text style={ui.itemTitle}>{entry.title}</Text><Text style={ui.muted}>{dateLabel(entry.date)} · {entry.place}</Text></View>
        <IconButton icon="share-outline" label="Paylaş" onPress={() => { void Share.share({ message: entry.title + '\n' + dateLabel(entry.date) + ' · ' + entry.place + '\n\n' + entry.text }); }} />
        <IconButton icon="trash-outline" label="Sil" onPress={() => Alert.alert('Bu sayfa silinsin mi?', undefined, [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Sil', style: 'destructive', onPress: () => { if (entry.photoUri) deletePhoto(entry.photoUri); setEntries(entries.filter((item) => item.id !== entry.id)); } },
        ])} />
      </View>
      {entry.text ? <Text style={styles.body}>{entry.text}</Text> : null}
    </GlassCard>)}
  </View>;
}

/* 11 ─ Rezervasyon cüzdanı */
const bookingTypes = [
  { id: 'flight', label: 'Uçak', icon: 'airplane-outline' }, { id: 'bus', label: 'Otobüs', icon: 'bus-outline' },
  { id: 'train', label: 'Tren', icon: 'train-outline' }, { id: 'hotel', label: 'Konaklama', icon: 'bed-outline' },
  { id: 'car', label: 'Araç', icon: 'car-outline' }, { id: 'event', label: 'Etkinlik', icon: 'ticket-outline' },
] as const;
type Booking = { id: string; type: typeof bookingTypes[number]['id']; title: string; date: string; time: string; code: string; note: string };

export function WalletTool() {
  const [items, setItems] = useStored<Booking[]>('wallet', []);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Omit<Booking, 'id'>>({ type: 'flight', title: '', date: '', time: '', code: '', note: '' });
  const sorted = useMemo(() => [...items].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), [items]);
  const today = new Date().toISOString().slice(0, 10);

  function save() {
    if (!draft.title.trim()) return;
    if (draft.date && !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) { Alert.alert('Tarih biçimi', 'Tarihi YYYY-AA-GG biçiminde yaz (ör. 2026-12-24).'); return; }
    haptics.success();
    setItems([...items, { id: newId(), ...draft, title: draft.title.trim() }]);
    setDraft({ type: 'flight', title: '', date: '', time: '', code: '', note: '' });
    setAdding(false);
  }

  return <View style={toolStyles.stack}>
    {adding ? <GlassCard style={toolStyles.card}>
      <View style={toolStyles.chips}>{bookingTypes.map((item) => <Choice key={item.id} icon={item.icon} label={item.label} selected={draft.type === item.id} onPress={() => setDraft({ ...draft, type: item.id })} />)}</View>
      <Field label="Başlık (ör. İstanbul → Antalya)" value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} />
      <View style={toolStyles.row}>
        <View style={ui.flex}><Field label="Tarih (YYYY-AA-GG)" value={draft.date} onChangeText={(date) => setDraft({ ...draft, date })} keyboardType="numbers-and-punctuation" /></View>
        <View style={ui.flex}><Field label="Saat (ör. 09:40)" value={draft.time} onChangeText={(time) => setDraft({ ...draft, time })} keyboardType="numbers-and-punctuation" /></View>
      </View>
      <Field label="Rezervasyon / PNR kodu" value={draft.code} onChangeText={(code) => setDraft({ ...draft, code: code.toUpperCase() })} autoCapitalize="characters" />
      <Field label="Not (koltuk, terminal, adres…)" value={draft.note} onChangeText={(note) => setDraft({ ...draft, note })} />
      <ActionButton title="Cüzdana ekle" icon="add" onPress={save} />
    </GlassCard> : <ActionButton title="Rezervasyon ekle" icon="add" onPress={() => setAdding(true)} />}
    {items.length ? null : <Text style={ui.muted}>Uçak, otobüs, otel ve etkinlik rezervasyonlarını tek yerde tut. Kimlik veya kart numarası yazma; yalnızca rezervasyon kodu yeterli.</Text>}
    {sorted.map((item) => {
      const meta = bookingTypes.find((entry) => entry.id === item.type)!;
      const past = item.date && item.date < today;
      return <GlassCard key={item.id} style={toolStyles.card}>
        <View style={toolStyles.row}>
          <View style={styles.ticketIcon}><Ionicons name={meta.icon} size={20} color={colors.onDark} /></View>
          <View style={ui.flex}>
            <Text style={[ui.itemTitle, past && styles.pastText]}>{item.title}</Text>
            <Text style={ui.muted}>{[past ? 'Geçti' : '', item.date ? new Date(item.date + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }) : '', item.time].filter(Boolean).join(' · ') || meta.label}</Text>
          </View>
          <IconButton icon="trash-outline" label="Sil" onPress={() => setItems(items.filter((entry) => entry.id !== item.id))} />
        </View>
        {item.code ? <View style={styles.code}><Text style={styles.codeLabel}>KOD</Text><Text selectable style={styles.codeValue}>{item.code}</Text></View> : null}
        {item.note ? <Text style={ui.muted}>{item.note}</Text> : null}
      </GlassCard>;
    })}
  </View>;
}

/* 4 ─ Akıllı bavul listesi */
const styles4 = ['Şehir', 'Doğa & yürüyüş', 'Deniz', 'Kış', 'İş'] as const;
type PackItem = { id: string; label: string; done: boolean; group: string };

function generate(days: number, style: typeof styles4[number]): PackItem[] {
  const n = Math.max(1, Math.min(days, 7));
  const list: Array<[string, string]> = [
    ['Belgeler', 'Kimlik / pasaport'], ['Belgeler', 'Rezervasyon kodları'], ['Belgeler', 'Kart ve biraz nakit'],
    ['Elektronik', 'Telefon şarj aleti'], ['Elektronik', 'Taşınabilir şarj'], ['Elektronik', 'Kulaklık'],
    ['Kıyafet', n + ' takım iç çamaşırı ve çorap'], ['Kıyafet', Math.ceil(n * 0.7) + ' tişört'], ['Kıyafet', 'Rahat yürüyüş ayakkabısı'],
    ['Bakım', 'Diş fırçası ve macun'], ['Bakım', 'Kişisel ilaçlar'], ['Bakım', 'Güneş kremi'],
  ];
  if (style === 'Şehir') list.push(['Kıyafet', 'Akşam için şık bir kıyafet'], ['Diğer', 'Katlanır şemsiye'], ['Diğer', 'Küçük sırt çantası']);
  if (style === 'Doğa & yürüyüş') list.push(['Ekipman', 'Su matarası'], ['Ekipman', 'Kafa lambası'], ['Kıyafet', 'Yağmurluk'], ['Kıyafet', 'Polar / ince mont'], ['Bakım', 'İlk yardım çantası'], ['Ekipman', 'Atıştırmalık']);
  if (style === 'Deniz') list.push(['Kıyafet', 'Mayo (2 adet)'], ['Ekipman', 'Plaj havlusu'], ['Kıyafet', 'Şapka ve güneş gözlüğü'], ['Kıyafet', 'Terlik'], ['Bakım', 'Güneş sonrası losyon']);
  if (style === 'Kış') list.push(['Kıyafet', 'Mont'], ['Kıyafet', 'Bere, eldiven, atkı'], ['Kıyafet', 'Termal içlik'], ['Bakım', 'Dudak kremi']);
  if (style === 'İş') list.push(['Kıyafet', Math.ceil(n * 0.8) + ' gömlek'], ['Elektronik', 'Dizüstü ve şarj aleti'], ['Belgeler', 'Kartvizit']);
  if (days > 4) list.push(['Bakım', 'Küçük çamaşır deterjanı']);
  return list.map(([group, label]) => ({ id: newId(), group, label, done: false }));
}

export function PackingTool() {
  const [state, setState] = useStored('packing', { days: 3, style: 'Şehir' as typeof styles4[number], items: [] as PackItem[] });
  const groups: string[] = Array.from(new Set<string>(state.items.map((item: PackItem) => item.group)));
  const done = state.items.filter((item) => item.done).length;
  return <View style={toolStyles.stack}>
    <GlassCard style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>GEZİ TÜRÜ</Text>
      <View style={toolStyles.chips}>{styles4.map((item) => <Choice key={item} label={item} selected={state.style === item} onPress={() => setState({ ...state, style: item })} />)}</View>
      <Text style={toolStyles.eyebrow}>KAÇ GÜN?</Text>
      <View style={toolStyles.row}>
        <IconButton icon="remove" label="Bir gün azalt" onPress={() => setState({ ...state, days: Math.max(1, state.days - 1) })} />
        <Text style={styles.days}>{state.days}</Text>
        <IconButton icon="add" label="Bir gün ekle" onPress={() => setState({ ...state, days: Math.min(30, state.days + 1) })} />
        <View style={ui.flex} />
      </View>
      <ActionButton title={state.items.length ? 'Listeyi yeniden oluştur' : 'Listemi oluştur'} icon="sparkles-outline" onPress={() => { haptics.success(); setState({ ...state, items: generate(state.days, state.style) }); }} />
    </GlassCard>
    {state.items.length ? <Text style={ui.muted}>{done} / {state.items.length} hazır</Text> : null}
    {groups.map((group) => <View key={group} style={styles.group}>
      <Text style={toolStyles.eyebrow}>{group.toLocaleUpperCase('tr-TR')}</Text>
      {state.items.filter((item) => item.group === group).map((item) => <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}
        onPress={() => { haptics.selection(); setState({ ...state, items: state.items.map((entry) => entry.id === item.id ? { ...entry, done: !entry.done } : entry) }); }} style={styles.check}>
        <Ionicons name={item.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={item.done ? colors.green : colors.muted} />
        <Text style={[styles.checkText, item.done && styles.checkDone]}>{item.label}</Text>
      </Pressable>)}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  emoji: { fontSize: 26 },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  pastText: { color: colors.muted },
  ticketIcon: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenDark },
  code: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
  codeLabel: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 1 },
  codeValue: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: 2 },
  days: { minWidth: 40, textAlign: 'center', fontSize: 28, fontWeight: '800', color: colors.ink },
  group: { gap: 2 },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  checkText: { flex: 1, fontSize: 15, color: colors.ink },
  checkDone: { color: colors.muted, textDecorationLine: 'line-through' },
});
