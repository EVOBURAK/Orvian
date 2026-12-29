import { Platform } from 'react-native';

/**
 * Orvian tasarım dili (2 Aralık 2026, kullanıcının seçimi): Evo Console iOS paleti — mor, lavanta, turuncu.
 * Apple HIG'ye göre: tek vurgu rengi (mor) yalnız ana eylemlerde, seçimlerde ve durum göstergelerinde; kontroller ve
 * yazı tek renk. Renkler Evo'nun iOS paketinden (3.1.4).
 * - Lavanta-beyaz zemin, beyaz yüzeyler.
 * - Mor (#522AA2): ana vurgu. Koyu mor (#3B1F73 / #1C1035): güçlü yüzeyler, kapaklar.
 * - Parlak mor (#9469F0): ikincil mor. Turuncu: küçük vurgu ve rozetler (metinde yalnız büyük boyutta).
 * Kontrast (beyaz üstünde, ölçülen): mürekkep #1C1035 17,9:1 · ikincil #6B6280 5,7:1 · mor #522AA2 9,5:1.
 * Navigasyon kendi koyu sistem renklerini kullanır (components/navigation/navTheme).
 * Eski anahtar adları (green, coral, yellow…) korunur; tüm ekranlar yeni paleti otomatik alır.
 */
const palette = {
  paper: '#F8F5FE',
  paperDeep: '#EEE7FA',
  cream: '#FFFFFF',
  pine: '#3B1F73',
  pineSoft: '#6B44C9',
  teal: '#522AA2',
  tealWash: '#F2EBFC',
  sand: '#D9CFEA',
  sandWash: '#F5F0FC',
  coral: '#EE7623',
  coralWash: '#FDEBDD',
  ink: '#1C1035',
  stone: '#6B6280',
  hairline: '#E9E2F5',
  sky: '#9469F0',
  skyWash: '#F3EEFE',
};

// Eski anahtar adları korunuyor; tüm ekranlar yeni paleti otomatik alır.
export const colors = {
  background: palette.paper,
  surface: palette.cream,
  ink: palette.ink,
  muted: palette.stone,
  line: palette.hairline,
  green: palette.teal,
  greenDark: palette.pine,
  mint: palette.tealWash,
  paleMint: '#F4EFFD',
  amber: '#B8661A',
  paleAmber: palette.sandWash,
  coral: palette.coral,
  paleCoral: palette.coralWash,
  blue: palette.sky,
  lime: '#E6DCFA',
  softBlue: palette.skyWash,
  // Yeni anahtarlar
  paperDeep: palette.paperDeep,
  pineSoft: palette.pineSoft,
  sand: palette.sand,
  onDark: '#FFFFFF',
  onDarkMuted: '#FFFFFFCC',
  scrim: '#1C103599',
  /** Öne çıkan küçük dolgu (ikon daireleri, seçili öğe) ve üstündeki içerik: lavanta + koyu mor. */
  yellow: '#E6DCFA',
  onYellow: '#3B1F73',
};

// Koyu yüzeyler (karşılama, kapaklar): Evo'nun gece moru. Anahtar adı "navy" korunur.
export const brand = {
  navy: '#1C1035',
  navyLight: '#3B1F73',
  gold: '#F4C577',
  goldInk: '#81531B',
  goldWash: '#F8EDD9',
  cream: '#FFFBF8',
  mutedOnNavy: '#C9BEDF',
};

export const illustration = {
  ink: '#2E2258',
  violet: '#522AA2',
  lavender: '#F2EBFC',
  sky: '#BFEFF6',
  mint: '#DCF4EB',
  peach: '#FFE7D6',
  coralInk: '#9D421B',
};

/** 4 pt ızgara. */
export const spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 40 };

export const radius = { sm: 10, md: 14, lg: 22, xl: 28, pill: 999 };

