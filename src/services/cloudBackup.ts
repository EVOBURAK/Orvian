import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { DevSettings, Platform } from 'react-native';
import { api, apiBase, apiToken, ApiError, sendFile } from './social/api';
import { discoveryStorageKey, LEGACY_DISCOVERY_KEY } from '../context/DiscoveryContext';

/*
 * BULUT YEDEĞİ (9 Aralık 2026). Uygulama verisi (kayıtlı/gidilen yerler, geziler, rotalar, profil, araçlar,
 * yer fotoğrafı koleksiyonu) ve bu verinin kullandığı yerel fotoğraflar, topluluk profiline bağlı olarak
 * Orvian sunucusunda saklanır (server/api: /v1/backup, gzip'li). Hesap aynı (e-posta, Apple ya da Google) olunca
 * yeni telefonda geri yüklenir.
 *
 * Güvenlik kuralı: bu cihaz buluttaki yedeği "tanımadan" (geri yükleme ya da "bu cihazdakini kullan" kararı
 * verilmeden) asla otomatik yedek göndermez; yoksa yeni telefonun boş verisi eski yedeği ezerdi.
 */
const STATE_KEY = 'roamly.backup.v1';
const DEVICE_KEY = 'roamly.backup.device.v1';

const TOOL_PREFIX = 'roamly.tool.';
/** Cihaza özel ayarlar yedeğe girmez (bildirim izni, bildirim türleri). */

const PHOTO_FOLDER = 'roamly-photos';

export type BackupInfo = { size: number; updatedAt: number; device: string | null; photos: number };
type AccountState = {
  /** Bu cihaz buluttaki yedeği tanıdı: otomatik yedek açık. */
  known?: boolean;
  /** Otomatik yedek (varsayılan açık). */
  auto?: boolean;
  at?: number;
  hash?: string;
  /** Yedeklenen fotoğraflar: dosya adı → sunucu adresi. */
  photos?: Record<string, string>;
};
type StateFile = Record<string, AccountState>;

async function readState(): Promise<StateFile> {
  try { return JSON.parse(await AsyncStorage.getItem(STATE_KEY) ?? '{}') as StateFile; } catch { return {}; }
}
async function patchState(accountId: string, patch: Partial<AccountState>) {
  const all = await readState();
  const next = { ...all, [accountId]: { ...all[accountId], ...patch } };
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(next));
  notify();
  return next[accountId];
}
export async function backupState(accountId: string): Promise<AccountState> {
  return (await readState())[accountId] ?? {};
}

const listeners = new Set<() => void>();
function notify() { listeners.forEach((listener) => listener()); }
export function onBackupState(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let deviceId: string | undefined;
async function thisDevice() {
  if (deviceId) return deviceId;
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) { id = Platform.OS + ':' + Crypto.randomUUID().slice(0, 13); await AsyncStorage.setItem(DEVICE_KEY, id); }
  deviceId = id;
  return id;
}

/** Hızlı içerik özeti (değişmeyen veri yeniden gönderilmesin). */
function digest(text: string) {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b + code, 2246822519) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + text.length.toString(36);
}

/** Yedekte uygulama verisi eski adıyla (`roamly.discovery.v1`) durur; cihazda hesabın kendi anahtarındadır. */
async function collect(accountId: string) {
  const own = discoveryStorageKey(accountId);
  // Only the account's records and cover. Device-wide tools may belong to another login.
  const keys=[own,TOOL_PREFIX+'profile.cover.'+accountId];
  const pairs = await AsyncStorage.multiGet(keys);
  const values: Record<string, string> = {};
  for (const [key, value] of pairs) if (typeof value === 'string') values[key === own ? LEGACY_DISCOVERY_KEY : key] = value;
  return values;
}

function photoFolder() {
  const folder = new Directory(Paths.document, PHOTO_FOLDER);
  folder.create({ idempotent: true, intermediates: true });
  return folder;
}

/** Verinin kullandığı yerel fotoğraflar (klasördeki başıboş dosyalar yedeğe girmez). */
function usedPhotos(text: string) {
  try {
    return photoFolder().list().filter((item): item is File => item instanceof File
      && /^[\w.-]{1,100}$/.test(item.name) && text.includes('/' + PHOTO_FOLDER + '/' + item.name));
  } catch {
    return [];
  }
}

export async function fetchBackupInfo(): Promise<BackupInfo | null> {
  return (await api<{ backup: BackupInfo | null }>('/v1/backup/info')).backup;
}

export type BackupDecision = { kind: 'ready' } | { kind: 'offer'; info: BackupInfo } | { kind: 'offline' };

