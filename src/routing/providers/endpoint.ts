/**
 * Rota sunucularının adresleri. Varsayılan FOSSGIS'in herkese açık sunucuları; kendi sunucumuz kurulunca uygulamadan
 * verilir (services/routing.ts: EXPO_PUBLIC_VALHALLA_URL, EXPO_PUBLIC_OSRM_URL). Modül ortam değişkeni okumaz.
 */
let endpoint = 'https://valhalla1.openstreetmap.de/route';
let osrm = 'https://routing.openstreetmap.de';

export function setValhallaEndpoint(url?: string) { if (url) endpoint = url; }
export function valhallaEndpoint() { return endpoint; }
/** Aynı sunucunun başka servisleri (sources_to_targets süre tablosu, trace_attributes yol kayıtları). */
export function valhallaService(name: string) { return endpoint.replace(/\/route\/?$/, '') + '/' + name; }
/** OSRM kökü: arkasına '/routed-car/route/v1/driving/…' gelir (profiller: routed-car, routed-bike, routed-foot). */
export function setOsrmEndpoint(url?: string) { if (url) osrm = url.replace(/\/+$/, ''); }
export function osrmService(profile: string, name: 'route' | 'table' | 'nearest') { return osrm + '/' + profile + '/' + name + '/v1/driving/'; }
