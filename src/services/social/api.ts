import type { AccountMark, BusinessProfile, StaffRole } from './accounts';
import type { Group } from './groups';
import { File, UploadTask } from 'expo-file-system';
import { discardLabFile } from '../media/lab';
import { shrinkPhoto, type PhotoUse } from '../media/photos';
import { currentLanguage, t } from '../../i18n';

/*
 * ORVIAN ORTAK SUNUCUSU İSTEMCİSİ (server/api, Cloudflare Worker + D1).
 * Adres: EXPO_PUBLIC_ORVIAN_API_URL. Tanımlı değilse paylaşımlı özellikler (akışta başkalarının gönderileri,
 * arkadaşlar, ortak yol bildirimleri) kapalıdır; uygulama eskisi gibi cihazda çalışır.
 */
export const apiBase = (process.env.EXPO_PUBLIC_ORVIAN_API_URL ?? '').replace(/\/+$/, '');
export const apiEnabled = Boolean(apiBase);

export type SocialUser = { chosen?:boolean; id: string; name: string; handle: string; avatar: string | null; bio: string | null;
  /** Adın yanındaki işaret (components/PlusBadge): Orvian Plus üyesi, onaylı işletmenin türü, onaylı hesap ya da influencer. */
  plus?: boolean; biz?: string; mark?: AccountMark;
  /** Yalnız kendi hesabında (/v1/me): uygulama içi yönetim yetkisi. */
  role?: StaffRole;
  /** Yalnız kendi hesabında: yaş adımını geçti (tarih saklanmaz). Eski sunucuda alan yoktur. */
  ageConfirmed?: boolean };
export type Relation = 'none' | 'friend' | 'outgoing' | 'incoming' | 'self';
export type SocialPerson = SocialUser & { relation?: Relation; since?: number; posts?: number; friends?: number;
  /** "2026-11": katıldığı ay · groups: ikinizin de üyesi olduğu gruplar (yalnız profil isteğinde). */
  joined?: string; groups?: Group[];
  /** İşletmenin kartı ve "Orvian ekibi" işareti (yalnız profil isteğinde). */
  business?: BusinessProfile; staff?: boolean };
export type RemotePost = {
  id: string;
  author: { id: string; name: string; handle: string; avatar: string | null; plus?: boolean; biz?: string; mark?: AccountMark };
  title: string | null; text: string; location: string | null; kind: string | null; tags: string[];
  point: { latitude: number; longitude: number } | null;
  photo: string | null; aspect: number | null;
  visibility: 'public' | 'friends' | 'group'; story: boolean; createdAt: number;
  /** Bir grupta paylaşıldıysa (30 Aralık 2026). */
  group?: { id: string; name: string };
  likes: number; comments: number; liked: boolean;
};
export type RemoteComment = { id: string; text: string; createdAt: number; mine: boolean; author: { id: string; name: string; handle: string; avatar: string | null; plus?: boolean; biz?: string; mark?: AccountMark };
  /** 12 Aralık 2026: yanıtın bağlı olduğu üst yorum (tek seviye), sabitli mi (gönderi sahibi), beğeni. Eski sunucuda yok. */
  parent?: string | null; pinned?: boolean; likes?: number; liked?: boolean };

/** Sunucunun Türkçe hata metni burada seçilen dile çevrilir (sözlükte yoksa olduğu gibi kalır). */
export class ApiError extends Error {
  /** `plus`: ücretsiz hak doldu, Orvian Plus kartı açılmalı (services/plusGate.ts plusRefusal). */
  constructor(message: string, readonly status: number, readonly plus = false) { super(t(message)); }
}

const suspensionListeners = new Set<() => void>();
export function onAccountSuspended(callback: () => void) {
  suspensionListeners.add(callback);
  return () => { suspensionListeners.delete(callback); };
}
let token: string | undefined;
export function setApiToken(value: string | undefined) { token = value; }
export function hasApiToken() { return Boolean(token); }
export function apiToken() { return token; }

/** Sunucunun Türkçe hata metni gösterildiği yerde çevrilir; içinde sayı olan sınır metni kalıbıyla burada. */
export function serverText(error: string) {
  const limit = /^Bir geziye en çok (\d+)( .+)$/.exec(error);
  return limit ? t('Bir geziye en çok {n}' + limit[2], { n: limit[1] }) : error;
}