export const systemFont = Platform.select({ ios: 'System', android: 'sans-serif' });
/**
 * Başlık yazısı: Zodiak (Fontshare · Indian Type Foundry, ITF Free Font License; mobil uygulamaya gömülmesine izin veriyor).
 * Dergi havasında, karakterli tırnaklı yazı; Türkçe karakterlerin tamamı var. Dosyalar assets/fonts, yükleme App.tsx.
 * Gövde metni, sayılar ve navigasyon sistem yazısında (SF Pro) kalır: küçük boyutta ve hareket halinde en okunaklısı o.
 * Not: Zodiak yüzlerinde fontWeight verme — her ağırlık ayrı dosya; Android'de ağırlık eklemek sahte kalınlaştırma yapar.
 */
export const fonts = { serif: 'Zodiak-Regular', serifBold: 'Zodiak-Bold', serifItalic: 'Zodiak-Italic' } as const;
export const displayFont = fonts.serifBold;
/** Düz (normal ağırlıkta) tırnaklı yazı. Kalın başlık için serifBoldFont. */
export const serifFont = fonts.serif;
export const serifBoldFont = fonts.serifBold;
export const monoFont = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const type = {
  hero: { fontFamily: displayFont, fontSize: 36, lineHeight: 42, letterSpacing: -0.5 },
  display: { fontFamily: displayFont, fontSize: 32, lineHeight: 38, letterSpacing: -0.4 },
  title: { fontFamily: displayFont, fontSize: 21, lineHeight: 26, letterSpacing: -0.2 },
  headline: { fontFamily: systemFont, fontSize: 16, lineHeight: 21, fontWeight: '600' as const },
  body: { fontFamily: systemFont, fontSize: 15, lineHeight: 22, letterSpacing: 0 },
  caption: { fontFamily: systemFont, fontSize: 13, lineHeight: 18 },
  eyebrow: { fontFamily: systemFont, fontSize: 11, lineHeight: 14, fontWeight: '600' as const, letterSpacing: 1.1 },
};

/**
 * Apple tarzı yaylar: "tepki süresi" (saniye) ve "sönüm oranı" ile düşünülür.
 * Varsayılan kritik sönümlü (1.0, taşma yok). 0.8 yalnızca hareket momentum taşıyorsa.
 */
export function appleSpring(response: number, dampingRatio = 1) {
  const stiffness = Math.pow((2 * Math.PI) / response, 2);
  const damping = (4 * Math.PI * dampingRatio) / response;
  return { stiffness, damping, mass: 1 };
}

export const springs = {
  /** Parmak değer değmez: hızlı ve taşmasız. */
  press: appleSpring(0.15, 1),
  /** Bırakınca yerine oturma: taşmasız. */
  release: appleSpring(0.35, 1),
  /** Kayan seçim kapsülü, sekme göstergesi. */
  slide: appleSpring(0.3, 0.86),
  /** Yer değiştirme, giriş. */
  enter: appleSpring(0.4, 1),
  /** Düğme bırakılınca: hafif taşarak yerine oturur (16 Aralık 2026, "butona basınca tepki"). */
  bounce: appleSpring(0.34, 0.55),
  /** Küçük düğme sallanması: sıfır noktasından hızla başlar, bir iki kez sağa sola sönümlenir (0,2 çok uzun titriyordu). */
  wobble: appleSpring(0.28, 0.38),
};

/** Yumuşak, nötr derinlik gölgesi (Figma "3D UI Perspective": 0 30 15 · #452A7C %15). */
export const cardShadow = {
  shadowColor: '#452A7C',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.1,
  shadowRadius: 18,
  elevation: 4,
};

