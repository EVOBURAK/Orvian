import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { Trip } from '../context/DiscoveryContext';
import { countLimits, quotas, quotaWarnsAt, type CountFeature, type PlusFeature, type QuotaFeature } from '../data/plus';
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
/** Üyelik başlayınca ve yenilemesi kapanınca bir kez gelen tam ekran (components/plus/PlusMoment.tsx). */
export type PlusMomentKind = 'welcome' | 'cancelled';
export const plusMoments = gateHosts<PlusMomentKind>();
/** Hak azalınca ya da bitince: uyarıyı açık olan en üst pencere gösterir (components/account/PlusGate.tsx). */
export const plusSpent = gateHosts<{ feature: QuotaFeature; left: number }>();
export const openPlus = (view: PlusFeature | 'page' = 'page') => plusHosts.show(view);

let account: string | undefined;
/** Hesap ve iş başına: hangi dönemde kaç kez. Dönem değişince sayaç kendiliğinden sıfırdan başlar. */
type Usage = Record<string, [period: string, count: number]>;
let usage: Usage = {};
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const restored = AsyncStorage.getItem(KEY).then((raw) => {
  const saved = raw ? JSON.parse(raw) as { v?: number; used?: Usage } : undefined;
  if (saved?.v === 2 && saved.used) { usage = { ...saved.used, ...usage }; changed(); }
}).catch(() => undefined);

/** PremiumContext bildirir: sınırlar bu hesaba uygulanıyorsa kimliği, yoksa undefined. */
export function setPlusGate(owner: string | undefined) {
  if (account === owner) return;
  account = owner;
  changed();
}
export const hasFreeLimits = () => account !== undefined;

/** İçinde bulunulan hafta (pazartesinin tarihi) ya da ay ("2026-12"). */
function periodOf(feature: QuotaFeature, today = new Date()) {
  if (quotas[feature].per === 'month') return toISODate(today).slice(0, 7);
  return toISODate(addDays(today, -((today.getDay() + 6) % 7)));
}
/** Hakkın yenileneceği gün: gelecek pazartesi ya da gelecek ayın biri. */
export function renewsOn(feature: QuotaFeature, today = new Date()) {
  if (quotas[feature].per === 'month') return new Date(today.getFullYear(), today.getMonth() + 1, 1);
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7 - ((today.getDay() + 6) % 7));
}
/** Bu dönemde kalan ücretsiz hak; sınır uygulanmıyorsa undefined. */
function plusLeft(feature: QuotaFeature) {
  if (account === undefined) return undefined;
  const [period, count] = usage[account + ':' + feature] ?? ['', 0];
  return Math.max(0, quotas[feature].n - (period === periodOf(feature) ? count : 0));
}
export const usePlusLeft = (feature: QuotaFeature) => useSyncExternalStore(subscribe, () => plusLeft(feature));

/** Bu işin ücretsiz hakkı dolduysa Plus kartını açar. */
export function plusNeeded(feature: QuotaFeature) {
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
/** Yalnız Plus'ta olan bir işe ya da görünüme dokunuldu mu. */
export function plusOnly(locked: boolean, feature: PlusFeature = 'looks') {
  if (!locked || account === undefined) return false;
  openPlus(feature);
  return true;
}

/** Haktan düşer; hak azaldıysa haber verir. */
export function countPlus(feature: QuotaFeature, amount = 1) {
  if (account === undefined) return;
  const slot = account + ':' + feature;
  void restored.then(() => {
    const now = periodOf(feature);
    const [period, count] = usage[slot] ?? ['', 0];
    usage = { ...usage, [slot]: [now, (period === now ? count : 0) + amount] };
    changed();
    const left = plusLeft(feature);
    if (amount === 1 && left !== undefined && quotaWarnsAt(feature, left)) plusSpent.show({ feature, left });
    return AsyncStorage.setItem(KEY, JSON.stringify({ v: 2, used: usage }));
  }).catch(() => undefined);
}

/** Yeni gezi ücretsiz sınırı aşıyor mu: aylık hak ve aynı anda duran gezi. Biten ve başkasının ortak ettiği geziler sayılmaz. Kaydedince `countPlus('newTrip')`. */
export function newTripNeedsPlus(trips: readonly Trip[]) {
  if (plusNeeded('newTrip')) return true;
  const today = todayISO();
  return plusNeededFor('trips', trips.filter(({ startDate, days, shared }) => {
    const start = parseISODate(startDate);
    return (!shared || shared.role === 'owner') && (!start || toISODate(addDays(start, Math.max(0, days.length - 1))) >= today);
  }).length);
}

/** Sunucu "ücretsiz hakkın doldu" dediyse kartı açar (ApiError.plus); hak başka telefonda da harcanmış olabilir. */
export function plusRefusal(error: unknown, feature: QuotaFeature) {
  if (!(error && typeof error === 'object' && 'plus' in error && error.plus)) return false;
  countPlus(feature, quotas[feature].n);
  openPlus(feature);
  return true;
}
