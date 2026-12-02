import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import type { Trip } from '../context/DiscoveryContext';
import { addDays, parseISODate, shortDate, todayISO, toISODate } from '../services/dates';
import { haptics } from '../services/haptics';
import { Sheet } from './Sheet';
import { TravelIconButton, TravelMaterial, travel } from './TravelUI';

const storedReadPrefix = 'roamly.notifications.read.v1:';
let pendingReadWrite = Promise.resolve();

type ReadState = { key: string; ids: ReadonlySet<string> };

function upcomingReminders(trips: readonly Trip[], today: string) {
  const base = parseISODate(today);
  if (!base) return [];
  const tomorrow = toISODate(addDays(base, 1));
  const latest = toISODate(addDays(base, 7));

  return trips.flatMap((trip) => {
    const date = typeof trip.startDate === 'string' ? parseISODate(trip.startDate) : undefined;
    if (!date) return [];
    const starts = toISODate(date);
    if (starts < today || starts > latest) return [];

    const destination = typeof trip.destination === 'string' ? trip.destination.trim() : '';
    const title = (typeof trip.title === 'string' ? trip.title.trim() : '') || destination || 'Gezi';
    const when = starts === today ? 'Bugün başlıyor' : starts === tomorrow ? 'Yarın başlıyor' : shortDate(date) + ' tarihinde başlıyor';
    return [{
      id: trip.id + ':' + starts,
      tripId: trip.id,
      starts,
      title,
      detail: destination && destination !== title ? when + ' · ' + destination : when,
    }];
  }).sort((a, b) => a.starts.localeCompare(b.starts) || a.title.localeCompare(b.title, 'tr'));
}

function decodeRead(raw: string | null) {
  try {
    const saved: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(saved)) return new Set(saved.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set<string>();
  }
  return new Set<string>();
}