/*
 * ─────────────── Liquid Glass tasarım dili (21 Aralık 2026) — TEK KAYNAK ───────────────
 * Apple HIG (Materials, Liquid Glass) iki katman tanır; Orvian'da her yüzey bunlardan birine aittir:
 *  1. İÇERİK katmanı: kartlar, liste satırları, paneller, fotoğraflar. Cam DEĞİL; opak `content` yüzey (ince çizgi +
 *     yumuşak gölge). İçindeki küçük düğmeler `fill` (yarı saydam dolgu). Bileşen: <Surface> (Glass.tsx), TravelPanel.
 *  2. İŞLEV katmanı: içeriğin ÜSTÜNDE yüzen denetimler (harita düğmeleri, sekme çubuğu, yüzen başlık, arama çubuğu,
 *     fotoğraf üstü düğmeler, navigasyon kartları). Gerçek Liquid Glass. Bileşen: <Glass>, TravelMaterial floating.
 * Kurallar:
 *  - Cam içinde cam yok: <Glass> içindeki cam kendiliğinden `fill` dolguya döner (performans + netlik).
 *  - `clear` cam yalnız fotoğraf/medya üstünde; parlak medyada %35 karartma (`material.dim`).
 *  - Renkli (prominent) cam ekranda bir, en çok iki ana eylemde.
 *  - "Saydamlığı azalt": cam opak yüzeye döner. "Kontrastı artır" (Android: yüksek kontrastlı metin): opak + koyu kenar.
 *  - iOS'ta camın atası saydamlıkla solmaz (cam görünmez kalır): kaydırma/ölçek kullan (`canFadeGlass`).
 */

/** Köşe yarıçapları (iç içe yüzeylerde iç yarıçap = dış − boşluk). */
export const shape = {
  /** Küçük satır, alan, iç kutu. */
  inset: 16,
  /** Liste satırı, küçük kart. */
  row: 20,
  /** İçerik kartı. */
  card: 24,
  /** Haritada/ekranda yüzen büyük kart, panel. */
  panel: 30,
  /** Alttan açılan sayfa üst köşesi. */
  sheet: 34,
  pill: 999,
} as const;

/** Yüzey malzemeleri: açık (uygulamanın geneli) ve koyu (navigasyon, fotoğraf üstü). */
export const material = {
  light: {
    /** İçerik kartı zemini ve çizgisi. */
    content: '#FFFFFF',
    contentLine: '#E4DCF2',
    /** Kart içi ikincil düğme/alan dolgusu (iOS tertiarySystemFill karşılığı, mor tonlu). */
    fill: '#6B5E8A1A',
    fillStrong: '#6B5E8A2B',
    /** Camın üst kenarındaki ışık çizgisi (Liquid Glass olmayan cam taklitlerinde). */
    rim: '#FFFFFF85',
    rimTop: '#FFFFFFEB',
    /** Cam üstünde metin: ana, ikincil, üçüncül (açık camda ölçülen en kötü durum ≥ 4,5:1). */
    label: '#1C1035',
    secondary: '#5E5473',
    tertiary: '#6B6280',
  },
  dark: {
    content: '#1C1035',
    contentLine: '#FFFFFF26',
    /** Koyu dolgu: beyaz simgeli düğme camın içinde düzleşince altı açık da olsa koyu da olsa okunur kalsın diye koyu ve yarı saydam. */
    fill: '#1C1035A6',
    fillStrong: '#1C1035CC',
    rim: '#FFFFFF29',
    rimTop: '#FFFFFF55',
    label: '#FFFFFF',
    secondary: '#FFFFFFD9',
    tertiary: '#FFFFFFB3',
  },
  /** "Kontrastı artır": kenarlar belirginleşir. */
  contrast: { line: '#1C10358C', lineDark: '#FFFFFFB3', width: 1.5 },
  /** Parlak medya üstündeki clear cam için karartma (Apple: %35). */
  dim: '#00000059',
} as const;

/** Yüzen cam yüzeyin gölgesi: haritada/fotoğrafta kenarı ayırır. İçerik kartı `cardShadow` kullanır. */
export const floatShadow = {
  shadowColor: '#1C1035',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.16,
  shadowRadius: 24,
  elevation: 6,
};

/** Parlama gölgesi (yeşil): öne çıkan düğme ve rozetlerin altında. */
export const glowShadow = {
  shadowColor: '#7B4DE0',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.35,
  shadowRadius: 24,
  elevation: 8,
};
