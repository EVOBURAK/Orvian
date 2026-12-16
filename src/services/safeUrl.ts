import { Linking } from 'react-native';

/*
 * GÜVENLİ DIŞ BAĞLANTI (16 Aralık 2026). Yerlerin web sitesi, kaynak linki, fotoğraf lisansı gibi adresler OSM,
 * Wikidata, Booking ya da sunucudan gelir: herkesin düzenleyebildiği veri. Linking.openURL her şemayı açar
 * (tel:, sms:, başka uygulamaların özel şemaları, intent:…). Bu yardımcı yalnız http(s) web adreslerini açar;
 * kullanıcı adı/şifre içeren ("https://banka.com@kotu.site") ve kontrol karakterli adresleri reddeder.
 */

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const HOST = /^[\p{L}\p{N}.-]+(?::\d{1,5})?$/u;

/** Açılabilir bir web adresi ya da null. Şemasız "www.ornek.com" https sayılır. */
export function safeWebUrl(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim();
  if (!text || text.length > 2048 || /[\u0000-\u001F\u007F]/.test(text)) return null;
  const url = SCHEME.test(text) ? text : 'https://' + text.replace(/^\/+/, '');
  const match = /^(https?):\/\/([^/?#\\]+)([/?#].*)?$/i.exec(url);
  if (!match) return null;
  const host = match[2];
  if (host.includes('@') || !HOST.test(host) || host.startsWith('.') || !host.includes('.')) return null;
  return url;
}

/** Güvenli web adresini açar. Adres reddedilir ya da açılamazsa `onFail` çağrılır. */
export function openWebUrl(raw: string | null | undefined, onFail?: () => void): void {
  const url = safeWebUrl(raw);
  if (!url) { onFail?.(); return; }
  Linking.openURL(url).catch(() => onFail?.());
}
