import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { parsePlaceCoordinates, places as seedPlaces } from '../data/places';
import type { FeedPost, Place, PlaceKind } from '../data/places';
import type { TravelMode } from '../data/routes';
import { defaultPassportStyle, normalizePassportStyle } from '../data/passportStyle';
import type { PassportStyle } from '../data/passportStyle';
import { normalizeProfileInterests } from '../data/profileInterests';
import type { ProfileInterest } from '../data/profileInterests';
import type { GeoPoint } from '../services/geocoding';
import { deletePhoto, relinkPhotoUris } from '../services/localPhotos';
import { clearUserPlacePhotos, removeUserPlaceGallery } from '../services/placePhotoCollection';
import { applyCoordinateFixes, fetchCoordinateFixes, loadStoredFixes } from '../services/coordinateFix';
import { accountNeeded } from '../services/accountGate';
import { DISCOVERY_KEY, GUEST_DATA_ID } from '../services/guestData';
import { clearPlaceCache, pruneMapRegionCache } from '../services/placeCache';
import type { TravelPoint } from '../services/timelineImport';
import { emptyTravelMemory, normalizeTravelMemory, rememberRoute } from '../services/travelMemory';
import type { RouteMemory, TravelMemory } from '../services/travelMemory';
import type { AccountMark } from '../services/social/accounts';
import { createDiscoveryWriter } from './discoveryPersistence';

export type SavedRoute = {
  id: string;
  title: string;
  origin: string;
  destination: string;
  distance: string;
  duration: string;
  mode: TravelMode;
  originPoint?: GeoPoint;
  destinationPoint?: GeoPoint;
  stops?: Place[];
  avoidTolls?: boolean;
  scenic?: boolean;
  alternativeIndex?: number;
};
export type MapProviderChoice = 'apple' | 'google';
export type PackingItem = { id: string; text: string; done: boolean };
export type TripDay = { placeIds: string[]; note: string };
export type Trip = {
  id: string;
  title: string;
  destination: string;
  destinationPoint?: GeoPoint;
  /** YYYY-MM-DD */
  startDate: string;
  days: TripDay[];
  packing: PackingItem[];
  notes: string;
  color: string;
  createdAt: number;
  /** Arkadaşlarla ortak gezi (16 Aralık 2026): sunucudaki kayıt. Yoksa gezi yalnız bu cihazda. Eşitleme: SharedTripsContext. */
  shared?: SharedTripInfo;
};
export type TripRole = 'owner' | 'editor' | 'viewer';
export type TripMember = { id: string; name: string; handle: string; avatar: string | null; role: TripRole; plus?: boolean; biz?: string; mark?: AccountMark };
export type SharedTripInfo = {
  /** Sunucudaki gezi kimliği (yerel `Trip.id` ondan farklı olabilir: gezi önce bu cihazda açıldıysa). */
  id: string;
  role: TripRole;
  revision: number;
  members: TripMember[];
  /** Durağı kim ekledi: yer kimliği → kişi kimliği. */
  addedBy: Record<string, string>;
  /** Oylar: yer kimliği → oy veren kişiler. */
  votes: Record<string, string[]>;
};
export type NewTrip = { title: string; destination: string; destinationPoint?: GeoPoint; startDate: string; dayCount: number; color: string };
export type RegionSelection = { subtitle?: string; kind?: 'city' | 'region' | 'country' | 'coordinate' | 'address' };
export type RecentSearch = RegionSelection & { name: string; point: GeoPoint };
export type RoutePreferences = { avoidTolls: boolean; scenic: boolean; mode: TravelMode };

export type NewDiscovery = {
  name: string;
  region: string;
  coordinates?: string;
  description: string;
  kind: PlaceKind;
  photoUri?: string;
  photoAspectRatio?: number;
  isStory?: boolean;
};

export type FeedComment = { id: string; postId: string; author: string; text: string; createdAt: number };

type TripDayRouteStop = { place: Place; point: GeoPoint };
type RouteRequest = { version: number; presetId?: string; saved?: SavedRoute; tripDay?: readonly TripDayRouteStop[]; fromHere?: boolean };

type PersistedState = {
  region: string;
  regionPoint: GeoPoint;
  regionSelection?: RegionSelection;
  savedPlaceIds: string[];
  plannedPlaceIds: string[];
  savedRouteIds: string[];
  savedUserRoutes: SavedRoute[];
  routePreferences: RoutePreferences;
  userPlaces: Place[];
  userPosts: FeedPost[];
  profileName: string;
  profileBio: string;
  profilePhotoUri?: string;
  profileAccent: string;
  profileInterests: ProfileInterest[];
  profileShowcaseIds: string[];
  passportStyle: PassportStyle;
  mapProvider: MapProviderChoice;
  likedPostIds: string[];
  savedPostIds: string[];
  followedFeedChannelIds: string[];
  feedComments: FeedComment[];
  catalogPlaces: Place[];
  trips: Trip[];
  visitedPlaceIds: string[];
  recentSearches: RecentSearch[];
  onboarded: boolean;
  /** Pasaportun veriliş tarihi (ISO). */
  memberSince?: string;
  /** Zaman Çizelgesi'nden içe aktarılan, ~300 m'ye seyreltilmiş ziyaret noktaları. Yalnızca cihazda. */
  travelPoints: TravelPoint[];
  /** Harita açıkken bir yerin yanına gelince otomatik "gittim". */
  autoCheckIn: boolean;
  /** Ziyaret tarihleri, açılan ve beğenilmeyen kişisel rotalar (services/personalRoutes.ts). */
  travelMemory: TravelMemory;
};

