import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-kesif-2026-12-30',
  title: 'Yer keşfetmek artık bir an',
  notes: [
    { icon: 'hand-left-outline', title: 'Sisi parmağınla dağıt', detail: 'Gittiğin yerin fotoğrafı sisin altından çıkar.' },
    { icon: 'ribbon-outline', title: 'İlin damgası basılır', detail: 'İlk kez gittiğin il, haritandaki yerine oturur.' },
    { icon: 'navigate-outline', title: 'Yolda rahatsız etmez', detail: 'Navigasyon sürerken yalnız kısa bir bildirim çıkar.' },
  ],
};
