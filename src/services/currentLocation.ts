import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { provinces } from '../data/provinces';
import { reverseEndpoint, type GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { requestJson } from './request';

/**
 * Uygulama genelinde paylaşılan son bilinen konum. Ayrı bir konum paketi olmadan, haritanın
 * (react-native-maps) kullanıcı konumu olaylarıyla beslenir: Harita ekranı ve LocationProbe yazar.
 */
export type LocationFix = GeoPoint & { at: number; accuracy?: number; speed?: number; heading?: number };
export type LocationStatus = 'idle' | 'locating' | 'ready' | 'unavailable';

/** Önceki sürümde "Konumum" modu bölge adı olarak saklanıyordu; açılışta gerçek il adına çevrilir. */
export const NEAR_ME = 'Konumum';

let last: LocationFix | null = null;
let status: LocationStatus = 'idle';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function getLastLocation() { return last; }
export function getLocationStatus() { return status; }

/**
 * Gerçek bir GPS ölçümü mü? Konum bulunmadan önce harita 0°,0° ("Null Island", Atlantik'te Gine Körfezi)
 * ya da iOS'ta negatif doğruluklu geçersiz ölçüm bildirebiliyor.
 */
export function isUsableFix(fix: { latitude: number; longitude: number; accuracy?: number | null }) {
  if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) return false;
  if (Math.abs(fix.latitude) > 90 || Math.abs(fix.longitude) > 180) return false;
  if (Math.abs(fix.latitude) < 0.01 && Math.abs(fix.longitude) < 0.01) return false;
  if (typeof fix.accuracy === 'number' && fix.accuracy < 0) return false;
  return true;
}

// Abonelere (Ana Sayfa, Keşfet) her konum değil, anlamlı değişiklik bildirilir: navigasyonda saniyede bir gelen
// konum, arka planda açık duran büyük ekranları da her seferinde baştan çizdiriyordu.
let lastEmitted: { latitude: number; longitude: number; at: number } | null = null;
export function reportLocation(fix: Omit<LocationFix, 'at'> & { at?: number }) {
  if (!isUsableFix(fix)) return;
  last = { ...fix, at: fix.at ?? Date.now() };
  const wasReady = status === 'ready';
  status = 'ready';
  const moved = lastEmitted ? Math.hypot((last.latitude - lastEmitted.latitude) * 111_000,
    (last.longitude - lastEmitted.longitude) * 111_000 * Math.cos((last.latitude * Math.PI) / 180)) : Infinity;
  if (!wasReady || !lastEmitted || moved > 50 || last.at - lastEmitted.at > 30_000) {
    lastEmitted = { latitude: last.latitude, longitude: last.longitude, at: last.at };
    emit();
  }
}

export function setLocationStatus(next: LocationStatus) {
  if (status === next) return;
  status = next;
  emit();
}

export function subscribeLocation(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * `paused`: arka plandaki sekme konum değiştikçe yeniden çizilmesin (2 Aralık: navigasyonda araç her 50 m'de bir
 * konum bildirince Keşfet arka planda ~5 sn'de bir, her seferinde ~100 ms çiziliyordu). Öne gelince bir kez güncellenir.
 */
export function useCurrentLocation(paused = false) {
  const [, force] = useState(0);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const missed = useRef(false);
  useEffect(() => subscribeLocation(() => {
    if (pausedRef.current) missed.current = true;
    else force((value) => value + 1);
  }), []);
  useEffect(() => {
    if (paused || !missed.current) return;
    missed.current = false;
    force((value) => value + 1);
  }, [paused]);
  return { location: last, status };
}

/** Konum `maxAge` ms'den yeni mi? */
export function isFresh(fix: LocationFix | null, maxAge = 5 * 60 * 1000): fix is LocationFix {
  return Boolean(fix && Date.now() - fix.at < maxAge);
}

/** En yakın il: başlıkta "Manisa yakınları" gibi göstermek ve kaynak sorgularına bölge adı vermek için. */
export function nearestProvince(point: GeoPoint) {
  let best: { name: string; plate: number; distance: number; point: GeoPoint } | null = null;
  for (const item of provinces) {
    const distance = distanceMeters(point, item.point);
    if (!best || distance < best.distance) best = { name: item.name, plate: item.plate, distance, point: item.point };
  }
  return best && best.distance < 150_000 ? best : null;
}

/**
 * Türkiye'den uzakta mı? Harita, yerler ve rotalar yalnız Türkiye'yi kapsıyor. Uzaktan bakan kullanıcıda konum yok sayılır
 * (27 Aralık 2026): eskiden Keşfet "Mendocino County" yazıyor, kartlarda "10968 km" çıkıyor, harita boş gri açılıyordu.
 * Sınır kapısı, feribot ve yakın adalar yurt dışı sayılmaz (en yakın il merkezine 150 km).
 */
export function isAbroad(point: GeoPoint) { return !nearestProvince(point); }

/** Son bilinen konum; Türkiye'den uzaktaysa null. */
export function getLocationInTurkey() { return last && !isAbroad(last) ? last : null; }

/**
 * "Yakınında" modu: bölge adı gerçek il adı olarak kalır (Geziler, Profil ve keşif notları doğru adı görür),
 * mod ayrı bir bayrakla tutulur ve cihazda saklanır.
 */
const NEAR_ME_KEY = 'roamly.nearme.on.v1';
let nearMeOn = false;
let nearMeLoaded = false;
const modeListeners = new Set<(value: boolean) => void>();

export function setNearMeMode(value: boolean) {
  nearMeLoaded = true;
  if (nearMeOn === value) return;
  nearMeOn = value;
  modeListeners.forEach((listener) => listener(value));
  AsyncStorage.setItem(NEAR_ME_KEY, value ? '1' : '0').catch(() => undefined);
}

export function useNearMeMode() {
  const [value, setValue] = useState(nearMeOn);
  useEffect(() => {
    modeListeners.add(setValue);
    if (!nearMeLoaded) {
      nearMeLoaded = true;
      AsyncStorage.getItem(NEAR_ME_KEY).then((stored) => { if (stored === '1') setNearMeMode(true); }).catch(() => undefined);
    }
    return () => { modeListeners.delete(setValue); };
  }, []);
  return value;
}

/**
 * Koordinattan okunabilir yer adı (ilçe/şehir, ülke): "Salihli, Manisa", yurt dışında "Lizbon, Portekiz".
 * OpenStreetMap Nominatim ters arama; ~1 km ızgarada önbelleğe alınır.
 */
const labelCache = new Map<string, { short: string; full: string } | null>();
export async function reversePlaceName(point: GeoPoint, signal?: AbortSignal) {
  const key = point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2);
  if (labelCache.has(key)) return labelCache.get(key) ?? null;
  const url = reverseEndpoint + '?format=jsonv2&zoom=10&accept-language=tr&lat=' + point.latitude + '&lon=' + point.longitude;
  try {
    const body = await requestJson<{ address?: Record<string, string> }>(url, { signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' } }, 8_000);
    const address = body.address ?? {};
    const local = address.town || address.city || address.county || address.municipality || address.village || address.state_district;
    const wide = address.country_code === 'tr' ? address.province || address.state : address.country;
    const short = local || wide;
    const value = short ? { short, full: [local, wide].filter(Boolean).filter((item, index, list) => list.indexOf(item) === index).join(', ') } : null;
    labelCache.set(key, value);
    return value;
  } catch {
    return null;
  }
}
