/*
 * NAVİGASYON RENKLERİ (2 Aralık 2026; Apple Haritalar dili).
 * Navigasyonda harita hep koyu; üstündeki yüzeyler iOS koyu mod sistem renkleri. Renk tek anlam taşır:
 *  - mavi  = rota ve "şimdi/ilerleme" (Apple Haritalar'daki rota mavisi)
 *  - kırmızı = rotayı bitir
 *  - yeşil = iyi haber (GPS geri geldi, daha hızlı yol)
 * Yazı ve simgeler tek renk (beyaz / ikincil). Kontrast (#1C1C1E üstünde, ölçülen): beyaz 17,0:1, ikincil 6,2:1.
 * Beyaz yazı mavi üstünde 3,65:1, kırmızı üstünde 3,41:1: bu düğmelerde yazı kalın (Apple: kalın yazıda en az 3:1).
 */
export const nav = {
  /** Manevra kartı, alt panel, düğme grubu: opak (Android, "Saydamlığı azalt"). */
  surface: '#1C1C1EF2',
  /** iOS'ta koyu Liquid Glass'ın üstündeki ton (NavGlass): beyaz yazı her haritada okunur kalsın. */
  glassTint: '#1C1C1EB0',
  /** Yüzey içinde yükseltilmiş öğe (adım simgesi, şerit kutusu). */
  raised: '#2C2C2E',
  /** Yüzey kenarı ve ayırıcılar. */
  hairline: 'rgba(255,255,255,0.12)',
  label: '#FFFFFF',
  /** iOS secondaryLabel (koyu). */
  secondary: 'rgba(235,235,245,0.62)',
  tertiary: 'rgba(235,235,245,0.32)',
  /** iOS systemBlue (koyu). */
  blue: '#0A84FF',
  /** iOS systemRed (koyu). */
  red: '#FF453A',
  /** iOS systemGreen (koyu). */
  green: '#30D158',
  /** iOS systemOrange (koyu). */
  orange: '#FF9F0A',
} as const;

/** Yüzeylerin ortak gölgesi: koyu haritada kenarı seçtirir. */
export const navShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.35,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 10,
} as const;
