import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id:'orvian-ar-2026-12-17',
  title:'Yenilikler',
  notes:[
    {icon:'shield-checkmark-outline',title:'Daha güvenli hesap',detail:'Şifreni sıfırlayınca diğer bütün cihazlardaki oturumlar kapanır. Ortak gezi, yol bildirimi ve şikâyet tarafındaki açıklar kapatıldı; ortak gezi paylaşılırken bağın kopması düzeltildi.'},
    {icon:'reader-outline',title:'Verilerin hakkında açık bilgi',detail:'KVKK Aydınlatma Metni artık kayıt ekranında ve Ayarlar › Hakkında’da: hangi verinin neden işlendiği ve hakların. Apple ile girdiğin hesabı silince Apple’daki giriş izni de kaldırılır.'},
    {icon:'people-outline',title:'Arkadaşlarla ortak gezi',detail:'Gezi ekranında “Arkadaşlarla planla”ya dokun, arkadaşını ekle: duraklar ve gün notları herkeste aynı anda güncellenir.'},
    {icon:'thumbs-up-outline',title:'Duraklara oy ver',detail:'Beğendiğin durağa 👍 ver; kimin hangi yeri eklediğini de durağın altında görürsün.'},
    {icon:'cube-outline',title:'Sürükleyici 3B görünüm',detail:'Yer kartında “3B gez”e dokun: harita kaybolur, kamera eğilip yerin çevresinde yavaşça döner; 3B binalar, dağlar ve gökyüzü. Gündüz, gün batımı ya da gece ışığını seç. Rota panelindeki ✈ düğmesiyle rotanın üstünden başlangıçtan varışa uçarak geçersin.'},
    {icon:'navigate-outline',title:'Yeni AR yürüyüş',detail:'Ok artık hep birkaç adım önünde süzülür, sen yürüdükçe seninle gider. Dönüşe yaklaşınca köşede kıvrık bir ok ve “Sağa dön · 25 m” tabelası belirir, köşeye gelince ok yeni sokağa geçer. Yerde akan noktalar yolu, son metrelerde bayrak hedefi gösterir.'},
    {icon:'list-outline',title:'Haritada liste',detail:'Haritayı kaydırınca sağdan liste düğmesi gelir: bu alandaki bütün yerler; arama, Yakın / Öne çıkan / A–Z sıralama, sayılı süzgeçler, yön ve uzaklık, satırdan kaydet ve yol tarifi. Karar veremezsen “Şansıma” düğmesi.'},
    {icon:'git-branch-outline',title:'Akan rota çizgisi',detail:'Rota hesaplanınca ve navigasyon başlayınca çizgi, önünde parlak bir uçla başlangıçtan varışa doğru akarak çizilir.'},
    {icon:'speedometer-outline',title:'Daha akıcı',detail:'Listeleri kaydırırken kartlar artık basılmış gibi çökmüyor, ekran daha az yeniden çiziliyor; sekmeler taşmadan, kısa ve yumuşak bir kaymayla geçiyor; sağdan sola sekme sekme dönerken de takılmıyor.'},
    {icon:'sparkles-outline',title:'Canlı dokunuşlar',detail:'Düğmeler basınca yaylanır, küçük düğmeler sallanır; sekmeler arasında sayfalar kayarak geçer, hatalı girişte uyarı sallanır.'},
    {icon:'bed-outline',title:'Otel kipi',detail:'“Oteller”e basınca haritada yalnız oteller kalır, alttaki kartlar da otel olur; üstte kaç konaklama yeri olduğu yazar.'},
    {icon:'compass-outline',title:'Öne Çıkanlar sana göre',detail:'Ana ekrandaki ilk kart artık hep Kapadokya değil: sana en yakın seçki rotası, gün gün değişir.'},
    {icon:'partly-sunny-outline',title:'Yol boyunca hava',detail:'Rotanın her ~45 km\'sinde, oraya varacağın saatteki hava. Kar, buzlanma, sis ve fırtına önceden uyarılır.'},
    {icon:'time-outline',title:'Kalkış saatini seç',detail:'Şimdi, 1 ya da 3 saat sonra veya yarın sabah: varış ve yol havası ona göre hesaplanır.'},
    {icon:'water-outline',title:'Yakıt ve masraf tahmini',detail:'Hıza ve yokuşlara göre litre/kWh ve ₺. Aracını rota panelinden ya da Ayarlar › Aracım\'dan gir.'},
    {icon:'cafe-outline',title:'Mola ve konaklama planı',detail:'Uzun yolda ~2 saatte bir mola şehri, 9 saati aşan yolda geceyi geçireceğin şehir önerilir.'},
    {icon:'trending-up-outline',title:'Yükseklik profili',detail:'Toplam tırmanış, en yüksek nokta; yol üstü şehirlerin saatleri de artık daha doğru.'},
  ],
};
