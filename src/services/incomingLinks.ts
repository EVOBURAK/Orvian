import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import type { RootTabParamList } from '../navigation/types';
import { openAssistant } from './assistantDoor';
import { closeModalsThen } from './openModals';
import { apiBase } from './social/api';

/*
 * PAYLAŞIM LİNKLERİ UYGULAMADA (9 Aralık 2026). Orvian linkleri (https://<sunucu>/p, /r, /s/<id>) uygulama yüklüyse
 * doğrudan uygulamada açılır: iOS evrensel bağlantı (associatedDomains), Android App Links (autoVerify) ya da
 * orvian:// şeması. Sunucu /.well-known/apple-app-site-association ve assetlinks.json dosyalarını sunar.
 *   /p?ll=enlem,boylam&n=ad   → bilinen yerse yer kartı, değilse haritada raptiye
 *   /r?to=enlem,boylam&n=ad   → uygulamanın haritasında bulunduğun yerden rota
 *   /s/<gönderi>              → Akış'ta gönderi
 *   /u/<kullanıcı adı>        → Akış'ta kişinin profili (11 Aralık 2026)
 * Yalnız ana ekran widget'ından (orvian://, services/homeWidget.ts):
 *   /trip/<gezi> · /il/<plaka> · /haritam · /ara · /rota · /yakinimda · /sor
 */
type Navigation = BottomTabNavigationProp<RootTabParamList>;

const host = /^https:\/\/([^/?#]+)/.exec(apiBase)?.[1]?.toLowerCase() ?? '';

function point(value: string | null | undefined) {
  const [lat, lon] = (value ?? '').split(',').map(Number);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { latitude: lat, longitude: lon } : null;
}

const fold = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();

/** Linkteki ad ve noktaya uyan bilinen yer (300 m içinde aynı ad). */
function knownPlace(name: string | undefined, at: { latitude: number; longitude: number }, known: Place[]): Place | undefined {
  if (!name) return undefined;
  const wanted = fold(name);
  const near = offlinePlacesIn({ ...at, latitudeDelta: 0.006, longitudeDelta: 0.008 }, '', 60);
  return [...known, ...near].find((place) => {
    if (fold(place.name) !== wanted) return false;
    const spot = getPlaceCoordinates(place);
    return Boolean(spot) && Math.abs(spot!.latitude - at.latitude) < 0.003 && Math.abs(spot!.longitude - at.longitude) < 0.004;
  });
}

/** Link uygulamanın mı: sunucu adresi ya da orvian:// şeması. (RN'in URL sınıfına güvenilmez: elle ayrıştırılır.) */
export function parseOrvianLink(raw: string) {
  const match = /^(?:orvian:\/\/|https:\/\/([^/?#]+))([^?#]*)(?:\?([^#]*))?/i.exec(raw.trim());
  if (!match) return null;
  if (match[1] !== undefined && (!host || match[1].toLowerCase() !== host)) return null;
  // orvian://p?ll=… biçiminde ilk parça yol sayılır.
  const path = ('/' + match[2].replace(/^\/+/, '')).replace(/\/+$/, '') || '/';
  const params = new Map<string, string>();
  for (const pair of (match[3] ?? '').split('&')) {
    if (!pair) continue;
    const [key, ...rest] = pair.split('=');
    try { params.set(decodeURIComponent(key), decodeURIComponent(rest.join('=').replace(/\+/g, ' '))); } catch { /* bozuk parça */ }
  }
  return { path, params };
}

export function openOrvianLink(raw: string, navigation: Navigation, known: Place[]) {
  const link = parseOrvianLink(raw);
  if (!link) return false;
  const { path, params } = link;
  // Ad linkten gelir (herkes yazabilir): kart ve rota başlığını taşırmasın.
  const name = params.get('n')?.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120) || undefined;
  if (path === '/p') {
    const at = point(params.get('ll'));
    if (!at) return false;
    const place = knownPlace(name, at, known);
    navigation.navigate('Harita', place
      ? { focusPlace: place, focusRequest: Date.now() }
      : { pinAt: { ...at, name, request: Date.now() } });
    return true;
  }
  if (path === '/r') {
    const to = point(params.get('to'));
    if (!to) return false;
    navigation.navigate('Harita', { directionsTo: { name: name ?? 'Varış', ...to } });
    return true;
  }
  if (path === '/sor') { openAssistant(); return true; }
  if (path === '/haritam') { navigation.navigate('Profil'); return true; }
  if (path === '/yakinimda') { navigation.navigate('Harita', { browseNearby: true }); return true; }
  if (path === '/ara' || path === '/rota') { navigation.navigate('Harita', { openTool: path === '/ara' ? 'search' : 'route' }); return true; }
  const plate = Number(/^\/il\/(\d{1,2})$/.exec(path)?.[1]);
  if (plate >= 1 && plate <= 81) { navigation.navigate('Harita', { focusCity: { plate, request: Date.now() } }); return true; }
  const trip = /^\/trip\/([^/]{1,120})$/.exec(path)?.[1];
  if (trip) {
    let decoded = trip;
    try { decoded = decodeURIComponent(trip); } catch { /* olduğu gibi */ }
    navigation.navigate('Geziler', { openTripId: decoded });
    return true;
  }
  const post = /^\/s\/([\w-]{4,64})$/.exec(path)?.[1];
  if (post) {
    navigation.navigate('Akış', { openPost: { id: post, request: Date.now() } });
    return true;
  }
  const handle = /^\/u\/@?([^/]{1,40})$/.exec(path)?.[1];
  if (handle) {
    let decoded = handle;
    try { decoded = decodeURIComponent(handle); } catch { /* olduğu gibi */ }
    navigation.navigate('Akış', { openProfile: { handle: decoded, request: Date.now() } });
    return true;
  }
  return false;
}

/** Açılıştaki ve uygulama açıkken gelen linkleri yakalar. */
export function useIncomingLinks(navigation: Navigation, known: () => Place[]) {
  const latest = useRef({ navigation, known });
  latest.current = { navigation, known };
  useEffect(() => {
    let active = true;
    void Linking.getInitialURL().then((url) => {
      if (active && url) openOrvianLink(url, latest.current.navigation, latest.current.known());
    }).catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (parseOrvianLink(url)) closeModalsThen(() => { openOrvianLink(url, latest.current.navigation, latest.current.known()); });
    });
    return () => { active = false; subscription.remove(); };
  }, []);
}
