/** Valhalla sunucusunun adresi. Uygulamadan verilebilir (EXPO_PUBLIC_VALHALLA_URL); modül ortam değişkeni okumaz. */
let endpoint = 'https://valhalla1.openstreetmap.de/route';

export function setValhallaEndpoint(url?: string) { if (url) endpoint = url; }
export function valhallaEndpoint() { return endpoint; }
/** Aynı sunucunun başka servisleri (sources_to_targets süre tablosu, trace_attributes yol kayıtları). */
export function valhallaService(name: string) { return endpoint.replace(/\/route\/?$/, '') + '/' + name; }
