import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-ferah-2026-12-30',
  title: 'Daha ferah, daha kullanışlı',
  notes: [
    { icon: 'color-palette-outline', title: 'Aydınlık tema yenilendi', detail: 'Mor yerine sakin bir mavi; yazılar ve düğmeler daha rahat seçiliyor.' },
    { icon: 'options-outline', title: 'Ayarlar baştan düzenlendi', detail: 'Aradığını hemen bulacağın sade başlıklar: uygulama, yolculuk, gizlilik ve destek.' },
    { icon: 'sparkles-outline', title: 'Yolda nerede durayım?', detail: 'Orvian’a sor, gittiğin yolun üstündeki yerleri önersin; seçtiklerini rotana eklesin.' },
    { icon: 'git-compare-outline', title: 'Arkadaşınla il kapışması', detail: 'Profilinde sen kaç il gezmişsin, arkadaşın kaç il, kim önde görürsün.' },
  ],
};
