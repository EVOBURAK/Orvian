import type { SharedTripInfo, Trip, TripMember, TripRole } from '../../context/DiscoveryContext';
import type { Place, PlaceCategory, PlaceKind } from '../../data/places';
import type { IconName } from '../../icons';
import { api } from './api';

/*
 * ORTAK GEZİLER İSTEMCİSİ (16 Aralık 2026). Sunucu: server/api/trips.js.
 *
 * Telefon gezinin tamamını göndermez: son eşitlenen hâl ("taban") ile şimdiki hâl karşılaştırılır, aradaki fark tek tek
 * işlemlere çevrilir (durak ekle / taşı / çıkar, gün notu, gezi bilgisi). Sunucu işlemleri en güncel plana uygular;
 * böylece iki kişi aynı anda düzenlese de biri ötekinin değişikliğini ezmez.
 * Google yerleri (g-) şartlar gereği sunucuya gitmez ve karşılaştırmada yok sayılır.
 */

export type RemoteTripStop = { placeId: string; addedBy: string };
export type RemoteTrip = {
  id: string; revision: number; updatedAt: number; role: TripRole;
  title: string; destination: string; point: { latitude: number; longitude: number } | null; startDate: string; color: string; notes: string;
  days: { note: string; stops: RemoteTripStop[] }[];
  places: Record<string, PlaceSnapshot>;
  members: TripMember[];
  votes: Record<string, string[]>;
};
export type RemoteTripSummary = { id: string; revision: number; updatedAt: number; role: TripRole; title: string };
export type TripOp =
  | { type: 'add'; day: number; index: number; place: PlaceSnapshot }
  | { type: 'move'; placeId: string; day: number; index: number }
  | { type: 'remove'; placeId: string }
  | { type: 'dayNote'; day: number; note: string }
  | { type: 'meta'; title?: string; destination?: string; point?: { latitude: number; longitude: number } | null; startDate?: string; color?: string; notes?: string; dayCount?: number };

/** Sunucuya giden yer kopyası: yalnız gösterim için gerekenler (yerel fotoğraf, Google alanları yok). */
export type PlaceSnapshot = {
  id: string; name: string; district?: string; region?: string; country?: string; category?: string; kind?: string; description?: string;
  duration?: string; coordinateLabel?: string; verificationLabel?: string; typeLabel?: string; author?: string; icon?: string; color?: string;
  mapX?: number; mapY?: number; worldX?: number; worldY?: number; regionKeys?: string[]; lesserKnown?: boolean; imageUrl?: string; sourceUrl?: string;
  details?: Record<string, string | number | boolean>;
};

export const isGooglePlace = (id: string) => id.startsWith('g-');
const shareable = (id: string) => !isGooglePlace(id);

export function placeSnapshot(place: Place | undefined, id: string): PlaceSnapshot {
  if (!place) return { id, name: 'Durak' };
  const details = place.details;
  const kept: PlaceSnapshot['details'] = {};
  if (details) {
    for (const key of ['openingHours', 'fee', 'website', 'phone', 'elevation', 'heritageRef', 'stars', 'popularity', 'wikidata', 'wheelchair'] as const) {
      const value = details[key];
      if (typeof value === 'string' && value) kept[key] = value;
    }
    if (typeof details.sitelinks === 'number') kept.sitelinks = details.sitelinks;
    if (details.unesco) kept.unesco = true;
  }
  return {
    id, name: place.name.slice(0, 120), district: place.district, region: place.region, country: place.country, category: place.category, kind: place.kind,
    description: place.description?.slice(0, 500), duration: place.duration, coordinateLabel: place.coordinateLabel, verificationLabel: place.verificationLabel,
    typeLabel: place.typeLabel, author: place.author, icon: place.icon, color: place.color, mapX: place.mapX, mapY: place.mapY, worldX: place.worldX,
    worldY: place.worldY, regionKeys: place.regionKeys?.slice(0, 8), lesserKnown: place.lesserKnown || undefined,
    imageUrl: place.imageUrl?.startsWith('https://') ? place.imageUrl : undefined, sourceUrl: place.sourceUrl,
    details: Object.keys(kept).length ? kept : undefined,
  };
}

const categories: readonly PlaceCategory[] = ['Tarih', 'Doğa', 'Manzara', 'Mimari miras', 'Yürüyüş', 'Konaklama', 'Lezzet'];
const kinds: readonly PlaceKind[] = ['Bilinen tarihî yer', 'Gizli seyir noktası', 'Keşif adayı'];
const text = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** Sunucudan gelen kopyadan uygulamanın yer nesnesi (bu cihazda o yer hiç görülmemiş olabilir). */
export function placeFromSnapshot(raw: PlaceSnapshot): Place {
  const category = categories.find((item) => item === raw.category) ?? 'Tarih';
  return {
    id: raw.id, name: text(raw.name, 'Durak'), district: text(raw.district), region: text(raw.region), regionKeys: Array.isArray(raw.regionKeys) ? raw.regionKeys : [],
    country: text(raw.country, 'Türkiye'), category, kind: kinds.find((item) => item === raw.kind) ?? 'Keşif adayı', description: text(raw.description),
    duration: text(raw.duration), coordinateLabel: text(raw.coordinateLabel), verificationLabel: text(raw.verificationLabel),
    sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : undefined, icon: (typeof raw.icon === 'string' ? raw.icon : 'location-outline') as IconName,
    color: text(raw.color, '#1F4FB8'), mapX: num(raw.mapX), mapY: num(raw.mapY), worldX: num(raw.worldX), worldY: num(raw.worldY),
    author: typeof raw.author === 'string' ? raw.author : undefined, lesserKnown: raw.lesserKnown === true || undefined,
    typeLabel: typeof raw.typeLabel === 'string' ? raw.typeLabel : undefined, imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    details: raw.details as Place['details'],
  };
}

