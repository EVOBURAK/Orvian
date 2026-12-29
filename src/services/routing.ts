// Rota sistemi src/routing modülüne taşındı (uygulamadan bağımsız). Bu dosya eski içe aktarmalar için köprüdür.
import { setOsrmEndpoint, setValhallaEndpoint } from '../routing';

setValhallaEndpoint(process.env.EXPO_PUBLIC_VALHALLA_URL);
setOsrmEndpoint(process.env.EXPO_PUBLIC_OSRM_URL);

export {
  arrivalTime, calculateRoutes, durationDelta, findMoreRoutes, formatDistance, formatDuration, labelRoutes, mergeRoutes, recommendedRouteIndex, stepIcon,
} from '../routing';
export { osrmRoutes as calculateOSMRoutes } from '../routing';
export type { CalculatedRoute, RouteMode, RouteStep, Lane } from '../routing';