type DiscoveryContextValue = Omit<PersistedState, 'catalogPlaces'> & {
  catalogPlaces: Place[];
  setRegion: (name: string, point: GeoPoint, selection?: RegionSelection) => void;
  toggleSaved: (id: string) => void;
  togglePlanned: (id: string) => void;
  setPlannedPlaceIds: (ids: string[]) => void;
  toggleSavedRoute: (id: string) => void;
  addSavedRoute: (route: SavedRoute) => void;
  removeSavedRoute: (id: string) => void;
  routeRequest: RouteRequest;
  /** Seçki koordinatları doğrulandıkça artar; harita ve listeler yeniden hesaplanır. */
  coordsVersion: number;
  requestRoutePlan: (id?: string) => void;
  requestSavedRoutePlan: (route: SavedRoute) => void;
  /** `fromHere`: rota ilk duraktan değil bulunduğun yerden başlar. */
  requestTripDayRoute: (stops: readonly TripDayRouteStop[], fromHere?: boolean) => void;
  /** Kişisel rotaya verilen tepki hatırlanır: açmak ilgi, gizlemek "bana göre değil". */
  rememberPersonalRoute: (reaction: 'opened' | 'hidden', route: Omit<RouteMemory, 'at'>) => void;
  /** "Bana göre değil" geri alındı. */
  unhidePersonalRoute: (placeIds: readonly string[]) => void;
  setRoutePreferences: (next: Partial<RoutePreferences>) => void;
  registerPlaces: (items: Place[]) => void;
  /** Yeni paylaşım; cihazdaki gönderinin kimliğini döndürür (Akış sunucu kopyasını buna bağlar). */
  addDiscovery: (input: NewDiscovery) => string;
  removeDiscovery: (placeId: string) => void;
  removeFeedPost: (postId: string) => void;
  toggleSavedPost: (postId: string) => void;
  toggleFeedChannel: (channelId: string) => void;
  addFeedComment: (postId: string, text: string) => void;
  removeFeedComment: (id: string) => void;
  updateProfile: (next: { name?: string; bio?: string; photoUri?: string | null; accent?: string; interests?: readonly ProfileInterest[] }) => void;
  updatePassportStyle: (style: PassportStyle) => void;
  toggleProfileShowcase: (place: Place) => void;
  setMapProvider: (provider: MapProviderChoice) => void;
  toggleLike: (id: string) => void;
  toggleVisited: (id: string) => void;
  addRecentSearch: (item: RecentSearch) => void;
  clearRecentSearches: () => void;
  completeOnboarding: () => void;
  /** Zaman Çizelgesi noktalarını ekler, eşleşen yerleri gidildi olarak işaretler. */
  importTravel: (points: TravelPoint[], visitedIds: string[]) => void;
  clearTravel: () => void;
  /** Yeri gidildi olarak ekler (zaten varsa dokunmaz). */
  markVisited: (id: string) => void;
  setAutoCheckIn: (value: boolean) => void;
  /** Cihazdaki tüm Orvian verisini JSON olarak verir. */
  exportData: () => string;
  /** Tüm kayıtları siler ve başlangıç durumuna döner. */
  resetAllData: () => void;
  createTrip: (input: NewTrip) => string;
  updateTrip: (id: string, update: (trip: Trip) => Trip) => void;
  deleteTrip: (id: string) => void;
  restoreTrip: (trip: Trip) => void;
};

const DiscoveryContext = createContext<DiscoveryContextValue | null>(null);
const DiscoveryStartupContext = createContext<{ hydrated: boolean; onboarded: boolean }>({ hydrated: false, onboarded: false });
const PlannedStopCountContext = createContext(0);
/** Alt çubuktaki portre: yalnız ad, fotoğraf ve renk değişince yeniler. */
export type ProfileFace = { name: string; uri?: string; accent: string };
const ProfileFaceContext = createContext<ProfileFace>({ name: '', accent: '#6B44C9' });
/*
 * HESABA ÖZEL VERİ (11 Aralık 2026). Eskiden bütün veri tek anahtardaydı: aynı telefonda başka hesap açılınca
 * önceki hesabın gezileri, ziyaretleri ve profiliyle devam ediyordu. Artık her hesap kendi anahtarında; eski ortak
 * kayıt, bu telefonda giriş yapan İLK hesaba bir kez aktarılır (sahibi `LEGACY_OWNER_KEY`'de), diğer hesaplar boş başlar.
 */
export const LEGACY_DISCOVERY_KEY = DISCOVERY_KEY;
const LEGACY_OWNER_KEY = 'roamly.discovery.owner.v1';
export const discoveryStorageKey = (accountId: string) => LEGACY_DISCOVERY_KEY + ':' + accountId;

/** Hesabın kaydı; yoksa ve eski ortak kayıt henüz kimseye aktarılmadıysa ona aktarılır. */
async function readAccountState(accountId: string) {
  const key = discoveryStorageKey(accountId);
  const own = await AsyncStorage.getItem(key);
  // Misafir eski ortak kaydı sahiplenmez: o kayıt giriş yapan ilk hesabındır.
  if (own || accountId === GUEST_DATA_ID) return own;
  const owner = await AsyncStorage.getItem(LEGACY_OWNER_KEY);
  if (owner) return null;
  const legacy = await AsyncStorage.getItem(LEGACY_DISCOVERY_KEY);
  if (legacy) await AsyncStorage.setItem(key, legacy);
  await AsyncStorage.setItem(LEGACY_OWNER_KEY, accountId);
  return legacy;
}
const STARTUP_MAINTENANCE_MS = 1_500;

type StoredFields = Map<string, { value: unknown; json: string | undefined }>;

