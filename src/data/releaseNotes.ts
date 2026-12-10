import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: '2026-12-11-hesaplar',
  title: 'Bu sürümde neler var',
  notes: [
    { icon: 'people-outline', title: 'Her hesap kendi verisiyle', detail: 'Aynı telefonda başka hesapla girince geziler ve profil ayrı kalır.' },
    { icon: 'mail-unread-outline', title: 'E-posta doğrulama kodu', detail: 'Yeni hesaplar e-postaya gelen 6 haneli kodla açılır.' },
    { icon: 'newspaper-outline', title: 'Paylaşım detay sayfası', detail: 'Gönderiye dokun: fotoğraf, metin, beğeni ve yorumlar tek sayfada. Çift paylaşım düzeldi.' },
    { icon: 'chatbubbles-outline', title: 'Mesajlar tam ekran', detail: 'Sohbetler kendi sayfasında; profil linkleri Orvian’da açılır.' },
  ],
};
