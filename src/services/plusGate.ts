import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { Trip } from '../context/DiscoveryContext';
import { countLimits, dailyLimits, type CountFeature, type DailyFeature, type PlusFeature } from '../data/plus';
import { gateHosts } from './accountGate';
import { addDays, parseISODate, todayISO, toISODate } from './dates';

/*
 * PLUS KAPISI: ücretsiz sınır dolunca Orvian Plus kartını açar (components/account/PlusGate.tsx).
 *  - `if (plusNeeded('roadTime')) return;` işe başlamadan, `countPlus('roadTime')` iş sonuç verince: yarım kalan hak yemez.
 *  - Sınır yalnız mağaza "üyelik yok" dediğinde uygulanır. Abonelik satılmıyorsa ya da mağazaya ulaşılamıyorsa her şey açıktır.
 */
const KEY = 'roamly.tool.plus.usage';
/** 'page': üyelik sayfası; gerisi dolan sınırın kartı. */
export const plusHosts = gateHosts<PlusFeature | 'page'>();
export const openPlus = (view: PlusFeature | 'page' = 'page') => plusHosts.show(view);

let account: string | undefined;
let usage: { day: string; used: Record<string, number> } = { day: '', used: {} };
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const restored = AsyncStorage.getItem(KEY).then((raw) => {
  const saved = raw ? JSON.parse(raw) as typeof usage : undefined;
  if (saved && typeof saved.day === 'string' && saved.used && !usage.day) { usage = saved; changed(); }
}).catch(() => undefined);

/** PremiumContext bildirir: sınırlar bu hesaba uygulanıyorsa kimliği, yoksa undefined. */
export function setPlusGate(owner: string | undefined) {
  if (account === owner) return;
  account = owner;
  changed();
}
export const hasFreeLimits = () => account !== undefined;

/** Bugün kalan ücretsiz hak; sınır uygulanmıyorsa undefined. */
function plusLeft(feature: DailyFeature) {
  if (account === undefined) return undefined;
  const used = usage.day === todayISO() ? usage.used[account + ':' + feature] ?? 0 : 0;
  return Math.max(0, dailyLimits[feature] - used);
}
export const usePlusLeft = (feature: DailyFeature) => useSyncExternalStore(subscribe, () => plusLeft(feature));

/** Bu işin ücretsiz hakkı dolduysa Plus kartını açar. */
export function plusNeeded(feature: DailyFeature) {
  if (plusLeft(feature) !== 0) return false;
  openPlus(feature);
  return true;
}
/** Bir tane daha eklemek sınırı aşıyorsa Plus kartını açar; `now` şu anki sayı. */
export function plusNeededFor(feature: CountFeature, now: number) {
  if (account === undefined || now < countLimits[feature]) return false;
  openPlus(feature);
  return true;
}
/** Yalnız Plus'ta olan bir görünüme dokunuldu mu. */
export function plusOnly(locked: boolean, feature: PlusFeature = 'looks') {
  if (!locked || account === undefined) return false;
  openPlus(feature);
  return true;
}

/** Günlük haktan düşer. */
export function countPlus(feature: DailyFeature, amount = 1) {
  if (account === undefined) return;
  const slot = account + ':' + feature;
  void restored.then(() => {
    const day = todayISO();
    const used = usage.day === day ? usage.used : {};
    usage = { day, used: { ...used, [slot]: (used[slot] ?? 0) + amount } };
    changed();
    return AsyncStorage.setItem(KEY, JSON.stringify(usage));
  }).catch(() => undefined);
}

/** Yeni gezi ücretsiz sınırı aşıyor mu: biten ve başkasının ortak ettiği geziler sayılmaz. */
export function newTripNeedsPlus(trips: readonly Trip[]) {
  const today = todayISO();
  return plusNeededFor('trips', trips.filter(({ startDate, days, shared }) => {
    const start = parseISODate(startDate);
    return (!shared || shared.role === 'owner') && (!start || toISODate(addDays(start, Math.max(0, days.length - 1))) >= today);
  }).length);
}

/** Sunucu "ücretsiz hakkın doldu" dediyse kartı açar (ApiError.plus); hak başka telefonda da harcanmış olabilir. */
export function plusRefusal(error: unknown, feature: DailyFeature) {
  if (!(error && typeof error === 'object' && 'plus' in error && error.plus)) return false;
  countPlus(feature, dailyLimits[feature]);
  openPlus(feature);
  return true;
}
