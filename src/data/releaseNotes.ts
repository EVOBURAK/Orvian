import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-kapisma-2026-12-30',
  title: 'Arkadaşınla il kapışması',
  notes: [
    { icon: 'git-compare-outline', title: 'İki harita yan yana', detail: 'Profilinde sen kaç il gezmişsin, arkadaşın kaç il, kim önde görürsün.' },
    { icon: 'people-outline', title: 'Arkadaşın buraya gitmiş mi?', detail: 'Yer kartında oraya giden arkadaşların ve hangi ay gittikleri yazar.' },
    { icon: 'lock-closed-outline', title: 'Paylaşmak senin elinde', detail: 'Sen açmadan hiçbir ziyaretin paylaşılmaz; istediğin an kapatır, sunucudan silersin.' },
  ],
};
