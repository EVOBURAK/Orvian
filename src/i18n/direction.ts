import AsyncStorage from '@react-native-async-storage/async-storage';
import { DevSettings, I18nManager, StyleSheet } from 'react-native';

/*
 * SAĞDAN SOLA DÜZEN (29 Aralık 2026, Arapça). App.tsx bu dosyayı ilk sırada içe aktarır: aşağıdaki düzeltmeler stiller
 * kurulmadan önce yapılmalı. Yön yerel tarafta tutulur ve yalnız uygulama yeniden başlayınca değişir (matchDirection).
 *
 * React Native sağdan sola düzende satırları, left/right, marginLeft gibi değerleri ve metin hizasını kendisi aynalar.
 * Kendisinin aynalamadıkları ve burada bir kez yapılanlar: ok simgeleri, Arapça harfleri koparan harf aralığı, Arapça harfi
 * olmayan Zodiak başlıklar. Elle yazılan yatay hareketlerde (translateX, dx, sayfa kaydırma) `flow` ve `railX` kullanılır.
 */
export const isRTL = I18nManager.isRTL;
/** Yatay harekette ileri yön: soldan sağa 1, sağdan sola -1. `translateX: ileri * flow`, `dx * flow`. */
export const flow = isRTL ? -1 : 1;

/**
 * Yatay kaydırma konumu. React Native konumu her zaman içeriğin sol kenarından ölçer; sağdan sola düzende ilk öğe en sağdadır.
 * Baştan uzaklığı sol konuma, sol konumu baştan uzaklığa çevirir (kendi tersi). `content`: içeriğin, `view`: görünen genişlik.
 */
export function railX(x: number, content: number, view: number) {
  return isRTL ? Math.max(0, content - view - x) : x;
}

/** İşaretli sayı, saat, kod gibi soldan sağa okunan parça; yön işareti olmadan Arapça satırda "+4" "4+" görünür. */
export function ltr(text: string) { return isRTL ? '\u200E' + text + '\u200E' : text; }
/** Yalnız rakamdan oluşan aralık ("09:00–12:00"): satır sağdan başlar, önce gelen değer sağda kalır. */
export function rtlRange(text: string) { return isRTL ? '\u200F' + text : text; }

/**
 * Yoldaki gerçek sol/sağı gösteren simge (dönüş oku): ok simgeleri Arapçada aynalandığından öbür yönün adı verilir ki
 * ekranda yine istenen yön çıksın.
 */
export function physicalIcon<T extends string>(name: T): T {
  if (!isRTL) return name;
  return (/-back/.test(name) && name !== 'return-down-back' ? name.replace('-back', '-forward') : name.replace(/^(chevron|arrow|caret)-forward/, '$1-back')) as T;
}

function mirrorArrows() {
  const glyphs = require('@react-native-vector-icons/ionicons/glyphmaps/Ionicons.json') as Record<string, number>;
  const swap = (a: string, b: string) => { const first = glyphs[a]; if (first && glyphs[b]) { glyphs[a] = glyphs[b]; glyphs[b] = first; } };
  for (const tail of ['', '-outline', '-sharp', '-circle', '-circle-outline', '-circle-sharp']) {
    for (const arrow of ['chevron', 'arrow', 'caret']) swap(arrow + '-back' + tail, arrow + '-forward' + tail);
    swap('arrow-undo' + tail, 'arrow-redo' + tail);
  }
  // "return-down-back" navigasyonda U dönüşüdür, yerinde kalır; yanıt oku onun çizimini alır.
  glyphs['return-down-forward'] = glyphs['return-down-back'];
}

type TextLook = { letterSpacing?: number; fontFamily?: string; fontWeight?: string; fontStyle?: string };
/** Geniş aralık (≥ 3) yalnız doğrulama kodundaki rakamlarda var, o kalır. */
function readable<T>(style: T): T {
  const look = style as TextLook | null;
  if (!look || typeof look !== 'object') return style;
  const spaced = typeof look.letterSpacing === 'number' && look.letterSpacing !== 0 && Math.abs(look.letterSpacing) < 3;
  const serif = typeof look.fontFamily === 'string' && look.fontFamily.startsWith('Zodiak');
  if (!spaced && !serif) return style;
  const { fontFamily, ...rest } = look;
  return {
    ...rest, ...(spaced ? { letterSpacing: 0 } : null),
    ...(serif ? { fontWeight: fontFamily === 'Zodiak-Bold' ? '700' : '500' } : fontFamily ? { fontFamily } : null),
  } as T;
}
function openText() {
  const sheet = StyleSheet as { create: (styles: Record<string, unknown>) => Record<string, unknown> };
  const create = sheet.create;
  sheet.create = (styles) => create(Object.fromEntries(Object.entries(styles).map(([name, style]) => [name, readable(style)])));
}
if (isRTL) { mirrorArrows(); openText(); }

const TRIED_KEY = 'roamly.direction.tried.v1';
const pause = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

async function restart() {
  try {
    const { reloadAppAsync } = require('expo') as typeof import('expo');
    await reloadAppAsync('Dil yönü değişti');
  } catch { DevSettings.reload?.(); }
}

/**
 * Ekranın yönü dilinkiyle aynı değilse yönü ayarlayıp uygulamayı yeniden başlatır. Dönerse çizim sürebilir demektir: yön ya
 * zaten doğrudur ya da bu telefonda değiştirilemiyordur. Aynı yön için art arda ikinci kez denenmez, sonsuz döngü olmaz.
 */
export async function matchDirection(rtl: boolean) {
  if (rtl === I18nManager.isRTL) { void AsyncStorage.removeItem(TRIED_KEY).catch(() => undefined); return; }
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  const want = rtl ? 'rtl' : 'ltr';
  // Deneme yazılamıyorsa döngüyü önleyecek kayıt da yoktur: yeniden başlatma, yön bir sonraki açılışta düzelir.
  const allowed = await AsyncStorage.getItem(TRIED_KEY).then((tried) => tried === want ? false : AsyncStorage.setItem(TRIED_KEY, want).then(() => true)).catch(() => false);
  if (!allowed) return;
  await restart();
  await pause(4_000);
}
