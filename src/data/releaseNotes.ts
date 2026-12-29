import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-plus-2026-12-30',
  title: 'Orvian Plus geliyor',
  notes: [
    { icon: 'star-outline', title: 'Orvian Plus’a göz at', detail: 'Mavi tik, sınırsız soru ve plan, bütün kapaklar: neler geleceğini profilinden gör.' },
    { icon: 'storefront-outline', title: 'Haritada işletmeler', detail: 'Yeni eklenen işletmeler haritaya daha hızlı geliyor.' },
  ],
};
