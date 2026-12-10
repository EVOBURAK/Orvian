import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/*
 * App Store sürüm denetimi: Apple'ın herkese açık arama servisi (itunes.apple.com/lookup) mağazadaki sürümü verir.
 * Yüklü sürümden yeniyse uygulama "Güncelle" ekranını gösterir. Anahtar gerekmez, kişisel veri gitmez (yalnız paket
 * kimliği). Uygulama mağazada yayında değilken (TestFlight) sonuç boştur ve hiçbir şey gösterilmez.
 * Başarılı denetim 12 saat önbellekte tutulur.
 */
const BUNDLE_ID = 'dev.evocorp.orvian';
const STORAGE_KEY = 'roamly.store-version.v1';
const CHECK_EVERY_MS = 12 * 60 * 60_000;

export type StoreRelease = { version: string; url: string; notes?: string };
type Saved = { checkedAt: number; release?: StoreRelease };

export const installedVersion = Constants.expoConfig?.version ?? '1.0.0';

/** "1.10.0" > "1.9.2": sayı sayı karşılaştırma. */
export function isNewerVersion(candidate: string, current: string) {
  const a = candidate.split('.').map((part) => parseInt(part, 10) || 0);
  const b = current.split('.').map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

async function read(): Promise<Saved> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? 'null') as Saved | null;
    if (saved && Number.isFinite(saved.checkedAt)) return saved;
  } catch {
    // Okunamayan önbellek yeni bir denetimle yenilenir.
  }
  return { checkedAt: 0 };
}

async function readStoreUpdate(): Promise<StoreRelease | undefined> {
  const saved = await read();
  let release = saved.release;
  if (Date.now() - saved.checkedAt >= CHECK_EVERY_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch('https://itunes.apple.com/lookup?bundleId=' + BUNDLE_ID + '&country=tr', { signal: controller.signal });
      if (!response.ok) return undefined;
      const body = await response.json() as { results?: Array<{ version?: string; trackViewUrl?: string; releaseNotes?: string }> };
      if (!Array.isArray(body.results)) return undefined;
      const item = body.results?.[0];
      release = item?.version && item.trackViewUrl ? { version: item.version, url: item.trackViewUrl, notes: item.releaseNotes?.trim() || undefined } : undefined;
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ checkedAt: Date.now(), release })).catch(() => undefined);
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }
  if (!release || !isNewerVersion(release.version, installedVersion)) return undefined;
  return release;
}

let inFlight: Promise<StoreRelease | undefined> | undefined;

export async function findStoreUpdate(): Promise<StoreRelease | undefined> {
  if (Platform.OS !== 'ios' || __DEV__) return undefined;
  inFlight ??= readStoreUpdate().finally(() => { inFlight = undefined; });
  return inFlight;
}