function serializeDiscovery(state: PersistedState, stored: StoredFields) {
  const fields: string[] = [];
  for (const [key, value] of Object.entries(state)) {
    let field = stored.get(key);
    if (!field || !Object.is(field.value, value)) {
      const serialized = JSON.stringify(value);
      field = { value, json: serialized === undefined ? undefined : JSON.stringify(key) + ':' + serialized };
      stored.set(key, field);
    }
    if (field.json !== undefined) fields.push(field.json);
  }
  // Değişmeyen gezi, katalog ve pasaport verileri tekrar kodlanmaz. Depolama biçimi aynı JSON nesnesidir.
  return '{' + fields.join(',') + '}';
}
const defaults: PersistedState = {
  // Konum vermeyen yeni kullanıcı İstanbul ile başlar (data/provinces'teki nokta).
  region: 'İstanbul',
  regionPoint: { latitude: 41.01, longitude: 28.98 },
  savedPlaceIds: [],
  plannedPlaceIds: [],
  savedRouteIds: [],
  savedUserRoutes: [],
  routePreferences: { avoidTolls: false, scenic: true, mode: 'Araç' },
  userPlaces: [],
  userPosts: [],
  profileName: 'Gezgin',
  profileBio: '',
  profileAccent: '#522AA2',
  profileInterests: [],
  profileShowcaseIds: [],
  passportStyle: defaultPassportStyle,
  mapProvider: 'apple',
  likedPostIds: [],
  savedPostIds: [],
  followedFeedChannelIds: [],
  feedComments: [],
  catalogPlaces: [],
  trips: [],
  visitedPlaceIds: [],
  recentSearches: [],
  onboarded: false,
  travelPoints: [],
  autoCheckIn: true,
  travelMemory: emptyTravelMemory,
};

const arrayKeys = ['profileShowcaseIds', 'savedPlaceIds', 'plannedPlaceIds', 'savedRouteIds', 'savedUserRoutes', 'userPlaces', 'userPosts', 'likedPostIds', 'savedPostIds',
  'followedFeedChannelIds', 'feedComments', 'catalogPlaces', 'trips', 'visitedPlaceIds', 'recentSearches', 'travelPoints'] as const;

/** Bozuk veya eski sürümden kalan kayıtların uygulamayı çökertmesini engeller. */
function sanitize(saved: Partial<PersistedState>): PersistedState {
  const next = { ...defaults, ...saved, routePreferences: { ...defaults.routePreferences, ...saved.routePreferences } } as PersistedState;
  for (const key of arrayKeys) {
    if (!Array.isArray(next[key])) (next as Record<string, unknown>)[key] = [];
  }
  const point = next.regionPoint;
  // Eski sürüm GPS'in boş 0°,0° değerini "konumum" diye kaydedebiliyordu (harita Atlantik'e gidiyordu).
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)
    || (Math.abs(point.latitude) < 0.01 && Math.abs(point.longitude) < 0.01)) {
    next.region = defaults.region;
    next.regionPoint = defaults.regionPoint;
  }
  next.travelPoints = next.travelPoints.filter((item) => item && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
    && !(Math.abs(item.latitude) < 0.01 && Math.abs(item.longitude) < 0.01));
  if (typeof next.profileName !== 'string' || !next.profileName.trim()) next.profileName = defaults.profileName;
  next.profileInterests = normalizeProfileInterests(next.profileInterests);
  next.followedFeedChannelIds = next.followedFeedChannelIds.filter((id) => typeof id === 'string');
  next.feedComments = next.feedComments.filter((comment) => comment && typeof comment.id === 'string' && typeof comment.postId === 'string'
    && typeof comment.author === 'string' && typeof comment.text === 'string' && Number.isFinite(comment.createdAt));
  if (next.mapProvider !== 'apple' && next.mapProvider !== 'google') next.mapProvider = defaults.mapProvider;
  next.trips = next.trips.filter((trip) => trip && typeof trip.id === 'string' && Array.isArray(trip.days)).map((trip) => ({
    ...trip,
    packing: Array.isArray(trip.packing) ? trip.packing : [],
    notes: typeof trip.notes === 'string' ? trip.notes : '',
    days: trip.days.map((day) => ({ placeIds: Array.isArray(day?.placeIds) ? day.placeIds : [], note: typeof day?.note === 'string' ? day.note : '' })),
  }));
  next.passportStyle = normalizePassportStyle(next.passportStyle);
  next.onboarded = next.onboarded === true;
  next.autoCheckIn = next.autoCheckIn !== false;
  next.travelMemory = normalizeTravelMemory(next.travelMemory);
  if (typeof next.memberSince !== 'string' || Number.isNaN(Date.parse(next.memberSince))) next.memberSince = new Date().toISOString();
  return next;
}

function toggle(items: string[], id: string) {
  return items.includes(id) ? items.filter((item) => item !== id) : [...items, id];
}

function sameItems<T>(first: readonly T[], second: readonly T[]) {
  return first.length === second.length && first.every((item, index) => item === second[index]);
}

export function profileInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toLocaleUpperCase('tr-TR');
}

