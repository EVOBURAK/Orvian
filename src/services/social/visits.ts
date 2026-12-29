import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { t, tn } from '../../i18n';
import { api, ApiError } from './api';

/*
 * ARKADAŞLARIN ZİYARETLERİ (30 Aralık 2026): yer kartındaki "Ayşe geçen ay buradaydı" ve İl kapışması.
 * Yalnız kişi kendisi açınca paylaşılır, karşılıklıdır (kapalıyken arkadaşların da görünmez) ve kapatınca sunucudan silinir.
 * Giden: açık iller, Orvian'ın herkeste aynı olan yerlerinin kimliği ve ziyaretin ayı. Gün, saat, konum noktası ve kişinin
 * kendi eklediği yerler gitmez. Eşitlemeyi `components/social/VisitSync` yürütür; sunucu tarafı `server/api/visits.js`.
 */
export type VisitRow = [id: string, month: number];
export type FriendVisits = { id: string; plates: number[]; places: VisitRow[] };
export type VisitPayload = { plates: number[]; places: VisitRow[] };
export type VisitState = {
  owner?: string;
  /** 'missing': sunucu bu özelliği henüz bilmiyor; hiçbir yerde gösterilmez. */
  status: 'idle' | 'loading' | 'ready' | 'error' | 'missing';
  mine: boolean;
  /** Paylaşan arkadaş sayısı (kendin kapalıyken de bilinir). */
  sharing: number;
  stamp: string;
  friends: FriendVisits[];
  /** Yer kimliği → oraya giden arkadaşlar, en yakın ay başta. */
  byPlace: ReadonlyMap<string, readonly { id: string; month: number }[]>;
};

const EVERY_MS = 10 * 60_000;
const MAX_PLACES = 800;
const none: VisitState = { status: 'idle', mine: false, sharing: 0, stamp: '', friends: [], byPlace: new Map() };
let state = none;
let checkedAt = 0;
let running: Promise<void> | undefined;
const watchers = new Set<() => void>();
const subscribe = (watch: () => void) => { watchers.add(watch); return () => { watchers.delete(watch); }; };
const snapshot = () => state;
export const useVisits = () => useSyncExternalStore(subscribe, snapshot, snapshot);
function put(patch: Partial<VisitState>) {
  state = { ...state, ...patch };
  watchers.forEach((watch) => watch());
}

/** Hesap değişti ya da çıkış yapıldı: önceki hesabın arkadaşları bellekte kalmaz. */
export function openVisits(owner: string | undefined) {
  if (state.owner === owner) return;
  checkedAt = 0;
  running = undefined;
  state = { ...none, owner };
  watchers.forEach((watch) => watch());
}

export function indexVisits(friends: readonly FriendVisits[]) {
  const map = new Map<string, { id: string; month: number }[]>();
  for (const friend of friends) for (const [id, month] of friend.places) {
    const row = map.get(id);
    if (row) row.push({ id: friend.id, month }); else map.set(id, [{ id: friend.id, month }]);
  }
  for (const row of map.values()) if (row.length > 1) row.sort((a, b) => b.month - a.month);
  return map;
}

type Answer = { mine: boolean; sharing: number; stamp: string; friends?: FriendVisits[] };
/** Arkadaşların listesi. 10 dakikada birden sık istenmez; `force` (kapışma sayfası açılınca) hemen sorar. */
export function refreshVisits(force = false): Promise<void> {
  const { owner } = state;
  if (!owner || (!force && Date.now() - checkedAt < EVERY_MS)) return Promise.resolve();
  if (running) return running;
  if (state.status === 'idle') put({ status: 'loading' });
  const job: Promise<void> = (async () => {
    try {
      const answer = await api<Answer>('/v1/visits?known=' + encodeURIComponent(state.mine ? state.stamp : ''));
      if (state.owner !== owner) return;
      checkedAt = Date.now();
      put({ status: 'ready', mine: answer.mine, sharing: answer.sharing, stamp: answer.stamp,
        ...(!answer.mine ? { friends: [], byPlace: new Map() } : answer.friends ? { friends: answer.friends, byPlace: indexVisits(answer.friends) } : {}) });
    } catch (problem) {
      if (state.owner !== owner) return;
      const missing = problem instanceof ApiError && problem.status === 404;
      if (missing) checkedAt = Date.now();
      // Elde liste varken kısa kopukluk ekranı bozmaz.
      if (missing || state.status !== 'ready') put({ status: missing ? 'missing' : 'error' });
    }
  })().finally(() => { if (running === job) running = undefined; });
  running = job;
  return job;
}

const sentKey = (owner: string) => 'orvian.visits.sent.' + owner;
const digest = (payload: VisitPayload) => JSON.stringify(payload);