/**
 * Oturum açılınca bir kez: bulutta başka cihazdan bir yedek varsa ve bu cihaz onu henüz tanımıyorsa 'offer'
 * (kullanıcıya geri yükleme sorulur). Yedek yoksa ya da bu cihazın kendi yedeğiyse 'ready'.
 */
export async function prepareBackup(accountId: string): Promise<BackupDecision> {
  const state = await backupState(accountId);
  if (state.auto === false) return { kind:'offline' };
  let info: BackupInfo | null;
  try { info = await fetchBackupInfo(); } catch { return { kind: 'offline' }; }
  if (!info || info.updatedAt===state.at || info.device === await thisDevice()) {
    await patchState(accountId, { known: true,at:info?.updatedAt,...(!info?{hash:undefined,photos:{}}:{}) });
    return { kind: 'ready' };
  }
  await patchState(accountId,{known:false});
  return { kind: 'offer', info };
}

export async function setAutoBackup(accountId: string, auto: boolean) {
  await patchState(accountId, { auto });
}

let running: Promise<BackupResult> | undefined;
export type BackupResult = { sent: boolean; at?: number; photos: number; error?: string };

/** Yedeği gönderir. `force` yoksa veri değişmediyse bir şey göndermez. Aynı anda tek yedek. */
export function runBackup(accountId: string, options: { force?: boolean; onProgress?: (text: string) => void } = {}): Promise<BackupResult> {
  if (running) return running;
  const token=apiToken();
  running = (async (): Promise<BackupResult> => {
    const state = await backupState(accountId);
    if (!state.known && !options.force) return { sent: false, photos: 0 };
    if (!apiBase || !token || token!==apiToken()) return { sent: false, photos: 0, error: 'Sunucuya bağlı değilsin.' };
    const values = await collect(accountId);
    if(!values[LEGACY_DISCOVERY_KEY])return {sent:false,photos:0};
    const text = JSON.stringify(values);
    const photos = usedPhotos(text);
    const uploaded = { ...state.photos };
    const missing = photos.filter((file) => !uploaded[file.name]);
    const hash = digest(text);
    if (!options.force && hash === state.hash && !missing.length) return { sent: false, at: state.at, photos: Object.keys(uploaded).length };

    // Fotoğraflar: önce eksikler (sırayla), sonra artık kullanılmayanlar sunucudan silinir.
    let index = 0;
    for (const file of missing) {
      if(token!==apiToken())return {sent:false,photos:0};
      index += 1;
      options.onProgress?.(`Fotoğraflar yükleniyor · ${index}/${missing.length}`);
      try {
        const result = await sendFile(file.uri, '/v1/backup/photos/' + encodeURIComponent(file.name), 'PUT');
        if (typeof result.url === 'string') uploaded[file.name] = result.url;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 507 || error.status === 429 || error.status === 401)) break;
      }
    }
    const used = new Set(photos.map((file) => file.name));
    const stale = Object.keys(uploaded).filter((name) => !used.has(name) && !text.includes('/'+PHOTO_FOLDER+'/'+name));
    options.onProgress?.('Veriler gönderiliyor');
    const body = JSON.stringify({ v: 1, at: Date.now(), platform: Platform.OS, keys: values });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await fetch(apiBase + '/v1/backup', {
        method: 'PUT', body, signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'X-Revision':String(state.at??0), 'X-Device': await thisDevice() },
      });
      const data = await response.json().catch(() => ({})) as { updatedAt?: number; error?: string };
      if (!response.ok) throw new ApiError(data.error ?? 'Yedek gönderilemedi', response.status);
      if(token!==apiToken())return {sent:false,photos:0};
    if (stale.length && !missing.some(f=>!uploaded[f.name]) && !Object.keys(uploaded).some(n=>!used.has(n)&&text.includes('/'+PHOTO_FOLDER+'/'+n))) {
      await api('/v1/backup/photos/prune', { method: 'POST', body: { keep: [...used] } }).catch(() => undefined);
      for (const name of stale) delete uploaded[name];
    }

      const at = data.updatedAt ?? Date.now();
      // Elle "Şimdi yedekle" denince bu cihaz yedeği tanımış olur.
      await patchState(accountId, { at, hash, photos: uploaded, known: true });
      return { sent: true, at, photos: Object.keys(uploaded).length };
    } catch (error) {
      await patchState(accountId, { photos: uploaded });
      return { sent: false, photos: Object.keys(uploaded).length, error: error instanceof ApiError ? error.message : 'Bağlantı kurulamadı.' };
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => { running = undefined; });
  return running;
}