export function DiscoverNotifications({ onOpenTrip }: { onOpenTrip: (tripId: string) => void }) {
  const { trips } = useDiscovery();
  const { account } = useAuth();
  const focused = useIsFocused();
  const key = account ? storedReadPrefix + encodeURIComponent(account.id) : undefined;
  const [today, setToday] = useState(todayISO);
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<ReadState>();
  const latestRead = useRef<ReadState | undefined>(undefined);
  const tripAfterDismiss = useRef<string | null>(null);
  const reminders = useMemo(() => upcomingReminders(trips, today), [trips, today]);
  const readIds = read?.key === key ? read?.ids : undefined;
  const loading = Boolean(key && !readIds);
  const unread = reminders.filter((reminder) => readIds && !readIds.has(reminder.id));

  useEffect(() => {
    const tomorrow = addDays(new Date(), 1);
    tomorrow.setHours(0, 0, 0, 250);
    const timer = setTimeout(() => setToday(todayISO()), Math.max(0, tomorrow.getTime() - Date.now()));
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(todayISO());
    });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [today]);

  useEffect(() => {
    if (!key || !focused) return;
    let active = true;
    function loadRead(raw: string | null) {
      if (!active || !key) return;
      const value = { key, ids: decodeRead(raw) };
      latestRead.current = value;
      setRead(value);
    }
    void pendingReadWrite.then(() => AsyncStorage.getItem(key)).then(loadRead, () => loadRead(null));
    return () => { active = false; };
  }, [focused, key]);

  function markRead(ids: readonly string[]) {
    const current = latestRead.current;
    if (!key || current?.key !== key) return;
    const next = new Set([...current.ids, ...ids]);
    if (next.size === current.ids.size) return;

    const value = { key, ids: next };
    latestRead.current = value;
    setRead(value);
    pendingReadWrite = pendingReadWrite.then(async () => {
      const stored = decodeRead(await AsyncStorage.getItem(key));
      for (const id of next) stored.add(id);
      await AsyncStorage.setItem(key, JSON.stringify([...stored]));
    }).catch(() => undefined);
  }

  function close() {
    tripAfterDismiss.current = null;
    setOpen(false);
  }

  function openTrip(id: string, tripId: string) {
    haptics.selection();
    markRead([id]);
    if (Platform.OS === 'ios') tripAfterDismiss.current = tripId;
    setOpen(false);
    if (Platform.OS !== 'ios') onOpenTrip(tripId);
  }

  function afterDismiss() {
    const tripId = tripAfterDismiss.current;
    tripAfterDismiss.current = null;
    if (tripId) onOpenTrip(tripId);
  }

  return <>
    <View style={styles.bell}>
      <TravelIconButton floating icon="notifications-outline" color={travel.ink}
        label={unread.length ? 'Bildirimler, ' + unread.length + ' okunmamış' : 'Bildirimler'}
        onPress={() => { haptics.selection(); setToday(todayISO()); setOpen(true); }} />
      {unread.length ? <View pointerEvents="none" accessible={false} style={styles.badge} /> : null}
    </View>

    <Sheet title="Bildirimler" visible={open} onClose={close} onDismiss={afterDismiss} appearance="minimal" swipeToClose>
      {open ? <View style={styles.body}>
        {loading ? <ActivityIndicator style={styles.loading} size="small" color={travel.pine} accessibilityLabel="Bildirimler yükleniyor" />
          : !reminders.length ? <View style={styles.empty}>
            <TravelMaterial radius={24} />
            <View style={styles.emptyIcon}><Ionicons name="notifications-outline" size={23} color={travel.pine} /></View>
            <Text accessibilityRole="header" style={styles.emptyTitle}>Henüz bildirim yok</Text>
            <Text style={styles.emptyDetail}>Önümüzdeki 7 gün içinde başlayacak gezilerin burada görünür.</Text>
          </View> : <>
            <View style={styles.listHead}>
              <Text accessibilityRole="header" style={styles.listTitle}>Gezi hatırlatmaları</Text>
              {unread.length ? <Pressable accessibilityRole="button" accessibilityLabel="Tüm bildirimleri okundu olarak işaretle"
                onPress={() => { haptics.selection(); markRead(unread.map(({ id }) => id)); }}
                style={({ pressed }) => [styles.markAll, pressed && styles.pressed]}>
                <Text style={styles.markAllText}>Tümünü okundu işaretle</Text>
              </Pressable> : null}
            </View>
            <View style={styles.list}>
              <TravelMaterial radius={24} />
              {reminders.map((reminder, index) => {
                const fresh = Boolean(readIds && !readIds.has(reminder.id));
                return <Pressable key={reminder.id} accessibilityRole="button"
                  accessibilityLabel={[fresh ? 'Okunmamış' : '', reminder.title, reminder.detail].filter(Boolean).join(', ')}
                  accessibilityHint="Gezi ayrıntılarını açar" onPress={() => openTrip(reminder.id, reminder.tripId)}
                  style={({ pressed }) => [styles.row, fresh && styles.unreadRow, index > 0 && styles.divider, pressed && styles.pressed]}>
                  <View style={styles.rowIcon}><Ionicons name="calendar-outline" size={19} color={travel.pine} /></View>
                  <View style={styles.copy}>
                    <Text style={styles.title}>{reminder.title}</Text>
                    <Text style={styles.detail}>{reminder.detail}</Text>
                  </View>
                  {fresh ? <View accessible={false} style={styles.rowDot} /> : null}
                  <Ionicons name="chevron-forward" size={17} color={travel.muted} />
                </Pressable>;
              })}
            </View>
          </>}
      </View> : null}
    </Sheet>
  </>;
}

const styles = StyleSheet.create({
  bell: { width: 44, minHeight: 44 },
  badge: { position: 'absolute', top: 6, right: 6, width: 11, height: 11, borderRadius: 6,
    backgroundColor: travel.pine, borderWidth: 1.5, borderColor: travel.surface },
  body: { gap: 10 },
  loading: { marginVertical: 28 },
  empty: { alignItems: 'center', gap: 7, padding: 24 },
  emptyIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: travel.mint },
  emptyTitle: { color: travel.ink, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  emptyDetail: { color: travel.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  listHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 },
  listTitle: { color: travel.ink, fontSize: 16, fontWeight: '800' },
  markAll: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  markAllText: { color: travel.pine, fontSize: 13, fontWeight: '700' },
  list: { overflow: 'hidden', borderRadius: 24, borderCurve: 'continuous' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 12, paddingVertical: 10 },
  unreadRow: { backgroundColor: '#ECE3FA80' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  rowIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: travel.mint },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: travel.ink, fontSize: 15, fontWeight: '800' },
  detail: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  rowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: travel.pine },
  pressed: { opacity: 0.68 },
});
