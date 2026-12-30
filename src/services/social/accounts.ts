import { useEffect, useState } from 'react';
import type { IconName } from '../../icons';
import type { SponsorEvent } from '../sponsorStats';
import { api, uploadPhoto } from './api';

/*
 * YÖNETİCİ VE İŞLETME HESAPLARI (30 Aralık 2026, sunucu: server/api/accounts.js).
 * Yönetim yetkisi yalnız yönetim konsolundan verilir; uygulama kimin yetkili olduğunu `/v1/me` cevabından öğrenir.
 */
export type BusinessKind = 'food' | 'cafe' | 'hotel' | 'shop' | 'tour' | 'guide' | 'rental' | 'other';
export type StaffRole = 'mod' | 'admin';
/** Konsoldan verilen hesap işareti: onaylı hesap ya da influencer. */
export type AccountMark = 'verified' | 'creator';
type Point = { latitude: number; longitude: number };
export type BusinessProfile = { /** Eski sunucuda alan yoktur. */ logo?: string | null; name: string; kind: BusinessKind; about: string | null; phone: string | null; url: string | null; address: string | null; hours: string | null; point: Point | null };
export type MyBusiness = BusinessProfile & { status: 'pending' | 'approved' | 'rejected'; note: string | null };
/** Son 30 gün: gün gün sayı, toplam ve bir önceki 30 günün toplamı. */
export type BusinessStat = { days: number[]; total: number; before: number };
export type BusinessStats = Partial<Record<SponsorEvent, BusinessStat>>;
export type BusinessReport = { business: MyBusiness | null; days?: number; stats?: BusinessStats; place?: { name: string; tier: number; endsAt: number | null; stats: BusinessStats } };

export const businessKinds: Record<BusinessKind, { label: string; icon: IconName }> = {
  food: { label: 'Restoran', icon: 'restaurant-outline' }, cafe: { label: 'Kafe', icon: 'cafe-outline' }, hotel: { label: 'Otel', icon: 'bed-outline' },
  shop: { label: 'Mağaza', icon: 'bag-handle-outline' }, tour: { label: 'Tur ve etkinlik', icon: 'compass-outline' }, guide: { label: 'Rehber', icon: 'walk-outline' },
  rental: { label: 'Araç kiralama', icon: 'car-outline' }, other: { label: 'Diğer', icon: 'storefront-outline' },
};
/** Sunucuya sonradan eklenen bir tür eski uygulamada "Diğer" görünür. */
export const businessKind = (kind: string) => businessKinds[kind as BusinessKind] ?? businessKinds.other;

export const loadBusiness = (signal?: AbortSignal) => api<BusinessReport>('/v1/business/me', { signal });
export type BusinessDraft = { name: string; kind: BusinessKind; about: string; phone: string; url: string; address: string; hours: string; point: Point | null };
/** `logo`: telefondaki yeni görsel; null kaldırır, verilmezse olduğu gibi kalır. */
export async function saveBusiness({ point, ...draft }: BusinessDraft, logo?: string | null) {
  const picture = logo ? (await uploadPhoto(logo, 'avatar')).id : logo;
  const { business } = await api<{ business: MyBusiness }>('/v1/business', { method: 'PUT', body: { ...draft, logo: picture, latitude: point?.latitude, longitude: point?.longitude } });
  publish(business);
  return business;
}
export async function removeBusiness() {
  await api('/v1/business', { method: 'DELETE' });
  publish(null);
}

let mine: MyBusiness | null | undefined;
const listeners = new Set<() => void>();
export function publish(next: MyBusiness | null) {
  mine = next;
  for (const listener of listeners) listener();
}
/** Kendi işletmen (kendi profilindeki kart için). `active`: `/v1/me` işletme olduğunu söylediyse; öyle değilse istek atılmaz. */
export function useMyBusiness(active: boolean) {
  const [business, setBusiness] = useState(mine);
  useEffect(() => {
    const sync = () => setBusiness(mine);
    listeners.add(sync);
    sync();
    return () => { listeners.delete(sync); };
  }, []);
  useEffect(() => {
    // Eldeki kopya onaydan önceyse ("inceleniyor") yeniden sorulur.
    if (!active || mine?.status === 'approved') return;
    const controller = new AbortController();
    loadBusiness(controller.signal).then((report) => publish(report.business)).catch(() => undefined);
    return () => controller.abort();
  }, [active]);
  return business?.status === 'approved' ? business : undefined;
}
/** Hesap değişince öncekinin işletmesi kalmasın. */
export function forgetBusiness() {
  mine = undefined;
  for (const listener of listeners) listener();
}

/* ───────────── Yönetim ───────────── */
export type StaffPerson = { id: string; name: string; handle: string; avatar: string | null };
export type StaffHome = { role: StaffRole; counts: { flags: number; messages: number; business?: number; users?: number; users_week?: number; active?: number; posts_week?: number; suspended?: number; businesses?: number } };
export type StaffFlag = { target: string; reasons: string[]; reports: number; createdAt: number; title: string | null; text: string | null; photo: string | null; person: StaffPerson | null; banned: boolean };
export type StaffBusiness = BusinessProfile & { status: string; updatedAt: number; person: StaffPerson };
export type StaffUser = { person: StaffPerson; joined: number; banned: string | null; role: StaffRole | null };
export type StaffEntry = { id: number; action: string; target: string; createdAt: number; by: string | null };
export type StaffAction = 'delete' | 'dismiss' | 'ban' | 'unban';

export const staff = {
  home: (signal?: AbortSignal) => api<StaffHome>('/v1/staff', { signal }),
  flags: (offset = 0, signal?: AbortSignal) => api<{ rows: StaffFlag[]; more: boolean }>('/v1/staff/flags?offset=' + offset, { signal }),
  business: (signal?: AbortSignal) => api<{ rows: StaffBusiness[] }>('/v1/staff/business', { signal }),
  users: (query: string, signal?: AbortSignal) => api<{ rows: StaffUser[] }>('/v1/staff/users?q=' + encodeURIComponent(query), { signal }),
  log: (signal?: AbortSignal) => api<{ rows: StaffEntry[] }>('/v1/staff/log', { signal }),
  act: (action: StaffAction, target: string, note?: string) => api('/v1/staff/act', { method: 'POST', body: { action, target, note } }),
  review: (member: string, approve: boolean, note?: string) => api('/v1/staff/business', { method: 'POST', body: { member, approve, note } }),
};
