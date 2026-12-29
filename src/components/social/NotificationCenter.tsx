import { notificationTarget } from '../../services/social/notificationTarget';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiscovery, useDiscoveryStartup } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { offlinePlacesIn } from '../../data/turkeyPlaces';
import { getLocationInTurkey } from '../../services/currentLocation';
import { onNotificationTopics, rescheduleSmartNotifications } from '../../services/smartNotifications';
import type { RootTabParamList } from '../../navigation/types';
import { haptics } from '../../services/haptics';
import { useIncomingLinks } from '../../services/incomingLinks';
import { onNotificationTap } from '../../services/pushNotifications';
import { notificationText, timeAgo } from '../../services/social/notifications';
import type { RemoteNotification } from '../../services/social/notifications';
import { useReduceMotion } from '../motion';
import { SignInPrompt } from '../account/SignInPrompt';
import { Sheet } from '../Sheet';
import { TravelMaterial, travel } from '../TravelUI';
import { liquid } from '../liquid';
import { PeopleSheet, PersonAvatar } from './PeopleSheet';

import { t, tx } from '../../i18n';
import { PersonName, plusBlue } from '../PlusBadge';
/**
 * Uygulama geneli bildirim merkezi: yeni bildirim gelince üstte kayan cam afiş (4 sn) ve bildirim listesi.
 * Arkadaşlık isteği listeden kabul edilir ya da reddedilir; beğeni/yorum dokununca Akış'ta gönderi açılır.
 * Telefon bildirimine (push) dokununca: arkadaşlık → gönderenin profili, beğeni/yorum → gönderi, varış → Harita.
 */
/**
 * Kişisel bildirimleri (smartNotifications.ts) kurar: açılışta, uygulama arka plana geçerken, gezi/plan/gidilen
 * yerler ya da bildirim ayarları değişince (3 sn sonra, art arda değişiklikler tek kurulum).
 */
function useSmartNotificationScheduler(enabled: boolean) {
  const { region, regionPoint, visitedPlaceIds, plannedPlaceIds, catalogPlaces, userPlaces, trips, profileName } = useDiscovery();
  const { hydrated } = useDiscoveryStartup();
  const [topicsVersion, setTopicsVersion] = useState(0);
  useEffect(() => onNotificationTopics(() => setTopicsVersion((value) => value + 1)), []);
  const latest = useRef<() => void>(() => undefined);
  latest.current = () => {
    const fix = getLocationInTurkey();
    const planned = new Set(plannedPlaceIds);
    rescheduleSmartNotifications({
      center: fix ? { latitude: fix.latitude, longitude: fix.longitude } : regionPoint,
      regionName: region,
      visited: new Set(visitedPlaceIds),
      planned: [...userPlaces, ...catalogPlaces].filter((place) => planned.has(place.id)),
      trips, profileName,
    });
  };
  const key = useMemo(() => JSON.stringify([region, visitedPlaceIds.length, plannedPlaceIds, trips.map((trip) => [trip.id, trip.startDate, trip.days.length]), topicsVersion, enabled]),
    [enabled, plannedPlaceIds, region, topicsVersion, trips, visitedPlaceIds.length]);
  useEffect(() => {
    if (!hydrated) return undefined;
    const timer = setTimeout(() => latest.current(), 3_000);
    return () => clearTimeout(timer);
  }, [hydrated, key]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state === 'background') latest.current(); });
    return () => listener.remove();
  }, []);
}

