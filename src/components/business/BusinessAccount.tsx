import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { dual, pin } from '../../appearance/darkColors';
import { useSocial } from '../../context/SocialContext';
import { currentLocale, t, tx } from '../../i18n';
import { shortDate } from '../../i18n/dates';
import type { IconName } from '../../icons';
import { Alert } from '../../services/appAlert';
import { getLocationInTurkey, isAbroad } from '../../services/currentLocation';
import { reverseAddress, searchAddresses, type LocationResult } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import type { SponsorEvent } from '../../services/sponsorStats';
import { businessKinds, loadBusiness, publish, removeBusiness, saveBusiness, type BusinessDraft, type BusinessKind, type BusinessReport, type BusinessStats, type MyBusiness } from '../../services/social/accounts';
import { SignInPrompt } from '../account/SignInPrompt';
import { CountUp } from '../Flourish';
import { GroupField } from '../groups/GroupParts';
import { JellyGlyph, JellyIcon } from '../JellyIcon';
import { Pressable } from '../Pressable';
import { SponsorForm } from '../sponsor/SponsorForm';
import { TravelButton, TravelPanel, travel } from '../TravelUI';
import { BusinessCard } from './BusinessCard';

/**
 * İŞLETME HESABI (30 Aralık 2026, Ayarlar › İşletme hesabı): başvuru, inceleme durumu, onaylanınca son 30 günün sayıları.
 * Hesap ücretsizdir. Haritada öne çıkmak ayrı bir iştir: uygulamada satılmaz, başvuru gönderilir (SponsorForm).
 */
export function BusinessAccount() {
  const social = useSocial();
  const [report, setReport] = useState<BusinessReport>();
  const [failed, setFailed] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [promote, setPromote] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ready = social.status === 'ready';
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setFailed(undefined);
    loadBusiness(controller.signal).then((next) => { setReport(next); publish(next.business); })
      .catch((problem: unknown) => { if (!controller.signal.aborted) setFailed(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); });
    return () => controller.abort();
  }, [attempt, ready]);

  if (social.status === 'guest') return <SignInPrompt icon="storefront-outline" title={t('İşletmeni Orvian’da aç')} detail={t('İşletme hesabı için önce giriş yap ya da hesap aç.')} />;
  if (failed) return <View style={styles.center}><Text style={styles.body}>{failed}</Text><TravelButton secondary title={t('Tekrar dene')} icon="refresh" onPress={() => setAttempt((value) => value + 1)} /></View>;
  if (!report) return <ActivityIndicator color={travel.pine} style={styles.spinner} />;
  const business = report.business;

  function saved(next: MyBusiness) {
    haptics.success();
    setReport((current) => ({ ...current, business: next }));
    setEditing(false);
  }
  function remove() {
    Alert.alert(t('İşletme hesabı kapatılsın mı?'), t('İşletme kartın ve sayıların silinir. Kişisel hesabın ve paylaşımların durur.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Kapat'), style: 'destructive', onPress: () => { void removeBusiness().then(() => { haptics.success(); setReport({ business: null }); })
        .catch((problem: unknown) => Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'))); } },
    ]);
  }

  if (editing) return <BusinessForm initial={business ?? undefined} onSaved={saved} onCancel={() => setEditing(false)} />;
  if (promote && business) return <>
    <TravelButton secondary title={t('Sayılarına dön')} icon="chevron-back" onPress={() => setPromote(false)} />
    <SponsorForm initial={{ name: business.name, contact: business.phone ?? '', city: business.address ?? '' }} onSent={() => setPromote(false)} />
  </>;
  if (!business) return <Intro onStart={() => { haptics.selection(); setEditing(true); }} />;

  const pending = business.status === 'pending', rejected = business.status === 'rejected';
  return <>
    {pending || rejected ? <View style={[styles.notice, rejected && styles.noticeBad]}>
      <Ionicons name={rejected ? 'alert-circle' : 'time'} size={24} color={rejected ? danger : travel.pine} />
      <View style={styles.flex}>
        <Text style={styles.noticeTitle}>{t(rejected ? 'Başvurun onaylanmadı' : 'Başvurun inceleniyor')}</Text>
        <Text style={styles.body}>{rejected ? tx(business.note ?? '') : t('Onaylanınca bildirim göndeririz. O zamana kadar kartını yalnız sen görürsün.')}</Text>
      </View>
    </View> : null}
    {report.stats ? <Numbers title={t('Son 30 gün')} stats={report.stats} views={t('Profil görüntüleme')} /> : null}
    {report.place ? <Numbers title={t('Haritada: {name}', { name: report.place.name })} stats={report.place.stats} views={t('Haritada görülme')}
      note={report.place.endsAt ? t('Yayın {date} tarihinde bitiyor', { date: shortDate(new Date(report.place.endsAt)) }) : undefined} /> : null}
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{t(pending || rejected ? 'Kartının önizlemesi' : 'Profilindeki kartın')}</Text>
      <BusinessCard business={business} />
    </View>
    <TravelButton title={t(rejected ? 'Düzelt ve yeniden gönder' : 'Bilgileri düzenle')} icon="create-outline" onPress={() => { haptics.selection(); setEditing(true); }} />
    {business.status === 'approved' && !report.place ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setPromote(true); }} style={({ pressed }) => [styles.promote, pressed && styles.pressed]}>
      <JellyIcon name="Announce" size={38} />
      <View style={styles.flex}><Text style={styles.noticeTitle}>{t('Haritada öne çık')}</Text><Text style={styles.body}>{t('Yakınından geçen gezginler işletmeni haritada görsün. Teklif iste, sana dönelim.')}</Text></View>
      <Ionicons name="chevron-forward" size={19} color={travel.muted} />
    </Pressable> : null}
    <Pressable accessibilityRole="button" onPress={remove} style={({ pressed }) => [styles.remove, pressed && styles.pressed]}><Text style={styles.removeText}>{t('İşletme hesabını kapat')}</Text></Pressable>
  </>;
}

