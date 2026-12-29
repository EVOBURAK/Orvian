import { currentLanguage, t, tn, tType, tx } from './index';

/** Otel sınıfı: "4 yıldız", "5 (üstün) yıldız"; diğer dillerde "4 stars", "5S stars". */
export const starText = (stars: string) => tn('{n} yıldız', Number.parseInt(stars, 10), { n: currentLanguage() === 'tr' ? stars : stars.replace(' (üstün)', 'S') });

/** Sayının altındaki etiketin anahtarı: Türkçede hep tekil ("3 Şehir"), öbür dillerde sayıya göre ("3 Cities"). */
export const countLabel = (one: string, many: string, n: number) => n === 1 || currentLanguage() === 'tr' ? one : many;

/**
 * Yer açıklaması seçili dilde. Veri kaynakları açıklaması olmayan yerlere türden kısa metin üretir ("Kale.",
 * "Göl · haritada az bilinen bir kayıt."); bunlar türün çevirisiyle kurulur. Diğerleri sözlükte varsa çevrilir.
 */
export function placeDescription(description: string) {
  if (currentLanguage() === 'tr') return description;
  const stop = ['ja', 'zh'].includes(currentLanguage()) ? '。' : '.';
  const place = /^GeoNames kataloğundaki (.+) konumu\.$/.exec(description);
  if (place) return t('GeoNames kataloğundaki {type} konumu.', { type: tType(place[1][0].toLocaleUpperCase('tr-TR') + place[1].slice(1)) });
  // Otel kaydı: "Otel · 4 yıldız · 20 oda."
  const hotel = /^([^.·]{2,32})(?: · (\d)( \(üstün\))? yıldız)?(?: · (\d+) oda)?\.$/.exec(description);
  if (hotel && (hotel[2] || hotel[4])) return [tType(hotel[1]), hotel[2] ? tn('{n} yıldız', Number(hotel[2]), { n: hotel[2] + (hotel[3] ? 'S' : '') }) : '',
    hotel[4] ? tn('{n} oda', Number(hotel[4])) : ''].filter(Boolean).join(' · ') + stop;
  const short = /^([^.·]{2,32})(?: · (haritada az bilinen bir kayıt|az bilinen))?\.$/.exec(description);
  return short ? tType(short[1]) + (short[2] ? ' · ' + t(short[2]) : '') + stop : tx(description);
}