export function NotificationCenter() {
  const social = useSocial();
  const { catalogPlaces, userPlaces } = useDiscovery();
  useSmartNotificationScheduler(social.push.preference === 'on' && social.push.permission === 'granted');
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const [peopleOpen, setPeopleOpen] = useState(false);
  const pending = useRef<RemoteNotification | null>(null);
  function afterDismiss() {
    const item = pending.current;
    pending.current = null;
    if (item) navigation.navigate('Akış', notificationTarget(item));
  }
  function openItem(item: RemoteNotification) {
    haptics.selection();
    social.dismissFresh();
    pending.current = item;
    social.closeNotifications();
    if (Platform.OS !== 'ios' || !social.notificationsOpen) afterDismiss();
  }
  const latest = useRef({ navigation, social, catalogPlaces, userPlaces });
  latest.current = { navigation, social, catalogPlaces, userPlaces };
  // Orvian paylaşım linkleri (evrensel bağlantı / App Links) uygulamada açılır.
  useIncomingLinks(navigation, () => [...latest.current.userPlaces, ...latest.current.catalogPlaces]);
  useEffect(() => onNotificationTap(({ data }) => {
    const { navigation: nav, social: current, catalogPlaces: known, userPlaces: mine } = latest.current;
    current.dismissFresh();
    if(data.type && data.type!=='test')current.closeNotifications();
    if (data.type === 'friend_request' || data.type === 'friend_accepted') {
      current.closeNotifications();
      if (data.userId) nav.navigate('Akış', { openProfile: { id: data.userId, request: Date.now() } });
      else setPeopleOpen(true);
    } else if (data.type === 'message') {
      nav.navigate('Akış',data.userId?{openChat:{id:data.userId,request:Date.now()}}:undefined);
    } else if (data.type === 'like' || data.type === 'comment') {
      nav.navigate('Akış', data.postId ? { openPost: { id: data.postId, request: Date.now() } } : undefined);
    } else if (data.type === 'arrival' || data.type === 'planned') {
      nav.navigate('Harita');
    } else if (data.type === 'friend_post' || data.type === 'digest') {
      nav.navigate('Akış', data.type === 'friend_post' && data.postId ? { openPost: { id: data.postId, request: Date.now() } } : undefined);
    } else if (data.type === 'nearby') {
      nav.navigate('Harita', { browseNearby: true });
    } else if (data.type === 'shared_trip') {
      // Geziler ekranı telefonda henüz olmayan ortak geziyi önce eşitler.
      nav.navigate('Geziler', data.tripId ? { openTripId: data.tripId } : undefined);
    } else if (data.type === 'trip') {
      nav.navigate('Geziler', data.tripId ? { openTripId: data.tripId } : undefined);
    } else if (data.type === 'place') {
      // Yer: önce bilinenlerde, yoksa gömülü veri setinde (bildirim yeri oradan seçti) ara.
      const near = data.lat !== undefined && data.lon !== undefined
        ? offlinePlacesIn({ latitude: data.lat, longitude: data.lon, latitudeDelta: 0.05, longitudeDelta: 0.05 }, '', 80) : [];
      const place = [...mine, ...known, ...near].find((item) => item.id === data.placeId);
      nav.navigate('Harita', place ? { focusPlace: place, focusRequest: Date.now() } : { browseNearby: true });
    } else { nav.navigate('Ana Menü'); }
    const community = data.type === 'friend_request' || data.type === 'friend_accepted' || data.type === 'like' || data.type === 'comment';
    if (community) void current.refreshNotifications();
  }), []);
  if (!social.enabled) return null;
  return <>
    <NotificationBanner onOpen={openItem} />
    <PeopleSheet visible={peopleOpen} onClose={() => setPeopleOpen(false)} />
    <Sheet title={t('Bildirimler')} visible={social.notificationsOpen} onClose={social.closeNotifications} onDismiss={afterDismiss} appearance="minimal" swipeToClose>
      <NotificationList onOpen={openItem} />
    </Sheet>
  </>;
}

