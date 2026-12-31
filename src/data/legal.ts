/*
 * KULLANIM KOŞULLARI, GİZLİLİK POLİTİKASI VE KVKK AYDINLATMA METNİ (uygulama içi tam metin; aydınlatma 19 Aralık 2026).
 * İngilizcesi legalEn.ts'te (Türkçe dışındaki bütün diller onu gösterir): burada değişen her şeyi orada da değiştir.
 * Aynı metinler sunucuda da yayınlanır (/gizlilik, /kosullar, /kvkk, /destek ve İngilizceleri): metni değiştirince
 * `node --experimental-strip-types scripts/build-legal-pages.mjs` çalıştır, sonra sunucuyu yeniden yayınla.
 * Giriş ekranındaki bağlantılar, Ayarlar › Hakkında ve Orvian Plus sayfası bu metinleri `LegalSheet` ile gösterir.
 * Metni değiştirirken `legalUpdated` tarihini de güncelle. (legal/privacy.html ilk sürümden kalma, kullanılmıyor.)
 */
export type LegalKind = 'terms' | 'privacy' | 'kvkk';
export type LegalSection = { title: string; paragraphs: string[] };
export type LegalDocument = { title: string; summary: string; sections: LegalSection[] };

export const legalUpdated = '30 Aralık 2026';
export const legalContact = 'iletisim@evocorp.dev';
/** Veri sorumlusu (KVKK md. 10). Ticaret unvanı ve açık adres belli olunca buraya yaz; adres boşsa metinde gösterilmez. */
export const legalEntity = 'Evo Corp';
export const legalAddress = '';
/**
 * Hesap (topluluk, mesajlaşma) için en küçük yaş. 1 Kasım 2026'da yürürlüğe giren yönetmelik (Resmî Gazete 33396) sosyal ağın
 * 15 yaşından küçüklere kapalı olmasını, 15–18 yaşa ise ebeveyn araçlı ayrı bir hizmet sunulmasını istiyor. O hizmet
 * hazır olmadığı için sınır 18; keşif, harita ve rota üye olmadan her yaşa açık (services/accountGate.ts).
 */
export const accountMinAge = 18;

