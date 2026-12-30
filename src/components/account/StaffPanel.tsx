import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { currentLocale, t, tn, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { ageLabel } from '../../services/age';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { staff, type StaffAction, type StaffBusiness, type StaffEntry, type StaffFlag, type StaffHome, type StaffPerson, type StaffUser } from '../../services/social/accounts';
import { BusinessCard } from '../business/BusinessCard';
import { Pressable } from '../Pressable';
import { ProfilePortrait } from '../profile/ProfileIdentity';
import { TabEmpty } from '../profile/ProfileParts';
import { PersonProfileSheet } from '../social/PersonProfileSheet';
import { TravelButton, TravelPanel, TravelTabs, travel } from '../TravelUI';

/**
 * YÖNETİM (30 Aralık 2026, Ayarlar › Yönetim): yalnız yetki verilen hesapta görünür. Moderatör şikâyet edilen içeriğe bakar;
 * yönetici ayrıca işletme başvurularını onaylar, kişi arar ve hesap kapatır. Özel mesajlar burada açılmaz, yönetim
 * konsolunda kalır. Yetkiyi sunucu her istekte yeniden denetler, bu ekran yalnız arayüzdür.
 */
const tabNames = { flags: 'Şikâyetler', business: 'İşletmeler', users: 'Kişiler', log: 'Geçmiş' } as const;
type Tab = keyof typeof tabNames;
const banReasons = ['Spam ya da reklam', 'Taciz ya da nefret söylemi', 'Uygunsuz içerik', 'Sahte hesap'];
const refusals = ['Bilgiler eksik ya da hatalı', 'İşletme doğrulanamadı', 'Uygunsuz içerik'];
/** Uygulamanın kendi yazdığı genel nedenler: içeriğin türünü söyler, bilgi vermez. */
const plainReasons = new Set(['kişi', 'yorum', 'yer fotoğrafı', 'grup', 'gönderi', 'buluşma', 'mesaj']);
const kindNames: Record<string, string> = { post: 'Gönderi', photo: 'Yer fotoğrafı', comment: 'Yorum', reply: 'Yorum', group: 'Grup', event: 'Buluşma', user: 'Profil' };
const failure = (problem: unknown) => Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));

export function StaffPanel() {
  const [home, setHome] = useState<StaffHome>();
  const [failed, setFailed] = useState<string>();
  const [tab, setTab] = useState<Tab>('flags');
  const [person, setPerson] = useState<SocialPerson | null>(null);
  const load = useCallback((signal?: AbortSignal) => staff.home(signal).then((next) => { setHome(next); setFailed(undefined); })
    .catch((problem: unknown) => { if (!signal?.aborted) setFailed(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); }), []);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  if (!home) return failed ? <TabEmpty icon="cloud-offline-outline" title={t('Bağlantı kurulamadı')} body={failed} action={t('Tekrar dene')} actionIcon="refresh" onAction={() => { void load(); }} />
    : <ActivityIndicator color={travel.pine} style={styles.spinner} />;
  const admin = home.role === 'admin', counts = home.counts;
  const tabs = (admin ? ['flags', 'business', 'users', 'log'] : ['flags', 'log']) as Tab[];
  const open = (next: StaffPerson) => { haptics.selection(); setPerson({ ...next, bio: null }); };
  const refresh = () => { void load(); };
  const numbers: ReadonlyArray<{ label: string; value?: number }> = admin
    ? [{ label: 'Bugün açan', value: counts.active }, { label: 'Haftalık yeni kişi', value: counts.users_week }, { label: 'Haftalık gönderi', value: counts.posts_week }, { label: 'Toplam kişi', value: counts.users }] : [];
  return <>
    {numbers.length ? <TravelPanel style={styles.numbers}>{numbers.map((item) => <View key={item.label} style={styles.number} accessible>
      <Text style={styles.numberValue} numberOfLines={1} adjustsFontSizeToFit>{(item.value ?? 0).toLocaleString(currentLocale())}</Text><Text style={styles.numberLabel} numberOfLines={2}>{t(item.label)}</Text>
    </View>)}</TravelPanel> : null}
    <TravelTabs values={tabs} value={tab} onChange={(next) => { haptics.selection(); setTab(next); }}
      labels={Object.fromEntries(tabs.map((id) => [id, t(tabNames[id]) + (id === 'flags' && counts.flags ? ' ' + counts.flags : id === 'business' && counts.business ? ' ' + counts.business : '')])) as Record<Tab, string>} />
    {tab === 'flags' ? <Flags admin={admin} messages={counts.messages} onPerson={open} onChange={refresh} />
      : tab === 'business' ? <Businesses onPerson={open} onChange={refresh} /> : tab === 'users' ? <People onPerson={open} /> : <History />}
    <PersonProfileSheet person={person} onClose={() => setPerson(null)} />
  </>;
}