/** Paylaşımı aç (kişinin düğmeye basmasıyla). Hata olursa fırlatır, ekran söyler. */
export async function startSharing(payload: VisitPayload) {
  const { owner } = state;
  if (!owner) throw new ApiError('Oturum yok', 401);
  await api('/v1/visits', { method: 'PUT', body: { ...payload, start: true } });
  if (state.owner !== owner) return;
  put({ mine: true });
  void AsyncStorage.setItem(sentKey(owner), digest(payload)).catch(() => undefined);
  await (running ?? Promise.resolve());
  await refreshVisits(true);
}

/** Paylaşımı kapat: sunucudaki kayıt silinir, arkadaşlarınki de telefondan kalkar. */
export async function stopSharing() {
  const { owner } = state;
  if (!owner) return;
  await api('/v1/visits', { method: 'DELETE' });
  if (state.owner !== owner) return;
  put({ mine: false, stamp: '', friends: [], byPlace: new Map() });
  void AsyncStorage.removeItem(sentKey(owner)).catch(() => undefined);
}

/** Yeni ziyareti yazar; değişmediyse istek atmaz. */
export async function pushVisits(payload: VisitPayload) {
  const { owner, mine } = state;
  if (!owner || !mine) return;
  const sent = await AsyncStorage.getItem(sentKey(owner)).catch(() => null);
  const text = digest(payload);
  if (sent === text) return;
  // Yeni telefon: yedek geri yüklenmeden önceki boş liste, sunucudakini silmesin.
  if (sent === null && !payload.plates.length && !payload.places.length) return;
  const { mine: still } = await api<{ mine: boolean }>('/v1/visits', { method: 'PUT', body: payload });
  if (state.owner !== owner) return;
  if (!still) { put({ mine: false, stamp: '', friends: [], byPlace: new Map() }); return; }
  await AsyncStorage.setItem(sentKey(owner), text).catch(() => undefined);
}

// Sunucudaki kalıbın aynısı (visits.js PLACE): kişinin kendi yerleri, raptiyeler ve Google yerleri telefondan çıkmaz.
const SHARED_ID = /^(?:wd-Q\d{1,12}|(?:osm|food)-(?:node|way|relation)-\d{1,14}|otm-[A-Z]?\d{1,14}|gn-\d{1,12}|unesco-\d{1,6}(?::\d{1,3})?|tr-[a-z0-9-]{1,48}|[a-z]+(?:-[a-z]+)*)$/;
const monthOf = (at: number) => { const date = new Date(at); return date.getFullYear() * 100 + date.getMonth() + 1; };

export function visitPayload(plates: Iterable<number>, visitedIds: readonly string[], visits: Readonly<Record<string, number>>, own: ReadonlySet<string>): VisitPayload {
  const places = visitedIds.filter((id) => id.length <= 60 && SHARED_ID.test(id) && !own.has(id))
    .map((id) => ({ id, at: visits[id] ?? 0 })).sort((a, b) => b.at - a.at).slice(0, MAX_PLACES)
    .map(({ id, at }): VisitRow => [id, at > 0 ? monthOf(at) : 0]);
  return { plates: [...new Set(plates)].sort((a, b) => a - b), places };
}

const monthsAgo = (month: number, now: Date) => (now.getFullYear() - Math.floor(month / 100)) * 12 + now.getMonth() + 1 - month % 100;
/** "Ayşe geçen ay buradaydı". Ay yeterli: ne gün, ne de "şu an orada" bilgisi verilir. */
export function visitSentence(name: string, month: number, now = new Date()) {
  if (!month) return t('{name} burayı gezdi', { name });
  const ago = monthsAgo(month, now);
  if (ago <= 0) return t('{name} bu ay buradaydı', { name });
  if (ago === 1) return t('{name} geçen ay buradaydı', { name });
  if (ago < 12) return tn('{name} {n} ay önce buradaydı', ago, { name });
  return t('{name} {year} yılında buradaydı', { name, year: Math.floor(month / 100) });
}
/** Listede adın yanındaki kısa zaman. */
export function visitWhen(month: number, now = new Date()) {
  if (!month) return '';
  const ago = monthsAgo(month, now);
  return ago <= 0 ? t('bu ay') : ago === 1 ? t('geçen ay') : ago < 12 ? tn('{n} ay önce', ago) : String(Math.floor(month / 100));
}

export type Duel = { mine: number[]; theirs: number[]; both: number[]; onlyMine: number[]; onlyTheirs: number[]; places: number };
export function duelOf(me: VisitPayload, friend: FriendVisits): Duel {
  const [a, b] = [new Set(me.plates), new Set(friend.plates)];
  const visited = new Set(me.places.map(([id]) => id));
  return { mine: me.plates, theirs: friend.plates, both: me.plates.filter((plate) => b.has(plate)), onlyMine: me.plates.filter((plate) => !b.has(plate)),
    onlyTheirs: friend.plates.filter((plate) => !a.has(plate)), places: friend.places.filter(([id]) => visited.has(id)).length };
}