export const legalDocuments: Record<LegalKind, LegalDocument> = {
  terms: {
    title: 'Kullanım Koşulları',
    summary: 'Orvian’ı kullanarak bu koşulları kabul etmiş olursun. Kısaca: yolda her zaman trafik kurallarına ve tabelalara uy, '
      + 'paylaştıklarından sen sorumlusun, başkalarına saygılı ol. Hesabını istediğin an silebilirsin.',
    sections: [
      { title: '1. Taraflar ve kapsam', paragraphs: [
        'Bu koşullar, Evo Corp (“biz”) tarafından geliştirilen Orvian mobil uygulamasının ve uygulamanın kullandığı '
          + 'Orvian sunucu hizmetlerinin (topluluk, mesajlaşma, yedekleme, paylaşım linkleri) kullanımını düzenler.',
        'Uygulamayı indirerek, hesap açarak ya da kullanarak bu koşulları kabul etmiş sayılırsın. Kabul etmiyorsan uygulamayı kullanma. '
          + 'Verilerini nasıl işlediğimizi Gizlilik Politikası anlatır.',
      ] },
      { title: '2. Hesap', paragraphs: [
        'Üye olmadan yerleri ve haritayı gezebilir, rota çıkarabilir ve sınırlı sayıda navigasyon başlatabilirsin. Kaydetme, gezi planı, Akış, arkadaşlık, mesajlaşma, yapay zekâ yanıtları ve bulut yedeği için Apple, Google ya da '
          + 'e-posta ile hesap açarsın. E-postayla açılan hesaplar, adrese gönderilen 6 haneli kod girilerek doğrulanmadan kullanılamaz.',
        'Hesabına ait bilgilerin doğru olmasından ve şifreni kimseyle paylaşmamaktan sen sorumlusun. Hesabında yetkisiz bir işlem fark edersen bize hemen yaz.',
        'Hesap açmak için ' + accountMinAge + ' yaşını doldurmuş olmalısın. Daha küçüksen uygulamayı veli ya da vasinin bilgisiyle, üye olmadan kullanabilirsin.',
        'Aynı telefonda birden çok hesap açılabilir; her hesabın gezileri, ziyaretleri ve profili birbirinden ayrı tutulur.',
      ] },
      { title: '3. Harita, rota ve navigasyon', paragraphs: [
        'Harita, yerler, rotalar ve navigasyon Türkiye’yi kapsar. Harita, yer, rota, hız sınırı, trafik ışığı, hız kamerası ve yol bildirimi bilgileri OpenStreetMap, Wikidata, açık rota servisleri ve diğer '
          + 'kullanıcılardan gelir. Bu bilgiler eksik, eski ya da hatalı olabilir; kesinlikleri garanti edilmez.',
        'Navigasyon yalnızca yardımcıdır. Araç kullanırken trafik kurallarına, yol tabelalarına, işaretlere ve yetkililerin talimatlarına uymak her zaman senin sorumluluğundadır. '
          + 'Sürüş sırasında telefonu elinde kullanma; ayarları araç dururken yap.',
        'Önerilen yolların güvenli, açık ya da aracına uygun olduğunu, yerlerin açık ya da erişilebilir olduğunu garanti etmeyiz. Doğa yürüyüşlerinde ve uzak bölgelerde kendi güvenlik önlemlerini al.',
      ] },
      { title: '4. Paylaştığın içerik', paragraphs: [
        'Paylaştığın gönderilerden, fotoğraflardan, yorumlardan, mesajlardan ve yol bildirimlerinden sen sorumlusun. Paylaştığın içeriğin '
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
        'İçeriğin kaldırılır ya da hesabın kısıtlanırsa gerekçesini öğrenmek ve yeniden incelenmesini istemek için ' + legalContact + ' adresine yazabilirsin.',
      ] },
      { title: '6. Mesajlaşma', paragraphs: [
        'Mesajlar yalnızca arkadaşlığı kabul edilmiş kişiler arasında gönderilebilir. Mesajlar, fotoğraflar ve sesli mesajlar uçtan uca şifreli değildir; Orvian sunucusunda saklanır. '
          + 'Hassas bilgilerini (şifre, kart bilgisi, kimlik numarası) mesajla gönderme.',
        'Gönderdiğin mesajı geri alabilirsin; geri alınan mesaj iki tarafın ekranından da kalkar. Karşı taraf mesajı daha önce şikâyet ettiyse bir kopyası inceleme bitene kadar saklanır.',
        'Mesajlaşmayı kötüye kullanmamak için gönderim sınırları uygulanır.',
        'Gruplar ve buluşmalar kullanıcılar tarafından kurulur ve düzenlenir; Orvian buluşmaların düzenleyicisi değildir. Buluşmaya kendi kararınla katılırsın: '
          + 'ilk buluşmaları kalabalık, herkese açık yerlerde yap, nereye gittiğini bir yakınına söyle, doğa sporlarında yeterli ekipman ve deneyim olmadan yola çıkma.',
      ] },
      { title: '7. Orvian Plus ve satın almalar', paragraphs: [
        'Orvian Plus aboneliği satışa sunulduğunda uygulamayı indirdiğin mağaza üzerinden satılır; ödemeyi, yenilemeyi ve iadeleri mağaza yönetir. Abonelik, dönem bitmeden en az 24 saat önce '
          + 'iptal edilmezse kendiliğinden yenilenir. Aboneliğini mağaza hesabının ayarlarından yönetebilir ve iptal edebilirsin.',
        'Planda ücretsiz deneme varsa süresi ve sonrasında ödenecek tutar onaydan önce gösterilir. Deneme bitmeden en az 24 saat önce iptal etmezsen seçtiğin plan başlar ve ücreti alınır. Deneme her mağaza hesabında bir kez kullanılabilir.',
        'Ücretsiz özellikler ve Plus kapsamı zaman içinde değişebilir; ödediğin dönem boyunca satın aldığın kapsam korunur.',
      ] },
      { title: '8. Reklamlar', paragraphs: [
        'Uygulamada “Reklam” ya da “Sponsorlu” etiketiyle belirtilen tanıtım alanları bulunabilir. '
          + 'Reklamı verilen ürün ya da hizmetlerden reklam veren sorumludur.',
      ] },
      { title: '9. Fikri mülkiyet ve veri lisansları', paragraphs: [
        'Orvian adı, logosu, tasarımı ve yazılımı Evo Corp’a aittir; izinsiz kopyalanamaz, değiştirilemez, tersine mühendislik yapılamaz.',
        'Harita verisi © OpenStreetMap katkıcıları (ODbL), Wikidata verisi CC0, Wikipedia metinleri CC BY-SA, hava durumu Open-Meteo (CC BY 4.0) lisanslarıyla kullanılır. '
          + '3D modeller Sketchfab’de, yazarlarının Creative Commons Atıf (CC BY 4.0 ve CC BY-SA 4.0) izniyle gösterilir; yazarın adı modelin altında yazar. '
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
        'Hesabını istediğin an Ayarlar › Hesap ve profil › Hesabı sil ile kapatabilirsin; topluluk profilin, gönderilerin, mesajların ve bulut yedeğin sunucudan silinir.',
        'Bu koşulları ciddi ya da tekrarlayan biçimde ihlal edersen hesabını önceden haber vermeden askıya alabilir ya da kapatabiliriz.',
      ] },
      { title: '13. Uygulanacak hukuk', paragraphs: [
        'Bu koşullar Türkiye Cumhuriyeti hukukuna tabidir. Tüketici olarak yerleşim yerindeki tüketici hakem heyetlerine ve tüketici mahkemelerine başvurma hakkın saklıdır. '
          + 'Başka bir ülkede yaşıyorsan o ülkenin tüketiciyi koruyan emredici kurallarından da yararlanırsın.',
      ] },
      { title: '14. App Store ve Google Play', paragraphs: [
        'Bu koşullar seninle Evo Corp arasındadır; Apple ya da Google tarafı değildir. Uygulamadan, içeriğinden ve desteğinden Evo Corp sorumludur. '
          + 'Uygulamayı App Store’dan indirdiysen Apple’ın standart lisans sözleşmesi de geçerlidir: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
      ] },
      { title: '15. Değişiklikler ve iletişim', paragraphs: [
        'Koşulları güncelleyebiliriz; önemli değişiklikleri uygulama içinde bildiririz. Değişiklikten sonra kullanmaya devam etmen yeni koşulları kabul ettiğin anlamına gelir. '
          + 'Kabul etmiyorsan kullanmayı bırakıp hesabını silebilirsin.',
        'Soruların, bildirimlerin ve yetkili kurumlar için iletişim: ' + legalContact + '. Türkçe ya da İngilizce yazabilirsin.',
      ] },
    ],
  },
  privacy: {
    title: 'Gizlilik Politikası',
    summary: 'Gezilerin, kayıtlı yerlerin ve notların önce telefonunda saklanır; hesabın varsa kapatabileceğin bir bulut yedeğine de gider. Akış gönderilerin, mesajların ve '
      + 'topluluk profilin Orvian sunucusunda tutulur. Verini satmıyoruz ve seni başka uygulamalarda takip etmiyoruz.',
    sections: [
      { title: '1. Veri sorumlusu', paragraphs: [
        'Orvian, Evo Corp tarafından geliştirilir. Bu politika Orvian uygulamasını ve Orvian sunucu hizmetlerini kapsar. Sorular ve talepler için: ' + legalContact + '.',
      ] },
      { title: '2. Hesap bilgileri', paragraphs: [
        'Üye olmadan: hesap bilgin yoktur; ayarların ve varsa kayıtların yalnızca telefonunda durur. Sonradan hesap açarsan bu kayıtlar hesabına geçer.',
        'E-posta hesabı: adın, e-posta adresin ve şifrenin tek yönlü (tuzlanmış) özeti telefonunda ve Orvian sunucusunda saklanır. Şifren hiçbir yerde düz metin olarak tutulmaz. '
          + 'Hesap açılışında e-postanı doğrulamak, şifreni sıfırlamak ve giriş yapmak için adrese 6 haneli kodlar gönderilir (noreply@evocorp.dev).',
        'Apple ya da Google ile giriş: kimliğini Apple ya da Google doğrular. Orvian bu hesabın kimliğini, izin verdiğin adını, e-postanı ve profil fotoğrafını alır.',
        'Yaş: hesap açarken doğum tarihin sorulur ve yalnızca telefonunda kontrol edilir. Tarih kaydedilmez, sunucuya gönderilmez. Yalnızca yaş sınırını geçtiğin bilgisi (evet) telefonunda ve Orvian hesabında tutulur; böylece başka bir telefonda ya da uygulamayı yeniden kurunca tekrar sorulmaz.',
        'Hesap rozeti: Orvian ekibi hesabına “onaylı hesap” ya da “influencer” rozeti verebilir. Rozet adının yanında herkese görünür; kaldırılmasını istediğin zaman isteyebilirsin.',
        'Aynı telefondaki her hesabın verisi ayrı tutulur; bir hesapla girildiğinde diğer hesabın gezileri, ziyaretleri ve profili görünmez.',
      ] },
      { title: '3. Telefonunda saklananlar', paragraphs: [
        'Kayıtlı, gidilen ve planlanan yerler, geziler, rotalar, pasaport damgaları, notlar, tercihler, seçtiğin fotoğrafların kopyaları, ziyaret kaydı için gereken konum noktaları '
          + 've internetsiz çalışma için indirilen harita ile yer önbelleği telefonunda, uygulamanın kendi alanında tutulur.',
        'Bu verileri Ayarlar › Verilerim ve gizlilik bölümünden dışa aktarabilir, hesabını silerek kaldırabilirsin. Uygulamayı silmek de cihazdaki verinin tamamını kaldırır.',
      ] },
      { title: '4. Bulut yedeği', paragraphs: [
        'Hesap açtığında otomatik yedek açıktır: uygulama verin ve bu verinin kullandığı fotoğraflar hesabına bağlı olarak Orvian sunucusunda sıkıştırılmış hâlde saklanır; '
          + 'aynı hesapla yeni bir telefonda giriş yaptığında geri yüklenebilir. Ayarlar › Hesap ve profil’den kapatabilir, sunucudaki yedeği silebilirsin. Üye olmadan yedek alınmaz.',
      ] },
      { title: '5. Topluluk, Akış ve mesajlar', paragraphs: [
        'Gezgin meydanında yayımladığın yerel rehber bilgileri, etkinlikler ve rotalar topluluğa görünür. Rota paylaşımında durakların isim ve koordinatları aktarılır. Özel notların ve plan tarihlerinin kopyası gönderilmez.',
        'Canlı konum paylaşımını başlatırsan sunucu son konumunu en fazla 15 dakika boyunca seçtiğin arkadaşına gösterir. Ekrandan ayrıldığında gönderim durur. Bağlantı kesilirse son nokta en geç 90 saniye sonra gizlenir. Süresi dolan kayıtlar periyodik temizlikte silinir.',
        'Ortak masraflar gezi üyelerine görünür. Etkinlik ve topluluk katılımları, kupon işlemleri ve rezervasyon yönlendirmeleri hesabınla ilişkilendirilir. Rezervasyon ortağına yönlendirme kodu gönderilir. Onaylanan rezervasyonlardan komisyon kazanabiliriz.',
        'Orvian’a sor: yapay zekâ yanıtlarına izin verirsen sorun, sohbetin son mesajları ve sorduğun yer, şehir ya da durakların adı ile herkese açık bilgileri yanıt üretmek için Orvian sunucusuna '
          + 've oradan yapay zekâ sağlayıcımız Cloudflare’e (Workers AI) gönderilir. Adın, e-postan ve bulunduğun konum gönderilmez; soruların hesabınla ilişkilendirilerek saklanmaz. Sık sorulan soruların '
          + 'yanıtı kısa süre önbellekte tutulur. Sesli sorarsan ses kaydın yalnız yazıya çevrilmek için aynı yoldan gönderilir ve saklanmaz. Sohbet geçmişin yalnız telefonunda durur. '
          + 'İzni Ayarlar › Verilerim ve gizlilik’ten geri alabilirsin. Bir yanıtı bildirirsen o soru ve yanıt incelenmek üzere bize ulaşır.',
        'Topluluk profilin (ad, kullanıcı adı, biyografi, profil fotoğrafı), gönderilerin (metin, fotoğraf, konum), yorumların, beğenilerin, arkadaşlıkların, '
          + 'engellediğin kişiler ve şikâyetlerin Orvian sunucusunda saklanır. “Herkes” seçtiğin gönderileri bütün kullanıcılar ve linki alan herkes, “Arkadaşlar” seçtiklerini yalnız arkadaşların görür. '
          + 'Profilinde Orvian’a hangi ay katıldığın da yazar. '
          + 'Uygulamayı en son ne zaman kullandığın da saklanır: kişi aramasını sıralar ve arkadaşlarına “çevrimiçi” ya da “son görülme” olarak görünür. Bunu mesaj ayarlarından kapatabilirsin.',
        'Gruplar: kurduğun ve katıldığın gruplar, gruptaki rolün, grup paylaşımların, buluşma duyuruların (ad, yer, tarih, açıklama) ve “Geliyorum” yanıtların sunucuda saklanır. '
          + 'Açık grupların paylaşımlarını, buluşmalarını ve üyelerini bütün kullanıcılar, onayla girilen gruplarınkini yalnız üyeler görür; profiline bakan kişi yalnız ikinizin de üyesi olduğu grupları görür. '
          + 'Gruptan ayrıldığında üyeliğin, hesabını sildiğinde grup kayıtların da silinir.',
        'Garaj: aracının bilgileri, kilometresi, yakıt defterin ve sürüş raporun telefonunda kalır. Tüketimi yapay zekâya hesaplatmak istersen, ilk kullanımda iznini alırız; '
          + 'yalnız marka, model, yıl, motor, vites ve yakıt türü Orvian sunucusundan Cloudflare’e (Workers AI) gönderilir.',
        'Ziyaretlerini arkadaşlarına açarsan (İl kapışması ya da Ayarlar › Verilerim ve gizlilik) açtığın iller, gittiğin yerler ve hangi ay gittiğin sunucuda saklanır; yalnız kendi ziyaretlerini paylaşan arkadaşların görür. '
          + 'Gün, saat, anlık konumun ve kendi eklediğin yerler gönderilmez. Kapattığında ya da hesabını sildiğinde bu kayıt sunucudan silinir.',
        'Hikâyeler 24 saat görünür. Hikâyeni kimlerin gördüğünü, beğendiğini ve anketine ne yanıt verdiğini yalnız sen görürsün; sen bir hikâyeye baktığında sahibi de senin gördüğünü bilir. '
          + 'Bu listeler paylaşımdan 48 saat sonra silinir, yalnız ankette verilen toplam oy sayıları kalır. Süresi geçen hikâyelerin arşivinde yalnız sana görünür; öne çıkanlara eklediklerin profilinde '
          + 'hikâyenin kitlesine açık kalır. İstediğin an silebilirsin.',
        'Özel mesajlar, mesajdaki fotoğraflar, sesli mesajlar ve tepkiler, gönderen ve alıcının hesap kimlikleri ve gönderim zamanıyla sunucuda tutulur; yalnız bu iki hesap erişebilir. '
          + 'Yazıştığın arkadaşın, mesajını okuduğunu ve o anda yazdığını görür; okundu bilgisini mesaj ayarlarından kapatabilirsin. '
          + 'Mesajlar uçtan uca şifreli değildir; Orvian ekibi mesaj içeriğini yalnızca yasal zorunluluk ya da şikâyet incelemesi gibi durumlarda görüntüleyebilir.',
        'Profilini paylaştığında oluşan link, profil adını, kullanıcı adını, fotoğrafını ve herkese açık gönderi sayını gösterir.',
      ] },
      { title: '6. Konum ve izinler', paragraphs: [
        'Konum: haritada yerini göstermek, yakındaki yerleri bulmak, rota ve navigasyon için. Ekran kilitliyken yalnızca aktif navigasyon sırasında kullanılır.',
        'Fotoğraflar: seçtiğin fotoğrafı gönderiye, mesaja ya da profiline eklemek için. Bildirimler: arkadaşlık, beğeni, yorum, mesaj ve varış bildirimleri için; yalnız sen açarsan istenir.',
        'Kamera: AR yürüyüşü ve mesaja eklemek için çektiğin fotoğraf için. Mikrofon: yalnız sesli mesaj kaydederken ya da Orvian’a sesli soru sorarken kullanılır. İkisi de o özelliği ilk kullandığında istenir.',
        'Trafik: izin verirsen araçla navigasyon sürerken geçtiğin yaklaşık 220 metrelik bölge, gidiş yönün, ortalama hızın ve yolun hız sınırı Orvian sunucusuna gider. '
          + 'Adın, hesabın ve rotan eklenmez; örnekler en geç iki saat içinde silinir. İzni Ayarlar › Verilerim ve gizlilik’ten geri alabilirsin.',
        'İzinleri telefonunun ayarlarından istediğin an kapatabilirsin; uygulama açılır, yalnız ilgili özellik çalışmaz.',
      ] },
      { title: '7. Hizmet sağlayıcılar', paragraphs: [
        'Harita (OpenFreeMap), yer verisi (OpenStreetMap Overpass, Wikidata, Wikipedia, Wikimedia Commons), arama (Photon, Nominatim), rota (FOSSGIS OSRM ve Valhalla), '
          + 'hava durumu (Open-Meteo) ve uygulama güncellemeleri (Expo) için yalnızca o özelliğin ihtiyaç duyduğu bilgi (harita bölgesi, arama metni, koordinatlar) gönderilir. '
          + 'Adın, e-postan ya da hesap bilgilerin bu isteklere eklenmez; cihazının IP adresi teknik olarak sağlayıcıya ulaşır.',
        '3D gez’e bastığında model Sketchfab’in (Epic Games) sunucusundan, izleme kapalı olarak yüklenir. Bu sırada IP adresin Sketchfab’e ulaşır; adın, hesabın ve konumun gönderilmez.',
        'Orvian sunucusu Cloudflare altyapısında çalışır. Bildirimler Expo ve Apple / Google bildirim servisleri üzerinden, satın almalar Apple / Google ve RevenueCat üzerinden işlenir; kart bilgilerin bize ulaşmaz. '
          + 'Doğrulama e-postaları Resend üzerinden gider. Bu sağlayıcıların sunucuları Türkiye dışında (çoğunlukla AB ve ABD) olabilir.',
      ] },
      { title: '8. Reklamlar ve takip', paragraphs: [
        'Orvian seni başka uygulama ve sitelerde takip etmez, reklam kimliğini toplamaz. “Sponsorlu” içerikler kim olduğuna göre seçilmez. Bir ile ait reklam yalnız o ildeyken ya da o ile bakarken görünür; '
          + 'bu seçimi telefonun yapar, konumun bunun için hiçbir yere gönderilmez.',
        'Sponsorlu bir içeriğin günde kaç kez görüldüğü ve kaç kez dokunulduğu (yol tarifi, arama, web sitesi, kupon) yalnız toplam sayı olarak tutulur; hesabın, cihazın ve konumun bu sayıya yazılmaz.',
        '“Ortaklık” etiketli bağlantılar (otel, tur, araç kiralama gibi) seni başka bir siteye götürür; bağlantıda baktığın şehir bulunabilir. Rezervasyondan komisyon alabiliriz. O sitede kendi gizlilik kuralları geçerlidir.',
        'İşletme hesabı açarsan yazdığın işletme adı, logosu, türü, tanıtımı, telefonu, web adresi, adresi, konumu ve çalışma saatleri Orvian ekibi onayladıktan sonra profilinde herkese görünür. '
          + 'Profilinin günde kaç kez açıldığı ve kaç kez dokunulduğu yalnız toplam sayı olarak tutulur; kimin baktığı yazılmaz. İşletme hesabını kapattığında bu bilgiler silinir.',
        'Reklam başvurusu gönderirsen işletme adın, iletişim bilgin ve notun yalnız sana dönmek için kullanılır; işlem bitince, en geç 180 gün sonra silinir.',
        'Google AdMob reklamı gösterilen sürümlerde yalnızca kişiselleştirilmemiş reklam istenir. Google bu durumda reklam sunumu, ölçüm ve kötüye kullanımın önlenmesi için IP adresi, yaklaşık konum, cihaz bilgisi, reklam etkileşimleri ve tanılama verilerini işleyebilir. Gezi planların ve GPS koordinatların reklam isteğine eklenmez. Google gizlilik politikası: https://policies.google.com/privacy',
      ] },
      { title: '9. Güvenlik', paragraphs: [
        'Sunucu ile bağlantı şifrelidir (HTTPS). Şifreler tek yönlü özetle saklanır, oturum anahtarları telefonun güvenli deposunda tutulur. '
          + 'Kötüye kullanımı önlemek için IP adresin yalnız tuzlanmış özet olarak kısa süre tutulur.',
      ] },
      { title: '10. Saklama süresi', paragraphs: [
        'Sunucudaki profilin, gönderilerin, mesajların ve yedeğin sen silene ya da hesabını silene kadar saklanır. Hesabı sildiğinde hepsi kalıcı olarak silinir. '
          + 'Önceki sürümlerde Anlar bölümüne yüklediğin videolar da hesabını silene kadar sunucuda kalır. '
          + 'Hikâyeler 24 saat sonra akıştan kalkar ve yalnız senin arşivinde durur, görenler listesi 48 saatte silinir; doğrulama kodları 15 dakika geçerlidir; yol bildirimleri türüne göre 30 dakika ile 3 gün arasında, trafik örnekleri en geç iki saat içinde silinir.',
      ] },
      { title: '11. Çocuklar', paragraphs: [
        'Topluluk hesabı ' + accountMinAge + ' yaşını doldurmuş kişiler içindir; yaş sınırının altındaki kişilere hesap açılmaz ve bilerek çocuklardan kişisel veri toplanmaz. '
          + 'Bir çocuğun hesap açtığını düşünüyorsan ' + legalContact + ' adresine yaz, hesabı ve verilerini silelim.',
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
          + 'Orvian’ı en son kullandığın zaman, mesajları okuduğun zaman, Orvian Plus abonelik durumun (kart bilgilerin bize ulaşmaz). '
          + 'Çevre: arkadaş listen, arkadaşlık isteklerin, üye olduğun gruplar, katılacağını bildirdiğin buluşmalar ve engellediğin kişiler.',
        'Konum: haritada yerini göstermek, yakındaki yerleri bulmak, rota ve navigasyon için cihazının konumu; ziyaret kaydı için tuttuğun konum noktaları; '
          + 'gönderine ya da yol bildirimine eklediğin konum; açarsan arkadaşlarına gösterilen iller, gittiğin yerler ve ziyaret ayı; izin verirsen hesabınla ilişkilendirilmeyen yaklaşık konum ve hız örnekleri (trafik yoğunluğu için).',
        'Görsel ve içerik: profil fotoğrafın, paylaştığın fotoğraflar, mesajla gönderdiğin fotoğraf ve ses kayıtları, Orvian’a sorduğun sesli sorular (yazıya çevrilir, saklanmaz); gönderilerin, yorumların, mesajların, gezilerin ve notların. '
          + 'AR yürüyüşündeki kamera görüntüsü ve hareket sensörü verisi (telefonu sallama kısayolu dahil) yalnızca telefonunda anlık işlenir; kaydedilmez ve hiçbir yere gönderilmez.',
        'İşlem güvenliği: şifrenin tek yönlü (tuzlanmış) özeti, oturum ve bildirim anahtarları, IP adresinin kısa süre tutulan tuzlanmış özeti, şikâyet ve engelleme kayıtları.',
      ] },
      { title: '3. İşleme amaçları ve hukuki sebepler', paragraphs: [
        'Hesabını açmak, girişini doğrulamak, e-postana doğrulama ve giriş kodu göndermek, hesabını yönetmek: sözleşmenin kurulması ve ifası (KVKK md. 5/2-c).',
        'Harita, yer önerileri, rota, navigasyon, ziyaret kaydı ve gezi planlama: sözleşmenin ifası (md. 5/2-c).',
        'Akış, arkadaşlık, mesajlaşma, paylaşım linkleri ve hesabınla gelen, istediğin an kapatabildiğin bulut yedeği: sözleşmenin ifası (md. 5/2-c).',
        'Bildirim göndermek: sözleşmenin ifası (md. 5/2-c); bildirimler ancak telefonunda izin verirsen gönderilir.',
        'Orvian Plus aboneliğini tanımak ve yönetmek: sözleşmenin ifası (md. 5/2-c).',
        'İşletme hesabını incelemek ve profilinde göstermek (işletme adı, logo, telefon, web adresi, adres, konum, saatler), reklam başvurunu yanıtlamak (işletme adı, iletişim bilgisi, not): sözleşmenin kurulması ve ifası (md. 5/2-c).',
        'Yapay zekâ ile yazılı yanıt üretmek ve trafik yoğunluğu için hız örneği toplamak: açık rızan (md. 5/1). Ziyaretlerini arkadaşlarına göstermek de ancak sen açarsan, açık rızanla olur. Hepsini Ayarlar › Verilerim ve gizlilik’ten istediğin an geri alabilirsin.',
        'Hesap açarken yaş sınırını denetlemek: hukuki yükümlülüğümüz (md. 5/2-ç).',
        'Hizmetin güvenliğini sağlamak; dolandırıcılık, istenmeyen mesaj ve kötüye kullanımı önlemek; şikâyetleri incelemek: temel hak ve özgürlüklerine zarar '
          + 'vermemek kaydıyla meşru menfaatimiz (md. 5/2-f).',
        'Yetkili kurumların yasal taleplerini karşılamak: hukuki yükümlülüğümüz (md. 5/2-ç). Bir hakkın tesisi, kullanılması ya da korunması: md. 5/2-e.',
      ] },
      { title: '4. Toplama yöntemi', paragraphs: [
        'Verilerin; uygulamadaki formlar, Apple ya da Google ile giriş, telefonunun izin verdiğin özellikleri (konum, kamera, fotoğraflar, bildirimler) ve '
          + 'uygulamanın Orvian sunucusuna yaptığı istekler aracılığıyla, elektronik ortamda kısmen otomatik yollarla toplanır.',
      ] },
      { title: '5. Aktarım', paragraphs: [
        'Verilerin, hizmetin çalışması için gereken ölçüde şu hizmet sağlayıcılara aktarılır: Cloudflare (Orvian sunucusu, veritabanı ve izin verdiysen yapay zekâ yanıtları), Expo (bildirim ve '
          + 'uygulama güncellemeleri), Apple ve Google (giriş, bildirim, ödeme), RevenueCat (abonelik doğrulama), Resend (doğrulama kodu e-postaları). '
          + 'Bu sağlayıcıların sunucuları yurt dışında (çoğunlukla AB ve ABD) bulunduğundan aktarım KVKK’nın 9. maddesine uygun olarak yapılır.',
        'Harita, arama, rota ve hava durumu servislerine (OpenFreeMap, OpenStreetMap, Wikidata, Photon, Nominatim, FOSSGIS, Open-Meteo) yalnızca o işin '
          + 'gerektirdiği harita bölgesi, arama metni ya da koordinat gönderilir; adın, e-postan ve hesap bilgilerin gönderilmez. '
          + '3D modeller, yalnız sen açtığında Sketchfab’den yüklenir; Sketchfab’e yalnız IP adresin ulaşır.',
        'Verilerin, yasal zorunluluk hâlinde yetkili kamu kurum ve kuruluşlarıyla ve yargı mercileriyle paylaşılabilir. Verilerini satmayız.',
      ] },
      { title: '6. Saklama süresi', paragraphs: [
        'Verilerin hesabın açık olduğu sürece saklanır; hesabını sildiğinde sunucudaki profilin, gönderilerin, mesajların ve yedeğin kalıcı olarak silinir. '
          + 'Doğrulama kodları 15 dakika, hikâyeyi görenler ve oy verenler listesi 48 saat, yol bildirimleri türüne göre 30 dakika ile 3 gün arasında, trafik örnekleri en çok iki saat, reklam başvuruları en geç 180 gün tutulur. İşletme hesabının bilgileri sen kapatana kadar durur.',
      ] },
      { title: '7. Hakların (KVKK md. 11)', paragraphs: [
        'Kişisel verilerinin işlenip işlenmediğini öğrenme; işlenmişse buna ilişkin bilgi isteme; işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme; '
          + 'yurt içinde ya da yurt dışında aktarıldığı üçüncü kişileri bilme; eksik ya da yanlış işlenmişse düzeltilmesini isteme; KVKK md. 7’deki şartlar '
          + 'çerçevesinde silinmesini ya da yok edilmesini isteme; bu işlemlerin verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme; münhasıran otomatik '
          + 'sistemlerle analiz edilmesi sonucu aleyhine bir sonuç çıkmasına itiraz etme; kanuna aykırı işleme nedeniyle zarara uğrarsan zararın giderilmesini isteme hakların vardır.',
      ] },
      { title: '8. Başvuru', paragraphs: [
        'Haklarını kullanmak için uygulamada kayıtlı e-posta adresinden ' + legalContact + ' adresine yazabilirsin. Başvurun en geç 30 gün içinde ücretsiz '
          + 'sonuçlandırılır. Verilerini indirmek ve hesabını silmek için Ayarlar › Verilerim ve gizlilik ile Ayarlar › Hesap ve profil › Hesabı sil’i de kullanabilirsin. '
          + 'Başvurun reddedilir ya da cevaplanmazsa Kişisel Verileri Koruma Kurulu’na şikâyette bulunabilirsin.',
      ] },
    ],
  },
};