/** Sunucudaki gezi → yerel gezi. Bavul listesi ve açılış zamanı cihazda kalır (`keep`). */
export function localFromRemote(remote: RemoteTrip, localId: string, keep?: Trip): Trip {
  const addedBy: Record<string, string> = {};
  for (const day of remote.days) for (const stop of day.stops) addedBy[stop.placeId] = stop.addedBy;
  const shared: SharedTripInfo = { id: remote.id, role: remote.role, revision: remote.revision, members: remote.members, addedBy, votes: remote.votes ?? {} };
  return {
    id: localId,
    title: remote.title,
    destination: remote.destination,
    destinationPoint: remote.point ?? undefined,
    startDate: remote.startDate,
    days: remote.days.map((day) => ({ note: day.note, placeIds: day.stops.map((stop) => stop.placeId) })),
    packing: keep?.packing ?? [],
    notes: remote.notes,
    color: remote.color,
    createdAt: keep?.createdAt ?? remote.updatedAt,
    shared,
  };
}

const samePoint = (a?: { latitude: number; longitude: number } | null, b?: { latitude: number; longitude: number } | null) =>
  (!a && !b) || (Boolean(a && b) && a!.latitude === b!.latitude && a!.longitude === b!.longitude);
const visibleIds = (ids: readonly string[]) => ids.filter(shareable);

/** Eşitlenen içerik aynı mı (bavul, açılış zamanı, ortak bilgi hariç). */
export function samePlan(a: Trip, b: Trip) {
  return a.title === b.title && a.destination === b.destination && samePoint(a.destinationPoint, b.destinationPoint) && a.startDate === b.startDate
    && a.color === b.color && a.notes === b.notes && a.days.length === b.days.length
    && a.days.every((day, index) => {
      const other = b.days[index];
      const left = visibleIds(day.placeIds);
      const right = visibleIds(other.placeIds);
      return day.note === other.note && left.length === right.length && left.every((id, at) => id === right[at]);
    });
}

/**
 * Taban → şimdiki hâl farkını işlemlere çevirir. Sıra: gezi bilgisi (gün sayısı önce), çıkarılanlar, sonra içeriği değişen
 * her gün için baştan sona "ekle/taşı" (işlemler sırayla uygulanınca o günün sırası birebir oluşur; başka güne gidecek
 * duraklar sona kalır ve kendi günleri işlenirken taşınır), en son gün notları.
 */
export function diffOps(base: Trip, next: Trip, lookup: (id: string) => Place | undefined): TripOp[] {
  const ops: TripOp[] = [];
  const meta: Extract<TripOp, { type: 'meta' }> = { type: 'meta' };
  if (base.title !== next.title) meta.title = next.title;
  if (base.destination !== next.destination) meta.destination = next.destination;
  if (!samePoint(base.destinationPoint, next.destinationPoint)) meta.point = next.destinationPoint ?? null;
  if (base.startDate !== next.startDate) meta.startDate = next.startDate;
  if (base.color !== next.color) meta.color = next.color;
  if (base.notes !== next.notes) meta.notes = next.notes;
  if (base.days.length !== next.days.length) meta.dayCount = next.days.length;
  if (Object.keys(meta).length > 1) ops.push(meta);

  const known = new Set(base.days.flatMap((day) => visibleIds(day.placeIds)));
  const seen = new Set<string>();
  // Aynı yer iki günde görünürse (eski kayıt) ilki geçerli.
  const nextDays = next.days.map((day) => visibleIds(day.placeIds).filter((id) => !seen.has(id) && Boolean(seen.add(id))));
  for (const id of known) if (!seen.has(id)) ops.push({ type: 'remove', placeId: id });
  nextDays.forEach((ids, day) => {
    const before = base.days[day] ? visibleIds(base.days[day].placeIds) : [];
    if (ids.length === before.length && ids.every((id, at) => id === before[at])) return;
    ids.forEach((id, index) => ops.push(known.has(id)
      ? { type: 'move', placeId: id, day, index }
      : { type: 'add', day, index, place: placeSnapshot(lookup(id), id) }));
  });
  next.days.forEach((value, day) => {
    if ((base.days[day]?.note ?? '') !== value.note) ops.push({ type: 'dayNote', day, note: value.note });
  });
  return ops;
}

