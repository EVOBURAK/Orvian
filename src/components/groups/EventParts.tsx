import { Ionicons } from '@react-native-vector-icons/ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { memo, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { t, tn, tx } from '../../i18n';
import { clock, longDate, shortDate, weekday } from '../../i18n/dates';
import { haptics } from '../../services/haptics';
import type { Spot } from '../../services/placeNames';
import { createEvent, type GroupEvent } from '../../services/social/groups';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { SpotPicker } from '../SpotPicker';
import { TravelButton, travel } from '../TravelUI';
import { Faces, GroupField } from './GroupParts';

const MINUTE = 60_000, HOUR = 60 * MINUTE;

/** Buluşma kartı: solda gün, sağda ad, saat ve yer; altta kimler geliyor ve "Geliyorum". */
export const EventCard = memo(function EventCard({ event, member, busy, onGoing, onMore, onDirections }: {
  event: GroupEvent; member: boolean; busy: boolean; onGoing: () => void; onMore: () => void; onDirections?: () => void;
}) {
  const date = new Date(event.at), [day, ...month] = shortDate(date).split(' ');
  const now = event.at <= Date.now();
  return <View style={styles.card}>
    <View style={styles.top}>
      <View style={styles.date} accessible accessibilityLabel={longDate(date) + ', ' + clock(date)}>
        <Text style={styles.month} numberOfLines={1}>{month.join(' ') || weekday(date)}</Text>
        <Text style={styles.day} numberOfLines={1} adjustsFontSizeToFit>{day}</Text>
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.when}>{now ? t('Şu an sürüyor') : weekday(date) + ' ' + clock(date)}{event.author.name ? ' · ' + event.author.name : ''}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Diğer seçenekler')} hitSlop={8} onPress={onMore} style={styles.more}><Ionicons name="ellipsis-horizontal" size={20} color={travel.muted} /></Pressable>
    </View>
    {event.text ? <Text style={styles.text}>{event.text}</Text> : null}
    {event.place ? <Pressable accessibilityRole={onDirections ? 'button' : undefined} accessibilityHint={onDirections ? t('Yol tarifi al') : undefined} disabled={!onDirections} onPress={onDirections} style={({ pressed }) => [styles.place, pressed && styles.pressed]}>
      <Ionicons name="location" size={18} color={travel.pine} />
      <Text style={styles.placeText} numberOfLines={2}>{event.place}</Text>
      {onDirections ? <Ionicons name="navigate-outline" size={18} color={travel.pine} /> : null}
    </Pressable> : null}
    <View style={styles.bottom}>
      <View style={styles.going}>
        <Faces people={event.people.slice(0, 4)} />
        <Text style={styles.goingText}>{tn('{n} kişi geliyor', event.going)}</Text>
      </View>
      {member ? <Pressable accessibilityRole="button" accessibilityState={{ selected: event.joined, busy, disabled: busy }} disabled={busy} onPress={onGoing}
        style={({ pressed }) => [styles.join, event.joined ? liquid.quiet : liquid.primary, (pressed || busy) && styles.pressed]}>
        <Ionicons name={event.joined ? 'checkmark-circle' : 'hand-right-outline'} size={18} color={event.joined ? travel.pine : '#FFFFFF'} />
        <Text style={[styles.joinText, event.joined && { color: travel.pine }]}>{event.joined ? t('Geliyorsun') : t('Geliyorum')}</Text>
      </Pressable> : null}
    </View>
  </View>;
});

function firstTime() {
  const next = new Date(Date.now() + 24 * HOUR);
  next.setHours(10, 0, 0, 0);
  return next;
}

