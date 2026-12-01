import { Platform } from 'react-native';

/**
 * Veyora tasarım dili: kobalt, gri, fildişi beyazı ve balkabağı turuncusu.
 * - Fildişi zemin ve yüzeyler: sıcak, sakin, kâğıt hissi.
 * - Kobalt: ana vurgu (düğmeler, seçimler, bağlantılar). Koyu kobalt: güçlü yüzeyler, kapaklar.
 * - Balkabağı: ikincil vurgu (rozetler, uyarılar, öne çıkanlar). Metinde yalnızca büyük boyutta.
 * - Gri: metin hiyerarşisi ve ayırıcılar (soğuk gri, kobaltla uyumlu).
 * Eski anahtar adları (green, coral…) korunur; tüm ekranlar yeni paleti otomatik alır.
 */
const palette = {
  paper: '#FAF7F0',
  paperDeep: '#EFEBE2',
  cream: '#FFFDF8',
  pine: '#0F2A5C',
  pineSoft: '#1D3F80',
  teal: '#1F4FB8',
  tealWash: '#E7EDFA',
  sand: '#D3CBBC',
  sandWash: '#F3EFE7',
  coral: '#EE7623',
  coralWash: '#FDEBDD',
  ink: '#1A1F2B',
  stone: '#5F6673',
  hairline: '#E6E1D7',
  sky: '#4F7FD9',
  skyWash: '#EAF0FB',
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
  paleMint: '#EEF2FB',
  amber: '#B8661A',
  paleAmber: palette.sandWash,
  coral: palette.coral,
  paleCoral: palette.coralWash,
  blue: palette.sky,
  lime: '#DCE5F7',
  softBlue: palette.skyWash,
  // Yeni anahtarlar
  paperDeep: palette.paperDeep,
  pineSoft: palette.pineSoft,
  sand: palette.sand,
  onDark: '#FFFFFF',
  onDarkMuted: '#FFFFFFCC',
  scrim: '#1A1F2B99',
};

export const brand = {
  navy: '#0A1D32',
  navyLight: '#173755',
  gold: '#F4C577',
  goldInk: '#81531B',
  goldWash: '#F8EDD9',
  cream: '#FFFBF3',
  mutedOnNavy: '#BCC8D5',
};

export const illustration = {
  ink: '#2E2258',
  violet: '#5F45BD',
  lavender: '#EDE6FF',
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
};

/** Yumuşak, mor tonlu derinlik gölgesi (Figma "3D UI Perspective": 0 30 15 · #452A7C %15). */
export const cardShadow = {
  shadowColor: '#452A7C',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.14,
  shadowRadius: 18,
  elevation: 4,
};

/** Figma'daki parlama gölgesi (#3D3BE8, 64 bulanıklık): öne çıkan düğme ve rozetlerin altında. */
export const glowShadow = {
  shadowColor: '#3D3BE8',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.35,
  shadowRadius: 24,
  elevation: 8,
};