/** Bildirim listesi. `embedded`: başka bir sayfanın içinde (Keşfet zili); boşken ya da bağlantı yokken hiçbir şey çizmez. */
export function NotificationList({ onOpen, embedded }: { onOpen: (item: RemoteNotification) => void; embedded?: boolean }) {
  const social = useSocial();
  const [busy, setBusy] = useState<string>();
  const requests = social.notifications.filter((item) => item.type === 'friend_request' && social.relationOf(item.user.id) === 'incoming');
  const others = social.notifications.filter((item) => item.type !== 'friend_request');
  async function answer(item: RemoteNotification, accept: boolean) {
    if (busy) return;
    setBusy(item.id);
    try {
      await social.setFriend({ ...item.user, bio: null }, accept ? 'add' : 'remove');
      haptics.success();
      void social.refreshNotifications();
    } catch {
      haptics.error();
      Alert.alert(t('İstek güncellenemedi'), t('Bağlantını kontrol edip tekrar dene.'));
    } finally { setBusy(undefined); }
  }
  if (embedded && (social.status !== 'ready' || (!requests.length && !others.length))) return null;
  if (social.status === 'guest') return <SignInPrompt bare icon="notifications-outline" title={t('Bildirimlerin burada')}
    detail={t('Arkadaşlık istekleri, beğeniler ve yorumlar için hesabınla giriş yap.')} />;
  if (social.status !== 'ready') return <Text style={styles.empty}>{t('Bildirimler için bağlantı bekleniyor…')}</Text>;
  if (!requests.length && !others.length) return <View style={styles.emptyBox}>
    <Ionicons name="notifications-outline" size={34} color={travel.faint} />
    <Text style={styles.emptyTitle}>{t('Henüz bildirim yok')}</Text>
    <Text style={styles.empty}>{t('Arkadaşlık istekleri, beğeniler ve yorumlar burada görünür.')}</Text>
  </View>;
  return <View style={styles.list}>
    {requests.length ? <View style={styles.group}>
      <TravelMaterial radius={22} />
      <Text style={styles.groupTitle}>{t('Arkadaşlık istekleri')}</Text>
      {requests.map((item) => <View key={item.id} style={styles.row}>
        <Pressable style={({ pressed }) => [styles.requestUser, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={t('{name} profilini aç', { name: item.user.name })} onPress={() => onOpen(item)}>
        <PersonAvatar name={item.user.name} avatar={item.user.avatar} size={44} />
        <View style={styles.copy}>
          <PersonName style={styles.name} name={item.user.name} plus={item.user.plus} />
          <Text style={styles.detail} numberOfLines={1}>@{item.user.handle} · {timeAgo(item.at)}</Text>
        </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('{name} isteğini kabul et', { name: item.user.name })} disabled={!!busy}
          onPress={() => { void answer(item, true); }} style={({ pressed }) => [styles.accept, pressed && styles.pressed]}>
          <Text style={styles.acceptText}>{t('Kabul et')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('{name} isteğini reddet', { name: item.user.name })} disabled={!!busy} hitSlop={6}
          onPress={() => { void answer(item, false); }} style={({ pressed }) => [styles.decline, pressed && styles.pressed]}>
          <Ionicons name="close" size={18} color={travel.muted} />
        </Pressable>
      </View>)}
    </View> : null}
    {others.length ? <View style={styles.group}>
      <TravelMaterial radius={22} />
      {others.map((item, index) => <Pressable key={item.id} accessibilityRole="button" onPress={() => onOpen(item)}
        style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}>
        <View>
          <PersonAvatar name={item.user.name} avatar={item.user.avatar} size={44} />
          <View style={[styles.kind, { backgroundColor: kindColor[item.type] }]}><Ionicons name={kindIcon[item.type]} size={11} color="#FFFFFF" /></View>
        </View>
        <Text style={styles.sentence} numberOfLines={3}>
          <Text style={styles.name}>{item.user.name}</Text>{item.user.plus ? <>{' '}<Ionicons name="checkmark-circle" size={14} color={plusBlue} accessibilityLabel={t('Orvian Plus üyesi')} /></> : null} {notificationText(item)} <Text style={styles.time}>{timeAgo(item.at)}</Text>
        </Text>
        {item.post?.photo ? <Image source={{ uri: item.post.photo }} style={styles.thumb} /> : null}
      </Pressable>)}
    </View> : null}
  </View>;
}

const kindIcon = { friend_request: 'person-add', friend_accepted: 'people', like: 'heart', comment: 'chatbubble' } as const;
const kindColor = { friend_request: '#6B44C9', friend_accepted: '#2E8B57', like: '#E0245E', comment: '#1F6FEB' } as const;

