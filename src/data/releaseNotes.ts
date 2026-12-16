import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id:'orvian-tripplan-2026-12-15d',
  title:'Yenilikler',
  notes:[
    {icon:'partly-sunny-outline',title:'Yol boyunca hava',detail:'Rotanın her ~45 km\'sinde, oraya varacağın saatteki hava. Kar, buzlanma, sis ve fırtına önceden uyarılır.'},
    {icon:'time-outline',title:'Kalkış saatini seç',detail:'Şimdi, 1 ya da 3 saat sonra veya yarın sabah: varış ve yol havası ona göre hesaplanır.'},
    {icon:'water-outline',title:'Yakıt ve masraf tahmini',detail:'Hıza ve yokuşlara göre litre/kWh ve ₺. Aracını rota panelinden ya da Ayarlar › Aracım\'dan gir.'},
    {icon:'cafe-outline',title:'Mola ve konaklama planı',detail:'Uzun yolda ~2 saatte bir mola şehri, 9 saati aşan yolda geceyi geçireceğin şehir önerilir.'},
    {icon:'trending-up-outline',title:'Yükseklik profili',detail:'Toplam tırmanış, en yüksek nokta; yol üstü şehirlerin saatleri de artık daha doğru.'},
  ],
};
