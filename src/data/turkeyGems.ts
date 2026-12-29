import type { IconName } from '../icons';
import type { Place, PlaceCategory, PlaceKind } from './places';

/**
 * Orvian seçkisi: Türkiye'nin dört bir yanından tarihî yerler, müzeler, az bilinen köşeler ve yol üstü manzaralar.
 * Koordinatlar yaklaşıktır; haritadaki canlı OpenStreetMap ve Wikidata kayıtları kesin konumu verir.
 * 28 Aralık 2026: gömülü veriyle uyuşmayan 16 nokta OpenStreetMap'ten düzeltildi (Mor Gabriel 22 km, Munzur Gözeleri 16 km,
 * Borçka Karagöl 8 km kayıktı; yol tarifi yanlış yere gidiyordu).
 */
type Gem = [id: string, name: string, district: string, province: string, lat: number, lon: number, category: PlaceCategory, kind: PlaceKind, icon: IconName, description: string, duration: string, lesserKnown?: boolean];

const gems: Gem[] = [
  // Tarih ve ören yerleri
  ['gobeklitepe', 'Göbeklitepe', 'Haliliye', 'Şanlıurfa', 37.2232, 38.9224, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Bilinen en eski anıtsal tapınak alanlarından; T biçimli dikilitaşlar ve hayvan kabartmaları.', '2 saat'],
  ['ani', 'Ani Ören Yeri', 'Ocaklı · Kars merkez', 'Kars', 40.5075, 43.5728, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Arpaçay kıyısında, katedral ve kiliseleriyle ortaçağ kenti. Rüzgârlı bozkırda geniş bir yürüyüş.', '2–3 saat'],
  ['hattusa', 'Hattuşa', 'Boğazkale', 'Çorum', 40.0197, 34.6153, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Hitit başkenti: Aslanlı Kapı, Yerkapı tüneli ve yakındaki Yazılıkaya açık hava tapınağı.', 'Yarım gün'],
  ['nemrut', 'Nemrut Dağı', 'Kâhta', 'Adıyaman', 37.9809, 38.7406, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Kommagene Kralı Antiokhos’un dev heykelli tümülüsü; gün doğumu ve batımında ünlü.', '3 saat'],
  ['hasankeyf', 'Hasankeyf', 'Hasankeyf', 'Batman', 37.7133, 41.4131, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Dicle kıyısındaki kadim yerleşim; taşınan anıtlar ve kaya oyma mağaralarıyla.', '2 saat'],
  ['ishak-pasa', 'İshak Paşa Sarayı', 'Doğubayazıt', 'Ağrı', 39.5205, 44.1290, 'Mimari miras', 'Bilinen tarihî yer', 'business-outline', 'Ağrı Dağı’na bakan yamaçta Osmanlı ve Selçuklu izleri taşıyan saray külliyesi.', '1–2 saat'],
  ['afrodisias', 'Afrodisias', 'Karacasu', 'Aydın', 37.7086, 28.7239, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Heykel okuluyla bilinen antik kent; stadyumu Anadolu’nun en iyi korunanlarından.', '3 saat'],
  ['sagalassos', 'Sagalassos', 'Ağlasun', 'Burdur', 37.6774, 30.5181, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Toros eteklerinde 1.500 metreye kurulmuş antik kent; Antoninler Çeşmesi ve dağ manzarası.', '3 saat'],
  ['termessos', 'Termessos', 'Güllük Dağı Milli Parkı', 'Antalya', 36.9840, 30.4646, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Ormanlık dağ yamacında, Büyük İskender’in alamadığı söylenen kent; tiyatrosu uçurum kenarında.', '3 saat'],
  ['catalhoyuk', 'Çatalhöyük', 'Çumra', 'Konya', 37.6667, 32.8274, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Neolitik dönemin büyük köy yerleşimi; kazı alanı koruma çatısı altında gezilir.', '1–2 saat'],
  ['aizanoi', 'Aizanoi', 'Çavdarhisar', 'Kütahya', 39.2017, 29.6111, 'Tarih', 'Keşif adayı', 'business-outline', 'İyi korunmuş Zeus Tapınağı ve stadyum-tiyatro kompleksiyle sakin bir antik kent.', '2 saat', true],
  ['laodikeia', 'Laodikeia', 'Pamukkale', 'Denizli', 37.8358, 29.1078, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Pamukkale’nin karşısındaki büyük antik kent; renkli mermer caddeler ve iki tiyatro.', '2–3 saat'],
  ['priene', 'Priene', 'Söke', 'Aydın', 37.6597, 27.2975, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Kayalık bir yamaçta ızgara planlı Helenistik kent; Athena Tapınağı sütunları.', '2 saat'],
  ['labranda', 'Labranda', 'Milas', 'Muğla', 37.4150, 27.8206, 'Tarih', 'Keşif adayı', 'business-outline', 'Zeytinlikler arasından tırmanan yolla ulaşılan, kalabalıktan uzak Zeus kutsal alanı.', '1–2 saat', true],
  ['knidos', 'Knidos', 'Datça', 'Muğla', 36.6856, 27.3747, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Datça yarımadasının ucunda iki limanlı antik kent; gün batımı için yol uzun ama değer.', '2 saat'],
  ['kaunos', 'Kaunos', 'Dalyan', 'Muğla', 36.8264, 28.6236, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Dalyan kanalının karşısında; Kral Mezarları kayalara oyulmuş.', '2 saat'],
  ['tlos', 'Tlos', 'Seydikemer', 'Muğla', 36.5531, 29.4211, 'Tarih', 'Keşif adayı', 'business-outline', 'Likya’nın en eski kentlerinden; kaya mezarları ve Akdağlar manzarası.', '1–2 saat', true],
  ['kayakoy', 'Kayaköy', 'Fethiye', 'Muğla', 36.5768, 29.0890, 'Tarih', 'Keşif adayı', 'home-outline', 'Yamaca yayılmış terk edilmiş taş evler; Ölüdeniz’e inen patikanın başlangıcı.', '1–2 saat'],
  ['assos', 'Assos', 'Ayvacık', 'Çanakkale', 39.4886, 26.3372, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Athena Tapınağı’ndan Midilli’ye bakan manzara; aşağıda taş liman.', '2 saat'],
  ['derinkuyu', 'Derinkuyu Yeraltı Şehri', 'Derinkuyu', 'Nevşehir', 38.3736, 34.7349, 'Tarih', 'Bilinen tarihî yer', 'business-outline', 'Katlar halinde inen tüneller, havalandırma bacaları ve taş kapılar.', '1 saat'],
  ['harran', 'Harran', 'Harran', 'Şanlıurfa', 36.8625, 39.0311, 'Tarih', 'Bilinen tarihî yer', 'home-outline', 'Kümbet evleri ve ortaçağ üniversitesi kalıntılarıyla ova kenti.', '2 saat'],
  ['dara', 'Dara Antik Kenti', 'Oğuz köyü · Artuklu', 'Mardin', 37.1790, 40.9458, 'Tarih', 'Keşif adayı', 'business-outline', 'Kayaya oyulmuş nekropol ve sarnıçlarıyla Mezopotamya sınırında Roma garnizon kenti.', '2 saat', true],
  ['mor-gabriel', 'Mor Gabriel Manastırı', 'Midyat', 'Mardin', 37.3218, 41.5385, 'Mimari miras', 'Bilinen tarihî yer', 'business-outline', 'Hâlâ yaşayan, dünyanın en eski Süryani manastırlarından.', '1 saat'],
  ['akdamar', 'Akdamar Adası ve Kilisesi', 'Gevaş', 'Van', 38.3410, 43.0335, 'Mimari miras', 'Bilinen tarihî yer', 'business-outline', 'Van Gölü’nde tekneyle geçilen adada kabartmalı kilise; bahar badem çiçekleriyle.', '2 saat'],
  ['hosap', 'Hoşap Kalesi', 'Gürpınar', 'Van', 38.3172, 43.8018, 'Mimari miras', 'Keşif adayı', 'shield-outline', 'Kayalık tepe üzerinde dramatik siluetli kale; Van–Hakkâri yolu üzerinde.', '1 saat', true],
  ['divrigi', 'Divriği Ulu Camii ve Darüşşifası', 'Divriği', 'Sivas', 39.3711, 38.1192, 'Mimari miras', 'Bilinen tarihî yer', 'business-outline', 'Taş işçiliğiyle ünlü taç kapılarıyla Mengücek eseri.', '1 saat'],
  ['ahlat', 'Ahlat Selçuklu Meydan Mezarlığı', 'Ahlat', 'Bitlis', 38.7421, 42.4580, 'Tarih', 'Keşif adayı', 'business-outline', 'Van Gölü kıyısında yüzlerce işlemeli Selçuklu mezar taşı ve kümbetler.', '1–2 saat', true],
  ['frig-midas', 'Midas Anıtı · Frig Vadisi', 'Han', 'Eskişehir', 39.2001, 30.7135, 'Tarih', 'Keşif adayı', 'business-outline', 'Yazılıkaya köyünde kayaya oyulmuş Frig anıtı; vadide yürüyüş yolları.', '1–2 saat', true],
  ['cumalikizik', 'Cumalıkızık', 'Yıldırım', 'Bursa', 40.1747, 29.1717, 'Mimari miras', 'Bilinen tarihî yer', 'home-outline', 'Uludağ eteğinde Osmanlı köyü; arnavut kaldırımlı sokaklar ve köy kahvaltısı.', '2 saat'],
  ['safranbolu', 'Safranbolu Çarşı', 'Safranbolu', 'Karabük', 41.2470, 32.6942, 'Mimari miras', 'Bilinen tarihî yer', 'home-outline', 'Ahşap konakları ve Cinci Hanı ile korunmuş Osmanlı kasabası.', 'Yarım gün'],
  ['sirince', 'Şirince', 'Selçuk', 'İzmir', 37.9439, 27.4339, 'Mimari miras', 'Bilinen tarihî yer', 'home-outline', 'Bağlar arasında taş evli tepe köyü.', '2 saat'],
  // Müzeler
  ['zeugma-museum', 'Zeugma Mozaik Müzesi', 'Şehitkamil', 'Gaziantep', 37.0767, 37.3828, 'Tarih', 'Bilinen tarihî yer', 'library-outline', 'Fırat kıyısındaki Zeugma’dan çıkarılan mozaikler; Çingene Kızı burada.', '2 saat'],
  ['anadolu-medeniyetleri', 'Anadolu Medeniyetleri Müzesi', 'Altındağ', 'Ankara', 39.9383, 32.8625, 'Tarih', 'Bilinen tarihî yer', 'library-outline', 'Paleolitik’ten Roma’ya Anadolu tarihi; koleksiyon tarihî bir bedesten ve hanın içinde.', '2 saat'],
  ['sanliurfa-museum', 'Şanlıurfa Arkeoloji Müzesi', 'Haliliye', 'Şanlıurfa', 37.1537, 38.7823, 'Tarih', 'Bilinen tarihî yer', 'library-outline', 'Göbeklitepe buluntuları ve Balıklıgöl heykeli; yanında Haleplibahçe mozaikleri.', '2 saat'],
  ['efes-museum', 'Efes Müzesi', 'Selçuk', 'İzmir', 37.9485, 27.3683, 'Tarih', 'Bilinen tarihî yer', 'library-outline', 'Efes buluntuları ve Artemis heykelleri; antik kente gitmeden önce iyi bir giriş.', '1 saat'],
  ['mevlana', 'Mevlana Müzesi', 'Karatay', 'Konya', 37.8706, 32.5048, 'Tarih', 'Bilinen tarihî yer', 'library-outline', 'Yeşil kubbeli türbe ve dergâh; semahane ve el yazmaları.', '1 saat'],
  ['rahmi-koc', 'Rahmi M. Koç Müzesi', 'Beyoğlu', 'İstanbul', 41.0423, 28.9493, 'Tarih', 'Bilinen tarihî yer', 'library-outline', 'Haliç kıyısında ulaşım, sanayi ve iletişim tarihi; denizaltının içine girilebiliyor.', '2–3 saat'],
  ['omm', 'Odunpazarı Modern Müze', 'Odunpazarı', 'Eskişehir', 39.7646, 30.5254, 'Tarih', 'Bilinen tarihî yer', 'color-palette-outline', 'Ahşap kutuları andıran mimarisiyle çağdaş sanat müzesi; çevresi tarihî Odunpazarı evleri.', '1–2 saat'],
  // Doğa ve manzara
  ['ihlara', 'Ihlara Vadisi', 'Güzelyurt', 'Aksaray', 38.2538, 34.3022, 'Doğa', 'Bilinen tarihî yer', 'leaf-outline', 'Melendiz Çayı boyunca kanyon yürüyüşü; kayaya oyulmuş kiliseler.', 'Yarım gün'],
  ['soganli', 'Soğanlı Vadisi', 'Yeşilhisar', 'Kayseri', 38.3392, 34.9808, 'Doğa', 'Keşif adayı', 'leaf-outline', 'Kapadokya kalabalığından uzak, kaya kiliseli sessiz vadi.', '2 saat', true],
  ['uchisar', 'Uçhisar Kalesi', 'Uçhisar', 'Nevşehir', 38.6306, 34.8053, 'Manzara', 'Gizli seyir noktası', 'eye-outline', 'Bölgenin en yüksek kaya kalesi; Güvercinlik Vadisi’ne bakan seyir.', '1 saat'],
  ['uzungol', 'Uzungöl', 'Çaykara', 'Trabzon', 40.6192, 40.2950, 'Manzara', 'Bilinen tarihî yer', 'water-outline', 'Sık ormanlı yamaçlar arasında göl; yukarı yaylalara giden yollar.', 'Yarım gün'],
  ['ayder', 'Ayder Yaylası', 'Çamlıhemşin', 'Rize', 40.9525, 41.1021, 'Doğa', 'Bilinen tarihî yer', 'leaf-outline', 'Kaçkarlar’ın kapısı; ahşap yayla evleri, kaplıca ve şelaleler.', '1 gün'],
  ['karagol-artvin', 'Karagöl · Borçka', 'Borçka', 'Artvin', 41.3852, 41.8542, 'Manzara', 'Gizli seyir noktası', 'water-outline', 'Ladin ormanının ortasında karanlık sularıyla sakin göl.', '2 saat', true],
  ['salda', 'Salda Gölü', 'Yeşilova', 'Burdur', 37.5500, 29.6800, 'Manzara', 'Bilinen tarihî yer', 'water-outline', 'Turkuaz suyu ve beyaz kıyılarıyla krater benzeri göl.', '2 saat'],
  ['nemrut-krater', 'Nemrut Krater Gölü', 'Tatvan', 'Bitlis', 38.6250, 42.2241, 'Manzara', 'Gizli seyir noktası', 'water-outline', 'Sönmüş volkan kraterinde soğuk ve sıcak göl; yaz aylarında yol açık.', 'Yarım gün', true],
  ['tortum', 'Tortum Şelalesi', 'Uzundere', 'Erzurum', 40.6609, 41.6684, 'Doğa', 'Keşif adayı', 'water-outline', 'Türkiye’nin en yüksek şelalelerinden; debisi bahar ve yaz başında en güçlü.', '1 saat'],
  ['munzur', 'Munzur Gözeleri', 'Ovacık', 'Tunceli', 39.3314, 39.0575, 'Doğa', 'Keşif adayı', 'water-outline', 'Kayaların arasından fışkıran buz gibi kaynaklar; milli park içinde.', '1–2 saat', true],
  ['saklikent', 'Saklıkent Kanyonu', 'Seydikemer', 'Muğla', 36.4688, 29.4034, 'Doğa', 'Bilinen tarihî yer', 'trail-sign-outline', 'Soğuk suda yürünen dar kanyon; yazın serinlemek için.', '2–3 saat'],
  ['koprulu', 'Köprülü Kanyon', 'Manavgat', 'Antalya', 37.1921, 31.1809, 'Doğa', 'Bilinen tarihî yer', 'trail-sign-outline', 'Köprüçay üzerinde Roma köprüsü ve rafting parkuru.', 'Yarım gün'],
  ['abant', 'Abant Gölü', 'Merkez', 'Bolu', 40.6080, 31.2830, 'Manzara', 'Bilinen tarihî yer', 'water-outline', 'Göl çevresinde 7 km’lik yürüyüş yolu; sonbaharda renkler.', '2–3 saat'],
  ['yedigoller', 'Yedigöller', 'Merkez', 'Bolu', 40.9435, 31.7455, 'Doğa', 'Keşif adayı', 'leaf-outline', 'Basamak basamak dizilmiş yedi küçük göl; ekim ayında sarı-kırmızı orman.', 'Yarım gün'],
  // Yol üstü seyir noktaları
  ['kaputas', 'Kaputaş · kıyı yolu seyir cebi', 'Kaş–Kalkan yolu', 'Antalya', 36.2289, 29.4489, 'Manzara', 'Gizli seyir noktası', 'eye-outline', 'D400 kıyı yolunda kanyonun denize açıldığı koy; yol kenarından turkuaz manzara.', '20 dk mola'],
  ['zigana', 'Zigana Geçidi', 'Torul', 'Gümüşhane', 40.6390, 39.4052, 'Manzara', 'Gizli seyir noktası', 'eye-outline', 'Trabzon–Gümüşhane eski yolunda ormanlık geçit; sis üstüne çıkınca vadi manzarası.', '20 dk mola', true],
  ['kemaliye', 'Kemaliye Taş Yolu · Karanlık Kanyon', 'Kemaliye', 'Erzincan', 39.2630, 38.4970, 'Manzara', 'Gizli seyir noktası', 'trail-sign-outline', 'Fırat’ın kayalarına oyulmuş tünellerle geçen yol; tek şerit, dikkatli sür.', '1 saat', true],
  ['babadag', 'Babadağ', 'Ölüdeniz', 'Muğla', 36.5340, 29.1900, 'Manzara', 'Gizli seyir noktası', 'eye-outline', 'Yamaç paraşütü kalkış alanı; Ölüdeniz ve Kelebekler Vadisi’ne kuşbakışı.', '1–2 saat'],
  ['kizilcukur', 'Kızılçukur Gün Batımı Tepesi', 'Ortahisar', 'Nevşehir', 38.6533, 34.8632, 'Manzara', 'Gizli seyir noktası', 'eye-outline', 'Kızıl ve pembe vadilere tepeden bakan gün batımı noktası.', '1 saat'],
];

export const turkeyGems: Place[] = gems.map(([id, name, district, province, lat, lon, category, kind, icon, description, duration, lesserKnown]) => ({
  id: 'tr-' + id,
  name,
  district: district + ' · ' + province,
  region: province,
  regionKeys: [province, 'Türkiye', 'Tüm dünya'],
  country: 'Türkiye',
  category,
  kind,
  description,
  duration,
  coordinateLabel: lat.toFixed(4) + ', ' + lon.toFixed(4),
  verificationLabel: 'Orvian seçkisi · konum yaklaşık' + (lesserKnown ? ' · az bilinen' : ''),
  icon,
  color: category === 'Tarih' || category === 'Mimari miras' ? '#8A5A22' : category === 'Manzara' ? '#D2573F' : '#0E6B66',
  mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
  lesserKnown,
}));
