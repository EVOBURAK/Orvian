import { useEffect, useMemo, useState } from 'react';
import type { Place, PlaceCategory, PlaceCoordinates } from '../data/places';
import type { IconName } from '../icons';
import { api, apiBase, apiEnabled } from './social/api';
import { provinceNameAt } from '../data/provinceLocation';

/**
 * Sponsorlu işletmeler (29 Aralık 2026). Yönetim uygulamasından eklenir; sunucu listenin tamamını verir, ekranda hangisinin
 * görüneceğini telefon seçer (kullanıcının konumu gönderilmez). Her yerde "Sponsorlu" etiketi taşır; Orvian Plus'ta da görünür (kullanıcı kararı, 30 Aralık).
 */
export type SponsorKind = 'food' | 'cafe' | 'hotel' | 'shop' | 'tour' | 'other';
type Row = { id: string; name: string; kind: SponsorKind; detail: string; url?: string | null; phone?: string | null; latitude: number; longitude: number; image?: string; tier?: number; offer?: string | null; code?: string | null };
/** `tier`: 1 Standart (harita) · 2 Öne çıkan (+ Keşfet) · 3 Vitrin (+ rota üstü). */
export type SponsoredItem = { place: Place; point: PlaceCoordinates; glyph: string; tier: number };

const kinds: Record<SponsorKind, { label: string; icon: IconName; category: PlaceCategory }> = {
  food: { label: 'Restoran', icon: 'restaurant-outline', category: 'Lezzet' },
  cafe: { label: 'Kafe', icon: 'cafe-outline', category: 'Lezzet' },
  hotel: { label: 'Otel', icon: 'bed-outline', category: 'Konaklama' },
  shop: { label: 'Mağaza', icon: 'bag-handle-outline', category: 'Lezzet' },
  tour: { label: 'Tur ve etkinlik', icon: 'compass-outline', category: 'Yürüyüş' },
  other: { label: 'İşletme', icon: 'storefront-outline', category: 'Lezzet' },
};
const REFRESH_MS = 10 * 60_000;
/** Haritaya dönünce liste bu kadar eskiyse yeniden istenir: panelden eklenen işletme bekletmeden görünsün. */
const REOPEN_MS = 60_000;
let cache: SponsoredItem[] = [];
let refreshed = 0;
let inflight: Promise<SponsoredItem[]> | undefined;

function toItem(row: Row): SponsoredItem | undefined {
  const kind = kinds[row.kind] ? row.kind : 'other';
  const point = { latitude: Number(row.latitude), longitude: Number(row.longitude) };
  if (!row.id || !row.name || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) return undefined;
  const info = kinds[kind];
  const region = provinceNameAt(point, 'Türkiye');
  const website = row.url?.startsWith('https://') ? row.url : undefined;
  return { point, glyph: 'ad-' + kind, tier: row.tier ?? 1, place: {
    id: 'sponsor-' + row.id, name: row.name, district: region, region, regionKeys: [region], country: '',
    category: info.category, kind: 'Keşif adayı', description: row.detail, duration: '',
    coordinateLabel: point.latitude.toFixed(5) + ', ' + point.longitude.toFixed(5), verificationLabel: 'Sponsorlu',
    icon: info.icon, color: '#D9560F', mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5, typeLabel: info.label, sponsored: true,
    photoUri: row.image?.startsWith(apiBase + '/') ? row.image : undefined,
    details: { website, phone: row.phone ?? undefined, offer: row.offer ?? undefined, offerCode: row.offer ? row.code ?? undefined : undefined },
  } };
}

function load() {
  if (Date.now() - refreshed < REOPEN_MS) return Promise.resolve(cache);
  return inflight ??= api<{ places: Row[] }>('/v1/sponsored-places', { auth: false, timeoutMs: 6500 }).then(({ places }) => {
    cache = places.flatMap((row) => toItem(row) ?? []);
    refreshed = Date.now();
    return cache;
  }).finally(() => { inflight = undefined; });
}

const none: SponsoredItem[] = [];
export function useSponsoredPlaces(active: boolean) {
  const [items, setItems] = useState(cache);
  useEffect(() => {
    if (!apiEnabled || !active) return undefined;
    let live = true;
    const sync = () => { void load().then((next) => { if (live) setItems(next); }).catch(() => undefined); };
    sync();
    const timer = setInterval(sync, REFRESH_MS);
    return () => { live = false; clearInterval(timer); };
  }, [active]);
  return useMemo(() => active ? items : none, [active, items]);
}

/** Şeritte sponsorlu kartların yeri: ikinci sıra, sonra her altı kartta bir; en çok üç tane. */
export function withSponsored<T>(items: readonly T[], sponsored: readonly T[]): T[] {
  const result = [...items];
  sponsored.slice(0, 3).forEach((item, index) => result.splice(Math.min(result.length, 1 + index * 7), 0, item));
  return result;
}
