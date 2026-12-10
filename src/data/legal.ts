/*
 * KULLANIM KOŞULLARI VE GİZLİLİK POLİTİKASI (uygulama içi tam metin, 11 Aralık 2026).
 * Giriş ekranındaki bağlantılar, Ayarlar › Hakkında ve Orvian Plus sayfası bu metinleri `LegalSheet` ile gösterir.
 * Metni değiştirirken `legalUpdated` tarihini de güncelle. Web sürümü: legal/privacy.html.
 */
export type LegalKind = 'terms' | 'privacy';
export type LegalSection = { title: string; paragraphs: string[] };
export type LegalDocument = { title: string; summary: string; sections: LegalSection[] };

export const legalUpdated = '11 Aralık 2026';
export const legalContact = 'iletisim@evocorp.dev';

export const legalDocuments: Record<LegalKind, LegalDocument> = {
  terms: {
    title: 'Kullanım Koşulları',
    summary: 'Orvian’ı kullanarak bu koşulları kabul etmiş olursun. Kısaca: yolda her zaman trafik kurallarına ve tabelalara uy, '
      + 'paylaştıklarından sen sorumlusun, başkalarına saygılı ol. Hesabını istediğin an silebilirsin.',
    sections: [
      { title: '1. Taraflar ve kapsam', paragraphs: [
        'Bu koşullar, Evo Corp (“biz”) tarafından geliştirilen Orvian mobil uygulamasının, test sürümlerinin (TestFlight) ve uygulamanın kullandığı '
          + 'Orvian sunucu hizmetlerinin (topluluk, mesajlaşma, yedekleme, paylaşım linkleri) kullanımını düzenler.',
        'Uygulamayı indirerek, hesap açarak ya da kullanarak bu koşulları ve Gizlilik Politikası’nı kabul etmiş sayılırsın. Kabul etmiyorsan uygulamayı kullanma.',
      ] },
      { title: '2. Hesap', paragraphs: [
        'Orvian’ı kullanmak için Apple, Google ya da e-posta ile hesap açarsın. E-postayla açılan hesaplar, adrese gönderilen 6 haneli kod girilerek doğrulanmadan kullanılamaz.',
        'Hesabına ait bilgilerin doğru olmasından ve şifreni kimseyle paylaşmamaktan sen sorumlusun. Hesabında yetkisiz bir işlem fark edersen bize hemen yaz.',
        'Orvian’ı kullanmak için en az 13 yaşında olmalısın. 18 yaşından küçüksen veli ya da vasinin onayıyla kullanmalısın.',
        'Aynı telefonda birden çok hesap açılabilir; her hesabın gezileri, ziyaretleri ve profili birbirinden ayrı tutulur.',
      ] },
      { title: '3. Harita, rota ve navigasyon', paragraphs: [
        'Harita, yer, rota, hız sınırı, trafik ışığı, hız kamerası ve yol bildirimi bilgileri OpenStreetMap, Wikidata, açık rota servisleri ve diğer '
          + 'kullanıcılardan gelir. Bu bilgiler eksik, eski ya da hatalı olabilir; kesinlikleri garanti edilmez.',
        'Navigasyon yalnızca yardımcıdır. Araç kullanırken trafik kurallarına, yol tabelalarına, işaretlere ve yetkililerin talimatlarına uymak her zaman senin sorumluluğundadır. '
          + 'Sürüş sırasında telefonu elinde kullanma; ayarları araç dururken yap.',
        'Önerilen yolların güvenli, açık ya da aracına uygun olduğunu, yerlerin açık ya da erişilebilir olduğunu garanti etmeyiz. Doğa yürüyüşlerinde ve uzak bölgelerde kendi güvenlik önlemlerini al.',
      ] },
      { title: '4. Paylaştığın içerik', paragraphs: [
        'Akış’ta paylaştığın gönderilerden, fotoğraflardan, yorumlardan, mesajlardan ve yol bildirimlerinden sen sorumlusun. Paylaştığın içeriğin '
          + 'sahibi sen olmaya devam edersin.',
        'İçeriği paylaşarak, seçtiğin kitleye (Herkes ya da Arkadaşlar) gösterilmesi, saklanması ve paylaşım linkleriyle açılabilmesi için bize dünya çapında, '
          + 'ücretsiz ve sınırlı bir kullanım izni verirsin. İçeriği sildiğinde bu izin sona erer.',
        'Başkalarının fotoğrafını ya da kişisel bilgisini izinsiz paylaşma; başkasına ait telif hakkıyla korunan içeriği izinsiz yükleme.',
      ] },
      { title: '5. Topluluk kuralları', paragraphs: [
        'Şunlar yasaktır: hakaret, taciz, tehdit, nefret söylemi; şiddet, cinsel ya da yasa dışı içerik; dolandırıcılık, istenmeyen toplu mesaj (spam) ve reklam; '
          + 'başkası gibi davranmak; yanlış ya da yanıltıcı yol bildirimi vermek; hizmeti bozmaya, aşırı yüklemeye ya da güvenliğini aşmaya çalışmak.',
        'Uygunsuz içeriği ve kişileri uygulama içinden şikâyet edebilir, engelleyebilirsin. Birden çok şikâyet alan içerik kendiliğinden gizlenir. '
          + 'Kurallara uymayan içeriği kaldırma, hesabı kısıtlama ya da kapatma hakkımız saklıdır.',
      ] },
      { title: '6. Mesajlaşma', paragraphs: [
        'Mesajlar yalnızca arkadaşlığı kabul edilmiş kişiler arasında gönderilebilir. Mesajlar ve fotoğraflar uçtan uca şifreli değildir; Orvian sunucusunda saklanır. '
          + 'Hassas bilgilerini (şifre, kart bilgisi, kimlik numarası) mesajla gönderme.',
        'Mesajlaşmayı kötüye kullanmamak için gönderim sınırları uygulanır.',
      ] },
      { title: '7. Orvian Plus ve satın almalar', paragraphs: [
        'Orvian Plus aboneliği App Store (ya da Google Play) üzerinden satılır; ödemeyi, yenilemeyi ve iadeleri ilgili mağaza yönetir. Abonelik, dönem bitmeden en az 24 saat önce '
          + 'iptal edilmezse kendiliğinden yenilenir. Aboneliğini mağaza hesabının ayarlarından yönetebilir ve iptal edebilirsin.',
        'Ücretsiz özellikler ve Plus kapsamı zaman içinde değişebilir; ödediğin dönem boyunca satın aldığın kapsam korunur.',
      ] },
      { title: '8. Reklamlar', paragraphs: [
        'Uygulamada “Reklam” etiketiyle belirtilen tanıtım alanları bulunabilir. Bu alanlar için reklam ağlarıyla kişisel verin paylaşılmaz ve seni takip etmeyiz. '
          + 'Reklamı verilen ürün ya da hizmetlerden reklam veren sorumludur.',
      ] },
      { title: '9. Fikri mülkiyet ve veri lisansları', paragraphs: [
        'Orvian adı, logosu, tasarımı ve yazılımı Evo Corp’a aittir; izinsiz kopyalanamaz, değiştirilemez, tersine mühendislik yapılamaz.',
        'Harita verisi © OpenStreetMap katkıcıları (ODbL), Wikidata verisi CC0, Wikipedia metinleri CC BY-SA, hava durumu Open-Meteo (CC BY 4.0) lisanslarıyla kullanılır. '
          + 'Bu verilerin kaynak gösterimi Ayarlar › Hakkında’da yer alır.',
      ] },
      { title: '10. Hizmetin değişmesi ve kesintiler', paragraphs: [
        'Orvian’ı geliştirmek için özellikleri ekleyebilir, değiştirebilir ya da kaldırabiliriz. Hizmet; bakım, ağ sorunları ya da üçüncü taraf servislerin kesintileri '
          + 'nedeniyle zaman zaman kullanılamayabilir. Kesintisiz ve hatasız çalışacağını garanti etmeyiz.',
        'Uygulamayı güncel tutman gerekir; eski sürümler bazı özellikleri çalıştıramayabilir.',
      ] },
      { title: '11. Sorumluluğun sınırı', paragraphs: [
        'Yürürlükteki hukukun izin verdiği ölçüde Orvian “olduğu gibi” sunulur. Harita, rota ya da kullanıcı içeriğindeki hatalardan, hizmet kesintilerinden ya da '
          + 'üçüncü taraf hizmetlerden doğan dolaylı zararlardan sorumlu değiliz. Bu sınırlama, kasıt ve ağır ihmalden doğan sorumluluğu ve tüketici olarak vazgeçilemeyen haklarını etkilemez.',
      ] },
      { title: '12. Hesabın kapatılması', paragraphs: [
        'Hesabını istediğin an Ayarlar › Hesap › Hesabı sil ile kapatabilirsin; topluluk profilin, gönderilerin, mesajların ve bulut yedeğin sunucudan silinir.',
        'Bu koşulları ciddi ya da tekrarlayan biçimde ihlal edersen hesabını önceden haber vermeden askıya alabilir ya da kapatabiliriz.',
      ] },
      { title: '13. Uygulanacak hukuk', paragraphs: [
        'Bu koşullar Türkiye Cumhuriyeti hukukuna tabidir. Tüketici olarak yerleşim yerindeki tüketici hakem heyetlerine ve tüketici mahkemelerine başvurma hakkın saklıdır.',
      ] },
      { title: '14. Değişiklikler ve iletişim', paragraphs: [
        'Koşulları güncelleyebiliriz; önemli değişiklikleri uygulama içinde bildiririz. Değişiklikten sonra kullanmaya devam etmen yeni koşulları kabul ettiğin anlamına gelir.',
        'Soruların ve bildirimlerin için: ' + legalContact + '.',
      ] },
    ],
  },
  privacy: {
    title: 'Gizlilik Politikası',
    summary: 'Gezilerin, kayıtlı yerlerin ve notların önce telefonunda saklanır; istersen hesabına bağlı bulut yedeğine gider. Akış gönderilerin, mesajların ve '
      + 'topluluk profilin Orvian sunucusunda tutulur. Seni takip etmiyor, verini satmıyor ve reklam ağlarıyla paylaşmıyoruz.',
    sections: [
      { title: '1. Veri sorumlusu', paragraphs: [
        'Orvian, Evo Corp tarafından geliştirilir. Bu politika Orvian uygulamasını, test sürümlerini ve Orvian sunucu hizmetlerini kapsar. Sorular ve talepler için: ' + legalContact + '.',
      ] },
      { title: '2. Hesap bilgileri', paragraphs: [
        'E-posta hesabı: adın, e-posta adresin ve şifrenin tek yönlü (tuzlanmış) özeti telefonunda ve Orvian sunucusunda saklanır. Şifren hiçbir yerde düz metin olarak tutulmaz. '
          + 'Hesap açılışında e-postanı doğrulamak, şifreni sıfırlamak ve giriş yapmak için adrese 6 haneli kodlar gönderilir (noreply@evocorp.dev).',
        'Apple ya da Google ile giriş: kimliğini Apple ya da Google doğrular. Orvian bu hesabın kimliğini, izin verdiğin adını, e-postanı ve profil fotoğrafını alır.',
        'Aynı telefondaki her hesabın verisi ayrı tutulur; bir hesapla girildiğinde diğer hesabın gezileri, ziyaretleri ve profili görünmez.',
      ] },
      { title: '3. Telefonunda saklananlar', paragraphs: [
        'Kayıtlı, gidilen ve planlanan yerler, geziler, rotalar, pasaport damgaları, notlar, tercihler, seçtiğin fotoğrafların kopyaları, ziyaret kaydı için gereken konum noktaları '
          + 've internetsiz çalışma için indirilen harita ile yer önbelleği telefonunda, uygulamanın kendi alanında tutulur.',
        'Bu verileri Ayarlar › Verilerim ve gizlilik bölümünden dışa aktarabilir, hesabını silerek kaldırabilirsin. Uygulamayı silmek de cihazdaki verinin tamamını kaldırır.',
      ] },
      { title: '4. Bulut yedeği', paragraphs: [
        'Yedekleme açıkken uygulama verin ve bu verinin kullandığı fotoğraflar hesabına bağlı olarak Orvian sunucusunda sıkıştırılmış hâlde saklanır; '
          + 'aynı hesapla yeni bir telefonda giriş yaptığında geri yüklenebilir. Yedeği Ayarlar’dan kapatabilir ya da silebilirsin.',
      ] },
      { title: '5. Topluluk, Akış ve mesajlar', paragraphs: [
        'Topluluk profilin (ad, kullanıcı adı, biyografi, profil fotoğrafı), gönderilerin (metin, fotoğraf, konum), yorumların, beğenilerin, arkadaşlıkların, '
          + 'engellediğin kişiler ve şikâyetlerin Orvian sunucusunda saklanır. “Herkes” seçtiğin gönderileri bütün kullanıcılar ve linki alan herkes, “Arkadaşlar” seçtiklerini yalnız arkadaşların görür.',
        'Özel mesajlar ve mesajdaki fotoğraflar, gönderen ve alıcının hesap kimlikleri ve gönderim zamanıyla sunucuda tutulur; yalnız bu iki hesap erişebilir. '
          + 'Mesajlar uçtan uca şifreli değildir; Orvian ekibi mesaj içeriğini yalnızca yasal zorunluluk ya da şikâyet incelemesi gibi durumlarda görüntüleyebilir.',
        'Profilini paylaştığında oluşan link, profil adını, kullanıcı adını, fotoğrafını ve herkese açık gönderi sayını gösterir.',
      ] },
      { title: '6. Konum ve izinler', paragraphs: [
        'Konum: haritada yerini göstermek, yakındaki yerleri bulmak, rota ve navigasyon için. Ekran kilitliyken yalnızca aktif navigasyon sırasında kullanılır.',
        'Fotoğraflar: seçtiğin fotoğrafı gönderiye, mesaja ya da profiline eklemek için. Bildirimler: arkadaşlık, beğeni, yorum, mesaj ve varış bildirimleri için; yalnız sen açarsan istenir.',
        'İzinleri telefonunun ayarlarından istediğin an kapatabilirsin; uygulama açılır, yalnız ilgili özellik çalışmaz.',
      ] },
      { title: '7. Hizmet sağlayıcılar', paragraphs: [
        'Harita (OpenFreeMap), yer verisi (OpenStreetMap Overpass, Wikidata, Wikipedia, Wikimedia Commons), arama (Photon, Nominatim), rota (FOSSGIS OSRM ve Valhalla), '
          + 'hava durumu (Open-Meteo) ve uygulama güncellemeleri (Expo) için yalnızca o özelliğin ihtiyaç duyduğu bilgi (harita bölgesi, arama metni, koordinatlar) gönderilir. '
          + 'Adın, e-postan ya da hesap bilgilerin bu isteklere eklenmez; cihazının IP adresi teknik olarak sağlayıcıya ulaşır.',
        'Orvian sunucusu Cloudflare altyapısında çalışır. Bildirimler Expo ve Apple / Google bildirim servisleri üzerinden, satın almalar Apple / Google ve RevenueCat üzerinden işlenir; kart bilgilerin bize ulaşmaz. '
          + 'Bu sağlayıcıların sunucuları Türkiye dışında (çoğunlukla AB ve ABD) olabilir.',
      ] },
      { title: '8. Reklamlar ve takip', paragraphs: [
        'Uygulamadaki “Reklam” etiketli alanlar reklam ağı kullanmaz; bu alanlar için kişisel verin kimseyle paylaşılmaz.',
        'Seni uygulamalar ve web siteleri arasında takip etmiyoruz, davranış analizi aracı kullanmıyoruz, verini satmıyor ya da kiralamıyoruz.',
      ] },
      { title: '9. Güvenlik', paragraphs: [
        'Sunucu ile bağlantı şifrelidir (HTTPS). Şifreler tek yönlü özetle saklanır, oturum anahtarları telefonun güvenli deposunda tutulur. '
          + 'Kötüye kullanımı önlemek için IP adresin yalnız tuzlanmış özet olarak kısa süre tutulur.',
      ] },
      { title: '10. Saklama süresi', paragraphs: [
        'Sunucudaki profilin, gönderilerin, mesajların ve yedeğin sen silene ya da hesabını silene kadar saklanır. Hesabı sildiğinde hepsi kalıcı olarak silinir. '
          + 'Hikâyeler 24 saat sonra akıştan kalkar; doğrulama kodları 15 dakika geçerlidir; yol bildirimleri türüne göre 30 dakika ile 3 gün arasında silinir.',
      ] },
      { title: '11. Çocuklar', paragraphs: [
        'Orvian 13 yaşından küçük çocuklara yönelik değildir ve bilerek çocuklardan kişisel veri toplamaz.',
      ] },
      { title: '12. Hakların (KVKK ve GDPR)', paragraphs: [
        '6698 sayılı Kişisel Verilerin Korunması Kanunu ve geçerli olduğu durumlarda AB Genel Veri Koruma Tüzüğü kapsamında verilerine erişme, düzeltme, silme, işlemeye itiraz etme '
          + 've taşıma hakların vardır. Bunların çoğunu uygulama içinden kullanabilirsin; diğer talepler için ' + legalContact + ' adresine yaz. '
          + 'Kişisel Verileri Koruma Kurulu’na şikâyette bulunma hakkın saklıdır.',
      ] },
      { title: '13. Değişiklikler', paragraphs: [
        'Bu politikayı güncellersek yürürlük tarihini değiştirir, önemli değişiklikleri uygulama içinde bildiririz.',
      ] },
    ],
  },
};
