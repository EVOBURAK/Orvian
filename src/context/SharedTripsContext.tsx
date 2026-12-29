import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Alert } from '../services/appAlert';
import { places as seedPlaces } from '../data/places';
import { retiredPlaceById } from '../data/retiredPlaces';
import type { Place } from '../data/places';
import { useAppForeground } from '../services/appForeground';
import { onNotificationReceived } from '../services/pushNotifications';
import { ApiError } from '../services/social/api';
import type { SocialUser } from '../services/social/api';
import {
  addTripMember, applyTripOps, createSharedTrip, deleteSharedTrip, diffOps, fetchSharedTrip, listSharedTrips, localFromRemote, placeFromSnapshot,
  removeTripMember, samePlan, sendTripOps, setTripMemberRole, voteTripStop,
} from '../services/social/sharedTrips';
import type { RemoteTrip } from '../services/social/sharedTrips';
import { useDiscovery } from './DiscoveryContext';
import type { Trip, TripRole } from './DiscoveryContext';
import { useSocial } from './SocialContext';
import { t, tx } from '../i18n';

/*
 * ORTAK GEZİ EŞİTLEMESİ (16 Aralık 2026).
 *
 * Ortak gezi telefonda sıradan bir gezi gibi durur (`Trip.shared` dolu): gezi ekranı, harita, otomatik plan aynen çalışır.
 * Bu sağlayıcı arka planda:
 *  - Yerel değişikliği fark eder (son eşitlenen hâlle karşılaştırır), ~1 sn bekleyip işlem olarak gönderir.
 *  - Sunucudaki yeni sürümü çeker: liste 30 sn'de bir, açık gezi 6 sn'de bir (yalnız uygulama öndeyken).
 *  - Gönderim sürerken gelen yeni düzenlemeyi kaybetmez: sunucu cevabı tabana yazılır, kalan fark yeniden gönderilir.
 *  - Silinen ortak geziyi "Geri al" süresi geçince sunucudan siler (sahip) ya da geziden ayrılır (üye).
 *  - Gezi sunucuda silinir ya da kişi çıkarılırsa plan telefonda kişisel gezi olarak kalır.
 */

type MemberRole = Exclude<TripRole, 'owner'>;
type SharedTrips = {
  /** Ortak gezi açık mı (sunucu tanımlı ve topluluk hesabı hazır). */
  available: boolean;
  me?: SocialUser;
  /** Gezi açıkken daha sık yokla. */
  watch: (tripId: string | undefined) => void;
  /** Geziyi ortak yap (gerekirse) ve arkadaşı ekle. */
  invite: (trip: Trip, user: SocialUser, role?: MemberRole) => Promise<void>;
  setRole: (trip: Trip, userId: string, role: MemberRole) => Promise<void>;
  removeMember: (trip: Trip, userId: string) => Promise<void>;
  vote: (trip: Trip, placeId: string, on: boolean) => Promise<void>;
  /** Şimdi eşitle (bildirime dokununca). */
  syncNow: () => Promise<void>;
  /** Kullanıcıya gösterilecek son hata (ör. bakan üyenin düzenlemesi geri alındı). */
  notice?: string;
  clearNotice: () => void;
};

const SharedTripsContext = createContext<SharedTrips>({
  available: false, watch: () => undefined, invite: async () => undefined, setRole: async () => undefined, removeMember: async () => undefined,
  vote: async () => undefined, syncNow: async () => undefined, clearNotice: () => undefined,
});

export function useSharedTrips() {
  return useContext(SharedTripsContext);
}

const LIST_MS = 30_000;
const WATCH_MS = 6_000;
const PUSH_DELAY_MS = 1_000;
/** "Geri al" (5 sn) bitmeden silme sunucuya gitmez. */
const DELETE_DELAY_MS = 7_000;

