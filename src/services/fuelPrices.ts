import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { apiBase, apiEnabled } from './social/api';
import type { FuelPrices } from './tripInsights';

/*
 * GÜNÜN AKARYAKIT FİYATI (1 Ocak 2027): Türkiye ortalaması, ₺/L. Orvian sunucusu EPDK'nın günlük bayi satış fiyatı bülteninden alır
 * (server/api/fuel.js). İstekte kişiye ait hiçbir şey yoktur; son bilinen fiyat telefonda durur, internet yokken de hesap yapılır.
 */
export type FuelBulletin = { /** "2027-01-01" */ date: string; prices: FuelPrices; /** Bir hafta önceki fiyat. */ week?: FuelPrices };
const KEY = 'roamly.fuel-prices.v1';
const FRESH_MS = 3 * 3_600_000;
const RETRY_MS = 10 * 60_000;
/** Bundan eski bülten "günün fiyatı" sayılmaz. */
const MAX_AGE_DAYS = 10;

let bulletin: FuelBulletin | undefined;
let checkedAt = 0;
let triedAt = 0;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

const price = (value: unknown) => typeof value === 'number' && value > 1 && value < 1_000 ? value : undefined;
function readPrices(value: unknown): FuelPrices {
  const { benzin, dizel, lpg } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return { benzin: price(benzin), dizel: price(dizel), lpg: price(lpg) };
}
/** Sunucu yanıtı ya da telefondaki kayıt; bozuksa ya da çok eskiyse undefined. */
export function readBulletin(value: unknown, now = Date.now()): FuelBulletin | undefined {
  const { date, prices, week } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || now - Date.parse(date) > MAX_AGE_DAYS * 86_400_000) return undefined;
  const today = readPrices(prices);
  return today.benzin || today.dizel || today.lpg ? { date, prices: today, ...(week ? { week: readPrices(week) } : null) } : undefined;
}

async function refresh() {
  if (!bulletin) {
    const saved = await AsyncStorage.getItem(KEY).then((raw) => raw ? JSON.parse(raw) as { at?: number; bulletin?: unknown } : undefined).catch(() => undefined);
    bulletin = readBulletin(saved?.bulletin);
    if (bulletin) { checkedAt = saved?.at ?? 0; listeners.forEach((listener) => listener()); }
  }
  if (!apiEnabled || Date.now() - checkedAt < FRESH_MS || Date.now() - triedAt < RETRY_MS) return;
  triedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(apiBase + '/v1/fuel-prices', { signal: controller.signal, headers: { Accept: 'application/json' } });
    const next = response.ok ? readBulletin(await response.json()) : undefined;
    if (!next) return;
    bulletin = next;
    checkedAt = Date.now();
    listeners.forEach((listener) => listener());
    await AsyncStorage.setItem(KEY, JSON.stringify({ at: checkedAt, bulletin: next }));
  } catch { /* internet yok: son bilinen fiyat kalır */ } finally { clearTimeout(timer); }
}
export function loadFuelPrices() { loading ??= refresh().finally(() => { loading = undefined; }); return loading; }

/** Son bilinen fiyatlar (sürüş günlüğü gibi ekran dışı işler için). */
export const fuelPrices = () => bulletin?.prices;
export function useFuelPrices() {
  useEffect(() => { void loadFuelPrices(); }, []);
  return useSyncExternalStore(subscribe, () => bulletin);
}