/** `accountId` yoksa (oturum açılmadı) veri okunmaz ve yazılmaz. Hesap değişince sağlayıcı `key` ile yeniden kurulur. */
export function DiscoveryProvider({ children, accountId, accountName }: PropsWithChildren<{ accountId?: string; accountName?: string }>) {
  const [state, setState] = useState(defaults);
  const [storedFields] = useState<StoredFields>(() => new Map());
  const [writer] = useState(() => createDiscoveryWriter((snapshot: PersistedState) =>
    accountId ? AsyncStorage.setItem(discoveryStorageKey(accountId), serializeDiscovery(snapshot, storedFields)) : Promise.resolve()));
  const lastQueuedState = useRef(defaults);
  const canPersist = useRef(false);
  const writeImmediately = useRef(false);
  const [catalog, setCatalog] = useState<Place[]>([]);
  // Kataloğun anlık kopyası: registerPlaces ile aynı anda çağrılan updateTrip/toggleSaved yeni yeri hemen görsün.
  // (Eskiden retainPlaces render anındaki eski `catalog`u okuyordu; aynı anda kaydedilen yer kalıcı kataloğa girmiyor,
  // uygulama yeniden açılınca gezide/kayıtlılarda boş görünüyordu.)
  const catalogRef = useRef(new Map<string, Place>());
  const catalogTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCatalogPublish = useRef(0);
  useEffect(() => () => { if (catalogTimer.current) clearTimeout(catalogTimer.current); }, []);
  const [hydrated, setHydrated] = useState(false);
  const [routeRequest, setRouteRequest] = useState<RouteRequest>({ version: 0 });

  const [coordsVersion, setCoordsVersion] = useState(0);

  useEffect(() => {
    // Eskiden açılışta bütün bölge önbelleği (24 bölge × 1.500 yere kadar) okunup bağlama konuyordu: telefonda 4–6 sn
    // JS donması. Kayıtlı/planlı/gidilen yerler zaten durumla kalıcı saklanıyor (retainPlaces); bu okuma kaldırıldı,
    // haritanın eski bölge kayıtları bir kez temizlenir.
    if (!hydrated) return undefined;
    const timer = setTimeout(() => { void pruneMapRegionCache(); }, STARTUP_MAINTENANCE_MS);
    return () => clearTimeout(timer);
  }, [hydrated]);

  // Seçki yerlerinin koordinatları: önce cihazdaki doğrulanmış konumlar, gerekirse Wikidata'dan arka planda yenileme.
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function update(fixes: Awaited<ReturnType<typeof loadStoredFixes>>['fixes']) {
      if (controller.signal.aborted || !applyCoordinateFixes(fixes)) return;
      storedFields.delete('catalogPlaces');
      storedFields.delete('savedUserRoutes');
      setCoordsVersion((value) => value + 1);
    }
    void loadStoredFixes().then((stored) => {
      if (controller.signal.aborted) return;
      update(stored.fixes);
      if (!stored.fresh) timer = setTimeout(() => {
        void fetchCoordinateFixes(stored.fixes, controller.signal).then(update).catch(() => undefined);
      }, STARTUP_MAINTENANCE_MS);
    });
    return () => { controller.abort(); clearTimeout(timer); };
  }, [storedFields]);

  useEffect(() => {
    let cancelled = false;
    // Okuma başarısız olursa boş başlangıç durumunu eski kayıtların üstüne yazma.
    if (!accountId) { setHydrated(true); return undefined; }
    // Hesabın adı: giriş ekranı adı oturum açılmadan (hesapsız veri katmanında) yazıyordu ve kayboluyordu.
    // Profilde ad yoksa ("Gezgin") hesabın adı kullanılır (11 Aralık 2026).
    const named = (current: PersistedState) => accountName?.trim() && (!current.profileName || current.profileName === 'Gezgin')
      ? { ...current, profileName: accountName.trim() } : current;
    void readAccountState(accountId).catch(() => cancelled ? null : readAccountState(accountId)).then((raw) => {
      if (cancelled) return;
      canPersist.current = true;
      if (!raw) { setState((current) => named(current)); return; }
      const saved = JSON.parse(relinkPhotoUris(raw)) as Partial<PersistedState> | null;
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
      const restored = named(sanitize(saved));
      lastQueuedState.current = restored;
      setState(restored);
      if (restored.memberSince !== saved.memberSince) writer.enqueue(restored);
    }).catch(() => undefined).finally(() => {
      if (!cancelled) setHydrated(true);
    });
    return () => { cancelled = true; };
  }, [writer, accountId]);

  // KAYIP YER ONARIMI (27 Aralık 2026): yoğun şehirde katalog 600 yeri aşınca haritadaki karttan kaydedilen yerin yalnız
  // kimliği saklanıyor, Profil'de ve gezide görünmüyordu. Eksik kalanlar açılışta gömülü veri setinden tamamlanır.
  useEffect(() => {
    if (!hydrated || !accountId) return undefined;
    const known = new Set([...seedPlaces, ...state.userPlaces, ...state.catalogPlaces].map(({ id }) => id));
    const missing = [...new Set([...state.savedPlaceIds, ...state.visitedPlaceIds, ...state.plannedPlaceIds,
      ...state.trips.flatMap((trip) => trip.days.flatMap((day) => day.placeIds))])].filter((id) => !known.has(id));
    if (!missing.length) return undefined;
    const timer = setTimeout(() => {
      const { offlinePlaceById } = require('../data/turkeyPlaces') as typeof import('../data/turkeyPlaces');
      const { retiredPlaceById } = require('../data/retiredPlaces') as typeof import('../data/retiredPlaces');
      const found = missing.flatMap((id) => offlinePlaceById(id) ?? retiredPlaceById(id) ?? []);
      if (found.length) setState((current) => {
        const kept = new Set(current.catalogPlaces.map(({ id }) => id));
        return { ...current, catalogPlaces: [...current.catalogPlaces, ...found.filter(({ id }) => !kept.has(id))] };
      });
    }, STARTUP_MAINTENANCE_MS);
    return () => clearTimeout(timer);
    // Yalnız açılışta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, accountId]);

  const catalogPlaces = useMemo(() => {
    if (!state.catalogPlaces.length) return catalog;
    const merged = new Map(state.catalogPlaces.map((place) => [place.id, place]));
    for (const place of catalog) merged.set(place.id, place);
    return [...merged.values()];
  }, [state.catalogPlaces, catalog]);

  useEffect(() => {
    if (!hydrated || !canPersist.current || state === lastQueuedState.current) return;
    const lifecycle = AppState.currentState;
    const immediate = writeImmediately.current || state.onboarded !== lastQueuedState.current.onboarded
      || lifecycle === 'background' || lifecycle === 'inactive';
    writeImmediately.current = false;
    lastQueuedState.current = state;
    writer.enqueue(state, immediate);
  }, [state, hydrated, writer]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'background' || status === 'inactive') writer.flush();
    });
    return () => { subscription.remove(); writer.flush(); };
  }, [writer]);

  const registerPlaces = useCallback((items: Place[]) => {
    if (!items.length) return;
    const merged = catalogRef.current;
    // Harita taraması aynı yerleri defalarca kaydeder; değişiklik yoksa durumu bozma (tüm uygulama yeniden çizilmesin).
    if (items.every((place) => merged.get(place.id) === place)) return;
    for (const place of items) {
      merged.delete(place.id);
      merged.set(place.id, place);
    }
    while (merged.size > 600) {
      const oldest = merged.keys().next();
      if (oldest.done) break;
      merged.delete(oldest.value);
    }
    // Harita taraması saniyede birkaç kez kaydeder: bütün uygulamaya en sık 1,5 sn'de bir yayılır (ref anında güncel).
    // Tek seferlik kayıt (gezi planı, yer seçimi) hemen yayılır; yalnız art arda gelenler biriktirilir.
    if (catalogTimer.current) return;
    const wait = 1_500 - (Date.now() - lastCatalogPublish.current);
    const publish = () => {
      catalogTimer.current = null;
      lastCatalogPublish.current = Date.now();
      const next = [...catalogRef.current.values()];
      setCatalog((current) => sameItems(current, next) ? current : next);
    };
    if (wait <= 0) publish(); else catalogTimer.current = setTimeout(publish, wait);
  }, []);

  function retainPlaces(current: PersistedState, saved: string[], planned: string[], trips: Trip[] = current.trips, visited: string[] = current.visitedPlaceIds) {
    const ids = new Set([...saved, ...planned, ...visited, ...current.profileShowcaseIds, ...trips.flatMap((trip) => trip.days.flatMap((day) => day.placeIds))]);
    // Google Maps içeriği şartlar gereği cihazda kalıcı saklanmaz.
    const retained = new Map<string, Place>();
    if (ids.size) {
      for (const place of current.catalogPlaces) {
        if (ids.has(place.id) && !place.id.startsWith('g-')) retained.set(place.id, place);
      }
      for (const place of catalogRef.current.values()) {
        if (ids.has(place.id) && !place.id.startsWith('g-')) retained.set(place.id, place);
      }
    }
    const next = [...retained.values()];
    return sameItems(next, current.catalogPlaces) ? current.catalogPlaces : next;
  }

  function removeDiscovery(placeId: string) {
    void removeUserPlaceGallery(placeId).catch(() => undefined);
    const photoUris = new Set([
      state.userPlaces.find((place) => place.id === placeId)?.photoUri,
      ...state.userPosts.filter((post) => post.placeId === placeId).map((post) => post.photoUri),
    ]);
    setState((current) => {
      const postIds = new Set(current.userPosts.filter((post) => post.placeId === placeId).map((post) => post.id));
      const savedPlaceIds = current.savedPlaceIds.filter((id) => id !== placeId);
      const plannedPlaceIds = current.plannedPlaceIds.filter((id) => id !== placeId);
      const visitedPlaceIds = current.visitedPlaceIds.filter((id) => id !== placeId);
      const visits = { ...current.travelMemory.visits };
      delete visits[placeId];
      const trips = current.trips.map((trip) => ({ ...trip, days: trip.days.map((day) => ({ ...day, placeIds: day.placeIds.filter((id) => id !== placeId) })) }));
      const next = {
        ...current,
        userPlaces: current.userPlaces.filter((place) => place.id !== placeId),
        userPosts: current.userPosts.filter((post) => !postIds.has(post.id)),
        likedPostIds: current.likedPostIds.filter((id) => !postIds.has(id)),
        savedPostIds: current.savedPostIds.filter((id) => !postIds.has(id)),
        feedComments: current.feedComments.filter((comment) => !postIds.has(comment.postId)),
        savedPlaceIds,
        plannedPlaceIds,
        visitedPlaceIds,
        travelMemory: { ...current.travelMemory, visits },
        profileShowcaseIds: current.profileShowcaseIds.filter((id) => id !== placeId),
        trips,
      };
      return { ...next, catalogPlaces: retainPlaces(next, savedPlaceIds, plannedPlaceIds, trips, visitedPlaceIds) };
    });
    for (const uri of photoUris) if (uri) deletePhoto(uri);
  }

  // Üye olmadan eklenemez, önceden eklenen her zaman çıkarılabilir (services/accountGate.ts).
  const fresh: DiscoveryContextValue = {
    ...state,
    // Ad yazılmadıysa boş verilir; ekranlar o dildeki "Gezgin"i gösterir.
    profileName: state.profileName === defaults.profileName ? '' : state.profileName,
    catalogPlaces,
    coordsVersion,
    routeRequest,
    registerPlaces,
    setRegion: (region, regionPoint, regionSelection) => {
      setState((current) => current.region === region && current.regionPoint.latitude === regionPoint.latitude
        && current.regionPoint.longitude === regionPoint.longitude && current.regionSelection?.kind === regionSelection?.kind
        && current.regionSelection?.subtitle === regionSelection?.subtitle ? current : { ...current, region, regionPoint, regionSelection });
    },
    toggleSaved: (id) => {
      if (!state.savedPlaceIds.includes(id) && accountNeeded('save')) return;
      setState((current) => {
        const savedPlaceIds = toggle(current.savedPlaceIds, id);
        return { ...current, savedPlaceIds, catalogPlaces: retainPlaces(current, savedPlaceIds, current.plannedPlaceIds) };
      });
    },
    togglePlanned: (id) => {
      if (!state.plannedPlaceIds.includes(id) && accountNeeded('plan')) return;
      setState((current) => {
        const plannedPlaceIds = toggle(current.plannedPlaceIds, id);
        return { ...current, plannedPlaceIds, catalogPlaces: retainPlaces(current, current.savedPlaceIds, plannedPlaceIds) };
      });
    },
    setPlannedPlaceIds: (plannedPlaceIds) => setState((current) => {
      const catalogPlaces = retainPlaces(current, current.savedPlaceIds, plannedPlaceIds);
      return catalogPlaces === current.catalogPlaces && sameItems(plannedPlaceIds, current.plannedPlaceIds)
        ? current : { ...current, plannedPlaceIds, catalogPlaces };
    }),
    toggleSavedRoute: (id) => {
      if (!state.savedRouteIds.includes(id) && accountNeeded('save')) return;
      setState((current) => ({ ...current, savedRouteIds: toggle(current.savedRouteIds, id) }));
    },
    addSavedRoute: (route) => {
      if (accountNeeded('save')) return;
      setState((current) => ({ ...current, savedUserRoutes: [route, ...current.savedUserRoutes.filter((item) => item.id !== route.id)] }));
    },
    removeSavedRoute: (id) => setState((current) => ({ ...current, savedUserRoutes: current.savedUserRoutes.filter((item) => item.id !== id) })),
    requestRoutePlan: (presetId) => setRouteRequest((current) => ({ version: current.version + 1, presetId })),
    requestSavedRoutePlan: (saved) => setRouteRequest((current) => ({ version: current.version + 1, saved })),
    requestTripDayRoute: (tripDay, fromHere) => {
      if (tripDay.length) setRouteRequest((current) => ({ version: current.version + 1, tripDay, fromHere }));
    },
    unhidePersonalRoute: (placeIds) => setState((current) => ({
      ...current, travelMemory: { ...current.travelMemory, hidden: current.travelMemory.hidden.filter((route) => route.placeIds.join('|') !== placeIds.join('|')) },
    })),
    rememberPersonalRoute: (reaction, route) => setState((current) => ({
      ...current, travelMemory: { ...current.travelMemory, [reaction]: rememberRoute(current.travelMemory[reaction], { ...route, at: Date.now() }) },
    })),
    setRoutePreferences: (next) => setState((current) => {
      const routePreferences = { ...current.routePreferences, ...next };
      return routePreferences.mode === current.routePreferences.mode && routePreferences.avoidTolls === current.routePreferences.avoidTolls
        && routePreferences.scenic === current.routePreferences.scenic ? current : { ...current, routePreferences };
    }),
    updateProfile: ({ name, bio, photoUri, accent, interests }) => setState((current) => ({
      ...current,
      profileName: name === undefined ? current.profileName : name.trim() || 'Gezgin',
      profileBio: bio === undefined ? current.profileBio : bio.trim(),
      profilePhotoUri: photoUri === undefined ? current.profilePhotoUri : photoUri ?? undefined,
      profileAccent: accent ?? current.profileAccent,
      profileInterests: interests === undefined ? current.profileInterests : normalizeProfileInterests(interests),
    })),
    updatePassportStyle: (passportStyle) => setState((current) => ({ ...current, passportStyle: normalizePassportStyle(passportStyle) })),
    toggleProfileShowcase: (place) => {
      if (place.id.startsWith('g-')) return;
      setState((current) => {
        const profileShowcaseIds = toggle(current.profileShowcaseIds, place.id);
        if (profileShowcaseIds.length > 6) return current;
        const next = { ...current, profileShowcaseIds };
        if (!current.userPlaces.some((item) => item.id === place.id) && !seedPlaces.some((item) => item.id === place.id)) {
          next.catalogPlaces = [...current.catalogPlaces.filter((item) => item.id !== place.id), place];
        }
        return { ...next, catalogPlaces: retainPlaces(next, current.savedPlaceIds, current.plannedPlaceIds) };
      });
    },
    setMapProvider: (mapProvider) => setState((current) => ({ ...current, mapProvider })),
    toggleLike: (id) => setState((current) => ({ ...current, likedPostIds: toggle(current.likedPostIds, id) })),
    toggleSavedPost: (id) => setState((current) => ({ ...current, savedPostIds: toggle(current.savedPostIds, id) })),
    toggleFeedChannel: (id) => setState((current) => ({ ...current, followedFeedChannelIds: toggle(current.followedFeedChannelIds, id) })),
    addFeedComment: (postId, input) => {
      const text = input.trim().slice(0, 500);
      if (!text) return;
      const createdAt = Date.now();
      const id = 'comment-' + createdAt + '-' + Math.random().toString(36).slice(2, 8);
      setState((current) => ({ ...current, feedComments: [...current.feedComments, { id, postId, author: current.profileName, text, createdAt }] }));
    },
    removeFeedComment: (id) => setState((current) => ({ ...current, feedComments: current.feedComments.filter((comment) => comment.id !== id) })),
    toggleVisited: (id) => {
      if (!state.visitedPlaceIds.includes(id) && accountNeeded('visited')) return;
      setState((current) => {
        const visitedPlaceIds = toggle(current.visitedPlaceIds, id);
        const visits = { ...current.travelMemory.visits };
        if (visitedPlaceIds.includes(id)) visits[id] = Date.now(); else delete visits[id];
        return { ...current, visitedPlaceIds, travelMemory: { ...current.travelMemory, visits }, catalogPlaces: retainPlaces(current, current.savedPlaceIds, current.plannedPlaceIds, current.trips, visitedPlaceIds) };
      });
    },
    addRecentSearch: (item) => setState((current) => ({
      ...current,
      recentSearches: [item, ...current.recentSearches.filter((entry) => entry.name !== item.name)].slice(0, 6),
    })),
    clearRecentSearches: () => setState((current) => ({ ...current, recentSearches: [] })),
    completeOnboarding: () => setState((current) => ({ ...current, onboarded: true, memberSince: current.memberSince ?? new Date().toISOString() })),
    importTravel: (points, visitedIds) => setState((current) => {
      const merged = new Map(current.travelPoints.map((point) => [point.latitude.toFixed(3) + ',' + point.longitude.toFixed(3), point]));
      for (const point of points) {
        if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || (Math.abs(point.latitude) < 0.01 && Math.abs(point.longitude) < 0.01)) continue;
        merged.set(point.latitude.toFixed(3) + ',' + point.longitude.toFixed(3), point);
      }
      const visitedPlaceIds = [...new Set([...current.visitedPlaceIds, ...visitedIds])];
      return {
        ...current,
        travelPoints: [...merged.values()].slice(-6000),
        visitedPlaceIds,
        catalogPlaces: retainPlaces(current, current.savedPlaceIds, current.plannedPlaceIds, current.trips, visitedPlaceIds),
      };
    }),
    clearTravel: () => setState((current) => ({ ...current, travelPoints: [] })),
    markVisited: (id) => {
      if (!state.visitedPlaceIds.includes(id) && accountNeeded('visited')) return;
      setState((current) => {
        if (current.visitedPlaceIds.includes(id)) return current;
        const visitedPlaceIds = [...current.visitedPlaceIds, id];
        const travelMemory = { ...current.travelMemory, visits: { ...current.travelMemory.visits, [id]: Date.now() } };
        return { ...current, visitedPlaceIds, travelMemory, catalogPlaces: retainPlaces(current, current.savedPlaceIds, current.plannedPlaceIds, current.trips, visitedPlaceIds) };
      });
    },
    setAutoCheckIn: (autoCheckIn) => setState((current) => ({ ...current, autoCheckIn })),
    exportData: () => JSON.stringify({
      app: 'Orvian', exportedAt: new Date().toISOString(), version: 1,
      profile: {
        name: state.profileName, bio: state.profileBio, accent: state.profileAccent, interests: state.profileInterests,
        passportStyle: state.passportStyle, showcase: state.profileShowcaseIds,
      },
      savedPlaces: state.savedPlaceIds.map((id) => [...seedPlaces, ...state.userPlaces, ...catalogPlaces].find((place) => place.id === id) ?? { id }),
      visitedPlaces: state.visitedPlaceIds,
      travelMemory: state.travelMemory,
      discoveries: state.userPlaces,
      posts: state.userPosts,
      savedPostIds: state.savedPostIds,
      followedFeedChannelIds: state.followedFeedChannelIds,
      feedComments: state.feedComments,
      routes: state.savedUserRoutes,
      trips: state.trips,
      preferences: { route: state.routePreferences, mapProvider: state.mapProvider },
    }, null, 2),
    resetAllData: () => {
      void clearUserPlacePhotos().catch(() => undefined);
      const photoUris = new Set([state.profilePhotoUri, ...state.userPlaces.map((place) => place.photoUri), ...state.userPosts.map((post) => post.photoUri)]);
      for (const uri of photoUris) if (uri) deletePhoto(uri);
      writeImmediately.current = true;
      setState({ ...defaults, onboarded: true });
      if (catalogTimer.current) clearTimeout(catalogTimer.current);
      catalogTimer.current = null;
      lastCatalogPublish.current = 0;
      catalogRef.current.clear();
      setCatalog([]);
      void clearPlaceCache();
    },
    createTrip: (input) => {
      const id = 'trip-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      const dayCount = Math.max(1, Math.min(30, Math.round(input.dayCount)));
      const trip: Trip = {
        id,
        title: input.title.trim() || input.destination.trim() || 'Yeni gezi',
        destination: input.destination.trim(),
        destinationPoint: input.destinationPoint,
        startDate: input.startDate,
        days: Array.from({ length: dayCount }, () => ({ placeIds: [], note: '' })),
        packing: [],
        notes: '',
        color: input.color,
        createdAt: Date.now(),
      };
      setState((current) => ({ ...current, trips: [trip, ...current.trips] }));
      return id;
    },
    updateTrip: (id, update) => setState((current) => {
      const trips = current.trips.map((trip) => trip.id === id ? update(trip) : trip);
      return { ...current, trips, catalogPlaces: retainPlaces(current, current.savedPlaceIds, current.plannedPlaceIds, trips) };
    }),
    restoreTrip: (trip) => setState((current) => {
      if (current.trips.some((item) => item.id === trip.id)) return current;
      const trips = [trip, ...current.trips];
      return { ...current, trips, catalogPlaces: retainPlaces(current, current.savedPlaceIds, current.plannedPlaceIds, trips) };
    }),
    deleteTrip: (id) => setState((current) => {
      const trips = current.trips.filter((trip) => trip.id !== id);
      return { ...current, trips, catalogPlaces: retainPlaces(current, current.savedPlaceIds, current.plannedPlaceIds, trips) };
    }),
    removeDiscovery,
    removeFeedPost: (postId) => {
      const post = state.userPosts.find((item) => item.id === postId);
      if (!post) return;
      if (post.placeId) {
        removeDiscovery(post.placeId);
        return;
      }
      setState((current) => {
        return {
          ...current,
          userPosts: current.userPosts.filter((item) => item.id !== postId),
          likedPostIds: current.likedPostIds.filter((id) => id !== postId),
          savedPostIds: current.savedPostIds.filter((id) => id !== postId),
          feedComments: current.feedComments.filter((comment) => comment.postId !== postId),
        };
      });
      if (post.photoUri) deletePhoto(post.photoUri);
    },
    addDiscovery: (input) => {
      const title = input.name.trim();
      const text = input.description.trim();
      const coordinates = input.coordinates?.trim() || undefined;
      if (coordinates && !parsePlaceCoordinates(coordinates)) throw new Error('Geçersiz koordinat');
      if (input.isStory && !input.photoUri) throw new Error('Hikâye fotoğrafı eksik');
      if (!title && (coordinates || (!text && !input.photoUri))) throw new Error('Keşif notu eksik');
      const createdAt = Date.now();
      const id = 'community-' + createdAt + '-' + Math.random().toString(36).slice(2, 8);
      setState((current) => {
        const region = input.region.trim() || (coordinates ? current.region : '');
        const post: FeedPost = {
          id: 'post-' + id,
          author: current.profileName,
          initials: profileInitials(current.profileName),
          location: region,
          title: title || undefined,
          text,
          placeId: coordinates ? id : undefined,
          coordinates,
          tags: coordinates ? [input.kind] : [],
          color: '#EAF4ED',
          photoUri: input.photoUri,
          photoAspectRatio: input.photoAspectRatio,
          createdAt,
          isStory: input.isStory || undefined,
        };
        const userPosts = [post, ...current.userPosts];
        if (!coordinates) return { ...current, userPosts };
        const viewpoint = input.kind === 'Gizli seyir noktası';
        const place: Place = {
          id,
          name: title,
          district: region,
          region,
          regionKeys: [region, 'Tüm dünya'],
          country: '',
          category: viewpoint ? 'Manzara' : 'Doğa',
          kind: input.kind,
          description: text,
          duration: '',
          coordinateLabel: coordinates,
          verificationLabel: 'Cihazındaki keşif kaydı',
          icon: viewpoint ? 'eye-outline' : 'sparkles-outline',
          color: '#A64436',
          mapX: 0.5,
          mapY: 0.5,
          worldX: 0.5,
          worldY: 0.5,
          photoUri: input.photoUri,
          author: current.profileName,
        };
        return { ...current, userPlaces: [place, ...current.userPlaces], userPosts };
      });
      return 'post-' + id;
    },
  };

  // PERFORMANS (1 Aralık): eskiden değer her çizimde yeni nesneydi ve ~40 fonksiyon her seferinde yeni kimlikle
  // geliyordu; bağlamdaki her değişiklik (harita taramasının yer kaydı dahil) bu bağlamı kullanan 22 bileşeni, arka
  // plandaki sekmeler dahil, yeniden çizdiriyordu. Şimdi fonksiyonlar bir kez oluşturulan sabit sarmalayıcılar (hep en
  // güncel sürümü çağırır); değer yalnız bir veri alanı gerçekten değişince yenilenir.
  const latest = useRef(fresh);
  latest.current = fresh;
  const stable = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(latest.current)) {
      if (typeof item === 'function') out[key] = (...args: unknown[]) => (latest.current as unknown as Record<string, (...a: unknown[]) => unknown>)[key](...args);
    }
    return out;
  }, []);
  const previousValue = useRef<DiscoveryContextValue | null>(null);
  let value = previousValue.current;
  if (!value || Object.entries(fresh).some(([key, item]) => typeof item !== 'function' && !Object.is(item, (value as unknown as Record<string, unknown>)[key]))) {
    value = { ...fresh, ...stable } as DiscoveryContextValue;
    previousValue.current = value;
  }

  const startup = useMemo(() => ({ hydrated, onboarded: state.onboarded }), [hydrated, state.onboarded]);
  const face = useMemo(() => ({ name: state.profileName, uri: state.profilePhotoUri, accent: state.profileAccent }), [state.profileName, state.profilePhotoUri, state.profileAccent]);

  return <DiscoveryStartupContext.Provider value={startup}>
    <PlannedStopCountContext.Provider value={state.plannedPlaceIds.length}>
      <ProfileFaceContext.Provider value={face}>
        <DiscoveryContext.Provider value={value}>{children}</DiscoveryContext.Provider>
      </ProfileFaceContext.Provider>
    </PlannedStopCountContext.Provider>
  </DiscoveryStartupContext.Provider>;
}

