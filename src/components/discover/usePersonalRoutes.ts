import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { SavedRoute } from '../../context/DiscoveryContext';
import { runCatalogSlices } from '../../data/catalogSlices';
import { getPlaceCoordinates, places as seedPlaces } from '../../data/places';
import type { Place } from '../../data/places';
import { t } from '../../i18n';
import { provinceNamesAt } from '../../data/provinceLocation';
import { offlinePlacesForMap } from '../../data/turkeyPlaces';
import { useDriveLog } from '../../services/driveLog';
import type { GeoPoint } from '../../services/geocoding';
import { distanceMeters } from '../../services/mapGeometry';
import { FAR_REACH, buildTaste, personalRouteSteps } from '../../services/personalRoutes';
import type { PersonalRoute, Taste, TasteSignals } from '../../services/personalRoutes';

export type PersonalRoutesState = { routes: PersonalRoute[]; taste: Taste; provinceCount: number };

const box = (center: GeoPoint, km: number) => ({
  ...center, latitudeDelta: km * 2 / 111, longitudeDelta: km * 2 / (111 * Math.cos(center.latitude * Math.PI / 180)),
});

/**
 * Keşfet'in kişisel rotaları: hafızadaki izleri toplar, zevk profilini çıkarır, rotaları telefonda hesaplar.
 * Yalnız bir iz ya da bölge değişince yeniden hesaplanır. Rota açmak da izdir ama o anda listeyi değiştirmez:
 * dönünce aynı kartlar yerinde dursun.
 */
export function usePersonalRoutes(point: GeoPoint | undefined, active: boolean): PersonalRoutesState | undefined {
  const {
    visitedPlaceIds, savedPlaceIds, plannedPlaceIds, trips, profileInterests, travelMemory, travelPoints, catalogPlaces, userPlaces,
  } = useDiscovery();
  const { drives, loaded } = useDriveLog();
  const [result, setResult] = useState<{ key: string; start: GeoPoint; state: PersonalRoutesState }>();
  // Yoldayken konum sürekli kayar: 3 km'den yakın değişim yeni hesap istemez.
  const anchor = useRef<GeoPoint | undefined>(undefined);
  if (!point || !anchor.current || distanceMeters(anchor.current, point) > 3_000) anchor.current = point;
  const center = anchor.current;
  const tripIds = useMemo(() => [...new Set(trips.flatMap((trip) => trip.days.flatMap((day) => day.placeIds)))], [trips]);
  const signature = useMemo(() => JSON.stringify([
    visitedPlaceIds, savedPlaceIds, plannedPlaceIds, tripIds, profileInterests, travelMemory.hidden.map((route) => route.at),
  ]), [visitedPlaceIds, savedPlaceIds, plannedPlaceIds, tripIds, profileInterests, travelMemory.hidden]);
  const key = center && loaded ? [
    center.latitude.toFixed(2), center.longitude.toFixed(2), new Date().toDateString(),
    // Konum izi gezerken sürekli uzar; birkaç yeni nokta kartları değiştirmesin.
    Math.floor(travelPoints.length / 40), drives.length, signature,
  ].join('|') : undefined;
  const latest = { center, visitedPlaceIds, savedPlaceIds, plannedPlaceIds, tripIds, profileInterests, travelMemory, travelPoints, drives, catalogPlaces, userPlaces };
  const inputs = useRef(latest);
  inputs.current = latest;
  const done = result?.key;

  useEffect(() => {
    if (!active || !key || done === key) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    // Sekme geçişi ve ilk çizim bitsin; art arda gelen işaretlemeler tek hesapta toplansın.
    const timer = setTimeout(() => { void compute().catch(() => undefined); }, 450);
    async function compute() {
      const now = inputs.current;
      const start = now.center;
      if (!start) return;
      const known = new Map([...seedPlaces, ...now.catalogPlaces, ...now.userPlaces].map((place) => [place.id, place]));
      const resolve = (ids: readonly string[]): Place[] => ids.flatMap((id) => known.get(id) ?? []);
      const visited = resolve(now.visitedPlaceIds);
      const visitedPoints = visited.flatMap((place) => getPlaceCoordinates(place) ?? []);
      const provinces = new Set(provinceNamesAt([...visitedPoints, ...now.travelPoints], '').filter(Boolean));
      const signals: TasteSignals = {
        visited, visitedIds: now.visitedPlaceIds, saved: resolve(now.savedPlaceIds), planned: resolve(now.plannedPlaceIds), trips: resolve(now.tripIds),
        interests: now.profileInterests, memory: now.travelMemory, travelPoints: now.travelPoints, provinces, drives: now.drives, now: Date.now(),
      };
      const taste = buildTaste(signals);
      const reach = taste.walking ? 6 : taste.reachKm * FAR_REACH;
      // Geniş alan önem sırasıyla, yakın çevre yakınlık sırasıyla gelir: ikisi birlikte hem ünlüyü hem yakını getirir.
      const [wide, near] = await Promise.all([
        offlinePlacesForMap(box(start, reach), '', signal, 1100),
        offlinePlacesForMap(box(start, Math.min(20, reach)), '', signal, 500),
      ]);
      if (signal.aborted) return;
      const steps = personalRouteSteps({ start, startProvince: provinceNamesAt([start], '')[0], pool: [...wide, ...near], signals, taste });
      let routes: PersonalRoute[] | undefined;
      await runCatalogSlices(() => {
        const step = steps.next();
        if (step.done) routes = step.value;
        return !step.done;
      }, signal);
      if (signal.aborted || !routes) return;
      const state = { routes, taste, provinceCount: provinces.size };
      startTransition(() => setResult({ key: key!, start, state }));
    }
    return () => { controller.abort(); clearTimeout(timer); };
  }, [active, key, done]);

  // Yeni hesap sürerken eski kartlar kalır; bölge değiştiyse başka şehrin rotaları gösterilmez.
  const state = result && center && distanceMeters(result.start, center) < 15_000 ? result.state : undefined;
  // Gizlenen kart yeni hesabı beklemeden kalkar.
  return useMemo(() => {
    if (!state) return undefined;
    const hidden = new Set(travelMemory.hidden.map((route) => route.placeIds.join('|')));
    const routes = state.routes.filter((route) => !hidden.has(route.stops.map((stop) => stop.place.id).join('|')));
    return routes.length === state.routes.length ? state : { ...state, routes };
  }, [state, travelMemory.hidden]);
}