/**
 * İşlemleri telefondaki geziye uygular (sunucudaki applyOps ile aynı kurallar). Gönderim sürerken yapılan düzenlemeleri
 * sunucudan dönen yeni planın üstüne yeniden kurmak için: böylece arkadaşın o arada eklediği durak "silinmiş" sayılmaz.
 */
export function applyTripOps(trip: Trip, ops: readonly TripOp[]): Trip {
  const days = trip.days.map((day) => ({ ...day, placeIds: [...day.placeIds] }));
  let next: Trip = { ...trip };
  const locate = (id: string) => {
    for (let day = 0; day < days.length; day++) {
      const index = days[day].placeIds.indexOf(id);
      if (index >= 0) return { day, index };
    }
    return undefined;
  };
  const insert = (id: string, day: number, index: number) => {
    const ids = days[day].placeIds;
    ids.splice(Math.max(0, Math.min(index, ids.length)), 0, id);
  };
  for (const op of ops) {
    if (op.type === 'meta') {
      next = {
        ...next,
        title: op.title ?? next.title, destination: op.destination ?? next.destination, startDate: op.startDate ?? next.startDate,
        color: op.color ?? next.color, notes: op.notes ?? next.notes,
        destinationPoint: op.point === undefined ? next.destinationPoint : op.point ?? undefined,
      };
      if (op.dayCount && op.dayCount !== days.length) {
        if (op.dayCount > days.length) while (days.length < op.dayCount) days.push({ note: '', placeIds: [] });
        else {
          const dropped = days.splice(op.dayCount);
          days[op.dayCount - 1].placeIds.push(...dropped.flatMap((day) => day.placeIds));
        }
      }
    } else if (op.type === 'dayNote') {
      if (days[op.day]) days[op.day].note = op.note;
    } else if (op.type === 'remove') {
      const at = locate(op.placeId);
      if (at) days[at.day].placeIds.splice(at.index, 1);
    } else {
      const id = op.type === 'add' ? op.place.id : op.placeId;
      if (!days[op.day]) continue;
      const at = locate(id);
      if (!at && op.type === 'move') continue;
      if (at) days[at.day].placeIds.splice(at.index, 1);
      insert(id, op.day, op.index);
    }
  }
  return { ...next, days };
}

// --- sunucu çağrıları (oturum anahtarı api.ts'de)
const path = (id: string) => '/v1/trips/' + encodeURIComponent(id);

export async function listSharedTrips(signal?: AbortSignal) {
  return (await api<{ trips: RemoteTripSummary[] }>('/v1/trips', { signal })).trips;
}

export async function fetchSharedTrip(id: string, since?: number, signal?: AbortSignal) {
  const data = await api<{ trip?: RemoteTrip; unchanged?: boolean }>(path(id) + (since ? '?since=' + since : ''), { signal });
  return data.unchanged ? undefined : data.trip;
}

export async function createSharedTrip(trip: Trip, lookup: (id: string) => Place | undefined) {
  const body = {
    title: trip.title, destination: trip.destination, point: trip.destinationPoint ?? null, startDate: trip.startDate, color: trip.color,
    notes: trip.notes, dayCount: trip.days.length,
    days: trip.days.map((day) => ({ note: day.note, stops: visibleIds(day.placeIds).map((id) => placeSnapshot(lookup(id), id)) })),
  };
  return (await api<{ trip: RemoteTrip }>('/v1/trips', { method: 'POST', body, timeoutMs: 20_000 })).trip;
}

export async function sendTripOps(id: string, ops: TripOp[]) {
  return (await api<{ trip: RemoteTrip }>(path(id) + '/ops', { method: 'POST', body: { ops }, timeoutMs: 20_000 })).trip;
}

export async function voteTripStop(id: string, placeId: string, on: boolean) {
  return (await api<{ trip: RemoteTrip }>(path(id) + '/votes', { method: 'POST', body: { placeId, on } })).trip;
}

export async function addTripMember(id: string, userId: string, role: Exclude<TripRole, 'owner'>) {
  return (await api<{ trip: RemoteTrip }>(path(id) + '/members', { method: 'POST', body: { userId, role } })).trip;
}

export async function setTripMemberRole(id: string, userId: string, role: Exclude<TripRole, 'owner'>) {
  return (await api<{ trip: RemoteTrip }>(path(id) + '/members/' + encodeURIComponent(userId), { method: 'PATCH', body: { role } })).trip;
}

/** Sahip başkasını çıkarır (güncel gezi döner) ya da üye kendisi ayrılır (gezi dönmez). */
export async function removeTripMember(id: string, userId: string) {
  return (await api<{ trip?: RemoteTrip; left?: boolean }>(path(id) + '/members/' + encodeURIComponent(userId), { method: 'DELETE' })).trip;
}

export async function deleteSharedTrip(id: string) {
  await api(path(id), { method: 'DELETE' });
}

export const roleLabel: Record<TripRole, string> = { owner: 'Sahip', editor: 'Düzenleyebilir', viewer: 'Sadece bakar' };