const danger = '#9A392D';
const benefits: ReadonlyArray<{ icon: IconName; title: string; detail: string }> = [
  { icon: 'storefront-outline', title: 'İşletme kartı', detail: 'Adın, adresin, saatlerin ve onaylı işletme işareti profilinde durur.' },
  { icon: 'navigate-outline', title: 'Tek dokunuşla ulaşma', detail: 'Gezginler yol tarifi alır, seni arar ya da siteni açar.' },
  { icon: 'stats-chart-outline', title: 'Günlük sayılar', detail: 'Kaç kişinin baktığını, aradığını ve yola çıktığını görürsün.' },
];
function Intro({ onStart }: { onStart: () => void }) {
  return <>
    <View style={styles.hero}>
      <JellyIcon name="ShoppingBag" size={84} />
      <Text accessibilityRole="header" style={styles.heroTitle}>{t('İşletmeni Orvian’da aç')}</Text>
      <Text style={[styles.body, styles.centerText]}>{t('Restoran, otel, mağaza ya da rehbersen gezginler seni kolayca bulsun. Ücretsiz.')}</Text>
    </View>
    <TravelPanel style={styles.benefits}>
      {benefits.map((item, index) => <View key={item.title} style={[styles.benefit, index > 0 && styles.rule]}>
        <JellyGlyph name={item.icon} size={23} color={travel.pine} />
        <View style={styles.flex}><Text style={styles.noticeTitle}>{t(item.title)}</Text><Text style={styles.body}>{t(item.detail)}</Text></View>
      </View>)}
    </TravelPanel>
    <TravelButton title={t('İşletme profili oluştur')} icon="add" onPress={onStart} />
    <Text style={styles.foot}>{t('Kişisel hesabın aynı kalır, istediğin zaman geri dönersin.')}</Text>
  </>;
}

