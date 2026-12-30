import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-gruplar-2026-12-30',
  title: 'Gruplar, garaj ve yeni Akış',
  notes: [
    { icon: 'people-outline', title: 'Gruplar ve buluşmalar', detail: 'Dağcılar, kampçılar, motorcular: ilgini bul, birlikte yola çık.' },
    { icon: 'car-sport-outline', title: 'Garajın', detail: 'Aracını seç, rengini ver; yakıtını tahmin edelim, haritada o gitsin.' },
    { icon: 'volume-high-outline', title: 'Navigasyon senin dilinde', detail: 'Sesli yönlendirme artık on iki dilde konuşuyor.' },
    { icon: 'paw-outline', title: 'Orvian’ın yeni yüzü', detail: 'Bir gözü mavi, bir gözü kehribar Van kedisi seni bekliyor.' },
  ],
};