export function useDiscoveryStartup() { return useContext(DiscoveryStartupContext); }

export function useProfileFace() { return useContext(ProfileFaceContext); }

export function usePlannedStopCount() { return useContext(PlannedStopCountContext); }

/**
 * Arka plandaki sekmeyi bağlam güncellemelerinden korur (1 Aralık 2026, telefonda ölçülerek).
 * Kullanıcı haritadayken tarama her ~1,5 sn'de katalog günceller; eskiden bu, görünmeyen Keşfet/Akış/Profil/Geziler'i
 * de yeniden çizdiriyordu (Akış 10 sn'de 49 çizim, Keşfet her seferinde 60–95 ms) ve haritanın JS zamanını yiyordu.
 * `active` kapalıyken alt ağaca son görülen değer verilir; değer aynı nesne kaldığı için React tüketicileri hiç uyandırmaz.
 * Fonksiyonlar zaten hep en güncel sürümü çağıran sabit sarmalayıcılar, yani dondurulmuş değerden çağırmak güvenli.
 * Sekme yeniden odaklanınca güncel değer tek seferde iner. Suspense/react-freeze yerine bu yol seçildi: görünümler
 * gizlenmez (Fabric'te display:none kaydırma konumunu ve yüklü görselleri kaybettirebiliyor).
 */
export function FreezeDiscovery({ active, children }: PropsWithChildren<{ active: boolean }>) {
  const live = useContext(DiscoveryContext);
  const kept = useRef(live);
  if (active || !kept.current) kept.current = live;
  return <DiscoveryContext.Provider value={kept.current}>{children}</DiscoveryContext.Provider>;
}

export function useDiscovery() {
  const context = useContext(DiscoveryContext);
  if (!context) throw new Error('DiscoveryProvider is required');
  return context;
}
