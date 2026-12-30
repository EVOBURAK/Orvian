import { useCallback, useMemo } from 'react';
import type { CarBody } from '../data/carBodies';
import { knownConsumption } from '../data/carModels';
import { newId, useStored } from '../features/storage';
import { currentLanguage } from '../i18n';
import { api, ApiError, apiEnabled, hasApiToken } from './social/api';
import { defaultVehicle, estimateFuel, type FuelKind, type Vehicle } from './tripInsights';

/*
 * GARAJIM (30 Aralık 2026, kullanıcı isteği): marka, model, yıl ve kilometreden yakıt tahmini; birden çok araç; yakıt defteri.
 *  - Etkin araç eski anahtarda (`nav.vehicle`) durur: rota paneli, sürüş günlüğü ve harita işareti onu okur. Bütün araçlar `nav.garage`'da.
 *  - Tüketim üç kaynaktan gelir, sonraki öncekini geçer: model listesi (data/carModels) → yapay zekâ (server/api/vehicle.js; yalnız
 *    marka, model, yıl ve yakıt gider) → aracın kendi yakıt defteri (iki dolum arasında gerçekten yakılan).
 *  - Hepsi cihazda kalır.
 */
export type CarColor = 'mavi' | 'kirmizi' | 'beyaz' | 'siyah' | 'gumus' | 'turuncu' | 'yesil';
/** `paint`: gövdeye verilen boya. */
export const carColors: Record<CarColor, { label: string; paint: `#${string}` }> = {
  mavi: { label: 'Mavi', paint: '#1F55D8' }, beyaz: { label: 'Beyaz', paint: '#F4F6F9' }, siyah: { label: 'Siyah', paint: '#2B3038' },
  gumus: { label: 'Gümüş', paint: '#AEB6C1' }, kirmizi: { label: 'Kırmızı', paint: '#D22B2B' }, turuncu: { label: 'Turuncu', paint: '#EE7A1E' }, yesil: { label: 'Yeşil', paint: '#1E8A55' },
};
export type ConsumptionSource = 'self' | 'list' | 'ai' | 'log';
export type Car = Vehicle & { id: string; brand?: string; model?: string; year?: number; km?: number; color?: CarColor; /** Seçilmediyse modele göre (data/carModels bodyOf). */ body?: CarBody; source?: ConsumptionSource };
export type FillUp = { id: string; car: string; at: number; /** Dolumdaki kilometre sayacı. */ km: number; amount: number; /** Ödenen toplam. */ paid?: number };

const FIRST = 'ilk';
export const carName = (car: Pick<Car, 'brand' | 'model'>) => [car.brand, car.model].filter(Boolean).join(' ');

/** Yaşlanan motorun payı: 80.000 km'den sonra her 100.000 km'de %2, en çok %8. Elektrikli araçta pil menzili azaltır, tüketimi değil. */
export function wearFactor(km: number | undefined, fuel: FuelKind) {
  return fuel === 'elektrik' || !km ? 1 : 1 + Math.min(0.08, Math.max(0, km - 80_000) / 100_000 * 0.02);
}
const tenth = (value: number) => Math.round(value * 10) / 10;

/** Model listesinden tahmin (internetsiz). 2008'den eski motorlar listedekinden fazla yakar. */
export function listEstimate(car: Pick<Car, 'brand' | 'model' | 'year' | 'km' | 'fuel'>) {
  const base = knownConsumption(car.brand ?? '', car.model ?? '', car.fuel);
  return base === undefined ? undefined : tenth(base * (car.year && car.year < 2008 && car.fuel !== 'elektrik' ? 1.06 : 1) * wearFactor(car.km, car.fuel));
}