/** Rota "Mevcut konum"dan başlasın mı? Başka şehri gezerken ilk duraktan başlar. */
export function startsFromHere(route: PersonalRoute, location: GeoPoint | undefined) {
  return Boolean(location) && distanceMeters(location!, route.stops[0].point) <= (route.walking ? 6_000 : 120_000);
}

/** Kaydet / kayıttan çıkar: Geziler'deki kayıtlı rotalarla aynı yere yazılır. */
export function useSavePersonalRoute(center: GeoPoint | undefined, originName: string) {
  const { savedUserRoutes, addSavedRoute, removeSavedRoute, registerPlaces } = useDiscovery();
  const saved = useMemo(() => new Set(savedUserRoutes.map((route) => route.id)), [savedUserRoutes]);
  const toggle = useCallback((route: PersonalRoute, title: string) => {
    if (saved.has(route.id)) { removeSavedRoute(route.id); return; }
    const places = route.stops.map(({ place }) => place);
    const last = route.stops[route.stops.length - 1];
    registerPlaces(places);
    const entry: SavedRoute = {
      id: route.id, title, origin: originName, originPoint: center, destination: last.place.name, destinationPoint: last.point,
      mode: route.walking ? 'Yaya' : 'Araç', stops: places.slice(0, -1),
      distance: '≈ ' + routeKm(route) + ' km', duration: t('{n} durak', { n: route.stops.length }),
    };
    addSavedRoute(entry);
  }, [saved, center, originName, addSavedRoute, removeSavedRoute, registerPlaces]);
  return { saved, toggle };
}

export const routeKm = (route: PersonalRoute) => route.km < 10 ? route.km.toFixed(1).replace('.', ',') : String(Math.round(route.km));
