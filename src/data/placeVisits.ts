/**
 * Resmî ziyaretçi sayıları (yılda kaç kişi): Kültür ve Turizm Bakanlığı müze ve ören yerleri, Milli Saraylar, Doğa Koruma ve Milli
 * Parklar, valilikler ve belediyeler. Yalnız yayımlanmış sayılar yazılır; kaynak haberler src/data/turkeyPlaces.md "Ne kadar gidiliyor".
 * Anahtar yer kimliği (wd-Q… ya da osm-…), değer [yıllık ziyaret, yıl]. Kısmi dönem ya da birkaç yılın toplamı yıla çevrildiyse
 * üçüncü değer 1: ekranda gösterilmez, yalnız sıralamada kullanılır. Değişince `node scripts/build-place-popularity.mjs --write`.
 */
export const placeVisits: Readonly<Record<string, readonly [visits: number, year: number, estimated?: 1]>> = {
  'wd-Q505954': [40_000_000, 2025], // Kapalıçarşı
  'wd-Q668641': [18_000_000, 2025, 1], // Mısır Çarşısı: günde 50–60 bin
  'wd-Q615404': [8_242_170, 2025], // Anıtkabir
  'wd-Q12506': [8_000_000, 2024, 1], // Ayasofya: beş yılda ~40 milyon
  'wd-Q18341384': [5_000_000, 2024], // Büyük Çamlıca Camii
  'wd-Q42171362': [5_000_000, 2024], // Çanakkale Savaşları Gelibolu Tarihî Alanı
  'wd-Q170495': [4_683_250, 2024], // Topkapı Sarayı
  'wd-Q216511': [3_300_000, 2024, 1], // Yerebatan Sarnıcı: üç yılda ~10 milyon
  'wd-Q902957': [3_062_800, 2025], // Mevlana Müzesi
  'wd-Q47611': [2_552_734, 2025], // Efes
  'wd-Q7428276': [2_302_218, 2025], // Hierapolis
  'wd-Q105893254': [2_302_218, 2025], // Pamukkale travertenleri (aynı ören yeri)
  'wd-Q274141': [1_384_383, 2024], // Dolmabahçe Sarayı
  'wd-Q192501': [1_200_000, 2023], // Safranbolu
  'wd-Q115453100': [1_187_185, 2025], // Göreme Ören Yeri
  'wd-Q189263': [1_143_434, 2025], // Zelve ve Paşabağlar
  'wd-Q91274': [953_537, 2025], // Galata Kulesi
  'wd-Q214944': [781_000, 2025, 1], // Göbeklitepe
  'wd-Q118948370': [688_459, 2025], // Kaymaklı
  'wd-Q6090164': [681_000, 2025, 1], // Ankara Cumhuriyet Müzesi: sekiz ayda 454 bin
  'wd-Q794349': [649_460, 2024], // Beylerbeyi Sarayı
  'wd-Q196982': [616_000, 2025], // Zeugma Mozaik Müzesi
  'wd-Q1328958': [548_687, 2025], // Derinkuyu
  'wd-Q636978': [534_602, 2025], // İstanbul Arkeoloji Müzeleri
  'wd-Q1419157': [514_596, 2025], // Sümela
  'wd-Q595329': [481_306, 2025], // Phaselis
  'wd-Q911734': [447_586, 2024], // Yıldız Sarayı
  'wd-Q633757': [392_093, 2025], // Aspendos
  'wd-Q22647': [360_209, 2025], // Troya
  'wd-Q1380189': [324_571, 2025], // Olympos
  'wd-Q1113602': [312_951, 2025], // Bodrum Kalesi
  'wd-Q848397': [246_047, 2025], // Kız Kulesi
  'wd-Q1755906': [203_133, 2024], // Küçüksu Kasrı
  'wd-Q3671440': [198_175, 2025], // Aziz Nikolaos (Noel Baba) Kilisesi
  'wd-Q6772114': [155_219, 2024], // Marmaris Kalesi
  'wd-Q1168408': [85_354, 2024], // Kayaköy
  'wd-Q24915245': [11_637_192, 2024], // Marmaris Millî Parkı
  'wd-Q10744969': [7_745_417, 2024], // Beydağları Sahil Millî Parkı
  'osm-way-635508365': [4_409_414, 2024], // Ormanya
  'wd-Q1095336': [4_338_827, 2025], // Uzungöl
  'wd-Q12808845': [3_584_910, 2024], // Beyşehir Gölü Millî Parkı
  'wd-Q31189340': [2_264_451, 2024], // Ayvalık Adaları
  'wd-Q2734907': [1_647_999, 2024], // Belgrad Ormanı
  'wd-Q20650897': [1_586_412, 2024], // Dilek Yarımadası
  'wd-Q6094187': [1_468_054, 2024], // Uludağ Millî Parkı
  'wd-Q34888863': [2_000_000, 2025, 1], // Abant: dört ayda 691 bin
  'osm-relation-20065162': [1_700_000, 2025, 1], // Şamlar Tabiat Parkı: dört ayda 593 bin
};
