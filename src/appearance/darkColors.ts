/*
 * KARANLIK TEMA: RENK ÇEVİRİSİ (29 Aralık 2026). Uygulamada binlerce yerde açık tema rengi yazılı. Her ekrana ikinci bir
 * palet eklemek yerine renk, ekrana çizilirken GÖREVİNE göre çevrilir (install.ts): zemin mi, yazı mı, kenar çizgisi mi.
 *  - Açık zemin koyulaşır, rengini korur (şeftali rozet koyu turuncu olur). Sayfa en koyu, beyaz kart bir ton açık.
 *  - Koyu yazı ve simge açılır. Zaten açık olan yazı (kapak üstünde beyaz) kalır.
 *  - Karanlıkta mor yoktur (kullanıcı isteği, 29 Aralık 2026): çevrilen her mor ton `calm` ile zeminde nötr griye, vurguda
 *    maviye döner; parlaklığı aynı kaldığı için kontrast bozulmaz.
 *  - Turuncu, yeşil gibi öbür orta tonlu dolgular ve fotoğraf perdeleri değişmez.
 *  - Koyu saydam katman (basılı hâl, ince ayraç) beyaz saydama döner.
 * Çevrilmemesi gereken renk `pin()` ile yazılır (navigasyonun kendi temaları, trafik levhası).
 * Kurallar `scripts/test-theme.mjs` ile denetlenir: karanlıkta yazı/zemin kontrastı en az 4,5.
 */
export type ColorRole = 'fill' | 'text' | 'line';
type Rgba = { r: number; g: number; b: number; a: number };

/** Paletin bilinen renkleri elle seçildi; geri kalanını formül verir. */
const fills: Record<string, string> = {
  '#FFFFFF': '#1B1429', '#F8F5FE': '#0F0A1B', '#F5F1FF': '#0F0A1B', '#F2EBFC': '#291F3F', '#F3EEFE': '#241B38', '#F4EFFD': '#241B38',
  '#EDE4FB': '#30244A', '#EEE7FA': '#2B2142', '#F5F0FC': '#21182F', '#E6DCFA': '#3A2C5A', '#1C1035': '#2C2147', '#3B1F73': '#452A80',
};
const texts: Record<string, string> = {
  '#1C1035': '#F5F1FD', '#5E5473': '#BDB2D3', '#6B6280': '#ABA0C4', '#522AA2': '#BFA5FF', '#6B44C9': '#BCA0FF', '#3B1F73': '#D3C2FF',
};
const lines: Record<string, string> = { '#E4DCF2': '#372B50', '#E9E2F5': '#32274A', '#FFFFFF': '#1B1429' };

const names: Record<string, string> = { white: '#FFFFFF', black: '#000000' };

export function parseColor(color: string): Rgba | undefined {
  const text = names[color] ?? color;
  if (text.charCodeAt(0) === 35) {
    const hex = text.length <= 5 ? text.slice(1).replace(/./g, '$&$&') : text.slice(1);
    if (hex.length !== 6 && hex.length !== 8) return undefined;
    const value = parseInt(hex, 16);
    if (Number.isNaN(value)) return undefined;
    return hex.length === 8
      ? { r: (value >>> 24) & 255, g: (value >>> 16) & 255, b: (value >>> 8) & 255, a: (value & 255) / 255 }
      : { r: (value >>> 16) & 255, g: (value >>> 8) & 255, b: value & 255, a: 1 };
  }
  // "rgba( " (parantezden sonra boşluk) sabitlenmiş renktir: çevrilmez.
  if (!text.startsWith('rgb') || text.charAt(text.indexOf('(') + 1) === ' ') return undefined;
  const parts = text.slice(text.indexOf('(') + 1, -1).split(/[\s,/]+/).map(Number);
  if (parts.length < 3 || parts.some(Number.isNaN)) return undefined;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
}

/** Karanlık temada da olduğu gibi kalacak renk. */
export function pin(color: string) {
  const c = parseColor(color);
  return c ? 'rgba( ' + c.r + ', ' + c.g + ', ' + c.b + ', ' + Math.round(c.a * 1000) / 1000 + ')' : color;
}
export function pinAll<T extends Record<string, string>>(palette: T): T {
  return Object.fromEntries(Object.entries(palette).map(([key, value]) => [key, pin(value)])) as T;
}

const duals = new Map<string, string>();
/** İki temada da elle seçilen renk: formülün iyi sonuç vermediği yerler (seçili sekme, açık resim üstündeki yazı). */
export function dual(light: string, dark: string) {
  const c = parseColor(light);
  if (!c) return light;
  // Sondaki boşluklar rengi değiştirmez, her çifti ayrı bir anahtar yapar.
  let key = 'rgba(' + c.r + ', ' + c.g + ', ' + c.b + ', ' + c.a;
  while (duals.has(key + ')') && duals.get(key + ')') !== dark) key += ' ';
  duals.set(key + ')', dark);
  return key + ')';
}

