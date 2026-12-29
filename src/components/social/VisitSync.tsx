import { useCallback, useEffect, useRef } from 'react';
import { useDiscovery } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { cityForPlace } from '../../data/cityBadges';
import { places as seedPlaces } from '../../data/places';
import { provinces } from '../../data/provinces';
import { useAppForeground } from '../../services/appForeground';
import { whenQuiet } from '../../services/quietTime';
import { openVisits, pushVisits, refreshVisits, useVisits, visitPayload } from '../../services/social/visits';
import type { VisitPayload } from '../../services/social/visits';
import { provincesFromPoints } from '../../services/timelineImport';

/** Kendi illerin ve paylaşılabilen yerlerin; çağrıldığı anda hesaplanır (Profil'deki 81 il sayısıyla aynı kural). */
export function useMyVisits(): () => VisitPayload {
  const { visitedPlaceIds, travelMemory, travelPoints, catalogPlaces, userPlaces } = useDiscovery();
  const latest = useRef({ visitedPlaceIds, travelMemory, travelPoints, catalogPlaces, userPlaces });
  latest.current = { visitedPlaceIds, travelMemory, travelPoints, catalogPlaces, userPlaces };
  return useCallback(() => {
    const now = latest.current;
    const all = new Map([...seedPlaces, ...now.catalogPlaces, ...now.userPlaces].map((place) => [place.id, place]));
    const plates = new Set<number>();
    for (const id of now.visitedPlaceIds) { const place = all.get(id); const plate = place && cityForPlace(place)?.plate; if (plate) plates.add(plate); }
    const passed = now.travelPoints.length ? provincesFromPoints(now.travelPoints) : undefined;
    if (passed?.size) for (const item of provinces) if (passed.has(item.name)) plates.add(item.plate);
    return visitPayload(plates, now.visitedPlaceIds, now.travelMemory.visits, new Set(now.userPlaces.map((place) => place.id)));
  }, []);
}

/** Arkadaş ziyaretlerini arka planda eşitler; ekranda bir şey çizmez. Paylaşım kapalıyken hiçbir ziyaret gönderilmez. */
export function VisitSync() {
  const { status, me, friends } = useSocial();
  const { visitedPlaceIds, travelMemory, travelPoints } = useDiscovery();
  const { mine } = useVisits();
  const foreground = useAppForeground();
  const collect = useMyVisits();
  const owner = status === 'ready' ? me?.id : undefined;
  const count = friends.length;
  const known = useRef(count);

  useEffect(() => { if (status !== 'connecting' && status !== 'error') openVisits(owner); }, [owner, status]);
  useEffect(() => {
    if (!owner || !foreground) return undefined;
    // Yeni arkadaş eklenince beklemeden sorulur.
    const changed = known.current !== count;
    known.current = count;
    const cancel = whenQuiet(2_500, () => { void refreshVisits(changed); });
    const timer = setInterval(() => { void refreshVisits(); }, 5 * 60_000);
    return () => { cancel(); clearInterval(timer); };
  }, [count, foreground, owner]);
  // "Geri al" süresi geçsin diye birkaç saniye beklenir.
  useEffect(() => {
    if (!owner || !mine || !foreground) return undefined;
    return whenQuiet(8_000, () => { void pushVisits(collect()).catch(() => undefined); });
  }, [collect, foreground, mine, owner, travelMemory.visits, travelPoints, visitedPlaceIds]);
  return null;
}
