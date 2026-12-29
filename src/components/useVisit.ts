import { useCallback, useRef } from 'react';
import { Linking } from 'react-native';
import { Accuracy } from 'expo-location';
import { useDiscovery } from '../context/DiscoveryContext';
import type { Place } from '../data/places';
import { provincePlateAt } from '../data/provinceLocation';
import { provinces } from '../data/provinces';
import { t, tx } from '../i18n';
import { formatDistance } from '../i18n/routeUnits';
import { accountNeeded } from '../services/accountGate';
import { Alert } from '../services/appAlert';
import { getLastLocation, isUsableFix, reportLocation } from '../services/currentLocation';
import type { LocationFix } from '../services/currentLocation';
import { currentPosition, locationAllowed } from '../services/deviceLocation';
import { haptics } from '../services/haptics';
import { checkVisit, isVisitFix } from '../services/visitCheck';
import { useVisitCelebration } from './PassportStamp';

type Fix = LocationFix & { mocked?: boolean };

/** Şu anki gerçek konum: harita az önce yazdıysa o, yoksa GPS'ten (en çok 12 sn). İzin yoksa ya da bulunamazsa null. */
export async function locateForVisit(): Promise<Fix | null> {
  const last = getLastLocation();
  if (isVisitFix(last)) return last;
  if (!await locationAllowed(true)) return null;
  const found = await Promise.race([
    currentPosition({ accuracy: Accuracy.High }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 12_000)),
  ]);
  if (!found || !isUsableFix(found.coords)) return null;
  const { latitude, longitude, accuracy } = found.coords;
  const fix: Fix = { latitude, longitude, accuracy: accuracy ?? undefined, at: Date.now(), mocked: found.mocked };
  if (!fix.mocked) reportLocation(fix);
  return fix;
}

export function askForLocation(message: string) {
  haptics.warning();
  Alert.alert(t('Konumun gerekiyor'), message, [
    { text: t('Vazgeç'), style: 'cancel' }, { text: t('Konum ayarları'), onPress: () => { void Linking.openSettings(); } },
  ], { icon: 'navigate-outline' });
}

/**
 * "Gittim" düğmesinin tek yolu: gidilmişse işareti kaldırır; değilse önce gerçekten orada mı diye bakar
 * (services/visitCheck), oradaysa damgayı basar. Değilse ne kadar uzakta olduğunu söyler ve yol tarifi önerir.
 */
export function useVisitToggle() {
  const { visitedPlaceIds, toggleVisited, markVisited, registerPlaces } = useDiscovery();
  const celebrate = useVisitCelebration();
  const latest = useRef({ visitedPlaceIds, toggleVisited, markVisited, registerPlaces, celebrate });
  latest.current = { visitedPlaceIds, toggleVisited, markVisited, registerPlaces, celebrate };
  const busy = useRef(false);
  return useCallback(async (place: Place, { arrived = false, onDirections }: { arrived?: boolean; onDirections?: () => void } = {}) => {
    const now = latest.current;
    if (now.visitedPlaceIds.includes(place.id)) { haptics.light(); now.toggleVisited(place.id); return; }
    if (busy.current || accountNeeded('visited')) return;
    busy.current = true;
    try {
      const fix = await locateForVisit();
      if (!fix) { askForLocation(t('Bir yerin kilidi ancak oradayken açılır. Konumunu açıp yeniden dene.')); return; }
      const result = checkVisit(place, fix, arrived);
      if (!result.ok) {
        haptics.warning();
        if (result.reason === 'far' || result.reason === 'province') {
          Alert.alert(t('Henüz orada değilsin'), t('{name} {distance} uzakta. Kilidi, oraya varınca açılır.', { name: tx(place.name), distance: formatDistance(result.meters) }), [
            { text: t(onDirections ? 'Vazgeç' : 'Anladım'), style: 'cancel' }, ...(onDirections ? [{ text: t('Yol tarifi'), onPress: onDirections }] : []),
          ], { icon: 'lock-closed-outline' });
        } else {
          Alert.alert(t('Konumun doğrulanamadı'), t(result.reason === 'mocked' ? 'Telefonunda sahte konum açık. Kapatıp yeniden dene.' : 'Bu yerin konumu bilinmiyor.'), undefined, { icon: 'lock-closed-outline' });
        }
        return;
      }
      if (latest.current.visitedPlaceIds.includes(place.id)) return;
      latest.current.registerPlaces([place]);
      latest.current.celebrate(place);
      latest.current.markVisited(place.id);
    } finally { busy.current = false; }
  }, []);
}

/** Şu an bulunulan il; `null` konum yok, `undefined` il sınırları dışında. */
export async function provinceHere() {
  const fix = await locateForVisit();
  if (!fix || fix.mocked) return null;
  const plate = provincePlateAt(fix);
  return { fix, province: provinces.find((item) => item.plate === plate) };
}
