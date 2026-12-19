import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-journey-2026-12-19',
  title: 'Gezi araçları ve yeni keşifler',
  notes: [
    { icon: 'map-outline', title: '81 il meydan okuması', detail: 'Profilinde gezdiğin illeri gör, şehir görevlerini tamamla.' },
    { icon: 'people-outline', title: 'Birlikte gez', detail: 'Geziler’de masrafları böl veya bir arkadaşınla 15 dakika konum paylaş.' },
    { icon: 'navigate-outline', title: 'Park et, yürüyerek devam et', detail: 'Rota ekranında otoparkları ve yol üstündeki durakları gör.' },
    { icon: 'compass-outline', title: 'Gezgin meydanı', detail: 'Akış’ta yerel rehberleri ve etkinlikleri keşfet, paylaşılan rotaları planına ekle.' },
  ],
};