export function SharedTripsProvider({ children }: { children: ReactNode }) {
  const { trips, updateTrip, restoreTrip, deleteTrip, registerPlaces, catalogPlaces, userPlaces } = useDiscovery();
  const social = useSocial();
  const foreground = useAppForeground();
  const available = social.enabled && social.status === 'ready' && Boolean(social.me);
  const [notice, setNotice] = useState<string>();
  const [watched, setWatched] = useState<string>();

  const tripsRef = useRef(trips);
  tripsRef.current = trips;
  const placesRef = useRef({ catalogPlaces, userPlaces });
  placesRef.current = { catalogPlaces, userPlaces };
  /** Yerel gezi kimliği → son eşitlenen hâl. */
  const bases = useRef(new Map<string, Trip>());
  const pushing = useRef(new Set<string>());
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const deleting = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** Telefonda silinen ortak geziler (sunucu kimliği): silme gönderilene kadar yoklama onları geri getirmesin. */
  const gone = useRef(new Set<string>());
  const listing = useRef<Promise<void> | undefined>(undefined);
  /** Sunucu kimliği → sunucudan en son taze hâl alındığı an. Liste o andan önce istendiyse gezi "listede yok" sayılmaz
   *  (17 Aralık 2026: paylaşım sırasında başlamış yoklama yeni geziyi "artık ortak değil" diye koparıyordu). */
  const confirmedAt = useRef(new Map<string, number>());
  const availableRef = useRef(available);
  availableRef.current = available;

  const lookup = useCallback((id: string): Place | undefined => {
    const { catalogPlaces: catalog, userPlaces: mine } = placesRef.current;
    return mine.find((place) => place.id === id) ?? catalog.find((place) => place.id === id) ?? seedPlaces.find((place) => place.id === id)
      ?? retiredPlaceById(id);
  }, []);
  const findLocal = useCallback((sharedId: string) => tripsRef.current.find((trip) => trip.shared?.id === sharedId), []);

  /**
   * Sunucu hâlini telefona yaz. `sent`: gönderdiğimiz (ya da yoklamaya başlarken eldeki) yerel hâl. O arada yeni düzenleme
   * yapıldıysa o düzenlemeler sunucunun yeni planının üstüne yeniden kurulur ve sonra gönderilir.
   */
  const apply = useCallback((remote: RemoteTrip, sent?: Trip) => {
    if (gone.current.has(remote.id)) return;
    confirmedAt.current.set(remote.id, Date.now());
    registerPlaces(Object.values(remote.places).map(placeFromSnapshot));
    const local = findLocal(remote.id);
    if (!local) {
      const fresh = localFromRemote(remote, remote.id);
      bases.current.set(fresh.id, fresh);
      restoreTrip(fresh);
      return;
    }
    const next = localFromRemote(remote, local.id, local);
    bases.current.set(local.id, next);
    if (!sent || samePlan(local, sent)) updateTrip(local.id, (current) => ({ ...next, packing: current.packing, createdAt: current.createdAt }));
    else {
      const later = diffOps(sent, local, lookup);
      updateTrip(local.id, (current) => ({ ...applyTripOps(next, later), packing: current.packing, createdAt: current.createdAt }));
    }
  }, [findLocal, lookup, registerPlaces, restoreTrip, updateTrip]);

  /**
   * Gezi sunucuda yok ya da kişi çıkarıldı. Üyenin telefonundaki kopya silinir (erişimi bitti); sahip kendi açtığı planı
   * kişisel gezi olarak tutar (başka telefondan silmiş olabilir).
   */
  const detach = useCallback((localId: string, message?: string) => {
    const base = bases.current.get(localId);
    const local = tripsRef.current.find((trip) => trip.id === localId);
    bases.current.delete(localId);
    const shared = local?.shared ?? base?.shared;
    if (shared) gone.current.add(shared.id);
    if (shared?.role !== 'owner') {
      deleteTrip(localId);
      if (message && local) setNotice(t('“{title}” gezisine artık erişimin yok.', { title: local.title }));
      return;
    }
    updateTrip(localId, (current) => {
      const { shared: _shared, ...rest } = current;
      return rest;
    });
    if (message) setNotice(message);
  }, [deleteTrip, updateTrip]);

  const push = useCallback(async (localId: string) => {
    if (pushing.current.has(localId) || !availableRef.current) return;
    const local = tripsRef.current.find((trip) => trip.id === localId);
    const base = bases.current.get(localId);
    if (!local?.shared || !base) return;
    if (local.shared.role === 'viewer') {
      if (!samePlan(local, base)) {
        updateTrip(localId, () => ({ ...base, packing: local.packing }));
        setNotice(t('Bu gezide yalnız bakabilirsin; değişiklik geri alındı.'));
      }
      return;
    }
    const ops = diffOps(base, local, lookup);
    if (!ops.length) return;
    pushing.current.add(localId);
    try {
      apply(await sendTripOps(local.shared.id, ops), local);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) detach(localId, t('“{title}” artık ortak değil; plan sende kaldı.', { title: local.title }));
      else if (error instanceof ApiError && (error.status === 403 || error.status === 400)) {
        // Sunucu kabul etmedi: telefon sunucudaki hâle döner (aksi hâlde aynı işlem sürekli denenir).
        updateTrip(localId, () => ({ ...base, packing: local.packing }));
        setNotice(tx(error.message));
      }
      // Bağlantı hatası: değişiklik telefonda bekler, bir sonraki yoklamada yeniden denenir.
    } finally {
      pushing.current.delete(localId);
    }
    // Gönderim sürerken yapılan düzenleme.
    const after = tripsRef.current.find((trip) => trip.id === localId);
    const nextBase = bases.current.get(localId);
    if (after?.shared && nextBase && !samePlan(after, nextBase)) schedule(localId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apply, detach, lookup, updateTrip]);

  const schedule = useCallback((localId: string) => {
    const timers = pending.current;
    const previous = timers.get(localId);
    if (previous) clearTimeout(previous);
    timers.set(localId, setTimeout(() => {
      timers.delete(localId);
      void push(localId);
    }, PUSH_DELAY_MS));
  }, [push]);

  // Yerel değişiklik ve silme takibi.
  useEffect(() => {
    const present = new Set<string>();
    for (const trip of trips) {
      if (!trip.shared) continue;
      present.add(trip.id);
      const waiting = deleting.current.get(trip.id);
      if (waiting) { clearTimeout(waiting); deleting.current.delete(trip.id); gone.current.delete(trip.shared.id); }
      const base = bases.current.get(trip.id);
      // Uygulama yeniden açıldı: taban yok, telefondaki hâl son eşitlenen kabul edilir; yoklama sunucu sürümünü getirir.
      if (!base) { bases.current.set(trip.id, trip); continue; }
      if (!samePlan(trip, base)) schedule(trip.id);
    }
    for (const [localId, base] of bases.current) {
      if (present.has(localId) || deleting.current.has(localId)) continue;
      const stillHere = trips.some((trip) => trip.id === localId);
      if (stillHere) { bases.current.delete(localId); continue; }
      const shared = base.shared;
      if (!shared) continue;
      gone.current.add(shared.id);
      deleting.current.set(localId, setTimeout(() => {
        deleting.current.delete(localId);
        if (tripsRef.current.some((trip) => trip.id === localId)) return;
        bases.current.delete(localId);
        const me = social.me?.id;
        const done = shared.role === 'owner' ? deleteSharedTrip(shared.id) : me ? removeTripMember(shared.id, me) : Promise.resolve(undefined);
        void done.catch((error) => {
          // Zaten yoksa sorun değil; bağlantı hatasında gezi bir sonraki açılışta geri gelebilir, yeniden silinebilir.
          if (!(error instanceof ApiError && error.status === 404)) gone.current.delete(shared.id);
        });
      }, DELETE_DELAY_MS));
    }
  }, [trips, schedule, social.me?.id]);

  const refreshOne = useCallback(async (local: Trip) => {
    if (!local.shared || pushing.current.has(local.id) || pending.current.has(local.id)) return;
    try {
      const remote = await fetchSharedTrip(local.shared.id, local.shared.revision);
      const now = tripsRef.current.find((trip) => trip.id === local.id);
      // Taban ile kıyas: yoklama sürerken yapılan (henüz sıraya girmemiş) düzenleme kaybolmaz, yeni planın üstüne kurulur.
      if (remote && now && !pushing.current.has(local.id) && !pending.current.has(local.id)) apply(remote, bases.current.get(local.id) ?? now);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) detach(local.id, t('“{title}” artık ortak değil; plan sende kaldı.', { title: local.title }));
    }
  }, [apply, detach]);

  const refreshAll = useCallback(() => {
    if (!availableRef.current) return Promise.resolve();
    listing.current ??= (async () => {
      try {
        const asked = Date.now();
        const list = await listSharedTrips();
        const listed = new Set(list.map((item) => item.id));
        for (const item of list) {
          if (gone.current.has(item.id)) continue;
          const local = findLocal(item.id);
          if (!local) {
            const remote = await fetchSharedTrip(item.id).catch(() => undefined);
            if (remote && !findLocal(remote.id)) apply(remote);
          } else if (local.shared && local.shared.revision !== item.revision) await refreshOne(local);
        }
        for (const trip of tripsRef.current) {
          if (trip.shared && !listed.has(trip.shared.id) && !pushing.current.has(trip.id) && (confirmedAt.current.get(trip.shared.id) ?? 0) < asked) {
            detach(trip.id, t('“{title}” artık ortak değil; plan sende kaldı.', { title: trip.title }));
          }
        }
        // Bağlantı yokken bekleyen değişiklikler.
        for (const trip of tripsRef.current) {
          const base = bases.current.get(trip.id);
          if (trip.shared && base && !samePlan(trip, base)) schedule(trip.id);
        }
      } catch {
        // çevrimdışı: bir sonraki turda
      } finally {
        listing.current = undefined;
      }
    })();
    return listing.current;
  }, [apply, detach, findLocal, refreshOne, schedule]);

  useEffect(() => {
    if (!available || !foreground) return undefined;
    void refreshAll();
    const timer = setInterval(() => { void refreshAll(); }, LIST_MS);
    return () => clearInterval(timer);
  }, [available, foreground, refreshAll]);

  useEffect(() => {
    if (!available || !foreground || !watched) return undefined;
    const timer = setInterval(() => {
      const local = tripsRef.current.find((trip) => trip.id === watched);
      if (local?.shared) void refreshOne(local);
    }, WATCH_MS);
    return () => clearInterval(timer);
  }, [available, foreground, watched, refreshOne]);

  // Uygulama açıkken gelen ortak gezi bildirimi: hemen eşitle.
  useEffect(() => onNotificationReceived((data) => {
    if (data.type === 'shared_trip') void refreshAll();
  }), [refreshAll]);

  // Kullanıcıya gösterilecek uyarı (erişim bitti, değişiklik geri alındı…).
  useEffect(() => {
    if (!notice) return;
    Alert.alert(t('Ortak gezi'), tx(notice));
    setNotice(undefined);
  }, [notice]);

  useEffect(() => () => {
    for (const timer of pending.current.values()) clearTimeout(timer);
    // Bekleyen silmeler hemen gönderilir (uygulama kapanıyor / hesap değişiyor).
    for (const timer of deleting.current.values()) clearTimeout(timer);
  }, []);

  const ensureShared = useCallback(async (trip: Trip) => {
    if (trip.shared) return trip.shared.id;
    const remote = await createSharedTrip(trip, lookup);
    const current = tripsRef.current.find((item) => item.id === trip.id) ?? trip;
    const next = localFromRemote(remote, trip.id, current);
    confirmedAt.current.set(remote.id, Date.now());
    bases.current.set(trip.id, next);
    updateTrip(trip.id, (value) => ({ ...next, packing: value.packing, createdAt: value.createdAt }));
    return remote.id;
  }, [lookup, updateTrip]);

  const value = useMemo<SharedTrips>(() => ({
    available,
    me: social.me,
    watch: setWatched,
    invite: async (trip, user, role = 'editor') => {
      const id = await ensureShared(trip);
      apply(await addTripMember(id, user.id, role));
    },
    setRole: async (trip, userId, role) => {
      if (!trip.shared) return;
      apply(await setTripMemberRole(trip.shared.id, userId, role));
    },
    removeMember: async (trip, userId) => {
      if (!trip.shared) return;
      const remote = await removeTripMember(trip.shared.id, userId);
      if (remote) apply(remote);
      else detach(trip.id);
    },
    vote: async (trip, placeId, on) => {
      const shared = trip.shared;
      const me = social.me?.id;
      if (!shared || !me) return;
      // Anında göster, sunucu cevabıyla düzelt.
      const voters = (shared.votes[placeId] ?? []).filter((id) => id !== me);
      updateTrip(trip.id, (current) => current.shared
        ? { ...current, shared: { ...current.shared, votes: { ...current.shared.votes, [placeId]: on ? [...voters, me] : voters } } }
        : current);
      try {
        const remote = await voteTripStop(shared.id, placeId, on);
        if (pushing.current.has(trip.id) || pending.current.has(trip.id)) {
          // Gönderilmemiş düzenleme var: plana dokunma, yalnız oyları güncelle (plan gönderimin cevabıyla gelir).
          updateTrip(trip.id, (current) => current.shared ? { ...current, shared: { ...current.shared, votes: remote.votes ?? {} } } : current);
        } else apply(remote, bases.current.get(trip.id) ?? tripsRef.current.find((item) => item.id === trip.id));
      } catch (error) {
        updateTrip(trip.id, (current) => current.shared ? { ...current, shared: { ...current.shared, votes: shared.votes } } : current);
        throw error;
      }
    },
    syncNow: refreshAll,
    notice,
    clearNotice: () => setNotice(undefined),
  }), [available, social.me, ensureShared, apply, detach, updateTrip, refreshAll, notice]);

  return <SharedTripsContext.Provider value={value}>{children}</SharedTripsContext.Provider>;
}
