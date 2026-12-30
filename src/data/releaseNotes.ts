import type { IconName } from '../icons';
import { widgetsAvailable } from '../services/homeWidget';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

const latest: Release = {
  id: 'orvian-rozet-2026-12-30',
  title: 'Yeni rozetler, renkli ikonlar',
  notes: [
    { icon: 'ribbon-outline', title: 'Her hesabın kendi rozeti', detail: 'Onaylı hesaplar, influencerlar ve işletmeler ayrı renkte.' },
    { icon: 'sparkles-outline', title: 'İkonlar canlandı', detail: 'Geziler, profil ve araçlar daha renkli, bulması daha kolay.' },
    { icon: 'people-outline', title: 'Grupların yeni kapakları', detail: 'Dağcılıktan karavana her grubun kendi çizimi var.' },
    { icon: 'storefront-outline', title: 'İşletmene logo ekle', detail: 'Onaylanınca profilinde ve paylaşımlarında görünür.' },
    { icon: 'person-circle-outline', title: 'Giriş daha kısa', detail: 'Doğum tarihi yalnız bir kez sorulur, her girişte değil.' },
  ],
};

/** Widget'lar yalnız yeni derlemede var (33 ve üstü); eski derlemeye uygulama içi güncellemeyle giden aynı kod bundan söz etmez. */
const widgets: Release = {
  id: 'orvian-widget-2026-12-31',
  title: 'Ana ekran widget’ı',
  notes: [
    { icon: 'calendar-outline', title: 'Gezi ve günün yeri', detail: 'Yaklaşan gezin geri sayımıyla, gezin yoksa her gün yeni bir yer.' },
    { icon: 'map-outline', title: 'Gezdiğin iller', detail: '81 ilden gezdiklerin haritada boyanır.' },
    { icon: 'apps-outline', title: 'Kısayollar', detail: 'Tek dokunuşla ara, rota çiz, Orvian’a sor.' },
  ],
};

export const currentRelease: Release = widgetsAvailable ? widgets : latest;