/**
 * Buluttaki yedeği bu cihaza yükler: fotoğraflar indirilir, veriler yazılır, uygulama yeniden başlar.
 * Hesap ve oturum bilgisi yedekte olmadığı için oturum açık kalır.
 */
export async function restoreBackup(accountId: string, onProgress?: (text: string) => void) {
  if (!apiBase || !apiToken()) throw new Error('Sunucuya bağlı değilsin.');
  const token=apiToken();
  onProgress?.('Yedek indiriliyor');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  let backup: { updatedAt: number; photos: { name: string; url: string }[]; data: { v: number; keys: Record<string, string> } };
  try {
    const response = await fetch(apiBase + '/v1/backup', { headers: { Authorization: 'Bearer ' + apiToken() }, signal: controller.signal });
    if (!response.ok) throw new Error(response.status === 404 ? 'Bulutta yedek yok.' : 'Yedek indirilemedi.');
    backup = await response.json();
  } catch (error) {
    throw new Error(error instanceof Error && error.message !== 'Aborted' ? error.message : 'Yedek indirilemedi.');
  } finally {
    clearTimeout(timer);
  }
  const keys = backup.data?.keys;
  if (!keys || typeof keys !== 'object') throw new Error('Yedek bozuk.');

  const folder = photoFolder();
  const photos: Record<string, string> = {};
  let index = 0;
  for (const photo of backup.photos ?? []) {
    index += 1;
    if (!/^[\w.-]{1,100}$/.test(photo.name)) continue;
    onProgress?.(`Fotoğraflar indiriliyor · ${index}/${backup.photos.length}`);
    const target = new File(folder, photo.name);
    try {
      if (!target.exists) await File.downloadFileAsync(photo.url, target, { idempotent: true });
      photos[photo.name] = photo.url;
    } catch { /* the cloud copy must survive partial downloads */ }
    photos[photo.name]=photo.url;
  }

  onProgress?.('Veriler yazılıyor');
  const entries = Object.entries(keys).filter(([key, value]) => typeof value === 'string'
    && (key===LEGACY_DISCOVERY_KEY || key===TOOL_PREFIX+'profile.cover.'+accountId));
  if(!token || token!==apiToken())throw new Error('Oturum değişti.');
  const own=discoveryStorageKey(accountId);
  const previous=await AsyncStorage.getItem(own);
  if(previous)await AsyncStorage.setItem('orvian.pre-sync.'+accountId,previous);
  if(!keys[LEGACY_DISCOVERY_KEY])throw new Error('Yedek bozuk.');
  // Preserve local visits and plans that haven't made it to the cloud yet.
  const merged=entries.map(([key,raw]):[string,string]=>{
    if(key!==LEGACY_DISCOVERY_KEY)return [key,raw];
    const remote=JSON.parse(raw.replace(/file:\/\/[^"\\]*?\/roamly-photos\//g,()=>folder.uri.replace(/\/?$/,'/'))), local=JSON.parse(previous||'{}');
    for(const field of ['trips','savedPlaceIds','savedRouteIds','userPlaces','savedUserRoutes','visitedPlaceIds','userPosts','travelPoints']){
      if(!Array.isArray(local[field])||!local[field].length)continue;
      const items=Array.isArray(remote[field])?remote[field]:[];
      const id=(v:any)=>v?.id??JSON.stringify(v);
      const ids=new Set(items.map(id));
      remote[field]=[...items,...local[field].filter((v:any)=>!ids.has(id(v)))];
    }
    // Ziyaret tarihleri: bu cihazda işaretlenenler de kalır.
    if(local.travelMemory?.visits)remote.travelMemory={...local.travelMemory,...remote.travelMemory,visits:{...local.travelMemory.visits,...remote.travelMemory?.visits}};
    return [key,JSON.stringify(remote)];
  });
  await AsyncStorage.multiSet(merged.map(([key, value]) => [key === LEGACY_DISCOVERY_KEY ? discoveryStorageKey(accountId) : key, value] as [string, string]));
  await patchState(accountId, { known: true, at: backup.updatedAt, hash: digest(JSON.stringify(Object.fromEntries(entries))), photos });
  await restartApp();
}

async function restartApp() {
  try {
    const updates = require('expo-updates') as typeof import('expo-updates');
    if (updates.isEnabled) { await updates.reloadAsync(); return; }
  } catch { /* geliştirme */ }
  DevSettings.reload();
}

export async function deleteCloudBackup(accountId: string) {
  await api('/v1/backup', { method: 'DELETE' });
  await patchState(accountId, { at: undefined, hash: undefined, photos: {}, known: true });
}
