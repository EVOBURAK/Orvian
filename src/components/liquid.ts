import type { ViewStyle } from 'react-native';
import { dual, dualImage, pin } from '../appearance/darkColors';

/*
 * SIVI CAM DÜĞMELER (28 Aralık 2026, kullanıcı: "çoğu yere liquid glass'ı uygula; butonlardır, onlardır, bunlardır").
 * Düğme düz renkli kutu değil, cam damla: üstten ışık alır, üst yarısında parıltı, altında koyulaşma, kenarında parlak
 * çizgi ve altında kendi renginde gölge. Buradaki tonlar yalnız stildir (ek görünüm, canlı bulanıklık yok): Android'de,
 * eski iOS'ta ve bir camın içindeki düğmelerde kullanılır. iOS 26'da `ButtonMaterial` (Glass.tsx) gerçek Liquid Glass kurar.
 * Küçük çip ve rozetler stili doğrudan yayar: `{ ...liquid.primary }`.
 * Yazının durduğu yerde ölçülen en düşük kontrast: primary üstünde beyaz 5,9:1 · danger 4,8:1 · quiet üstünde mor 7,8:1 ·
 * selected üstünde mor 6,4:1.
 */
const shine = 'linear-gradient(180deg, #FFFFFF57 0%, #FFFFFF24 14%, #FFFFFF14 46%, #FFFFFF00 60%, #1C10352B 100%)';

export const liquid = {
  /** Ana eylem: marka moru. */
  primary: { backgroundColor: '#5B32B1', experimental_backgroundImage: shine, borderWidth: 1, borderColor: '#FFFFFF4D', boxShadow: '0px 6px 16px #522AA23D' },
  /** İkincil eylem ve simge düğmesi: açık, hafif lavanta cam. */
  quiet: { backgroundColor: dual('#F6F1FF', '#34284F'), experimental_backgroundImage: dualImage('linear-gradient(180deg, #FFFFFF 0%, #FFFFFFB3 22%, #FFFFFF4D 55%, #DCCEF859 100%)',
    'linear-gradient(180deg, #FFFFFF2B 0%, #FFFFFF12 20%, #FFFFFF08 55%, #00000026 100%)'), borderWidth: 1, borderColor: dual('#DDD0F5', '#FFFFFF29'), boxShadow: '0px 3px 10px #3A1F7A17' },
  /** Seçili ya da açık durum: lavanta cam. */
  selected: { backgroundColor: dual('#E6DAFC', '#4B3780'), experimental_backgroundImage: dualImage('linear-gradient(180deg, #FFFFFFD9 0%, #FFFFFF5C 24%, #FFFFFF00 62%, #BFA5F03D 100%)',
    'linear-gradient(180deg, #FFFFFF38 0%, #FFFFFF17 20%, #FFFFFF08 55%, #0000001F 100%)'), borderWidth: 1, borderColor: dual('#C7B1F1', '#B79BFF66'), boxShadow: '0px 3px 10px #522AA21F' },
  /** Fotoğraf ve koyu harita üstünde, beyaz simge için. */
  dark: { backgroundColor: pin('#241844D9'), experimental_backgroundImage: 'linear-gradient(180deg, #FFFFFF3D 0%, #FFFFFF1A 18%, #FFFFFF0A 55%, #00000026 100%)',
    borderWidth: 1, borderColor: '#FFFFFF3D', boxShadow: '0px 4px 14px #00000033' },
  /** Geri alınamayan ya da durduran eylem. */
  danger: { backgroundColor: '#B92A36', experimental_backgroundImage: shine, borderWidth: 1, borderColor: '#FFFFFF4D', boxShadow: '0px 6px 16px #B4232E3D' },
} as const satisfies Record<string, ViewStyle>;

export type ButtonTone = keyof typeof liquid;
