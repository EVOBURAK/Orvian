// Rota sistemi src/routing modülüne taşındı (uygulamadan bağımsız). Bu dosya eski içe aktarmalar için köprüdür.
import { isInTurkey } from '../data/turkeyBorder';
import { setHomeCountry, setOsrmEndpoint, setValhallaEndpoint } from '../routing';

setValhallaEndpoint(process.env.EXPO_PUBLIC_VALHALLA_URL);
setOsrmEndpoint(process.env.EXPO_PUBLIC_OSRM_URL);
// Türkiye içi yolculuk yurt dışına uğramaz (Kaş'a Rodos üstünden feribot); sınıra 3 km'den yakın yollar içeride sayılır.
setHomeCountry((point) => isInTurkey(point, 3));

export {
  arrivalTime, calculateRoutes, durationDelta, findMoreRoutes, formatDistance, formatDuration, labelRoutes, mergeRoutes, recommendedRouteIndex, stepIcon,
} from '../routing';
export { osrmRoutes as calculateOSMRoutes } from '../routing';
export type { CalculatedRoute, RouteMode, RouteStep, Lane } from '../routing';
