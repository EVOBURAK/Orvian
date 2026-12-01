import { Platform } from 'react-native';

/**
 * Veyora tasarım dili (1 Aralık 2026): "waypath" seyahat uygulaması örneğine göre — doğa yeşili, güneş sarısı, açık gri.
 * - Açık sıcak gri zemin, bembeyaz büyük yuvarlak kartlar: sakin, ferah.
 * - Yeşil (#3E8B4E): ana vurgu (düğmeler, seçimler, bağlantılar). Koyu yeşil (#24552F): güçlü yüzeyler.
 * - Sarı (#F2D13A): ikon daireleri, seçili sekme, öne çıkan küçük dolgular (üstünde koyu ikon/yazı).
 * - Amber (coral anahtarı): küçük vurgu yazıları ve rozetler (sarının okunur koyusu).
 * - Neredeyse siyah yazı ve alt çubuk; gri tonlar metin hiyerarşisi ve ayırıcılar.
 * Eski anahtar adları (green, coral…) korunur; tüm ekranlar yeni paleti otomatik alır.
 */
const palette = {
  paper: '#E9EAE6',
  paperDeep: '#DFE1DC',
  cream: '#FFFFFF',
  pine: '#24552F',
  pineSoft: '#2F6B3B',
  teal: '#3E8B4E',
  tealWash: '#E2EFE0',
  sand: '#D4D6CF',
  sandWash: '#F1F2EE',
  coral: '#C98A00',
  coralWash: '#FBF1CC',
  ink: '#161A17',
  stone: '#6B6F69',
  hairline: '#DCDED8',
  sky: '#3E7CB1',
  skyWash: '#E6EEF6',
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
  paleMint: '#EEF5EC',
  amber: '#B8661A',
  paleAmber: palette.sandWash,
  coral: palette.coral,
  paleCoral: palette.coralWash,
  blue: palette.sky,
  lime: '#E4F0DC',
  softBlue: palette.skyWash,
  // Yeni anahtarlar
  paperDeep: palette.paperDeep,
  pineSoft: palette.pineSoft,
  sand: palette.sand,
  onDark: '#FFFFFF',
  onDarkMuted: '#FFFFFFCC',
  scrim: '#161A1799',
  /** Sarı dolgu (ikon daireleri, seçili sekme) ve üstündeki koyu içerik. */
  yellow: '#F2D13A',
  onYellow: '#2B2600',
};

// Koyu yüzeyler (alt çubuk, kapaklar): yeşile çalan siyah. Anahtar adı "navy" korunur.
export const brand = {
  navy: '#161A17',
  navyLight: '#24552F',
  gold: '#F2D13A',
  goldInk: '#6B5400',
  goldWash: '#FBF1CC',
  cream: '#FFFFFF',
  mutedOnNavy: '#C3CCC4',
};

export const illustration = {
  ink: '#1F3A26',
  violet: '#3E8B4E',
  lavender: '#E2EFE0',
  sky: '#BFE3F0',
  mint: '#DCF4E3',
  peach: '#FFF1C7',
  coralInk: '#7A5A00',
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
};

/** Yumuşak, nötr derinlik gölgesi (Figma "3D UI Perspective": 0 30 15 · #452A7C %15). */
export const cardShadow = {
  shadowColor: '#1A2A1E',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.1,
  shadowRadius: 18,
  elevation: 4,
};

/** Parlama gölgesi (yeşil): öne çıkan düğme ve rozetlerin altında. */
export const glowShadow = {
  shadowColor: '#3E8B4E',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.35,
  shadowRadius: 24,
  elevation: 8,
};