/* ───────────── Sayılar ───────────── */
function Numbers({ title, stats, views, note }: { title: string; stats: BusinessStats; views: string; note?: string }) {
  const [event, setEvent] = useState<SponsorEvent>('view');
  const [day, setDay] = useState<number>();
  const metrics: ReadonlyArray<{ id: SponsorEvent; label: string }> = [{ id: 'view', label: views }, { id: 'route', label: t('Yol tarifi') }, { id: 'call', label: t('Arama') }, { id: 'web', label: t('Web sitesi') }];
  const shown = stats[event], days = shown?.days ?? Array<number>(30).fill(0), total = shown?.total ?? 0, before = shown?.before ?? 0;
  const top = Math.max(1, ...days), number = (value: number) => value.toLocaleString(currentLocale());
  const change = before ? Math.round((total - before) / before * 100) : undefined;
  const dateOf = (index: number) => shortDate(new Date(Date.now() - (days.length - 1 - index) * 86_400_000));
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
    <TravelPanel style={styles.numbers}>
      <View style={styles.metrics} accessibilityRole="tablist">
        {metrics.map((item) => <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: event === item.id }} accessibilityLabel={item.label + ', ' + number(stats[item.id]?.total ?? 0)}
          onPress={() => { haptics.selection(); setEvent(item.id); setDay(undefined); }} style={[styles.metric, event === item.id && styles.metricOn]}>
          <Text style={[styles.metricValue, event === item.id && styles.metricValueOn]} numberOfLines={1} adjustsFontSizeToFit>{number(stats[item.id]?.total ?? 0)}</Text>
          <Text style={styles.metricLabel} numberOfLines={2}>{item.label}</Text>
        </Pressable>)}
      </View>
      <View style={styles.totalRow}>
        <CountUp key={event} value={day === undefined ? total : days[day]} style={styles.total} />
        <Text style={styles.body}>{day !== undefined ? dateOf(day) : change === undefined ? '' : t(change >= 0 ? 'Önceki 30 günden %{n} fazla' : 'Önceki 30 günden %{n} az', { n: Math.abs(change) })}</Text>
      </View>
      <View style={styles.bars}>
        {days.map((value, index) => <Pressable key={index} accessibilityRole="button" disabled={!value} accessibilityState={{ selected: day === index }} accessibilityLabel={dateOf(index) + ', ' + number(value)}
          onPress={() => { haptics.selection(); setDay(day === index ? undefined : index); }} style={styles.slot}>
          <View style={[styles.bar, value ? { height: (8 + 92 * value / top + '%') as `${number}%` } : styles.none, day !== undefined && day !== index && styles.dim]} />
        </Pressable>)}
      </View>
      <View style={styles.axis}><Text style={styles.tick}>{dateOf(0)}</Text><Text style={styles.tick}>{t('Bugün')}</Text></View>
      {total ? null : <Text style={[styles.body, styles.centerText]}>{t('Henüz hareket yok. Paylaşım yaptıkça profiline bakanlar artar.')}</Text>}
      {note ? <Text style={[styles.body, styles.centerText]}>{note}</Text> : null}
    </TravelPanel>
  </View>;
}