/** Gölgeyle çizilen ince çerçeve (`0 0 0 1px #…`): karanlıkta çizgi gibi koyulaşır, yumuşak gölgeler olduğu gibi kalır. */
export function darkRing(shadow: string) {
  return shadow.replace(/(\b0 0 0 [\d.]+px )(#[0-9a-f]{3,8})/gi, (_, size: string, color: string) => size + darkColor(color, 'line'));
}

const images = new Map<string, string>();
/** CSS geçişinin (`experimental_backgroundImage`) karanlık hâli; verilmeyen geçişin renkleri tek tek çevrilir. */
export function dualImage(light: string, dark: string) { images.set(light, dark); return light; }
export function darkImage(image: string) {
  let known = images.get(image);
  if (known === undefined) known = image.replace(/#[0-9a-f]{3,8}/gi, (color) => darkColor(color, 'fill'));
  const calmed = known.replace(/#[0-9a-f]{3,8}/gi, calm);
  if (calmed !== images.get(image)) images.set(image, calmed);
  return calmed;
}

const two = (value: number) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');
const toHex = ({ r, g, b, a }: Rgba) => ('#' + two(r) + two(g) + two(b) + (a < 1 ? two(a * 255) : '')).toUpperCase();

function toHsl({ r, g, b }: Rgba) {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h * 60, s, l };
}
function fromHsl(h: number, s: number, l: number, a: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a });
}
/** Gözün gördüğü parlaklık (0–1): sarı ve yeşil, aynı HSL değerinde mordan çok daha açıktır. */
export function luminance(color: Rgba) {
  const f = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(color.r) + 0.7152 * f(color.g) + 0.0722 * f(color.b);
}

/** Morun yerine geçen renkler: canlı tonlar (düğme, vurgu) ve soluk tonlar (zemin, yazı, çizgi) ayrı seçilir. */
type Family = { vivid: number; /** Bu doygunluktan sonrası canlı sayılır (koyu ve açık tonda ayrı). */ from: number; deep: number; strength: number; page: number; ink: number; pale: (s: number, l: number) => number; lift: (seen: number) => number };
const night: Family = { vivid: 217, from: 0.38, deep: 0.29, strength: 0.92, page: 220, ink: 220, pale: (s) => Math.min(0.12, s * 0.3),
  // Düğme mavisi biraz canlanır; beyaz yazı yine 4,5 kontrastın üstünde kalır.
  lift: (seen) => (seen > 0.07 && seen < 0.17 ? Math.min(0.17, seen * 1.4) : seen) };
/**
 * AYDINLIK TEMA (30 Aralık 2026, kullanıcı isteği: "beyaz temada da mor yakışmıyor"). Ekran kodu hâlâ eski mor paletle yazılır;
 * mor çizilirken maviye, lavanta zemin soğuk beyaza döner. Parlaklık korunduğu için okunurluk aynı kalır.
 */
const day: Family = { vivid: 217, from: 0.3, deep: 0.27, strength: 0.9, page: 216, ink: 218, pale: (s, l) => (l > 0.8 ? Math.min(0.5, s * 0.6) : Math.min(0.3, s * 0.45)),
  lift: (seen) => (seen > 0.035 && seen < 0.13 ? Math.min(0.13, seen * 1.8) : seen) };

function repaint(color: string, family: Family, known: Map<string, string>): string {
  const done = known.get(color);
  if (done !== undefined) return done;
  const parsed = parseColor(color);
  let result = color;
  if (parsed) {
    const { h, s, l } = toHsl(parsed);
    if (h > 232 && h < 306 && s > 0.06) {
      const vivid = l < 0.93 && l > family.deep && s >= (l > 0.8 ? 0.6 : family.from);
      const [hue, tone] = vivid ? [family.vivid, Math.min(family.strength, s * 1.15)] : [l > 0.8 ? family.page : family.ink, family.pale(s, l)];
      const seen = luminance(parsed);
      const target = vivid ? family.lift(seen) : seen;
      let [low, high] = [0, 1];
      for (let i = 0; i < 14; i += 1) {
        const middle = (low + high) / 2;
        if (luminance(parseColor(fromHsl(hue, tone, middle, 1))!) < target) low = middle; else high = middle;
      }
      result = fromHsl(hue, tone, high, parsed.a);
    }
  }
  if (known.size < 4000) known.set(color, result);
  return result;
}
const nightColors = new Map<string, string>();
const dayColors = new Map<string, string>();
/** Mor tonu mordan çıkarır: soluk ve koyu olanlar nötr gri, canlı olanlar mavi. Gözün gördüğü parlaklık korunur. */
export const calm = (color: string) => repaint(color, night, nightColors);
/** Aydınlık temada ekrana çizilen renk. */
export const lightColor = (color: string) => repaint(color, day, dayColors);
/** Profil renklerinden "Lavanta": kişinin kendi seçtiği mor, aydınlıkta mor kalır. */
dayColors.set('#6A4E91', '#6A4E91');
const dayImages = new Map<string, string>();
export function lightImage(image: string) {
  let known = dayImages.get(image);
  if (known === undefined) dayImages.set(image, known = image.replace(/#[0-9a-f]{3,8}/gi, lightColor));
  return known;
}

const solid = (hex: string, a: number) => (a < 1 ? hex + two(a * 255).toUpperCase() : hex);

function fill(c: Rgba, base: string): string | undefined {
  const known = fills[base];
  if (known && c.a >= 0.35) return solid(known, c.a);
  const { h, s, l } = toHsl(c);
  if (c.a < 0.35) {
    if (l < 0.3 && c.a < 0.25) return fromHsl(262, 0.5, 0.92, Math.min(0.22, c.a * 1.25));
    // Işıltı: açık zeminde seçilmeyen beyaz, koyu zeminde gri leke olur.
    return l > 0.8 && c.a > 0.1 ? toHex({ ...c, a: c.a * 0.5 }) : undefined;
  }
  if (luminance(c) < 0.55 && l < 0.8) {
    // Kapkara dolgu koyu sayfada kaybolur: bir ton açılır. Perdeler (saydam siyah) ve orta tonlar kalır.
    return l < 0.16 && c.a > 0.95 ? fromHsl(h, Math.min(s, 0.45), l + 0.09, c.a) : undefined;
  }
  // Ne kadar açıksa o kadar koyu; renkli pastel rengini korur, soluk beyaz lavanta gecesine karışır.
  const pale = s * (1 - Math.abs(2 * l - 1)) < 0.045;
  return fromHsl(pale ? 260 : h, pale ? 0.32 : Math.min(0.42, 0.2 + s * 0.24), Math.min(0.26, 0.115 + (1 - l) * 1.05), c.a);
}
function text(c: Rgba, base: string): string | undefined {
  const known = texts[base];
  if (known) return solid(known, c.a);
  const { h, s, l } = toHsl(c);
  if (luminance(c) > 0.34) return undefined;
  // Mürekkep tonları (neredeyse siyah) neredeyse beyaz olur; renkli yazı rengini korur.
  if (l < 0.22) return fromHsl(h, Math.min(s, 0.45), 0.95 - l * 0.2, c.a);
  let next = Math.max(0.68, Math.min(0.95, 1 - l * 0.6));
  if (s > 0.35) next = Math.max(0.7, Math.min(0.8, next));
  // Mavi ve mor aynı değerde daha koyu görünür.
  if (s > 0.35 && h > 215 && h < 290) next = Math.max(next, 0.8);
  return fromHsl(h, Math.min(s, 0.9), next, c.a);
}
function line(c: Rgba, base: string): string | undefined {
  const known = lines[base];
  if (known && c.a >= 0.6) return solid(known, c.a);
  const { h, s, l } = toHsl(c);
  if (l > 0.72) {
    // Camın beyaz kenar ışığı karanlıkta ince bir parıltıya iner.
    if (c.a < 0.35) return undefined;
    if (c.a < 1 && s < 0.2) return toHex({ ...c, a: Math.min(0.2, c.a * 0.2) });
    return fromHsl(s < 0.05 ? 260 : h, Math.min(s * 0.5, 0.35), 0.24, c.a);
  }
  if (c.a < 0.5 && l < 0.3) return fromHsl(262, 0.5, 0.92, Math.min(0.22, c.a * 1.1));
  return l < 0.3 ? fromHsl(h, Math.min(s, 0.5), 0.62, c.a) : undefined;
}

const cache: Record<ColorRole, Map<string, string>> = { fill: new Map(), text: new Map(), line: new Map() };
const convert = { fill, text, line };

/** Açık tema rengini karanlık karşılığına çevirir; değişmeyecekse aynısını döndürür. */
export function darkColor(color: string, role: ColorRole): string {
  const chosen = duals.get(color);
  if (chosen !== undefined) return calm(chosen);
  const known = cache[role].get(color);
  if (known !== undefined) return known;
  const parsed = parseColor(color);
  const base = parsed ? toHex({ ...parsed, a: 1 }) : '';
  const result = calm((parsed && parsed.a > 0 ? convert[role](parsed, base) : parsed && role === 'fill' ? clear(parsed) : undefined) ?? color);
  if (cache[role].size > 4000) cache[role].clear();
  cache[role].set(color, result);
  return result;
}
/** Tam saydam beyaz: geçişlerin (gradyan) ucu. Yanındaki renk koyulaşınca bu da koyulaşmalı, yoksa ortada gri bant kalır. */
function clear(c: Rgba) {
  const { l } = toHsl(c);
  if (l < 0.8) return undefined;
  const next = parseColor(fill({ ...c, a: 1 }, toHex({ ...c, a: 1 })) ?? '#1B1429');
  return next ? toHex({ ...next, a: 0 }) : undefined;
}
