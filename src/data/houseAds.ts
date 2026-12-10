import { Linking } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

/*
 * REKLAM ALANLARI (11 Aralık 2026). Keşfet'in akan "Öne Çıkan" şeridinde ve Geziler'deki "Rotanı hazırla" kartında,
 * aynı boy ve stilde, "Reklam" etiketli kartlar. Reklam ağı (AdMob vb.) YOK: o yeni native derleme ve izleme izni
 * (ATT) ister; gizlilik politikası "reklam ağlarıyla veri paylaşılmaz" diyor. Kartlar bu listeden gelir, dokununca
 * yalnız `url` açılır, hiçbir veri gönderilmez. Sponsor eklemek için listeye bir kayıt ekle (OTA ile gider).
 */
export type HouseAd = {
  id: string;
  /** Kartta büyük başlık. */
  title: string;
  /** Kısa açıklama (Geziler kartında başlığın altında, Keşfet'te konum satırında). */
  subtitle: string;
  /** Düğme metni (Geziler kartı). */
  action: string;
  source: ImageSourcePropType;
  url: string;
};

export const houseAds: readonly HouseAd[] = [
  {
    id: 'ad-orvian-partner',
    title: 'İşletmeni gezginlere tanıt',
    subtitle: 'Bu alanda otelini, restoranını ya da turunu göster.',
    action: 'Reklam ver',
    source: require('../../assets/experience/veyora-road-trip.webp'),
    url: 'mailto:iletisim@evocorp.dev?subject=' + encodeURIComponent('Orvian reklam alanı'),
  },
];

export const isAdId = (id: string) => id.startsWith('ad-');

export function openHouseAd(id: string) {
  const ad = houseAds.find((item) => item.id === id);
  if (ad) void Linking.openURL(ad.url).catch(() => undefined);
}