export function EventEditor({ groupId, onClose, onCreated }: { groupId: string; onClose: () => void; onCreated: (events: GroupEvent[]) => void }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [at, setAt] = useState(firstTime);
  const [spot, setSpot] = useState<Spot>();
  const [place, setPlace] = useState('');
  const [open, setOpen] = useState<'date' | 'time' | 'place'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!title.trim()) { haptics.warning(); setError(t('Buluşmanın adını yaz.')); return; }
    if (at.getTime() < Date.now() + 5 * MINUTE) { haptics.warning(); setError(t('Buluşma için ileri bir tarih seç.')); return; }
    setBusy(true);
    setError('');
    const where = [place.trim(), spot && [tx(spot.name), spot.kind === 'il' ? '' : spot.province].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
    try {
      const events = await createEvent(groupId, { title: title.trim(), text: text.trim() || undefined, place: where || undefined, lat: spot?.point.latitude, lon: spot?.point.longitude, at: at.getTime() });
      haptics.success();
      onCreated(events);
      onClose();
    } catch (problem) { setError(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); } finally { setBusy(false); }
  }
  const toggle = (next: typeof open) => { Keyboard.dismiss(); haptics.selection(); setOpen((current) => current === next ? undefined : next); };
  const pick = (value: Date, part: 'date' | 'time') => {
    const next = new Date(at);
    if (part === 'date') next.setFullYear(value.getFullYear(), value.getMonth(), value.getDate());
    else next.setHours(value.getHours(), value.getMinutes(), 0, 0);
    setAt(next);
    setError('');
    if (Platform.OS !== 'ios') setOpen(undefined);
  };
  const row = (id: 'date' | 'time' | 'place', icon: 'calendar-outline' | 'time-outline' | 'location-outline', label: string, value: string) =>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === id }} accessibilityLabel={label + ', ' + value} onPress={() => toggle(id)} style={({ pressed }) => [styles.pick, pressed && styles.pressed]}>
      <Ionicons name={icon} size={21} color={travel.pine} />
      <Text style={styles.pickLabel}>{label}</Text>
      <Text style={styles.pickValue} numberOfLines={1}>{value}</Text>
      <Ionicons name={open === id ? 'chevron-up' : 'chevron-down'} size={17} color={travel.muted} />
    </Pressable>;

  return <Sheet title={t('Buluşma kur')} visible onClose={onClose} appearance="minimal" avoidKeyboard footer={<TravelButton title={t('Buluşmayı duyur')} icon="megaphone-outline" busy={busy} onPress={() => { void save(); }} />}>
    <View style={styles.form}>
      <GroupField label={t('Buluşmanın adı')} value={title} onChangeText={(value) => { setTitle(value); setError(''); }} placeholder={t('Sabah yürüyüşü')} maxLength={80} />
      <View style={styles.picks}>
        {row('date', 'calendar-outline', t('Gün'), weekday(at) + ', ' + longDate(at))}
        {open === 'date' ? <DateTimePicker value={at} mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'} minimumDate={new Date()} accentColor={travel.pine}
          onDismiss={() => setOpen(undefined)} onValueChange={(_, value) => pick(value, 'date')} /> : null}
        <View style={styles.rule} />
        {row('time', 'time-outline', t('Saat'), clock(at))}
        {open === 'time' ? <DateTimePicker value={at} mode="time" is24Hour display={Platform.OS === 'ios' ? 'spinner' : 'default'} minuteInterval={5} accentColor={travel.pine}
          onDismiss={() => setOpen(undefined)} onValueChange={(_, value) => pick(value, 'time')} /> : null}
        <View style={styles.rule} />
        {row('place', 'location-outline', t('Bölge'), spot ? tx(spot.name) : t('Seç'))}
        {open === 'place' ? <SpotPicker value={spot} onChange={(next) => { setSpot(next); setOpen(undefined); }} /> : null}
      </View>
      <GroupField label={t('Buluşma noktası (isteğe bağlı)')} value={place} onChangeText={setPlace} placeholder={t('Orman girişindeki otopark')} maxLength={60} />
      <GroupField label={t('Açıklama (isteğe bağlı)')} value={text} onChangeText={setText} placeholder={t('Parkur, süre, yanınıza alacaklarınız')} maxLength={500} multiline />
      <SafetyNote />
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  </Sheet>;
}

export function SafetyNote() {
  return <View style={styles.safety}>
    <Ionicons name="shield-checkmark-outline" size={19} color={travel.pine} />
    <Text style={styles.safetyText}>{t('İlk buluşmayı kalabalık ve herkese açık bir yerde yap, nereye gittiğini bir yakınına söyle.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, borderCurve: 'continuous', padding: 14, gap: 12, backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  top: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  date: { width: 58, height: 62, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  month: { color: dual('#B4232E', '#FFA3A8'), fontSize: 13, lineHeight: 17, fontWeight: '800' },
  day: { color: travel.ink, fontSize: 26, lineHeight: 30, fontWeight: '800', letterSpacing: -0.8, paddingHorizontal: 4, fontVariant: ['tabular-nums'] },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  when: { color: travel.muted, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  more: { alignSelf: 'flex-start', width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  text: { color: travel.ink, fontSize: 15.5, lineHeight: 22 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 16, borderCurve: 'continuous', backgroundColor: travel.ice },
  placeText: { flex: 1, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  bottom: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  going: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  goingText: { flexShrink: 1, color: travel.muted, fontSize: 14, fontWeight: '600' },
  join: { minHeight: 46, paddingHorizontal: 18, borderRadius: 23, flexDirection: 'row', alignItems: 'center', gap: 7 },
  joinText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800' },
  pressed: { opacity: 0.65 },
  form: { gap: 15 },
  picks: { borderRadius: 22, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 4, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  pick: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11 },
  pickLabel: { color: travel.ink, fontSize: 16, fontWeight: '700' },
  pickValue: { flex: 1, textAlign: 'right', color: travel.muted, fontSize: 15.5, fontWeight: '600' },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: travel.line },
  error: { color: '#B4232E', fontSize: 15, lineHeight: 20, fontWeight: '700' },
  safety: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18, borderCurve: 'continuous', backgroundColor: travel.mint },
  safetyText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 19 },
});
