import { Platform } from 'react-native';
import type { GeoPoint } from './geocoding';
import { openWebUrl } from './safeUrl';

/** Orvian haritası şimdilik yalnız Türkiye'yi gösterir: yurt dışındaki yer telefonun harita uygulamasında açılır. */
export function openInMapsApp(name: string, point: GeoPoint) {
  const at = point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5);
  openWebUrl(Platform.OS === 'ios' ? 'https://maps.apple.com/?ll=' + at + '&q=' + encodeURIComponent(name)
    : 'https://www.google.com/maps/search/?api=1&query=' + at);
}
