import { Platform, Share } from 'react-native';
import { apiBase } from './social/api';

/*
 * PAYLAŞIM LİNKLERİ (8 Aralık 2026): yer, rota ve gönderi metin olarak değil, tıklanabilir bir link olarak gider.
 * Sunucu varsa (EXPO_PUBLIC_ORVIAN_API_URL) Orvian sayfası: ad, fotoğraf, önizleme kartı (Open Graph) ve
 * "Apple Haritalar'da aç / Google Haritalar'da aç" düğmeleri. Sunucu yoksa doğrudan Apple Haritalar linki.
 * Uygulamanın kendi URL şeması yok (yeni derleme ister); link şimdilik web sayfasını açar.
 */
type Point = { latitude: number; longitude: number };

const fixed = (value: number) => Number(value.toFixed(6)).toString();
const ll = (point: Point) => fixed(point.latitude) + ',' + fixed(point.longitude);
const trim = (text: string | undefined, max: number) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Yalnız herkese açık https görseller linke girer; Google içeriği (anahtar içerebilir) ve cihazdaki dosyalar girmez. */
function publicImage(uri: string | undefined) {
  if (!uri || !/^https:\/\//.test(uri) || /google|gstatic|ggpht/i.test(uri) || uri.length > 400) return undefined;
  return uri;
}

function query(params: Record<string, string | undefined>) {
  return Object.entries(params).filter(([, value]) => value).map(([key, value]) => key + '=' + encodeURIComponent(value as string)).join('&');
}

export function placeLink(place: { name?: string; subtitle?: string; point: Point; image?: string }) {
  const name = trim(place.name, 120);
  if (!apiBase) return 'https://maps.apple.com/?' + query({ ll: ll(place.point), q: name || undefined });
  return apiBase + '/p?' + query({ ll: ll(place.point), n: name || undefined, s: trim(place.subtitle, 200) || undefined, i: publicImage(place.image) });
}

export function routeLink(route: { to: Point; from?: Point; name?: string; subtitle?: string; walking?: boolean }) {
  const name = trim(route.name, 120);
  if (!apiBase) return 'https://maps.apple.com/?' + query({ daddr: ll(route.to), saddr: route.from ? ll(route.from) : undefined, dirflg: route.walking ? 'w' : 'd' });
  return apiBase + '/r?' + query({ to: ll(route.to), from: route.from ? ll(route.from) : undefined, n: name || undefined,
    s: trim(route.subtitle, 200) || undefined, m: route.walking ? 'Yaya' : undefined });
}

/** Sunucudaki herkese açık gönderinin sayfası. Sunucu yoksa ya da gönderi yerelse undefined. */
export function postLink(remoteId: string | undefined) {
  return apiBase && remoteId ? apiBase + '/s/' + encodeURIComponent(remoteId) : undefined;
}

/** Herkese açık profil sayfası (`/u/<kullanıcı adı>`). Sunucu ya da sunucu hesabı yoksa undefined. */
export function profileLink(handle: string | undefined) {
  return apiBase && handle ? apiBase + '/u/' + encodeURIComponent(handle) : undefined;
}

/**
 * Linki paylaşım sayfasıyla gönder. iOS'ta `url` olarak (Mesajlar'da önizleme kartı çıkar), Android'de mesajın kendisi link.
 * `note` verilirse linkin önüne kısa bir cümle eklenir (ör. tahmini varış saati).
 */
export async function shareLink(url: string, options: { title?: string; note?: string } = {}) {
  const note = trim(options.note, 280);
  try {
    if (Platform.OS === 'ios') await Share.share(note ? { url, message: note } : { url }, { subject: options.title });
    else await Share.share({ message: note ? note + '\n' + url : url, title: options.title }, { dialogTitle: options.title });
  } catch { /* kullanıcı vazgeçti ya da paylaşım açılamadı */ }
}