/* ───────────── Form ───────────── */
function BusinessForm({ initial, onSaved, onCancel }: { initial?: MyBusiness; onSaved: (business: MyBusiness) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<BusinessDraft>({
    name: initial?.name ?? '', kind: initial?.kind ?? 'food', about: initial?.about ?? '', phone: initial?.phone ?? '', url: initial?.url ?? '',
    address: initial?.address ?? '', hours: initial?.hours ?? '', point: initial?.point ?? null,
  });
  /** undefined: değişmedi · null: kaldırıldı · yol: yeni seçilen görsel. */
  const [logo, setLogo] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<BusinessDraft>) => { setDraft((current) => ({ ...current, ...patch })); setError(''); };
  const again = initial?.status === 'approved' && (draft.name.trim() !== initial.name || draft.kind !== initial.kind || !!logo);
  async function send() {
    Keyboard.dismiss();
    if (draft.name.trim().length < 2) { haptics.warning(); setError(t('İşletmenin adını yaz.')); return; }
    if (!draft.phone.trim() && !draft.url.trim() && !draft.point) { haptics.warning(); setError(t('Telefon, web adresi ya da konumdan en az birini ekle.')); return; }
    setBusy(true);
    try { onSaved(await saveBusiness({ ...draft, name: draft.name.trim() }, logo)); }
    catch (problem) { haptics.warning(); setError(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); }
    finally { setBusy(false); }
  }
  return <View style={styles.form}>
    <LogoField uri={logo === undefined ? initial?.logo : logo} icon={businessKinds[draft.kind].icon} onChange={(next) => { setLogo(next ?? (initial?.logo ? null : undefined)); setError(''); }} />
    <GroupField label={t('İşletme adı')} value={draft.name} onChangeText={(name) => set({ name })} placeholder={t('Tabeladaki adı')} maxLength={60} />
    <View style={styles.block}>
      <Text style={styles.label}>{t('Türü')}</Text>
      <View style={styles.kinds} accessibilityRole="radiogroup">
        {(Object.keys(businessKinds) as BusinessKind[]).map((kind) => { const on = draft.kind === kind; return <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: on }}
          onPress={() => { haptics.selection(); set({ kind }); }} style={[styles.kindChip, on && styles.kindOn]}>
          <Ionicons name={businessKinds[kind].icon} size={17} color={on ? travel.inverse : travel.pine} />
          <Text style={[styles.kindText, on && styles.kindTextOn]}>{t(businessKinds[kind].label)}</Text>
        </Pressable>; })}
      </View>
    </View>
    <GroupField label={t('Kısa tanıtım')} value={draft.about} onChangeText={(about) => set({ about })} placeholder={t('Ne sunuyorsun, seni farklı kılan ne?')} maxLength={300} multiline />
    <BusinessPlace point={draft.point} address={draft.address} onChange={set} />
    <GroupField label={t('Adres')} value={draft.address} onChangeText={(address) => set({ address })} placeholder={t('Cadde, numara, ilçe')} maxLength={140} />
    <GroupField label={t('Telefon')} value={draft.phone} onChangeText={(phone) => set({ phone })} placeholder="+90" keyboardType="phone-pad" maxLength={24} />
    <GroupField label={t('Web sitesi')} value={draft.url} onChangeText={(url) => set({ url })} placeholder="www.isletmen.com" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={300} />
    <GroupField label={t('Çalışma saatleri')} value={draft.hours} onChangeText={(hours) => set({ hours })} placeholder={t('Her gün 09.00–22.00')} maxLength={80} />
    {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    {again ? <Text style={styles.foot}>{t('Ad, tür ya da logo değişince kartın yeniden incelenir.')}</Text> : null}
    <TravelButton title={t(initial?.status === 'approved' && !again ? 'Kaydet' : 'İncelemeye gönder')} icon="checkmark" busy={busy} onPress={() => { void send(); }} />
    <TravelButton secondary title={t('Vazgeç')} onPress={onCancel} />
    <Text style={styles.foot}>{t('Buraya yazdıkların profilinde herkese açık görünür. Kişisel telefonunu ya da ev adresini yazma.')}</Text>
  </View>;
}

