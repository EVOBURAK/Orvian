import { MotionGlyph } from './OrvianMotion';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { useSocial } from '../context/SocialContext';
import type { RootTabParamList } from '../navigation/types';
import type { RemoteNotification } from '../services/social/notifications';
import type { Trip } from '../context/DiscoveryContext';
import { addDays, parseISODate, shortDate, todayISO, toISODate } from '../services/dates';
import { haptics } from '../services/haptics';
import { Sheet } from './Sheet';
import { NotificationList } from './social/NotificationCenter';
import { TravelIconButton, TravelMaterial, travel } from './TravelUI';

import { t, tx } from '../i18n';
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

/**
 * Keşfet, Akış ve Profil'deki sosyal bildirimler ve gezi hatırlatmaları.
 * Sosyal bildirimler sayfa kapanınca görüldü sayılır.
 */
export function DiscoverNotifications({ onOpenTrip, badgeColor = travel.pine, appearance = 'minimal' }: {
  onOpenTrip: (tripId: string) => void; badgeColor?: string; appearance?: 'minimal' | 'paper';
}) {
  const { trips } = useDiscovery();
  const social = useSocial();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  /** iOS: sayfa kapanınca açılacak gönderi (null: yok, '': Akış'ın kendisi). */
  const feedAfterDismiss = useRef<string | null>(null);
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
  const socialUnread = social.enabled ? social.unread : 0;
  const hasSocial = social.enabled && social.status === 'ready' && social.notifications.length > 0;
  const unreadCount = unread.length + socialUnread;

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
    feedAfterDismiss.current = null;
    setOpen(false);
    if (social.enabled) social.closeNotifications();
  }

  function openSocial(item: RemoteNotification) {
    if (item.type !== 'like' && item.type !== 'comment') return;
    haptics.selection();
    setOpen(false);
    if (social.enabled) social.closeNotifications();
    const postId = item.post?.id ?? '';
    if (Platform.OS === 'ios') feedAfterDismiss.current = postId;
    else openFeed(postId);
  }

  function openTrip(id: string, tripId: string) {
    haptics.selection();
    markRead([id]);
    if (Platform.OS === 'ios') tripAfterDismiss.current = tripId;
    setOpen(false);
    if (Platform.OS !== 'ios') onOpenTrip(tripId);
  }

  function openFeed(postId: string) {
    navigation.navigate('Akış', postId ? { openPost: { id: postId, request: Date.now() } } : undefined);
  }

  function afterDismiss() {
    const tripId = tripAfterDismiss.current;
    tripAfterDismiss.current = null;
    if (tripId) onOpenTrip(tripId);
    const postId = feedAfterDismiss.current;
    if (postId !== null) { feedAfterDismiss.current = null; openFeed(postId); }
  }

  const bellLabel = unreadCount ? t('Bildirimler') + ', ' + unreadCount : t('Bildirimler');
  function openInbox() {
    haptics.selection();
    setToday(todayISO());
    setOpen(true);
    if (social.enabled) { social.dismissFresh(); void social.refreshNotifications(); }
  }

  return <>
    <View style={styles.bell}>
      {appearance === 'paper' ? <Pressable accessibilityRole="button" accessibilityLabel={bellLabel} onPress={openInbox}
        style={({ pressed }) => [styles.paperBell, pressed && styles.pressed]}>
        <MotionGlyph name="Bell" color="#211638" trigger={focused?unreadCount+1:0} repeatMs={unreadCount?5200:0}/>
      </Pressable> : <TravelIconButton floating bellCount={unreadCount} icon="notifications-outline" color={travel.ink} label={bellLabel} onPress={openInbox} />}
      {unreadCount ? <View pointerEvents="none" accessible={false} style={[styles.badge, { backgroundColor: badgeColor }]} /> : null}
    </View>

    <Sheet title={t('Bildirimler')} visible={open} onClose={close} onDismiss={afterDismiss} appearance={appearance} swipeToClose>
      {open ? <View style={styles.body}>
        {social.enabled ? <NotificationList embedded onOpen={openSocial} /> : null}
        {loading ? <ActivityIndicator style={styles.loading} size="small" color={travel.pine} accessibilityLabel={t('Bildirimler yükleniyor')} />
          : !reminders.length ? hasSocial ? null : <View style={styles.empty}>
            <TravelMaterial radius={24} />
            <View style={styles.emptyIcon}><Ionicons name="notifications-outline" size={23} color={travel.pine} /></View>
            <Text accessibilityRole="header" style={styles.emptyTitle}>{t('Henüz bildirim yok')}</Text>
            <Text style={styles.emptyDetail}>{t('Arkadaşlık istekleri, beğeniler, yorumlar ve 7 gün içinde başlayacak gezilerin burada görünür.')}</Text>
          </View> : <>
            <View style={styles.listHead}>
              <Text accessibilityRole="header" style={styles.listTitle}>{t('Gezi hatırlatmaları')}</Text>
              {unread.length ? <Pressable accessibilityRole="button" accessibilityLabel={t('Tüm bildirimleri okundu olarak işaretle')}
                onPress={() => { haptics.selection(); markRead(unread.map(({ id }) => id)); }}
                style={({ pressed }) => [styles.markAll, pressed && styles.pressed]}>
                <Text style={styles.markAllText}>{t('Tümünü okundu işaretle')}</Text>
              </Pressable> : null}
            </View>
            <View style={styles.list}>
              <TravelMaterial radius={24} />
              {reminders.map((reminder, index) => {
                const fresh = Boolean(readIds && !readIds.has(reminder.id));
                return <Pressable key={reminder.id} accessibilityRole="button"
                  accessibilityLabel={[fresh ? 'Okunmamış' : '', reminder.title, reminder.detail].filter(Boolean).join(', ')}
                  accessibilityHint={t('Gezi ayrıntılarını açar')} onPress={() => openTrip(reminder.id, reminder.tripId)}
                  style={({ pressed }) => [styles.row, fresh && styles.unreadRow, index > 0 && styles.divider, pressed && styles.pressed]}>
                  <View style={styles.rowIcon}><Ionicons name="calendar-outline" size={19} color={travel.pine} /></View>
                  <View style={styles.copy}>
                    <Text style={styles.title}>{tx(reminder.title)}</Text>
                    <Text style={styles.detail}>{tx(reminder.detail)}</Text>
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
  paperBell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3EBFA',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E7DDF0' },
  badge: { position: 'absolute', top: 6, right: 6, width: 11, height: 11, borderRadius: 6,
    borderWidth: 1.5, borderColor: travel.surface },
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