/** Ücretsiz sınır bu telefonda uygulanıyor mu (mağaza satıyor, üyelik yok). Sunucu da yalnız o zaman sayar: alınamayanın sınırı olmaz. */
let freeLimits = false;
export function setFreeLimits(on: boolean) { freeLimits = on; }
export const limitHeader = (): Record<string, string> => freeLimits ? { 'X-Orvian-Limits': '1' } : {};

/** Zaman aşımlı JSON isteği. Sunucunun Türkçe hata metni ApiError olarak döner. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal; auth?: boolean; timeoutMs?: number; bearer?: string } = {}): Promise<T> {
  if (!apiBase) throw new ApiError('Sunucu tanımlı değil', 0);
  const sentToken = init.auth === false ? undefined : init.bearer ?? token;
  const controller = new AbortController();
  const outer = init.signal;
  const cancel = () => controller.abort();
  outer?.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, init.timeoutMs ?? 12_000);
  try {
    const response = await fetch(apiBase + path, {
      method: init.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        // Sunucunun göndereceği e-postanın dili (doğrulama, giriş ve sıfırlama kodları).
        'X-Orvian-Lang': currentLanguage(),
        ...limitHeader(),
        ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(init.auth !== false && (init.bearer ?? token) ? { Authorization: 'Bearer ' + (init.bearer ?? token) } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({})) as T & { error?: string; code?: string; plus?: boolean };
    if (response.status === 403 && data.code === 'ACCOUNT_SUSPENDED' && sentToken && sentToken === token) {
      suspensionListeners.forEach(listener => listener());
    }
    if (!response.ok) throw new ApiError(data.error ? serverText(data.error) : t('Sunucu yanıtı: {n}', { n: response.status }), response.status, data.plus === true);
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (outer?.aborted) throw error;
    throw new ApiError('Bağlantı kurulamadı. İnternetini kontrol et.', 0);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', cancel);
  }
}

/** Cihazdaki fotoğrafı sunucuya yükle (telefonda küçültülür, ham gövdeyle gider). Dönen `id` gönderiye/profile eklenir. */
export async function uploadPhoto(uri: string, use: PhotoUse = 'post'): Promise<{ id: string; url: string }> {
  const data = await sendPhoto(uri, use, '/v1/media', 'POST') as { id?: string; url?: string };
  if (!data.id || !data.url) throw new ApiError('Fotoğraf yüklenemedi', 500);
  return { id: data.id, url: data.url };
}

/** Fotoğrafı amacına göre küçültüp gönderir (bkz. media/photos.ts). */
export async function sendPhoto(uri: string, use: PhotoUse, path: string, method: 'POST' | 'PUT') {
  const small = await shrinkPhoto(uri, use);
  try {
    return await sendFile(small.uri, path, method);
  } finally {
    discardLabFile(small.uri);
  }
}

/** Dosyayı ham gövdeyle gönderir; sunucunun JSON yanıtını döndürür. Yerel yükleyici düşerse fetch + Blob yedeği. */
export async function sendFile(uri: string, path: string, method: 'POST' | 'PUT',
  { type: given, bearer = token, failed = 'Fotoğraf yüklenemedi' }: { type?: string; bearer?: string; failed?: string } = {}): Promise<Record<string, unknown>> {
  if (!apiBase || !bearer) throw new ApiError('Oturum yok', 401);
  const file = new File(uri);
  const lower = uri.toLowerCase();
  const type = given ?? (lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
  if ((file.size ?? 0) > 6_000_000) throw new ApiError('Fotoğraf çok büyük (en çok 6 MB).', 413);
  // Yerel yükleme görevi (ham gövde): React Native fetch'i ikili gövdeyi her sürümde güvenle göndermiyor.
  const headers = { 'Content-Type': type, Authorization: 'Bearer ' + bearer };
  let status = 0;
  let body = '';
  try {
    const result = await new UploadTask(file, apiBase + path, { httpMethod: method, headers }).uploadAsync();
    status = result.status;
    body = result.body;
  } catch {
    status = 0;
  }
  // Yedek yol: yerel yükleyici düşerse (bazı Android cihazlar) dosyayı Blob olarak fetch ile gönder.
  if (status === 0 || status === 415 || status >= 500) {
    try {
      const blob = await (await fetch(uri)).blob();
      const response = await fetch(apiBase + path, { method, headers, body: blob });
      status = response.status;
      body = await response.text();
    } catch {
      // ilk hatayla sür
    }
  }
  let data: Record<string, unknown> & { error?: string } = {};
  try { data = JSON.parse(body) as typeof data; } catch { /* boş */ }
  if (status < 200 || status >= 300) throw new ApiError(typeof data.error === 'string' ? data.error : failed, status);
  return data;
}