/** Yeni bildirim afişi: üstten kayar, 4 sn sonra kendiliğinden çekilir; dokununca ilgili profili veya gönderiyi açar. */
function NotificationBanner({ onOpen }: { onOpen: (item: RemoteNotification) => void }) {
  const social = useSocial();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const y = useRef(new Animated.Value(-160)).current;
  const [shown, setShown] = useState<RemoteNotification>();
  const item = social.fresh;
  useEffect(() => {
    if (!item) return undefined;
    setShown(item);
    haptics.light();
    if (reduceMotion) y.setValue(0);
    else Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 180 }).start();
    const timer = setTimeout(() => social.dismissFresh(), 4_500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);
  useEffect(() => {
    if (item || !shown) return;
    Animated.timing(y, { toValue: -160, duration: reduceMotion ? 0 : 220, useNativeDriver: true }).start(() => setShown(undefined));
  }, [item, reduceMotion, shown, y]);
  if (!shown) return null;
  return <Animated.View pointerEvents="box-none" style={[styles.bannerWrap, { top: insets.top + 6, transform: [{ translateY: y }] }]}>
    <Pressable accessibilityRole="button" accessibilityLiveRegion="polite"
      accessibilityLabel={shown.user.name + ' ' + notificationText(shown)}
      onPress={() => onOpen(shown)} style={styles.banner}>
      <TravelMaterial radius={24} floating />
      <PersonAvatar name={shown.user.name} avatar={shown.user.avatar} size={38} />
      <View style={styles.copy}>
        <Text style={styles.bannerApp}>{t('ORVIAN · şimdi')}</Text>
        <Text style={styles.bannerText} numberOfLines={2}><Text style={styles.name}>{shown.user.name}</Text> {notificationText(shown)}</Text>
      </View>
    </Pressable>
  </Animated.View>;
}

/** Zil düğmesi + okunmamış rozeti (Keşfet, Akış ve Profil başlıklarında). */
export function NotificationBell({ dark, size = 44 }: { dark?: boolean; size?: number }) {
  const social = useSocial();
  if (!social.enabled) return null;
  const count = social.unread;
  return <Pressable accessibilityRole="button" accessibilityLabel={count ? t('Bildirimler') + ', ' + t('{n} yeni', { n: count }) : t('Bildirimler')}
    onPress={() => { haptics.selection(); social.openNotifications(); }} hitSlop={4}
    style={({ pressed }) => [styles.bell, { width: size, height: size, borderRadius: size / 2 }, pressed && styles.pressed]}>
    <TravelMaterial radius={size / 2} floating dark={dark} />
    <Ionicons name={count ? 'notifications' : 'notifications-outline'} size={21} color={dark ? '#FFFFFF' : travel.ink} />
    {count ? <View style={styles.badge}><Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text></View> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  requestUser: { flex: 1, minWidth: 0, alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44 },
  list: { gap: 14 },
  group: { borderRadius: 22, paddingHorizontal: 12, paddingVertical: 4 },
  groupTitle: { color: travel.muted, fontSize: 13, fontWeight: '700', paddingTop: 10, paddingBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10, minHeight: 60 },
  divider: { borderTopColor: travel.line, borderTopWidth: StyleSheet.hairlineWidth },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  detail: { color: travel.muted, fontSize: 13 },
  sentence: { flex: 1, color: travel.ink, fontSize: 15, lineHeight: 20 },
  time: { color: travel.faint, fontSize: 13 },
  thumb: { width: 46, height: 46, borderRadius: 10, backgroundColor: travel.subtle },
  kind: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFFFFF' },
  accept: { minHeight: 36, paddingHorizontal: 14, ...liquid.primary, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  acceptText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  decline: { width: 36, height: 36, ...liquid.quiet, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { alignItems: 'center', gap: 8, paddingVertical: 40 },
  emptyTitle: { color: travel.ink, fontSize: 18, fontWeight: '800' },
  empty: { color: travel.muted, fontSize: 14, textAlign: 'center', lineHeight: 20, paddingHorizontal: 20 },
  pressed: { opacity: 0.7 },
  bannerWrap: { position: 'absolute', left: 10, right: 10, zIndex: 1000, elevation: 30 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: 24, overflow: 'hidden', minHeight: 64,
    shadowColor: '#1C1035', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  bannerApp: { color: travel.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  bannerText: { color: travel.ink, fontSize: 14, lineHeight: 19 },
  bell: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 3, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#E0245E',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#FFFFFF' },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
});
