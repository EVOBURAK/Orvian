import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { Trip } from '../context/DiscoveryContext';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import { getPlaceCoordinates, type Place } from '../data/places';
import { popularityOf } from '../data/popularity';
import { distanceMeters, type GeoPoint } from '../routing/geo';
import { t, tn, tType, tx } from '../i18n';
import { localNumber } from '../i18n/routeUnits';
import { loadPushPreference, notificationsModule, pushPermission } from './pushNotifications';

/*
 * KİŞİYE ÖZEL BİLDİRİMLER (8 Aralık 2026).
 *
 * Cihazda zamanlanır (sunucu gerekmez, internetsiz de çalışır), uygulama her açılışta ve veriler değişince yeniden
 * kurar. Hepsi kullanıcının kendi verisinden: son konumu ya da seçtiği bölge, gittiği/planladığı yerler, gezileri.
 *   · Günün keşfi: önümüzdeki 3 sabah 09.30'da, yakınında henüz gitmediğin bir yer (her gün farklı).
 *   · Hafta sonu: cuma 17.30'da bölgendeki 3 öneri.
 *   · Geziler: başlamadan bir gün önce 19.00 ve ilk sabah 08.30.
 *   · Planladıkların: pazar 11.00'de listende bekleyen yerler.
 *   · Seni özledik: 4 gün uygulamayı açmazsan akşam 19.00'da (her açılışta ileri atılır, yani açan hiç görmez).
 * Sunucudan gelenler (arkadaşın paylaşımı, beğeni eşikleri, akşam özeti) aynı ayar listesinde: sunucuya `mute` gider.
 */

export type NotificationTopic = 'daily' | 'weekend' | 'trips' | 'planned' | 'comeback' | 'friend_post' | 'milestone' | 'digest' | 'trip' | 'group';
export const SERVER_TOPICS: NotificationTopic[] = ['friend_post', 'milestone', 'digest', 'trip', 'group'];
export const notificationTopics: { id: NotificationTopic; title: string; subtitle: string }[] = [
  { id: 'friend_post', title: 'Arkadaşların paylaşınca', subtitle: 'Yeni paylaşım ve hikâyeler' },
  { id: 'milestone', title: 'Beğeni kutlamaları', subtitle: 'Paylaşımın 5, 10, 25… beğeniye ulaşınca' },
  { id: 'trip', title: 'Ortak geziler', subtitle: 'Arkadaşın ortak geziye yer eklediğinde (toplu, birkaç dakikada bir)' },
  { id: 'group', title: 'Gruplar', subtitle: 'Yeni buluşma, katılma isteği ve onaylar' },
  { id: 'digest', title: 'Akşam özeti', subtitle: 'Günün arkadaş paylaşımları, bekleyen istekler' },
  { id: 'daily', title: 'Günün keşfi', subtitle: 'Sabah, yakınında henüz gitmediğin bir yer' },
  { id: 'weekend', title: 'Hafta sonu önerileri', subtitle: 'Cuma akşamı bölgenden 3 yer' },
  { id: 'trips', title: 'Gezi hatırlatmaları', subtitle: 'Gezin başlamadan bir gün önce ve ilk sabah' },
  { id: 'planned', title: 'Planladığın yerler', subtitle: 'Pazar günü listende bekleyenler' },
  { id: 'comeback', title: 'Uzun aradan sonra', subtitle: 'Birkaç gün uğramazsan yakınındaki yerler' },
];

const TOPICS_KEY = 'roamly.tool.push.topics';
const PREFIX = 'orvian-smart-';
type TopicState = Partial<Record<NotificationTopic, boolean>>;
let topics: TopicState = {};
let topicsLoaded: Promise<TopicState> | undefined;
const listeners = new Set<(value: TopicState) => void>();

