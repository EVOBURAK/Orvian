import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-nav-prep-v1',
  title: 'Yolculuğa hazır',
  notes: [
    { icon: 'volume-high-outline', title: 'Navigasyon sesi', detail: 'Farklı dillerde bazı anonsların atlanmasına yol açan bir hata giderildi.' },
    { icon: 'briefcase-outline', title: 'Gezi hazırlığı', detail: 'Bavulunu hazırla, günlük bütçeni hesapla.' },
    { icon: 'calendar-outline', title: 'Yılın Özeti', detail: 'Yılın Özeti, Profil ve Geziler’den kaldırıldı.' },
  ],
};
