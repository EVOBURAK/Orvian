import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

const latest: Release = {
  id: 'orvian-yol-tarifi-2027-01-01',
  title: 'Yol tarifi baştan yapıldı',
  notes: [
    { icon: 'navigate-outline', title: 'Yeni Yol Tarifi ekranı', detail: 'Rotalar yana kayar, süreler haritada yazar.' },
    { icon: 'swap-vertical', title: 'Durakları sürükle', detail: 'Başlangıç, durak ve varışın sırasını değiştir.' },
    { icon: 'volume-high-outline', title: 'Navigasyon sesi', detail: 'Bazı dillerde atlanan anonslar düzeldi.' },
    { icon: 'briefcase-outline', title: 'Gezi hazırlığı', detail: 'Bavulunu hazırla, günlük bütçeni hesapla.' },
    { icon: 'people-outline', title: 'Gruplar yenilendi', detail: 'Paylaşımlar ve buluşmalar daha derli toplu.' },
  ],
};

export const currentRelease: Release = latest;