/** İşletmenin logosu: kare kırpılır, onaylanınca profil fotoğrafının yerine geçer. */
function LogoField({ uri, icon, onChange }: { uri?: string | null; icon: IconName; onChange: (uri?: string) => void }) {
  async function choose() {
    haptics.selection();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
      if (!result.canceled && result.assets[0]) onChange(result.assets[0].uri);
    } catch { Alert.alert(t('Fotoğraf arşivi açılamadı.')); }
  }
  return <View style={styles.logoRow}>
    <Pressable accessibilityRole="button" accessibilityLabel={t(uri ? 'Logoyu değiştir' : 'Logo ekle')} onPress={() => { void choose(); }} style={({ pressed }) => [styles.logo, !uri && styles.logoEmpty, pressed && styles.pressed]}>
      {uri ? <Image source={{ uri }} style={styles.logoArt} resizeMode="cover" accessible={false} /> : <Ionicons name={icon} size={34} color={travel.pine} />}
    </Pressable>
    <View style={styles.flex}>
      <Text style={styles.label}>{t('Logo')}</Text>
      <Text style={styles.body}>{t('Onaylanınca profilinde, paylaşımlarında ve mesajlarında fotoğrafının yerine görünür.')}</Text>
      <View style={styles.logoActions}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { void choose(); }} style={({ pressed }) => pressed && styles.pressed}><Text style={styles.link}>{t(uri ? 'Logoyu değiştir' : 'Logo ekle')}</Text></Pressable>
        {uri ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { haptics.selection(); onChange(undefined); }} style={({ pressed }) => pressed && styles.pressed}><Text style={styles.removeText}>{t('Kaldır')}</Text></Pressable> : null}
      </View>
    </View>
  </View>;
}