export type AiEstimate = { consumption: number; low?: number; high?: number; note?: string };
/** Yapay zekâdan tahmin. Sunucuda bu uç yoksa (eski sürüm) ya da oturum yoksa undefined. */
export async function aiEstimate(car: Pick<Car, 'brand' | 'model' | 'year' | 'km' | 'fuel'>, signal?: AbortSignal): Promise<AiEstimate | undefined> {
  if (!apiEnabled || !hasApiToken() || !car.brand || !car.model) return undefined;
  try {
    const { consumption, low, high, note } = await api<AiEstimate>('/v1/ai/vehicle', { method: 'POST', signal, timeoutMs: 30_000,
      body: { brand: car.brand, model: car.model, year: car.year, fuel: car.fuel, lang: currentLanguage() } });
    if (typeof consumption !== 'number' || !(consumption > 0)) return undefined;
    const wear = wearFactor(car.km, car.fuel);
    return { consumption: tenth(consumption * wear), low: low && tenth(low * wear), high: high && tenth(high * wear), note };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

/** Yakıt defterinden gerçek tüketim: ilk dolumdan sonra yakılanların toplamı / gidilen yol. İki dolum ve 100 km yoksa undefined. */
export function measuredConsumption(fills: readonly FillUp[]) {
  const sorted = [...fills].sort((a, b) => a.km - b.km);
  const distance = sorted.length > 1 ? sorted[sorted.length - 1].km - sorted[0].km : 0;
  if (distance < 100) return undefined;
  const used = sorted.slice(1).reduce((sum, fill) => sum + fill.amount, 0);
  const value = used / distance * 100;
  return value > 0.5 && value < 80 ? { consumption: tenth(value), distance, used } : undefined;
}

export function useGarage() {
  const [active, setActive, activeLoaded] = useStored<Vehicle & Partial<Car>>('nav.vehicle', defaultVehicle);
  const [list, setList, listLoaded] = useStored<Car[]>('nav.garage', []);
  const [fills, setFills, fillsLoaded] = useStored<FillUp[]>('nav.fills', []);
  const loaded = activeLoaded && listLoaded && fillsLoaded;
  // Garajdan önce girilmiş araç kaybolmaz: ilk araç odur.
  const cars = useMemo<Car[]>(() => list.length ? list : [{ ...active, id: active.id ?? FIRST }], [list, active]);
  const activeId = active.id ?? cars[0].id;

  const save = useCallback((car: Car) => {
    if (!loaded) return;
    const added = !cars.some((item) => item.id === car.id);
    setList((current) => { const all = current.length ? current : cars; return added ? [...all, car] : all.map((item) => item.id === car.id ? car : item); });
    // Yeni araç hemen seçilir; öbüründe yalnız hâlâ etkin olan yenilenir (araç değiştirirken alandan çıkan eski kayıt seçimi geri almasın).
    setActive((current) => added || (current.id ?? FIRST) === car.id ? car : current);
  }, [loaded, cars, setList, setActive]);
  const choose = useCallback((id: string) => {
    const car = cars.find((item) => item.id === id);
    if (!car) return;
    setList(cars);
    setActive(car);
  }, [cars, setActive, setList]);
  const remove = useCallback((id: string) => {
    if (cars.length < 2) return;
    const rest = cars.filter((item) => item.id !== id);
    setList(rest);
    setFills((current) => current.filter((fill) => fill.car !== id));
    if (id === activeId) setActive(rest[0]);
  }, [cars, activeId, setActive, setFills, setList]);

  const addFill = useCallback((fill: Omit<FillUp, 'id'>) => {
    if (!loaded) return;
    const next = [{ ...fill, id: newId() }, ...fills].sort((a, b) => b.km - a.km).slice(0, 600);
    setFills(next);
    const car = cars.find((item) => item.id === fill.car);
    if (!car) return;
    const measured = measuredConsumption(next.filter((item) => item.car === car.id));
    save({ ...car, km: Math.max(car.km ?? 0, fill.km), ...(fill.paid && { price: Math.round(fill.paid / fill.amount * 100) / 100 }),
      ...(measured && { consumption: measured.consumption, source: 'log' as const }) });
  }, [loaded, fills, cars, save, setFills]);
  const removeFill = useCallback((id: string) => setFills((current) => current.filter((fill) => fill.id !== id)), [setFills]);

  return { cars, active: cars.find((item) => item.id === activeId) ?? cars[0], loaded, save, choose, remove, fills, addFill, removeFill };
}

/** Etkin araç: rota paneli ve sürüş günlüğü. Buradan yapılan düzeltme garajdaki araca da yazılır. */
export function useVehicle() {
  const { active, save } = useGarage();
  const update = useCallback((next: Vehicle) => save({ ...active, ...next, price: next.price,
    ...(next.consumption !== active.consumption && { source: 'self' as const }) }), [active, save]);
  return [active, update] as const;
}

/** Tamamlanan yolculuğun yakıtı ve tutarı (ortalama hıza göre). */
export function driveFuel(car: Car, meters: number, seconds: number) {
  const { amount, unit, cost } = estimateFuel({ distanceMeters: meters, durationSeconds: seconds, steps: [] }, car);
  return { fuel: Math.round(amount * 100) / 100, unit, ...(cost && { cost: Math.round(cost) }) };
}
