/*
 * KULLANIM KOŞULLARI, GİZLİLİK POLİTİKASI VE KVKK AYDINLATMA METNİ (uygulama içi tam metin; aydınlatma 19 Aralık 2026).
 * Aynı metinler sunucuda da yayınlanır (/gizlilik, /kosullar, /kvkk, /destek): metni değiştirince
 * `node --experimental-strip-types scripts/build-legal-pages.mjs` çalıştır, sonra sunucuyu yeniden yayınla.
 * Giriş ekranındaki bağlantılar, Ayarlar › Hakkında ve Orvian Plus sayfası bu metinleri `LegalSheet` ile gösterir.
 * Metni değiştirirken `legalUpdated` tarihini de güncelle. Web sürümü: legal/privacy.html.
 */
export type LegalKind = 'terms' | 'privacy' | 'kvkk';
export type LegalSection = { title: string; paragraphs: string[] };
export type LegalDocument = { title: string; summary: string; sections: LegalSection[] };

export const legalUpdated = '17 Aralık 2026';
export const legalContact = 'iletisim@evocorp.dev';
/** Veri sorumlusu (KVKK md. 10). Ticaret unvanı ve açık adres belli olunca buraya yaz; adres boşsa metinde gösterilmez. */
export const legalEntity = 'Evo Corp';
export const legalAddress = '';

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
        'Uygunsuz içeriğe ve taciz eden kullanıcılara hiçbir şekilde tolerans gösterilmez. Uygunsuz içeriği ve kişileri uygulama içinden şikâyet edebilir, '
          + 'engelleyebilirsin; engellediğin kişinin içeriği sana hemen görünmez olur. Küfür ve hakaret içeren metinler gönderilmeden süzülür, birden çok şikâyet '
          + 'alan içerik kendiliğinden gizlenir. Şikâyetler en geç 24 saat içinde incelenir; kurallara uymayan içerik kaldırılır, paylaşan hesap kısıtlanır ya da kapatılır.',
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
        'Uygulamada “Reklam” etiketiyle belirtilen tanıtım alanları bulunabilir. Keşfet bölümünde Google AdMob test reklamları gösterilebilir. '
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
      + 'topluluk profilin Orvian sunucusunda tutulur. Verini satmıyoruz. Test reklamları için Google SDK’sının işlediği bilgiler aşağıda açıklanmıştır.',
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
        'Gezgin meydanında yayımladığın kısa videolar, yerel rehber bilgileri, etkinlikler ve rotalar topluluğa görünür. Rota paylaşımında durakların isim ve koordinatları aktarılır. Özel notların ve plan tarihlerinin kopyası gönderilmez.',
        'Canlı konum paylaşımını başlatırsan sunucu son konumunu en fazla 15 dakika boyunca seçtiğin arkadaşına gösterir. Ekrandan ayrıldığında gönderim durur. Bağlantı kesilirse son nokta en geç 90 saniye sonra gizlenir. Süresi dolan kayıtlar periyodik temizlikte silinir.',
        'Ortak masraflar gezi üyelerine görünür. Etkinlik ve topluluk katılımları, kupon işlemleri ve rezervasyon yönlendirmeleri hesabınla ilişkilendirilir. Rezervasyon ortağına yönlendirme kodu gönderilir. Onaylanan rezervasyonlardan komisyon kazanabiliriz.',
        'Akıllı planlama alanına bir soru girersen soru, şehir ve durak adları yanıt üretmek için sunucuda ve yapılandırılmışsa Cloudflare Workers AI hizmetinde işlenir. Özel bilgileri soruna ekleme.',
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
        'Keşfet ekranında Google AdMob test reklamları yer alabilir. Kişiselleştirilmemiş reklam istenir. Google, reklam sunumu, ölçüm ve kötüye kullanımın önlenmesi için IP adresi, yaklaşık konum, cihaz tanımlayıcıları, reklam etkileşimleri ve tanılama verilerini işleyebilir. Gezi planların ve GPS koordinatların reklam isteğine eklenmez.',
        'Google’ın izin ekranı gerektiğinde gösterilir. Mevcut seçeneklere Ayarlar üzerinden ulaşabilirsin. Google gizlilik politikası https://policies.google.com/privacy adresindedir.',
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
          + 'Kişisel Verileri Koruma Kurulu’na şikâyette bulunma hakkın saklıdır. Ayrıntılar KVKK Aydınlatma Metni’nde.',
      ] },
      { title: '13. Değişiklikler', paragraphs: [
        'Bu politikayı güncellersek yürürlük tarihini değiştirir, önemli değişiklikleri uygulama içinde bildiririz.',
      ] },
    ],
  },
  kvkk: {
    title: 'KVKK Aydınlatma Metni',
    summary: 'Bu metin 6698 sayılı Kişisel Verilerin Korunması Kanunu’nun 10. maddesi gereği; kişisel verilerini kimin, hangi amaçla ve hangi hukuki '
      + 'sebeple işlediğini, kimlere aktardığını ve hakların neler olduğunu anlatır. Yalnızca bilgilendirmedir; onaylaman gerekmez.',
    sections: [
      { title: '1. Veri sorumlusu', paragraphs: [
        'Kişisel verilerin, veri sorumlusu sıfatıyla ' + legalEntity + ' (“Orvian”, “biz”) tarafından işlenir.'
          + (legalAddress ? ' Adres: ' + legalAddress + '.' : '') + ' İletişim: ' + legalContact + '.',
      ] },
      { title: '2. İşlenen kişisel veriler', paragraphs: [
        'Kimlik: adın, kullanıcı adın. İletişim: e-posta adresin. Hesap ve işlem: hesap kimliğin, Apple ya da Google hesap kimliğin, oturum bilgilerin, '
          + 'Orvian Plus abonelik durumun (kart bilgilerin bize ulaşmaz).',
        'Konum: haritada yerini göstermek, yakındaki yerleri bulmak, rota ve navigasyon için cihazının konumu; ziyaret kaydı için tuttuğun konum noktaları; '
          + 'gönderine ya da yol bildirimine eklediğin konum.',
        'Görsel ve içerik: profil fotoğrafın, paylaştığın ve mesajla gönderdiğin fotoğraflar; gönderilerin, yorumların, mesajların, gezilerin ve notların. '
          + 'AR yürüyüşündeki kamera görüntüsü ve hareket sensörü verisi yalnızca telefonunda anlık işlenir; kaydedilmez ve hiçbir yere gönderilmez.',
        'İşlem güvenliği: şifrenin tek yönlü (tuzlanmış) özeti, oturum ve bildirim anahtarları, IP adresinin kısa süre tutulan tuzlanmış özeti, şikâyet ve engelleme kayıtları.',
      ] },
      { title: '3. İşleme amaçları ve hukuki sebepler', paragraphs: [
        'Hesabını açmak, girişini doğrulamak, e-postana doğrulama ve giriş kodu göndermek, hesabını yönetmek: sözleşmenin kurulması ve ifası (KVKK md. 5/2-c).',
        'Harita, yer önerileri, rota, navigasyon, ziyaret kaydı ve gezi planlama: sözleşmenin ifası (md. 5/2-c).',
        'Akış, arkadaşlık, mesajlaşma, paylaşım linkleri ve senin açtığın bulut yedeği: sözleşmenin ifası (md. 5/2-c).',
        'Bildirim göndermek: sözleşmenin ifası (md. 5/2-c); bildirimler ancak telefonunda izin verirsen gönderilir.',
        'Orvian Plus aboneliğini tanımak ve yönetmek: sözleşmenin ifası (md. 5/2-c).',
        'Hizmetin güvenliğini sağlamak; dolandırıcılık, istenmeyen mesaj ve kötüye kullanımı önlemek; şikâyetleri incelemek: temel hak ve özgürlüklerine zarar '
          + 'vermemek kaydıyla meşru menfaatimiz (md. 5/2-f).',
        'Yetkili kurumların yasal taleplerini karşılamak: hukuki yükümlülüğümüz (md. 5/2-ç). Bir hakkın tesisi, kullanılması ya da korunması: md. 5/2-e.',
      ] },
      { title: '4. Toplama yöntemi', paragraphs: [
        'Verilerin; uygulamadaki formlar, Apple ya da Google ile giriş, telefonunun izin verdiğin özellikleri (konum, kamera, fotoğraflar, bildirimler) ve '
          + 'uygulamanın Orvian sunucusuna yaptığı istekler aracılığıyla, elektronik ortamda kısmen otomatik yollarla toplanır.',
      ] },
      { title: '5. Aktarım', paragraphs: [
        'Verilerin, hizmetin çalışması için gereken ölçüde şu hizmet sağlayıcılara aktarılır: Cloudflare (Orvian sunucusu ve veritabanı), Expo (bildirim ve '
          + 'uygulama güncellemeleri), Apple ve Google (giriş, bildirim, ödeme), RevenueCat (abonelik doğrulama), Resend (doğrulama kodu e-postaları). '
          + 'Bu sağlayıcıların sunucuları yurt dışında (çoğunlukla AB ve ABD) bulunduğundan aktarım KVKK’nın 9. maddesine uygun olarak yapılır.',
        'Harita, arama, rota ve hava durumu servislerine (OpenFreeMap, OpenStreetMap, Wikidata, Photon, Nominatim, FOSSGIS, Open-Meteo) yalnızca o işin '
          + 'gerektirdiği harita bölgesi, arama metni ya da koordinat gönderilir; adın, e-postan ve hesap bilgilerin gönderilmez.',
        'Verilerin, yasal zorunluluk hâlinde yetkili kamu kurum ve kuruluşlarıyla ve yargı mercileriyle paylaşılabilir. Verilerini satmayız. Google AdMob test reklamlarında cihaz ve bağlantı verileri Google tarafından yurt dışında işlenebilir. Ayrıntılar Gizlilik Politikası’nın reklam bölümündedir.',
      ] },
      { title: '6. Saklama süresi', paragraphs: [
        'Verilerin hesabın açık olduğu sürece saklanır; hesabını sildiğinde sunucudaki profilin, gönderilerin, mesajların ve yedeğin kalıcı olarak silinir. '
          + 'Doğrulama kodları 15 dakika, hikâyeler 24 saat, yol bildirimleri türüne göre 30 dakika ile 3 gün arasında tutulur.',
      ] },
      { title: '7. Hakların (KVKK md. 11)', paragraphs: [
        'Kişisel verilerinin işlenip işlenmediğini öğrenme; işlenmişse buna ilişkin bilgi isteme; işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme; '
          + 'yurt içinde ya da yurt dışında aktarıldığı üçüncü kişileri bilme; eksik ya da yanlış işlenmişse düzeltilmesini isteme; KVKK md. 7’deki şartlar '
          + 'çerçevesinde silinmesini ya da yok edilmesini isteme; bu işlemlerin verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme; münhasıran otomatik '
          + 'sistemlerle analiz edilmesi sonucu aleyhine bir sonuç çıkmasına itiraz etme; kanuna aykırı işleme nedeniyle zarara uğrarsan zararın giderilmesini isteme hakların vardır.',
      ] },
      { title: '8. Başvuru', paragraphs: [
        'Haklarını kullanmak için uygulamada kayıtlı e-posta adresinden ' + legalContact + ' adresine yazabilirsin. Başvurun en geç 30 gün içinde ücretsiz '
          + 'sonuçlandırılır. Verilerini indirmek ve hesabını silmek için Ayarlar › Verilerim ve gizlilik ile Ayarlar › Hesap › Hesabı sil’i de kullanabilirsin. '
          + 'Başvurun reddedilir ya da cevaplanmazsa Kişisel Verileri Koruma Kurulu’na şikâyette bulunabilirsin.',
      ] },
    ],
  },
};