/** Listeyi yükler; satır işlenince listeden çıkar. */
function useRows<T>(read: (signal?: AbortSignal) => Promise<{ rows: T[] }>) {
  const [rows, setRows] = useState<T[]>();
  const [error, setError] = useState<string>();
  const reader = useRef(read);
  reader.current = read;
  const load = useCallback((signal?: AbortSignal) => { setError(undefined);
    return reader.current(signal).then((next) => setRows(next.rows)).catch((problem: unknown) => { if (!signal?.aborted) setError(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); }); }, []);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const state = rows ? undefined : error ? <TabEmpty icon="cloud-offline-outline" title={t('Bağlantı kurulamadı')} body={error} action={t('Tekrar dene')} actionIcon="refresh" onAction={() => { void load(); }} />
    : <ActivityIndicator color={travel.pine} style={styles.spinner} />;
  return { rows: rows ?? [], setRows, load, state };
}

function banPerson(person: StaffPerson, done: () => void) {
  Alert.alert(t('{name} hesabı kapatılsın mı?', { name: person.name }), t('Kişi giriş yapamaz, paylaşımları görünmez. Nedenini seç.'), [
    ...banReasons.map((reason) => ({ text: t(reason), style: 'destructive' as const, onPress: () => { void staff.act('ban', 'user:' + person.id, reason).then(() => { haptics.success(); done(); }).catch(failure); } })),
    { text: t('Vazgeç'), style: 'cancel' as const },
  ]);
}

function Flags({ admin, messages, onPerson, onChange }: { admin: boolean; messages: number; onPerson: (person: StaffPerson) => void; onChange: () => void }) {
  const { rows, setRows, state } = useRows<StaffFlag>((signal) => staff.flags(0, signal));
  const [busy, setBusy] = useState<string>();
  async function act(row: StaffFlag, action: StaffAction) {
    setBusy(row.target);
    try { await staff.act(action, row.target); haptics.success(); setRows((list) => list?.filter((item) => item.target !== row.target)); onChange(); }
    catch (problem) { failure(problem); } finally { setBusy(undefined); }
  }
  const remove = (row: StaffFlag) => Alert.alert(t('İçerik kaldırılsın mı?'), t('Bütün kullanıcılardan silinir, geri alınamaz.'), [
    { text: t('Vazgeç'), style: 'cancel' }, { text: t('Kaldır'), style: 'destructive', onPress: () => { void act(row, 'delete'); } }]);
  const note = messages ? <View style={styles.note}><Ionicons name="lock-closed-outline" size={18} color={travel.pine} /><Text style={styles.noteText}>{tn('{n} özel mesaj şikâyeti yalnız yönetim konsolunda açılır.', messages)}</Text></View> : null;
  if (state) return state;
  if (!rows.length) return <>{note}<TabEmpty icon="checkmark-done-outline" title={t('Bekleyen şikâyet yok')} body={t('Yeni bir şikâyet gelince burada görünür.')} /></>;
  return <>{note}{rows.map((row) => {
    const kind = row.target.split(':')[0], reasons = row.reasons.filter((reason) => !plainReasons.has(reason));
    return <TravelPanel key={row.target} style={styles.card}>
      <View style={styles.cardTop}><Text style={styles.kind}>{t(kindNames[kind] ?? 'Gönderi')}</Text><Text style={styles.age}>{tn('{n} şikâyet', row.reports)} · {ageLabel(row.createdAt)}</Text></View>
      {row.person ? <PersonLine person={row.person} onPress={() => onPerson(row.person!)} /> : null}
      {row.title || row.text ? <View style={styles.quote}>{row.title ? <Text style={styles.quoteTitle}>{row.title}</Text> : null}{row.text ? <Text style={styles.quoteText} numberOfLines={8}>{row.text}</Text> : null}</View> : null}
      {row.photo && kind !== 'user' ? <Image source={{ uri: row.photo }} style={styles.photo} resizeMode="cover" accessible={false} /> : null}
      {!row.person && !row.text && !row.title ? <Text style={styles.quoteText}>{t('Bu içerik zaten silinmiş.')}</Text> : null}
      {reasons.length ? <Text style={styles.reasons}>{reasons.map((reason) => tx(reason)).join(' · ')}</Text> : null}
      <View style={styles.buttons}>
        <Choice icon="checkmark" label={t('Sorun yok')} busy={busy === row.target} onPress={() => { void act(row, 'dismiss'); }} />
        {kind !== 'user' ? <Choice bad icon="trash-outline" label={t('Kaldır')} busy={busy === row.target} onPress={() => remove(row)} /> : null}
        {admin && row.person && !row.banned ? <Choice bad icon="ban-outline" label={t('Hesabı kapat')} busy={busy === row.target}
          onPress={() => banPerson(row.person!, () => { setRows((list) => list?.map((item) => item.person?.id === row.person!.id ? { ...item, banned: true } : item)); onChange(); })} /> : null}
      </View>
      {row.banned ? <Text style={styles.age}>{t('Bu hesap kapatıldı.')}</Text> : null}
    </TravelPanel>;
  })}</>;
}