export function loadNotificationTopics() {
  topicsLoaded ??= AsyncStorage.getItem(TOPICS_KEY).then((raw) => {
    try { topics = raw ? JSON.parse(raw) as TopicState : {}; } catch { topics = {}; }
    return topics;
  }).catch(() => topics);
  return topicsLoaded;
}
export function topicEnabled(state: TopicState, topic: NotificationTopic) { return state[topic] !== false; }
export function mutedServerTopics(state: TopicState = topics) { return SERVER_TOPICS.filter((topic) => !topicEnabled(state, topic)); }
export function setNotificationTopic(topic: NotificationTopic, on: boolean) {
  topics = { ...topics, [topic]: on };
  topicsLoaded = Promise.resolve(topics);
  void AsyncStorage.setItem(TOPICS_KEY, JSON.stringify(topics)).catch(() => undefined);
  for (const listener of listeners) listener(topics);
}
export function onNotificationTopics(listener: (value: TopicState) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// ---- zamanlama
export type SmartInput = {
  center: GeoPoint;
  regionName: string;
  visited: ReadonlySet<string>;
  planned: readonly Place[];
  trips: readonly Trip[];
  profileName: string;
};

type Scheduled = { id: string; date: Date; title: string; body: string; data: Record<string, unknown> };

const km = (meters: number) => meters < 1_000 ? Math.round(meters / 10) * 10 + ' m' : meters < 10_000
  ? localNumber((meters / 1000).toFixed(1).replace('.', ',')) + ' km' : Math.round(meters / 1000) + ' km';
const firstName = (name: string) => name.trim().split(/\s+/)[0] || '';

function at(base: Date, dayOffset: number, hours: number, minutes = 0) {
  const date = new Date(base);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/** Bugünden sonraki ilk `weekday` (0 pazar … 6 cumartesi) saat h:m; bugün ve saat geçmediyse bugün. */
function nextWeekday(now: Date, weekday: number, hours: number, minutes = 0) {
  for (let offset = 0; offset < 8; offset += 1) {
    const date = at(now, offset, hours, minutes);
    if (date.getDay() === weekday && date.getTime() > now.getTime() + 60_000) return date;
  }
  return at(now, 7, hours, minutes);
}

/** Gün sayısından türeyen sabit karışım: aynı gün yeniden kurulunca aynı yer seçilir, ertesi gün başka. */
function pick<T>(items: readonly T[], seed: number) {
  return items.length ? items[Math.abs(Math.floor(seed)) % items.length] : undefined;
}

function candidates(input: SmartInput, delta: number, limit: number) {
  const area = { latitude: input.center.latitude, longitude: input.center.longitude, latitudeDelta: delta, longitudeDelta: delta * 1.3 };
  return offlinePlacesIn(area, input.regionName, 400)
    .filter((place) => !input.visited.has(place.id) && place.category !== 'Konaklama')
    .map((place) => {
      const point = getPlaceCoordinates(place);
      return point ? { place, point, distance: distanceMeters(input.center, point) } : undefined;
    })
    .filter((item): item is { place: Place; point: GeoPoint; distance: number } => Boolean(item))
    // Bilinen + yakın önde; yakınlık tek başına seçmesin (hep aynı çeşme gelmesin).
    .sort((a, b) => popularityOf(b.place) - popularityOf(a.place) || a.distance - b.distance)
    .slice(0, limit);
}

function placeLine(place: Place) {
  return [place.typeLabel && tType(place.typeLabel), place.district || place.region].filter(Boolean).join(' · ');
}

export function planSmartNotifications(input: SmartInput, state: TopicState, now = new Date()): Scheduled[] {
  const plan: Scheduled[] = [];
  const day = Math.floor(now.getTime() / 86_400_000);
  const name = firstName(input.profileName);

  if (topicEnabled(state, 'daily')) {
    const pool = candidates(input, 0.7, 40);
    const used = new Set<string>();
    for (let offset = 0; offset < 3; offset += 1) {
      const date = at(now, offset, 9, 30);
      if (date.getTime() <= now.getTime() + 60_000) continue;
      const options = pool.filter((item) => !used.has(item.place.id));
      const chosen = pick(options, (day + offset) * 7919);
      if (!chosen) break;
      used.add(chosen.place.id);
      plan.push({ id: 'daily-' + offset, date, title: t('Günün keşfi: {place}', { place: chosen.place.name }),
        body: (name ? name + ', ' : '') + t('{distance} ötende. {place}', { distance: km(chosen.distance), place: placeLine(chosen.place) })
          + (chosen.place.duration ? ' · ' + tx(chosen.place.duration) : ''),
        data: { type: 'place', placeId: chosen.place.id, lat: chosen.point.latitude, lon: chosen.point.longitude } });
    }
  }

  if (topicEnabled(state, 'weekend')) {
    const pool = candidates(input, 1.4, 30);
    const nature = pool.filter((item) => item.place.category === 'Doğa' || item.place.category === 'Manzara' || item.place.category === 'Yürüyüş');
    const history = pool.filter((item) => !nature.includes(item));
    const picks = [pick(nature, day), pick(history, day + 3), pick(history, day + 11)]
      .filter((item, index, all): item is NonNullable<typeof item> => Boolean(item) && all.findIndex((other) => other?.place.id === item?.place.id) === index);
    if (picks.length >= 2) {
      const names = picks.map((item) => item.place.name);
      plan.push({ id: 'weekend', date: nextWeekday(now, 5, 17, 30), title: t('Hafta sonu ne yapsak?'),
        body: t(input.regionName ? '{list} ve {last} {region} çevresinde seni bekliyor.' : '{list} ve {last} yakınında çevresinde seni bekliyor.',
          { list: names.slice(0, -1).join(', '), last: names[names.length - 1], region: input.regionName }),
        data: { type: 'nearby' } });
    }
  }

  if (topicEnabled(state, 'trips')) {
    for (const trip of input.trips) {
      const [y, m, d] = trip.startDate.split('-').map(Number);
      if (!y || !m || !d) continue;
      const start = new Date(y, m - 1, d);
      const stops = trip.days.reduce((sum, item) => sum + item.placeIds.length, 0);
      const unpacked = trip.packing.filter((item) => !item.done).length;
      const eve = at(start, -1, 19);
      if (eve.getTime() > now.getTime() + 60_000) plan.push({ id: 'trip-eve-' + trip.id, date: eve, title: t('Yarın başlıyor: {title}', { title: trip.title }),
        body: [trip.destination, tn('{n} gün', trip.days.length), stops ? tn('{n} durak planlı', stops) : t('henüz durak yok')].filter(Boolean).join(' · ')
          + '. ' + (unpacked ? tn('Çantada {n} eksik var.', unpacked) : t('İyi yolculuklar!')),
        data: { type: 'trip', tripId: trip.id } });
      const morning = at(start, 0, 8, 30);
      if (morning.getTime() > now.getTime() + 60_000) plan.push({ id: 'trip-day-' + trip.id, date: morning, title: t('{title} bugün 🎒', { title: trip.title }),
        body: stops ? tn('İlk gün {n} durak var. Rotayı açmak için dokun.', trip.days[0]?.placeIds.length ?? 0) : t('Bugün {place} yolundasın. Planı açmak için dokun.', { place: trip.destination }),
        data: { type: 'trip', tripId: trip.id } });
    }
  }

  if (topicEnabled(state, 'planned')) {
    const waiting = input.planned.filter((place) => !input.visited.has(place.id));
    const first = pick(waiting, day);
    if (first) plan.push({ id: 'planned', date: nextWeekday(now, 0, 11), title: t('Planladığın yerler bekliyor'),
      body: waiting.length > 1 ? tn('{name} ve {n} yer daha listende.', waiting.length - 1, { name: first.name }) : t('{name} listende. Bugün gidelim mi?', { name: first.name }),
      data: { type: 'planned' } });
  }

  if (topicEnabled(state, 'comeback')) {
    const pool = candidates(input, 0.5, 60);
    const nearest = [...pool].sort((a, b) => a.distance - b.distance)[0];
    if (nearest) plan.push({ id: 'comeback', date: at(now, 4, 19), title: t(input.regionName ? '{region} çevresinde {n}+ yer var' : 'Yakınında çevresinde {n}+ yer var', { region: input.regionName, n: pool.length }),
      body: t('En yakını {place}, {distance} ötende. Bir tur atmaya ne dersin?', { place: nearest.place.name, distance: km(nearest.distance) }),
      data: { type: 'place', placeId: nearest.place.id, lat: nearest.point.latitude, lon: nearest.point.longitude } });
  }
  return plan;
}

let running: Promise<void> = Promise.resolve();
/** Eski kişisel bildirimleri silip yenilerini kurar. Bildirim kapalıysa yalnız siler. */
export function rescheduleSmartNotifications(input: SmartInput) {
  running = running.then(async () => {
    const N = notificationsModule();
    if (!N) return;
    const scheduled = await N.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(scheduled.filter((item) => item.identifier.startsWith(PREFIX))
      .map((item) => N.cancelScheduledNotificationAsync(item.identifier).catch(() => undefined)));
    if ((await loadPushPreference()) === 'off' || (await pushPermission()) !== 'granted') return;
    const state = await loadNotificationTopics();
    for (const item of planSmartNotifications(input, state)) {
      await N.scheduleNotificationAsync({
        identifier: PREFIX + item.id,
        content: { title: item.title, body: item.body, sound: 'orvian.wav', data: item.data },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: item.date, ...(Platform.OS === 'android' ? { channelId: 'discovery-v2' } : null) },
      }).catch(() => undefined);
    }
  }).catch(() => undefined);
  return running;
}
