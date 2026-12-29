import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-harita-2026-12-29',
  title: 'Harita artık daha düzenli',
  notes: [
    { icon: 'text-outline', title: 'İşaretlerin altında adlar', detail: 'Haritaya yaklaşınca yerlerin adı yazar.' },
    { icon: 'albums-outline', title: 'Yeni yer kartları', detail: 'Fotoğraf, bilgi ve düğmeler bir arada.' },
    { icon: 'map-outline', title: 'Çubuklar yerinde kalıyor', detail: 'Haritaya dokununca öneriler kaybolmuyor.' },
    { icon: 'sparkles-outline', title: 'Gerçekten az bilinen yerler', detail: 'Ünlü yerler artık bu listeye girmiyor.' },
    { icon: 'moon-outline', title: 'Karanlık tema sadeleşti', detail: 'Mor yerine sakin gri ve mavi.' },
  ],
};