function Businesses({ onPerson, onChange }: { onPerson: (person: StaffPerson) => void; onChange: () => void }) {
  const { rows, setRows, state } = useRows<StaffBusiness>((signal) => staff.business(signal));
  const [busy, setBusy] = useState<string>();
  async function review(row: StaffBusiness, approve: boolean, note?: string) {
    setBusy(row.person.id);
    try { await staff.review(row.person.id, approve, note); haptics.success(); setRows((list) => list?.filter((item) => item.person.id !== row.person.id)); onChange(); }
    catch (problem) { failure(problem); } finally { setBusy(undefined); }
  }
  if (state) return state;
  if (!rows.length) return <TabEmpty icon="storefront-outline" title={t('Bekleyen başvuru yok')} body={t('İşletmeler başvurunca burada incelersin.')} />;
  return <>{rows.map((row) => <View key={row.person.id} style={styles.review}>
    <PersonLine person={row.person} onPress={() => onPerson(row.person)} detail={ageLabel(row.updatedAt)} />
    <BusinessCard business={row} />
    <View style={styles.buttons}>
      <Choice icon="checkmark" label={t('Onayla')} primary busy={busy === row.person.id} onPress={() => { void review(row, true); }} />
      <Choice bad icon="close" label={t('Geri çevir')} busy={busy === row.person.id} onPress={() => Alert.alert(t('Neden onaylanmadı?'), t('Bu yazı işletmeye gösterilir.'), [
        ...refusals.map((reason) => ({ text: t(reason), onPress: () => { void review(row, false, reason); } })), { text: t('Vazgeç'), style: 'cancel' as const }])} />
    </View>
  </View>)}</>;
}

