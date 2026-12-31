import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

const latest: Release = {
  id: 'orvian-plus-2027-01-01',
  title: 'Garajın ve Plus yenilendi',
  notes: [
    { icon: 'car-sport-outline', title: 'Aracına isim ver', detail: 'Garajında adıyla görünür; LPG’li araçlar da eklendi.' },
    { icon: 'water-outline', title: 'Günün yakıt fiyatıyla hesap', detail: 'Benzin, motorin ve LPG için Türkiye ortalaması.' },
    { icon: 'cube-outline', title: '3D gez', detail: 'Tarihî yerlerin gerçek 3D modelleri' },
    { icon: 'sparkles-outline', title: 'Yeni Orvian Plus ekranı', detail: 'Kısa ve net: neyin açıldığını dokunarak gör.' },
  ],
};

export const currentRelease: Release = latest;
const codexRelease: Release = {
  id: 'orvian-nav-prep-v1',
  title: 'Yolculuğa hazır',
  notes: [
    { icon: 'volume-high-outline', title: 'Navigasyon sesi', detail: 'Farklı dillerde bazı anonsların atlanmasına yol açan bir hata giderildi.' },
    { icon: 'briefcase-outline', title: 'Gezi hazırlığı', detail: 'Bavulunu hazırla, günlük bütçeni hesapla.' },
    { icon: 'calendar-outline', title: 'Yılın Özeti', detail: 'Yılın Özeti, Profil ve Geziler’den kaldırıldı.' },
  ],
};
