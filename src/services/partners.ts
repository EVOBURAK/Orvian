import { useEffect, useState } from 'react';
import type { IconName } from '../icons';
import type { GeoPoint } from './geocoding';
import { api, apiEnabled } from './social/api';

/**
 * Ortaklık bağlantıları (30 Aralık 2026): otel, tur, araç kiralama… Yönetim konsolundan girilir; hiçbiri yoksa uygulamada görünmez.
 * Bağlantıdaki {sehir}, {enlem}, {boylam} telefonda doldurulur; kullanıcı dokunmadan hiçbir yere bir şey gitmez.
 */
export type PartnerKind = 'stay' | 'tour' | 'car' | 'insurance' | 'esim' | 'ticket';
export type PartnerLink = { kind: PartnerKind; title: string; url: string };
export const partnerIcons: Record<PartnerKind, IconName> = {
  stay: 'bed-outline', tour: 'compass-outline', car: 'car-outline', insurance: 'shield-checkmark-outline', esim: 'cellular-outline', ticket: 'ticket-outline',
};
const REFRESH_MS = 30 * 60_000;
let cache: PartnerLink[] = [];
let refreshed = 0;
let inflight: Promise<PartnerLink[]> | undefined;

function load() {
  if (Date.now() - refreshed < REFRESH_MS) return Promise.resolve(cache);
  return inflight ??= api<{ partners: PartnerLink[] }>('/v1/partners', { auth: false, timeoutMs: 6500 }).then(({ partners }) => {
    cache = partners.filter((item) => item.url.startsWith('https://') && item.kind in partnerIcons);
    refreshed = Date.now();
    return cache;
  }).finally(() => { inflight = undefined; });
}

export function usePartners(active: boolean) {
  const [items, setItems] = useState(cache);
  useEffect(() => {
    if (!apiEnabled || !active) return undefined;
    let live = true;
    void load().then((next) => { if (live) setItems(next); }).catch(() => undefined);
    return () => { live = false; };
  }, [active]);
  return items;
}

export function partnerUrl(link: PartnerLink, city: string, point?: GeoPoint) {
  return link.url.replace(/\{sehir\}/g, encodeURIComponent(city))
    .replace(/\{enlem\}/g, point ? point.latitude.toFixed(3) : '').replace(/\{boylam\}/g, point ? point.longitude.toFixed(3) : '');
}