/** İşletmenin haritadaki yeri: adres aramasından ya da işletmedeyken bulunduğun noktadan. */
function BusinessPlace({ point, address, onChange }: { point: BusinessDraft['point']; address: string; onChange: (patch: Partial<BusinessDraft>) => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<LocationResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const here = useRef(getLocationInTurkey());
  const text = query.trim();
  useEffect(() => {
    setFound([]);
    setSearching(text.length >= 3);
    if (text.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchAddresses(text, here.current ?? undefined, controller.signal).then((results) => { if (!controller.signal.aborted) setFound(results.filter((item) => !isAbroad(item.point)).slice(0, 6)); })
        .catch(() => undefined).finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text]);
  function pick(item: LocationResult) {
    haptics.selection();
    Keyboard.dismiss();
    onChange({ point: item.point, ...(address.trim() ? {} : { address: [item.name, item.subtitle].filter(Boolean).join(', ').slice(0, 140) }) });
    setQuery('');
  }
  async function pickHere() {
    const spot = getLocationInTurkey();
    if (!spot) { Alert.alert(t('Konumun bilinmiyor'), t('Haritayı açıp konumunu bulduktan sonra tekrar dene ya da adresi ara.')); return; }
    haptics.selection();
    const next = { latitude: Number(spot.latitude.toFixed(6)), longitude: Number(spot.longitude.toFixed(6)) };
    onChange({ point: next });
    if (address.trim()) return;
    setLocating(true);
    const place = await reverseAddress(next).catch(() => undefined);
    setLocating(false);
    if (place) onChange({ address: [place.title, place.subtitle].filter(Boolean).join(', ').slice(0, 140) });
  }
  return <View style={styles.block}>
    <Text style={styles.label}>{t('Haritadaki yeri')}</Text>
    {point ? <View style={styles.picked}>
      <Ionicons name="checkmark-circle" size={21} color={travel.pine} />
      <Text style={styles.pickedText}>{t('Konum seçildi')} · {point.latitude.toFixed(4)}, {point.longitude.toFixed(4)}</Text>
      {locating ? <ActivityIndicator size="small" color={travel.pine} /> : <Pressable accessibilityRole="button" hitSlop={10} onPress={() => onChange({ point: null })}><Text style={styles.link}>{t('Değiştir')}</Text></Pressable>}
    </View> : <>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={travel.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('Adres ya da işletme ara')} placeholderTextColor={travel.faint} accessibilityLabel={t('Adres ya da işletme ara')} autoCorrect={false} maxLength={90} style={styles.searchInput} />
        {searching ? <ActivityIndicator size="small" color={travel.pine} /> : null}
      </View>
      {found.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => pick(item)} style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
        <Ionicons name={(item.icon ?? 'location-outline') as IconName} size={19} color={travel.pine} />
        <View style={styles.flex}><Text style={styles.resultName} numberOfLines={1}>{item.name}</Text><Text style={styles.resultArea} numberOfLines={1}>{item.subtitle}</Text></View>
      </Pressable>)}
      {text.length >= 3 && !searching && !found.length ? <Text style={styles.body}>{t('Bu adda bir yer bulunamadı.')}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => { void pickHere(); }} style={({ pressed }) => [styles.here, pressed && styles.pressed]}>
        <Ionicons name="locate" size={19} color={travel.pine} /><Text style={styles.link}>{t('Şu an işletmedeyim, bu noktayı kullan')}</Text>
      </Pressable>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  spinner: { paddingVertical: 60 },
  center: { gap: 14, paddingVertical: 30 },
  centerText: { textAlign: 'center' },
  pressed: { opacity: 0.67 },
  section: { gap: 10 },
  heading: { color: travel.ink, fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 },
  body: { color: travel.muted, fontSize: 14.5, lineHeight: 20 },
  foot: { color: travel.muted, fontSize: 13, lineHeight: 18, textAlign: 'center', paddingHorizontal: 8 },
  hero: { alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 6 },
  heroTitle: { color: travel.ink, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.7, textAlign: 'center' },
  benefits: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 26 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  notice: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: 24, borderCurve: 'continuous', backgroundColor: travel.mint },
  noticeBad: { backgroundColor: dual('#FDECEC', '#43262A') },
  noticeTitle: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  promote: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: 26, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  remove: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: danger, fontSize: 15, fontWeight: '700' },
  numbers: { padding: 14, borderRadius: 26 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metric: { flexGrow: 1, flexBasis: '46%', minHeight: 62, paddingHorizontal: 13, paddingVertical: 9, gap: 1, borderRadius: 17, borderCurve: 'continuous' },
  metricOn: { backgroundColor: travel.mint },
  metricValue: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  metricValueOn: { color: travel.pine },
  metricLabel: { color: travel.muted, fontSize: 13.5, lineHeight: 18, fontWeight: '600' },
  totalRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 9, marginTop: 14, paddingHorizontal: 7 },
  total: { color: travel.ink, fontSize: 40, lineHeight: 47, fontWeight: '800', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', height: 104, marginTop: 10, gap: 2, borderBottomWidth: 1, borderColor: travel.line },
  slot: { flex: 1, justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: travel.accent },
  none: { height: 0 },
  dim: { opacity: 0.35 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 5, marginBottom: 6 },
  tick: { color: travel.muted, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  form: { gap: 16 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  logo: { width: 92, height: 92, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: travel.line, backgroundColor: pin('#FFFFFF') },
  logoEmpty: { borderWidth: 0, backgroundColor: travel.mint },
  logoArt: { width: '100%', height: '100%' },
  logoActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 7 },
  block: { gap: 8 },
  label: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kindChip: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 21, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  kindOn: { borderColor: travel.pine, backgroundColor: travel.pine },
  kindText: { color: travel.ink, fontSize: 14.5, fontWeight: '700' },
  kindTextOn: { color: travel.inverse },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, paddingHorizontal: 15, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  searchInput: { flex: 1, paddingVertical: 12, color: travel.ink, fontSize: 16 },
  result: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: 16, borderCurve: 'continuous', backgroundColor: travel.surface },
  resultName: { color: travel.ink, fontSize: 15.5, lineHeight: 20, fontWeight: '700' },
  resultArea: { color: travel.muted, fontSize: 13.5, lineHeight: 18 },
  here: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 4 },
  link: { flexShrink: 1, color: travel.pine, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  picked: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 15, borderRadius: 18, borderCurve: 'continuous', backgroundColor: travel.mint },
  pickedText: { flex: 1, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  error: { color: danger, fontSize: 15, lineHeight: 20, fontWeight: '600' },
});