function People({ onPerson }: { onPerson: (person: StaffPerson) => void }) {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<StaffUser[]>();
  const text = query.trim();
  useEffect(() => {
    if (text.length < 2) { setRows(undefined); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => { staff.users(text, controller.signal).then((next) => setRows(next.rows)).catch((problem) => { if (!controller.signal.aborted) failure(problem); }); }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text]);
  const mark = (id: string, banned: string | null) => setRows((list) => list?.map((item) => item.person.id === id ? { ...item, banned } : item));
  return <>
    <View style={styles.search}><Ionicons name="search" size={18} color={travel.muted} />
      <TextInput value={query} onChangeText={setQuery} placeholder={t('Ad ya da kullanıcı adı')} placeholderTextColor={travel.faint} accessibilityLabel={t('Ad ya da kullanıcı adı')} autoCapitalize="none" autoCorrect={false} maxLength={60} style={styles.searchInput} /></View>
    {rows && !rows.length ? <Text style={styles.centerText}>{t('Bu adda kimse yok.')}</Text> : null}
    {rows?.map((row) => <TravelPanel key={row.person.id} style={styles.card}>
      <PersonLine person={row.person} onPress={() => onPerson(row.person)} detail={row.role ? t('Orvian ekibi') : undefined} />
      {row.banned ? <Text style={styles.reasons}>{t('Kapatıldı')}: {tx(row.banned)}</Text> : null}
      {row.role ? null : row.banned ? <TravelButton secondary title={t('Hesabı yeniden aç')} icon="lock-open-outline" onPress={() => { void staff.act('unban', 'user:' + row.person.id).then(() => { haptics.success(); mark(row.person.id, null); }).catch(failure); }} />
        : <View style={styles.buttons}><Choice bad icon="ban-outline" label={t('Hesabı kapat')} onPress={() => banPerson(row.person, () => mark(row.person.id, ''))} /></View>}
    </TravelPanel>)}
  </>;
}

const actionNames: Record<string, { icon: IconName; label: string }> = {
  delete: { icon: 'trash-outline', label: 'İçerik kaldırıldı' }, dismiss: { icon: 'checkmark', label: 'Şikâyet kapatıldı' }, ban: { icon: 'ban-outline', label: 'Hesap kapatıldı' },
  unban: { icon: 'lock-open-outline', label: 'Hesap yeniden açıldı' }, 'approve-business': { icon: 'storefront-outline', label: 'İşletme onaylandı' }, 'reject-business': { icon: 'close', label: 'İşletme geri çevrildi' },
};
function History() {
  const { rows, state } = useRows<StaffEntry>((signal) => staff.log(signal));
  if (state) return state;
  if (!rows.length) return <TabEmpty icon="time-outline" title={t('Henüz işlem yok')} body={t('Uygulamadan yapılan denetim işlemleri burada listelenir.')} />;
  return <TravelPanel style={styles.list}>{rows.map((row, index) => { const item = actionNames[row.action] ?? { icon: 'ellipse-outline' as IconName, label: row.action };
    return <View key={row.id} style={[styles.entry, index > 0 && styles.rule]}>
      <Ionicons name={item.icon} size={20} color={travel.pine} />
      <View style={styles.flex}><Text style={styles.name}>{t(item.label)}</Text><Text style={styles.age}>{[row.by, t(kindNames[row.target.split(':')[0]] ?? ''), ageLabel(row.createdAt)].filter(Boolean).join(' · ')}</Text></View>
    </View>; })}</TravelPanel>;
}

function PersonLine({ person, detail, onPress }: { person: StaffPerson; detail?: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityHint={t('Profili açar')} onPress={onPress} style={({ pressed }) => [styles.person, pressed && styles.pressed]}>
    <ProfilePortrait name={person.name} uri={person.avatar} accent={travel.accent} size={40} rim={0} />
    <View style={styles.flex}><Text style={styles.name} numberOfLines={1}>{person.name}</Text><Text style={styles.age} numberOfLines={1}>{['@' + person.handle, detail].filter(Boolean).join(' · ')}</Text></View>
    <Ionicons name="chevron-forward" size={18} color={travel.muted} />
  </Pressable>;
}

function Choice({ icon, label, primary, bad, busy, onPress }: { icon: IconName; label: string; primary?: boolean; bad?: boolean; busy?: boolean; onPress: () => void }) {
  const color = primary ? travel.inverse : bad ? '#9A392D' : travel.pine;
  return <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={onPress} style={({ pressed }) => [styles.choice, primary && styles.primary, bad && styles.bad, (pressed || busy) && styles.pressed]}>
    <Ionicons name={icon} size={17} color={color} /><Text style={[styles.choiceText, { color }]} numberOfLines={2}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  spinner: { paddingVertical: 60 },
  numbers: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 14, borderRadius: 24 },
  number: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  numberValue: { color: travel.ink, fontSize: 22, lineHeight: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  numberLabel: { color: travel.muted, fontSize: 12, lineHeight: 15, fontWeight: '600', textAlign: 'center' },
  note: { flexDirection: 'row', gap: 9, padding: 13, borderRadius: 18, borderCurve: 'continuous', backgroundColor: travel.mint },
  noteText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 19 },
  card: { padding: 15, gap: 11, borderRadius: 24 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  kind: { color: travel.pine, fontSize: 14, fontWeight: '800' },
  age: { flexShrink: 1, color: travel.muted, fontSize: 13.5, lineHeight: 18 },
  person: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 11 },
  name: { color: travel.ink, fontSize: 15.5, lineHeight: 21, fontWeight: '700' },
  quote: { gap: 3, paddingStart: 12, borderStartWidth: 3, borderColor: travel.line },
  quoteTitle: { color: travel.ink, fontSize: 15.5, lineHeight: 21, fontWeight: '700' },
  quoteText: { color: travel.ink, fontSize: 15, lineHeight: 21 },
  photo: { width: '100%', height: 190, borderRadius: 18, backgroundColor: travel.mint },
  reasons: { color: '#9A392D', fontSize: 14, lineHeight: 19, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: 8 },
  choice: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 23, borderCurve: 'continuous', backgroundColor: travel.mint },
  primary: { backgroundColor: travel.pine },
  bad: { backgroundColor: '#FDECEC' },
  choiceText: { flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
  review: { gap: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, paddingHorizontal: 15, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  searchInput: { flex: 1, paddingVertical: 12, color: travel.ink, fontSize: 16 },
  centerText: { color: travel.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingVertical: 20 },
  list: { paddingHorizontal: 15, paddingVertical: 4, borderRadius: 24 },
  entry: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
});
