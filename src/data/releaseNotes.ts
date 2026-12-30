import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-hikaye-2026-12-30',
  title: 'Yeni rota ekranı ve hikâyeler',
  notes: [
    { icon: 'navigate-outline', title: 'Rota planlamak daha kolay', detail: 'Varışını seç, durakları biz en kısa sıraya dizelim.' },
    { icon: 'aperture-outline', title: 'Hikâyeler yenilendi', detail: 'Yazı, çıkartma, anket ve yer ekle; kimler görmüş bak.' },
    { icon: 'briefcase-outline', title: 'Gezini üç adımda kur', detail: 'Yeri ve günleri seç, planın hazır gelsin.' },
    { icon: 'card-outline', title: 'MüzeKart nerede geçiyor?', detail: 'Müze ve ören yerlerinde artık yazıyor.' },
    { icon: 'storefront-outline', title: 'İşletme hesabı', detail: 'İşletmeni Orvian’da aç, gezginler seni bulsun.' },
  ],
};
