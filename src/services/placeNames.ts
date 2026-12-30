import { runCatalogSlices } from '../data/catalogSlices';
import { provincePlateAt } from '../data/provinceLocation';
import { geoRegions, provinces, type GeoRegion, type Province } from '../data/provinces';
import { searchCatalog } from '../data/searchCatalog';
import { catalogRow, catalogRowLinks, catalogRowName, prepareMapCatalog } from '../data/turkeyPlaces';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';

/*
 * SORUDAKİ YER ADLARI (25 Aralık 2026)
 * Asistan yalnız 81 ilin adını tek sözcük olarak tanıyordu; "Şirince'de ne yapılır" sorusunda ad bulunamayınca Keşfet'te
 * seçili ile göre cevap veriyordu. Burada soru, internetsiz bir ad dizininde aranır: 81 il, 922 ilçe, popüler belde/köy/semt/koy
 * (data/placeNames.json), GeoNames yerleşimleri ve gömülü 16 bin gezilecek yer.
 *
 *  - Türkçe ekler: "Göreme'de", "Kapadokyaya", "Spil Dağından", "Zonguldağa"; ek aynı zamanda yönü söyler (-den başlangıç, -e varış).
 *  - Yazım: aksansız ("canakkale"), ayrı/bitişik ("Göbekli Tepe"), küçük hata ("Kapodokya").
 *  - Yabancı adlar: Cappadocia, Ephesus, Стамбул, カッパドキア…
 *  - "çay", "pazar", "kale", "side" gibi günlük sözcük olan adlar ancak ek, kesme işareti ya da büyük harfle ad sayılır.
 *  - Aynı adlı yerlerde (Edremit, Kemer, Ulu Cami) cümledeki il, sonra sohbetteki son yer, sonra nüfus/bilinirlik karar verir;
 *    kalanlar `others` ile ekranda seçenek olur.
 */

export type SpotKind = 'il' | 'ilçe' | 'belde' | 'yer' | 'adres' | 'bölge';
export type Spot = {
  key: string; name: string; point: GeoPoint; plate: number; province: string; district?: string; kind: SpotKind;
  /** Yer türü: "Köy", "Plaj", "Antik kent"… */
  type?: string;
  /** Gömülü veri setindeki kaydın sırası: açıklama, Vikipedi özeti ve fotoğraf buradan gelir. */
  row?: number;
  /** Coğrafi bölge (Ege, Karadeniz…). Tek nokta olmadığından plan ve otel aramasına değil, sohbete bağlam verir. */
  plates?: readonly number[];
};
export type SpotRole = 'from' | 'to' | 'in';
export type Mention = { spot: Spot; role?: SpotRole; start: number; end: number; score: number; others: Spot[]; guessed?: boolean };
/** `plate`/`point`: sohbetteki son yer ve konum (eş adlılarda karar verir) · `foreign`: soru Türkçe değil · `answer`: metin asistanın cevabı. */
export type NameContext = { plate?: number; point?: GeoPoint; foreign?: boolean; answer?: boolean };

/* ───────────── Harf katlama ─────────────
 * normalize + düzenli ifade Hermes'te ad başına ~50 µs; 16 bin adda bir saniye. Tablo ile harf harf çok daha hızlı. */
const FOLDED = new Map<string, string>();
for (const [letters, to] of [['çÇćĆčČ', 'c'], ['ğĞĝĜ', 'g'], ['ıİîÎíÍìÌïÏīĪ', 'i'], ['öÖôÔóÓòÒõÕøØō', 'o'], ['şŞšŠśŚș', 's'], ['üÜûÛúÚùÙū', 'u'],
  ['âÂáÁàÀäÄãÃåÅāĀ', 'a'], ['éÉèÈêÊëËēĒ', 'e'], ['ñÑń', 'n'], ['ÿýÝ', 'y'], ['žŽźż', 'z'], ['ḫḪĥĤ', 'h'], ['ß', 'ss']]) {
  for (const letter of letters) FOLDED.set(letter, to);
}
/** Küçük harfli, aksansız, boşluksuz anahtar: "Göbekli Tepe" ve "göbeklitepe" → "gobeklitepe". */
export function nameKey(text: string) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) out += text[i];
    else if (code >= 65 && code <= 90) out += String.fromCharCode(code + 32);
    else if (code > 127) {
      const letter = FOLDED.get(text[i]);
      if (letter) out += letter;
      else if (code >= 0x370 && (code < 0x2000 || code > 0x206f) && code !== 0x30fb) out += text[i].toLowerCase(); // Kiril, Yunan, CJK
    }
  }
  return out;
}
const words = (list: string) => new Set(list.split(' '));

/* ───────────── Günlük sözcükle çakışan adlar ───────────── */
/** Tek başına hemen hiç yer adı değildir: kesme işareti ya da (büyük harf + ek) ister. */
const WEAK = words('agin ahirli alaca ani arac araban aralik bahce balya bayat bebek belen bor bozkir cal camili can carsamba cat cay ciftlik cubuk cuma delice demirci '
  + 'derince evren findikli genc gole guney hamur han hani hendek hisar huyuk ilgin kabak kale kangal kapakli kargi kavak keskin kiraz konak koprubasi korfez kose '
  + 'kosk koy kule kulp kumlu kumru kuzey maden merkez moda mut olur oren orta pazar pazarlar persembe sali saray selim sivasli sur susuz termal '
  + 'tut ulas vize yaprakli yesilli cennet cehennem of');
/** Yer olarak da sık yazılır ama başka anlamı var: küçük kanıt yeter ("kaşta", "Kaş gezilecek yerler"). */
const SEMI = words('adakli adalar agri akcay aksu akpinar aladag altinova altindag altintas altinordu armutlu atabey aydincik ayranci baglar bala boztepe '
  + 'canik catak cayirova celebi celtik cerkes ceyhan cildir cukurova dalyan darica defne derbent dikili dikmen dicle dortyol erenler esme fatih gediz gure '
  + 'gurun guneysu guzelyurt hassa havza hayrat horasan icmeler idil ikizce ilgaz ilica ilkadim imamoglu kabatas kalkan karasu karatas kartal kas kemer kestel '
  + 'kilimli kizilirmak kizilay kordon kula kulu kursunlu kuyucak lara meram meric misi muradiye nilufer odemis ortaca ovacik pazarcik saricam sarikaya savur '
  + 'selendi seyhan side sille sirvan sorgun sultan taksim tavsanli terme tire toroslar torba turunc tutak tuzla ula ulubey ulus uzumlu yenice yenipazar '
  + 'yenisehir yesilyurt yildirim yunusemre zara zeytinli barbaros galata');
/** Tatilde en çok sorulan ilçeler: aynı adlı ya da günlük sözcüğe benzeyenlerin önüne geçer. */
const POPULAR = words('kas kemer bodrum fethiye marmaris alanya cesme kusadasi datca ayvalik safranbolu amasra bozcaada gokceada sile urgup avanos selcuk foca didim midyat halfeti '
  + 'sapanca iznik beypazari kadikoy besiktas uskudar adalar manavgat demre dalaman koycegiz milas edremit bergama urla seferihisar mudanya egirdir anamur silifke tarsus iskenderun '
  + 'antakya macka camlihemsin hopa savsat ahlat tatvan dogubayazit kemaliye divrigi kahta harran beysehir aksehir gelibolu eceabat');
/** Bilinen gezi yerlerinden deniz kıyısında olanlar ("Deniz" süzgeci; kıyı çizgisi verisi yok). */
const SEASIDE = words('yenifoca candarli gumuldur ozdere alacati mordogan akcay altinoluk geyikli kiyikoy igneada belek tekirova camyuva beldibi kalkan side gocek oludeniz '
  + 'dalyan akyaka turunc icmeler gumusluk yalikavak golturkbuku turkbuku turgutreis bitez gulluk oren kizkalesi tasucu akbuk guzelcamli davutlar agva kilyos dalyankoy behramkale '
  + 'kilitbahir cirali adrasan ucagiz kalekoy gelemis selimiye bozburun orhaniye palamutbuku narlikuyu tirilye riva kefken kerpe sigacik ilica kundu gumbet torba anadolukavagi '
  + 'cundaadasi avsaadasi olimpos knidos kabakkoyu kelebeklervadisi kas kemer bodrum fethiye marmaris alanya cesme kusadasi datca ayvalik bozcaada gokceada foca didim amasra '
  + 'mudanya anamur silifke hopa seferihisar urla iskenderun demre');
/** İngilizce ve diğer Latin dillerinde günlük sözcük. */
const FOREIGN_WEAK = words('of side van ani dara hani bor mut has pera bala tut han batman');
/** Bu sözcüklerden ibaret bir ad ("Seyir Terası", "Halk Plajı", "Kilise") yer adı olarak tanınmaz. */
const GENERIC = words('acik adasi ada agora agorasi akropol alani anit aniti antik arkeoloji at atli bahcesi baraji baris beach buyuk cami camii carsi carsisi cay '
  + 'cesme cesmesi dag dagi deniz deresi dogal ev evi eski gecidi golet goleti golu gol guzel hamam hamami han hani harabe harabeleri havuz hisar hoyuk hoyugu ibadethane '
  + 'iskele iskelesi istasyonu ita izleme kabri kale kalesi kalinti kalintilari kampi kanyon kanyonu kapi kapisi kaplica kaplicalari kaya kemer kemeri kent kilise '
  + 'kilisesi kir kiyi konagi konak koprusu kopru kosku koy koyu kucuk kule kulesi kulliyesi kumbet kumbeti kutuphanesi magara magarasi mahallesi manastir manastiri '
  + 'manzara manzarasi medrese medresesi merkez merkezi mescit mescidi mevlevihane mezar mezari mezarlik mezarligi milli minare muze muzesi nekropol noktasi obruk oren '
  + 'orman ormani park parki piknik plaj plaji platformu saat sahil sahili saray sarayi sarnic sarnici sebil sebili sehir sehitlik sehitligi selale selalesi seyir '
  + 'sinagog sinagogu su sur surlari tabiat tapinak tapinagi tarihi tas tekke tekkesi teleferik tepe tepesi teras terasi ticaret tiyatro tiyatrosu turbe turbesi '
  + 'tumulus tumulusu ulu vadi vadisi yali yalisi yayla yaylasi yeni yeralti yeri yolu yuruyus viewpoint view point sunset gun batimi dogumu panorama aqueduct');
/** Kısa ad sayılmayacak kalanlar: "Mısır Çarşısı" → "mısır", "Çalış Plajı" → "çalış". */
const NOT_SHORT = words('misir calis sedir kelebekler kabak kumbet yesil beyaz kizil siyah altin gumus demir mavi yukari asagi sultan hazreti birinci ikinci dunya '
  + 'ataturk cumhuriyet kurtulus istiklal zafer hurriyet osmanli selcuklu roma bizans rum ermeni ortodoks katolik protestan yahudi musevi latin bulgar suryani etnografya '
  + 'kultur sanat resim heykel oyuncak bilim deniz hava askeri sehir kent tarih doga cicek horoz guvercin kartal aslan ayi kurt balik yilan gelin kizlar kirklar yediler '
  + 'ucler baba dede evliya sheikh seyh hazine kervan ipek buyuk kucuk eski yeni');
/** Sondan atılınca kısa ad kalan tür sözcükleri: "Sümela Manastırı" → "Sümela". */
const TAIL = words('adasi antik arkeoloji camii cami carsisi dagi daglari evi golu gol hani hamami harabeleri hisari hoyugu kalesi kanyonu kaplicalari kent kenti '
  + 'kilisesi kopru koprusu koyu kulesi kulliyesi magarasi manastiri medresesi milli muzesi oren parki plaji sarayi sarnici selalesi sahili sehri sinagogu tabiat '
  + 'tapinagi tarihi tiyatrosu turbesi vadisi yaylasi yeralti yeri yayla');
/** Adın hemen arkasından gelip onu pekiştiren sözcükler: "Şirince köyü", "Troya antik kenti", "Bodrum civarı". */
const AFTER = words('ilcesi ilcesinde ilcesine ilcesinden ili ilinde iline ilinden beldesi beldesinde koyu koyunde koyune koyunden kasabasi kasabasinda sehri sehrinde sehrine '
  + 'mahallesi semti semtinde merkez merkezi merkezinde merkezde merkezine sahili sahilinde plaji plajinda plajina antik oren harabeleri harabelerine harabelerinde yaylasi '
  + 'yaylasinda yaylasina adasi adasinda adasina golu golunde golune bolgesi bolgesinde civari civarinda cevresi cevresinde yakini yakininda yakinlarinda tarafinda taraflarinda');
/** Yazım düzeltmesine girmeyen günlük sözcükler ("bayram" → Bayramiç, "sahil" → Salihli olmasın). */
const EVERYDAY = words('kampanya kampanyasi kampanyalar iskender antiokhos akdaglar ramazan bayrami kurban sevgililer somewhere anywhere gezi gezisi geziler gezileri gezilerin gezilerim miras mirasi italyanca gezmek gezelim gezilir gezilecek goremez gezebilecegim geziyorum nerede nereye nereden nereler nereleri neresi gidilir gidilecek gitmek gidelim '
  + 'gidiyorum gidecegim gidebilir gidebilirim giderim gider yapilir yapilacak yapabilirim yapalim yapayim yemek yenir yemeli kahve kahvalti kahvaltisi otel oteli oteller '
  + 'otelleri pansiyon konaklama konaklamak kalmak kalinir kalacak kamp plaj plaji plajlar plajlari deniz denize dogal doga tarih tarihi tarihini muze muzesi muzeler manzara '
  + 'manzarali gunluk gunde gunluk hafta haftasonu haftalik tatil tatili rota rotasi plan plani program programi durak duraklar araba arabayla aracla arac yuruyerek yuruyus '
  + 'ucuz pahali guzel guzelim onerir onerirsin oneri onerisi tavsiye misin miyim nasil kadar zaman sure surer surede hava havasi yagmur yagmurlu sicak soguk cocuk cocuklu '
  + 'cocukla cocuklarla ailem ailemle sevgilim sevgilimle romantik sakin kalabalik gizli sakli bilinmeyen populer meshur unlu yoresel lezzet lezzetler restoran kafe alisveris '
  + 'hediyelik ulasim otobus otobusle tren trenle ucak ucakla feribot vapur saat saatte dakika bugun yarin aksam aksami sabah gece ogle bayram bayramda yilbasi kis yaz bahar '
  + 'sonbahar ilkbahar mevsim mevsiminde fiyat fiyati fiyatlari ucret ucreti giris bilet acik kapali kapanir acilir kaca kaci ozel onemli ozelligi neden niye hangi hangisi '
  + 'hangileri hakkinda bilgi verir verebilir anlat anlatir misiniz lutfen tesekkur merhaba selam simdi sonra once arasi arasinda arasindaki mesafe uzak uzakta uzaklik yakin '
  + 'yakinda yakininda yakinimda yakinlarda burada burasi buraya orada oraya orasi sahil sahili sehir sehri sehirler ilce kasaba kasabalar koyler birlikte beraber tekrar baska '
  + 'daha biraz harika kesin mutlaka gormek gorulecek gorulmesi gormeliyim gorebilirim isterim istiyorum istiyoruz gereken gerek lazim olsun olabilir olur vardir varmi yokmu '
  + 'arkadas arkadasim arkadaslarla motor motorla bisiklet karavan karavanla kisi kisilik butce butceyle param lira liraya market benzin yakit otopark trafik yollar yolda '
  + 'yolculuk mola fotograf fotografi cekmek cekilir gunbatimi gundogumu balayi piknik selale magara kanyon kale kalesi kilise camii cami antik kent kenti kopru yayla yaylalar '
  + 'yaylasi vadi orman tepe tepede tepeler toprak bulut polis saglik hastane eczane ziyaret yildiz yildizlar isik isiklar isiklari ani anilar anlar yogun yalniz gunbatimi sakinlik gurme '
  + 'yolustu bitmis kopya durum surum surus surucu paylas paylasim hesap yorum diger ardindan ayrica things places place hotel hotels where what when which there their about around between nature history historical museum museums beach beaches food '
  + 'restaurant restaurants weekend itinerary route travel trip visit days nights best good cheap quiet hidden family friends weather today tomorrow distance driving walking '
  + 'could would should please thanks near nearby turkey turkish '
  // Çekimli günlük sözcükler, ülkeler ve dönemler (27 Aralık 2026): "durağın" Durağan, "yıldızlı otel" Yıldızeli, "Almanya'dan" Alanya olmasın.
  + 'duragi duragin duragini duraga duraginda duraktan durakta duraklari duraklarin karsi karsiya karsida karsidan karsisi karsisinda yildizli yildizsiz arama aramada aramasi '
  + 'arasina arasindan aralarinda etkinlik etkinlikler etkinlikleri etkinlikten osmanli bizans roma romali almanya fransa italya ispanya hollanda belcika avusturya isvicre '
  + 'ingiltere irlanda isvec norvec danimarka finlandiya polonya romanya macaristan bulgaristan yunanistan gurcistan ermenistan azerbaycan rusya ukrayna amerika kanada japonya '
  + 'bulacagim bulacagin bulacagiz bulacak bulabilir bulabilirim bulamadim buldum bulunan bulundugum bulunur bulmak '
  + 'kore cin hindistan iran irak suriye misir avustralya portekiz cekya sirbistan hirvatistan arnavutluk makedonya bosna germany france italy spain greece georgia russia');

/* ───────────── Takma ve yabancı adlar ───────────── */
const ALIASES: Record<string, string> = {
  antep: 'Gaziantep', urfa: 'Şanlıurfa', maras: 'Kahramanmaraş', afyon: 'Afyonkarahisar', icel: 'Mersin', izmit: 'İzmit', smyrna: 'İzmir', konstantiniyye: 'İstanbul',
  constantinople: 'İstanbul', stamboul: 'İstanbul', estambul: 'İstanbul', stambul: 'İstanbul', trebizond: 'Trabzon', angora: 'Ankara', cappadocia: 'Kapadokya', kappadokien: 'Kapadokya', kappadokia: 'Kapadokya',
  cappadoce: 'Kapadokya', capadocia: 'Kapadokya', ephesus: 'Efes', ephesos: 'Efes', ephese: 'Efes', efeso: 'Efes', efesantikkenti: 'Efes', truva: 'Troya', troy: 'Troya', troja: 'Troya', troie: 'Troya', troia: 'Troya',
  olympos: 'Olimpos', olympus: 'Olimpos', sardis: 'Sardes', sart: 'Sardes', pergamum: 'Pergamon', trilye: 'Tirilye', zeytinbagi: 'Tirilye', cunda: 'Cunda Adası', alibeyadasi: 'Cunda Adası', avsa: 'Avşa Adası', bogaz: 'İstanbul Boğazı',
  bogazici: 'İstanbul Boğazı', bosphorus: 'İstanbul Boğazı', bosporus: 'İstanbul Boğazı', bosphore: 'İstanbul Boğazı', bosforo: 'İstanbul Boğazı', prensadalari: 'Adalar', princesislands: 'Adalar', princeislands: 'Adalar',
  hagiasophia: 'Ayasofya', saintesophie: 'Ayasofya', santasofia: 'Ayasofya', bluemosque: 'Sultanahmet Camii', blauemoschee: 'Sultanahmet Camii', mosqueebleue: 'Sultanahmet Camii', mezquitaazul: 'Sultanahmet Camii',
  moscheablu: 'Sultanahmet Camii', topkapipalace: 'Topkapı Sarayı', dolmabahcepalace: 'Dolmabahçe Sarayı', galatatower: 'Galata Kulesi', galataturm: 'Galata Kulesi', tourdegalata: 'Galata Kulesi',
  torredegalata: 'Galata Kulesi', torredigalata: 'Galata Kulesi', maidenstower: 'Kız Kulesi', basilicacistern: 'Yerebatan Sarnıcı', grandbazaar: 'Kapalıçarşı', grandbazar: 'Kapalıçarşı', granbazar: 'Kapalıçarşı',
  grosserbasar: 'Kapalıçarşı', spicebazaar: 'Mısır Çarşısı', mountnemrut: 'Nemrut Dağı', mountararat: 'Ağrı Dağı', ararat: 'Ağrı Dağı', lakevan: 'Van Gölü', saltlake: 'Tuz Gölü', sumelamonastery: 'Sümela Manastırı',
  butterflyvalley: 'Kelebekler Vadisi', kackarlar: 'Kaçkar Dağı', kackardaglari: 'Kaçkar Dağı', kazdagi: 'Kazdağları', kazdaglari: 'Kazdağları', macahel: 'Camili', simena: 'Kaleköy', marmaraadasi: 'Marmara', fethipasakorusu: 'Kuzguncuk',
  sanliurfabaliklgol: 'Balıklıgöl', deadsea: 'Ölüdeniz', yenifoca: 'Yeni Foça', eskifoca: 'Foça', ihlara: 'Ihlara Vadisi', bagbasi: 'Bağbaşı', gobekli: 'Göbeklitepe',
};
/** Latin alfabesi dışındaki dillerde sözcük sınırı/çekim farklı: metnin içinde aranır, sıra metindeki sıradır. */
const SCRIPTS: Array<[string, string]> = ([
  ['İstanbul', 'стамбул|константинопол|イスタンブール|イスタンブル|이스탄불|伊斯坦布尔|伊斯坦堡'], ['Ankara', 'анкар|アンカラ|앙카라|安卡拉'], ['İzmir', 'измир|イズミル|이즈미르|伊兹密尔'],
  ['Antalya', 'анталь|анталия|анталию|анталии|アンタルヤ|アンタリヤ|안탈리아|안탈야|安塔利亚|安塔利亞'], ['Kapadokya', 'каппадоки|カッパドキア|카파도키아|卡帕多奇亚|卡帕多西亚|卡帕多細亞'],
  ['Pamukkale', 'памуккал|パムッカレ|파묵칼레|棉花堡|帕穆克卡莱'], ['Efes', 'эфес|エフェソス|エフェス|에페소스|에페스|以弗所'], ['Troya', 'троя|троя|трою|троя́|トロイ|트로이|特洛伊'],
  ['Bodrum', 'бодрум|ボドルム|보드룸|博德鲁姆'], ['Trabzon', 'трабзон|トラブゾン|트라브존|特拉布宗'], ['Fethiye', 'фетхие|フェティエ|페티예|费特希耶'], ['Göreme', 'гёреме|гереме|ギョレメ|괴레메|格雷梅'],
  ['Alanya', 'алань|алания|аланию|алании|アランヤ|알라니아|알라냐|阿拉尼亚'], ['Marmaris', 'мармарис|マルマリス|마르마리스|马尔马里斯'], ['Bursa', 'бурса|бурсе|бурсу|бурсы|ブルサ|부르사|布尔萨'],
  ['Konya', 'конья|конье|конью|коньи|コンヤ|콘야|科尼亚'], ['Kuşadası', 'кушадас|クシャダス|쿠사다시|库萨达斯'], ['Side', 'сиде|シデ|시데|锡德'], ['Kemer', 'кемер|ケメル|케메르|凯梅尔'], ['Kaş', 'в каш|из каша|カシュ|卡什'],
  ['Göbeklitepe', 'гёбекли|гебекли|ギョベクリ|괴베클리|哥贝克力'], ['Ayasofya', 'айя-софи|айя софи|святой софи|アヤソフィア|아야소피아|圣索菲亚|聖索菲亞'], ['Sultanahmet Camii', 'голубая мечеть|голубой мечети|голубую мечеть|ブルーモスク|블루 모스크|블루모스크|蓝色清真寺'],
  ['Topkapı Sarayı', 'топкап|トプカプ|톱카프|톱카피|托普卡帕'], ['Galata Kulesi', 'галатск|ガラタ|갈라타|加拉太|加拉塔'], ['Kapalıçarşı', 'гранд-базар|гранд базар|グランドバザール|그랜드 바자르|大巴扎'], ['Ölüdeniz', 'олюдениз|オルデニズ|욀뤼데니즈|厄吕代尼兹'],
  ['Van', 'озеро ван|ヴァン|바키 반|凡城'], ['Mardin', 'мардин|マルディン|마르딘|马尔丁'], ['Kars', 'карс |карсе|カルス|卡尔斯'], ['Şanlıurfa', 'шанлыурф|シャンルウルファ|샨르우르파|尚勒乌尔法'], ['Gaziantep', 'газиантеп|ガズィアンテプ|가지안테프|加济安泰普'],
  ['İstanbul Boğazı', 'босфор|ボスポラス|보스포루스|博斯普鲁斯'], ['Çeşme', 'чешме|チェシュメ|체시메|切什梅'], ['Karadeniz', 'чёрное море|черное море|черного моря|чёрного моря|黒海|흑해|黑海'], ['Nemrut Dağı', 'немрут|ネムルト|넴루트|内姆鲁特'],
] as Array<[string, string]>).flatMap(([name, list]) => list.split('|').map((text): [string, string] => [text, name])).sort((a, b) => b[0].length - a[0].length);

/* ───────────── Dizin ───────────── */
type Entry = { spot: Spot; base: number; short?: boolean };
const provinceNames = new Map(provinces.map((item) => [item.plate, item.name]));
let core: Map<string, Entry[]> | undefined;
/** Veri seti kayıtları: anahtar → satır sıraları. Yer bilgisi ancak soruda geçince kurulur. */
type Rows = number | number[];
const rowKeys = new Map<string, Rows>();
const rowsOf = (map: Map<string, Rows>, key: string): number[] => { const value = map.get(key); return value === undefined ? [] : typeof value === 'number' ? [value] : value; };
/** Kısa adlar: "sumela" → Sümela Manastırı. */
const shortKeys = new Map<string, Rows>();
let indexed = 0;
let complete = false;

export function provinceSpot(city: Province): Spot {
  return { key: 'il-' + city.plate, name: city.name, point: city.point, plate: city.plate, province: city.name, kind: 'il', type: 'İl' };
}
const REGION_POINTS: Record<GeoRegion, [number, number]> = { Marmara: [40.6, 28.4], Ege: [38.3, 28.0], Akdeniz: [36.9, 32.2], 'İç Anadolu': [39.0, 33.8],
  Karadeniz: [40.9, 38.0], 'Doğu Anadolu': [39.2, 41.6], 'Güneydoğu Anadolu': [37.6, 39.6] };

function coreIndex() {
  if (core) return core;
  const index = new Map<string, Entry[]>();
  const add = (key: string, spot: Spot, base: number) => {
    const list = index.get(key);
    if (list) list.push({ spot, base }); else index.set(key, [{ spot, base }]);
  };
  for (const city of provinces) add(nameKey(city.name), provinceSpot(city), 100);
  const area = (name: string, plates: number[], point: [number, number], ...keys: string[]) => {
    const spot: Spot = { key: 'bölge-' + nameKey(name), name, point: { latitude: point[0], longitude: point[1] }, plate: 0, province: '', kind: 'bölge', type: 'Bölge', plates };
    for (const key of keys) add(key, spot, 96);
  };
  for (const region of geoRegions) {
    const key = nameKey(region);
    area(region, provinces.filter((item) => item.region === region).map((item) => item.plate), REGION_POINTS[region], key, key + 'bolgesi');
  }
  area('Güneydoğu Anadolu', provinces.filter((item) => item.region === 'Güneydoğu Anadolu').map((item) => item.plate), REGION_POINTS['Güneydoğu Anadolu'], 'guneydogu');
  area('Doğu Karadeniz', [52, 28, 61, 53, 8, 29, 69], [40.8, 39.9], 'dogukaradeniz', 'dogukaradenizbolgesi');
  area('Batı Karadeniz', [14, 81, 67, 74, 78, 37, 57], [41.3, 32.6], 'batikaradeniz');
  area('Trakya', [22, 39, 59, 17], [41.3, 27.1], 'trakya', 'trakyabolgesi');
  add('kapadokya', { key: 'bolge-kapadokya', name: 'Kapadokya', point: { latitude: 38.6431, longitude: 34.8289 }, plate: 50, province: 'Nevşehir', kind: 'belde', type: 'Bölge' }, 98);
  add('likyayolu', { key: 'bolge-likya-yolu', name: 'Likya Yolu', point: { latitude: 36.5503, longitude: 29.1206 }, plate: 48, province: 'Muğla', district: 'Fethiye', kind: 'belde', type: 'Yürüyüş yolu' }, 95);
  add('kapalicarsi', { key: 'yer-kapalicarsi', name: 'Kapalıçarşı', point: { latitude: 41.0106, longitude: 28.9681 }, plate: 34, province: 'İstanbul', district: 'Fatih', kind: 'yer', type: 'Tarihî çarşı' }, 95);
  add('misircarsisi', { key: 'yer-misir-carsisi', name: 'Mısır Çarşısı', point: { latitude: 41.0165, longitude: 28.9705 }, plate: 34, province: 'İstanbul', district: 'Fatih', kind: 'yer', type: 'Tarihî çarşı' }, 95);
  add('tuzgolu', { key: 'yer-tuz-golu', name: 'Tuz Gölü', point: { latitude: 39.0742, longitude: 33.4117 }, plate: 68, province: 'Aksaray', district: 'Şereflikoçhisar', kind: 'yer', type: 'Göl' }, 95);

  const names = require('../data/placeNames.json') as { districts: Array<[string, number, number, number, number]>; spots: Array<[string, number, string, string, number, number]> };
  for (const [name, plate, district, type, latitude, longitude] of names.spots) {
    const spot: Spot = { key: 'yer-' + plate + '-' + nameKey(name), name, point: { latitude: latitude / 1e4, longitude: longitude / 1e4 }, plate,
      province: provinceNames.get(plate) ?? '', district: district || undefined, kind: /^(Belde|Köy|Semt|Tarihî semt)$/.test(type) ? 'belde' : 'yer', type };
    add(nameKey(name), spot, 90);
    const short = shortName(name);
    if (short && !index.has(short)) add(short, spot, 84);
  }
  // Aynı adlı ilçelerde nüfusu büyük olan önde (Edremit: Balıkesir 41 bin, Van 7 bin).
  for (const [name, plate, latitude, longitude, people] of names.districts) {
    const key = nameKey(name);
    const popular = POPULAR.has(key) && !(index.get(key)?.length) ? 8 : 0;
    add(key, { key: 'ilce-' + plate + '-' + key, name, point: { latitude: latitude / 1e4, longitude: longitude / 1e4 }, plate,
      province: provinceNames.get(plate) ?? '', kind: 'ilçe', type: 'İlçe' }, 80 + popular + Math.min(6, Math.log2(1 + people)) / 1.5);
  }
  for (const row of searchCatalog.turkeyCities) {
    const key = nameKey(row[2]);
    const point = { latitude: row[5], longitude: row[6] };
    if (key.length < 3 || index.get(key)?.some((entry) => distanceMeters(entry.spot.point, point) < 40_000)) continue;
    const plate = areaPlate(row[4]);
    if (!plate) continue;
    add(key, { key: 'belde-' + row[1], name: row[2], point, plate, province: provinceNames.get(plate)!, kind: 'belde', type: 'Yerleşim' }, 46);
  }
  return core = index;
}

const areaPlates = new Map<string, number>();
/** GeoNames il adı ("İzmir Province", "Canakkale", "Istanbul") → plaka. */
function areaPlate(area: string) {
  if (!areaPlates.size) for (const city of provinces) areaPlates.set(nameKey(city.name), city.plate);
  const known = areaPlates.get(area);
  if (known !== undefined) return known;
  const plate = areaPlates.get(nameKey(area.replace(/ Province$/, ''))) ?? 0;
  areaPlates.set(area, plate);
  return plate;
}

/** "Sümela Manastırı" → "sumela"; genel bir sözcük ya da çok kısa kalan ad kısaltılmaz. */
function shortName(name: string) {
  const parts = name.split(/\s+/).map(nameKey).filter(Boolean);
  let end = parts.length;
  while (end > 1 && TAIL.has(parts[end - 1])) end -= 1;
  if (end === parts.length) return '';
  const rest = parts.slice(0, end);
  const key = rest.join('');
  // "Aydın Dağları" → "aydın" ilin adıdır.
  return key.length < 5 || areaPlate(key) || rest.every((word) => GENERIC.has(word) || NOT_SHORT.has(word)) || NOT_SHORT.has(key) ? '' : key;
}

function push(map: Map<string, Rows>, key: string, index: number) {
  const list = map.get(key);
  if (list === undefined) map.set(key, index); // 16 bin adın çoğu tektir: dizi değil sayı tutulur.
  else if (typeof list === 'number') map.set(key, [list, index]);
  else list.push(index);
}
function indexRow(index: number, name: string) {
  // "Ayasofya Camii, Trabzon", "Karagöl (Giresun)": il eki adın parçası değildir; ili satırdan gelir.
  const cut = name.search(/\s*[(,]/);
  const plain = cut > 2 ? name.slice(0, cut) : name;
  const key = nameKey(plain);
  if (key.length < 3 || (plain.length < 24 && plain.split(/\s+/).every((word) => GENERIC.has(nameKey(word))))) return;
  push(rowKeys, key, index);
  // Kısa ad yalnız tanınmış yerde: "Sümela" evet, "Bulut Şelalesi" → "bulut" hayır.
  const short = catalogRowLinks(index) >= 5 ? shortName(plain) : '';
  if (short) push(shortKeys, short, index);
}
function indexSlice() {
  for (let i = 0; i < 40; i += 1) {
    const name = catalogRowName(indexed);
    if (name === undefined) { complete = indexed > 0; return false; }
    indexRow(indexed, name);
    indexed += 1;
  }
  return true;
}

/** Ad dizinini küçük parçalarla kurar (dokunuşlar beklemez). Asistan açılınca arka planda çağrılır. */
export async function prepareNames(signal: AbortSignal) {
  coreIndex();
  if (complete) return true;
  if (!await prepareMapCatalog(signal)) return false;
  await runCatalogSlices(indexSlice, signal);
  return complete;
}

const linkBase = (links: number) => (links >= 40 ? 92 : links >= 20 ? 88 : links >= 8 ? 78 : links >= 3 ? 66 : links >= 1 ? 56 : 44);

function rowEntry(index: number, penalty: number): Entry | undefined {
  const row = catalogRow(index);
  if (!row) return undefined;
  const name = row.name.replace(/\s*[(,].*$/, '') || row.name;
  return { base: linkBase(row.links) - penalty + Math.min(2, row.links / 60), short: penalty > 0 && row.links < 40, spot: { key: 'yer-' + index, name, point: row.point, plate: row.plate,
    province: provinceNames.get(row.plate) ?? '', district: row.district, kind: 'yer', row: index } };
}

let aliasIndex: Map<string, string[]> | undefined;
function aliasesOf(key: string) {
  if (!aliasIndex) {
    aliasIndex = new Map();
    for (const [alias, name] of Object.entries(ALIASES)) aliasIndex.set(nameKey(name), [...aliasIndex.get(nameKey(name)) ?? [], alias]);
  }
  return aliasIndex.get(key) ?? [];
}

/** Anahtarın bütün anlamları: il, ilçe, popüler yer, yerleşim ve gömülü yerler; aynı noktayı gösterenler tek kayıtta birleşir. */
function entriesFor(key: string): Entry[] {
  const target = ALIASES[key];
  const main = target ? nameKey(target) : key;
  const list = [...coreIndex().get(main) ?? []];
  const add = (index: number, penalty: number) => {
    const entry = rowEntry(index, penalty);
    if (!entry) return;
    // Yerleşimin kendisi ile aynı adlı kayıt (Side, Gökçeada, Olimpos): yerleşim kalır, ayrıntı satırı ona bağlanır.
    const same = list.find((other) => distanceMeters(other.spot.point, entry.spot.point) < (other.spot.kind === 'il' ? 25_000 : 9_000));
    if (!same) { list.push(entry); return; }
    if (same.spot.kind === 'il' || same.spot.row !== undefined) return;
    if (penalty && same.base >= entry.base) return;
    // Pamukkale ilçesinin merkezi Denizli'de, travertenler 15 km ötede: bilinen yer ilçeden önce gelir.
    same.spot = { ...same.spot, row: index };
    same.base = Math.max(same.base, entry.base);
  };
  for (const index of rowsOf(rowKeys, main)) add(index, 0);
  // "Sardes" veri setinde "Sardis" adıyla kayıtlı: ayrıntı satırı takma addan bulunur.
  if (list.length && list.every((entry) => entry.spot.row === undefined)) for (const alias of aliasesOf(main)) for (const index of rowsOf(rowKeys, alias)) add(index, 0);
  for (const index of rowsOf(shortKeys, main)) add(index, 14);
  return list;
}

/* ───────────── Sözcükler ve ekler ───────────── */
type Token = { raw: string; key: string; start: number; end: number; capital: boolean; first: boolean; tail?: string };
// Japonca, Çince ve Korecede ad ile ek bitişiktir ("Kaş까지", "Kaşへ"): Latin harfli ad orada biter.
const TOKEN = /[A-Za-z\u00C0-\u024F\u0307]+(?=[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF])|[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]+|[\p{L}\p{N}\u0307]+(?:['’ʼ`´][\p{L}\p{N}\u0307]+)?/gu;

function tokenize(text: string): Token[] {
  const shouting = !/\p{Ll}/u.test(text);
  const out: Token[] = [];
  for (const match of text.matchAll(TOKEN)) {
    let start = match.index;
    let cut = match[0].search(/['’ʼ`´]/);
    let raw = cut > 0 ? match[0].slice(0, cut) : match[0];
    // Fransızca/İtalyanca tanımlık: "d'Istanbul", "dell'Egeo" → ad kesme işaretinden sonradır.
    if (cut > 0 && /^(?:[a-z]|all|dell|nell|dall|sull|qu)$/i.test(raw)) { start += cut + 1; raw = match[0].slice(cut + 1); cut = -1; }
    const key = nameKey(raw);
    if (!key) continue;
    out.push({ raw, key, start, end: match.index + match[0].length, capital: !shouting && /^\p{Lu}/u.test(raw),
      first: !out.length || /[.!?\n:]\s*$/.test(text.slice(0, start)), tail: cut > 0 ? nameKey(match[0].slice(cut + 1)) : undefined });
  }
  return out;
}

const ENDINGS: Array<[string, SpotRole | undefined]> = [
  ['ndaki', 'in'], ['ndeki', 'in'], ['dayim', 'in'], ['deyim', 'in'], ['tayim', 'in'], ['teyim', 'in'], ['dayiz', 'in'], ['deyiz', 'in'], ['tayiz', 'in'], ['teyiz', 'in'],
  ['dayken', 'in'], ['deyken', 'in'], ['tayken', 'in'], ['teyken', 'in'], ['daki', 'in'], ['deki', 'in'], ['taki', 'in'], ['teki', 'in'],
  ['ndan', 'from'], ['nden', 'from'], ['dan', 'from'], ['den', 'from'], ['tan', 'from'], ['ten', 'from'],
  ['nda', 'in'], ['nde', 'in'], ['da', 'in'], ['de', 'in'], ['ta', 'in'], ['te', 'in'],
  ['nin', undefined], ['nun', undefined], ['in', undefined], ['un', undefined],
  ['ya', 'to'], ['ye', 'to'], ['na', 'to'], ['ne', 'to'], ['a', 'to'], ['e', 'to'],
  ['yla', undefined], ['yle', undefined], ['la', undefined], ['le', undefined],
  ['yi', undefined], ['yu', undefined], ['ni', undefined], ['nu', undefined], ['i', undefined], ['u', undefined],
];
const ROLE_OF = new Map(ENDINGS);
/** Ek almış gibi görünen sözcükler: "kilise" Kilis'e, "karşı" Kars'ı, "kasa" Kaş'a değildir. */
const NOT_INFLECTED = words('kilise karsi karsida karsidan kasa kasada masa vana usta orda burda nerde bile ile sade sadece ordan burdan nerden muslu kalede kaleden arada '
  + 'arasi arasinda aradan sirada sirayla adada adaya adadan tuzlu tuzda gazi binde yolda yolla sayla halde elde evde evden eve hande bore bolu\'nde musa ise isin onun onda '
  + 'bunda sunda anda andan aninda anini hanin hani handa bora bornoz derece dere cinde icinde icinden disinda ustunde altinda yanina yanindaki yaninda '
  + 'cana canan canli cana ata atta atin birde birden biri derken simde sari sarin');

type Stem = { key: string; letters: number; role?: SpotRole; cased: boolean };
/** Sözcüğün olası kökleri. Kesme işareti varsa kök kesindir; yoksa eksiz hâli ve atılabilen her ek denenir. */
function stemsOf(token: Token): Stem[] {
  const { key, tail } = token;
  if (tail !== undefined) return [{ key, letters: key.length, role: ROLE_OF.get(tail), cased: true }];
  const out: Stem[] = [{ key, letters: key.length, cased: false }];
  if (NOT_INFLECTED.has(key)) return out;
  for (const [ending, role] of ENDINGS) {
    const letters = key.length - ending.length;
    if (letters < 2 || !key.endsWith(ending)) continue;
    const stem = key.slice(0, letters);
    out.push({ key: stem, letters, role, cased: true });
    // Yumuşama: Zonguldağa → Zonguldak, Tokadı → Tokat.
    const soft = 'gdbc'.indexOf(stem[letters - 1]);
    if (soft >= 0 && /^[aeiu]/.test(ending)) out.push({ key: stem.slice(0, -1) + 'ktpc'[soft], letters: letters - 1, role, cased: true });
  }
  return out;
}

const PLAIN = /[a-zıâîû]/;
const lower = (letter: string) => (letter === 'I' ? 'ı' : letter === 'İ' ? 'i' : letter.toLowerCase());
/**
 * Yazılan harfler ada uyuyor mu? Aksanı atılmış yazım kabul ("canakkale", dönüş = atlanan aksan sayısı); adda olmayan aksan
 * kabul değil: "karşı" Kars, "kâşif" Kaş değildir. Uymuyorsa -1.
 */
function omittedAccents(typed: string, name: string, letters: number) {
  const pure = (text: string) => Array.from(text.normalize('NFC')).filter((letter) => nameKey(letter));
  const a = pure(typed);
  const b = pure(name);
  let omitted = 0;
  for (let i = 0; i < Math.min(letters, a.length, b.length); i += 1) {
    const x = lower(a[i]);
    const y = lower(b[i]);
    if (x === y || nameKey(x) !== nameKey(y)) continue;
    if (!PLAIN.test(x)) return -1;
    if (!PLAIN.test(y)) omitted += 1;
  }
  return omitted;
}

/* ───────────── Yakın yazım (küçük hatalar) ───────────── */
/** Damerau-Levenshtein; `limit` aşılınca durur. */
function editDistance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      let value = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, before[j - 2] + 1);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    before = previous;
    previous = row;
  }
  return previous[b.length];
}

let famous: Map<string, string[]> | undefined;
let famousComplete = false;
/** Yazım düzeltmesinde aranan bilinen adlar (~2.500): iller, ilçeler, popüler yerler, Vikipedi'de çok dilli yerler. */
function famousKeys() {
  if (famous && famousComplete === complete) return famous;
  const keys = new Set<string>();
  for (const [key, entries] of coreIndex()) if (key.length >= 5 && entries.some((entry) => entry.base >= 78)) keys.add(key);
  for (const source of [rowKeys, shortKeys]) for (const key of source.keys()) if (key.length >= 5 && !keys.has(key) && rowsOf(source, key).some((index) => catalogRowLinks(index) >= 8)) keys.add(key);
  for (const key of Object.keys(ALIASES)) if (key.length >= 6) keys.add(key);
  famousComplete = complete;
  famous = new Map();
  // İlk harf ve (uzun adda ilk harf yanlışsa) ikinci harf kovaları: her sözcük 2.500 ad yerine ~100 adla karşılaştırılır.
  for (const key of keys) for (const bucket of ['1' + key[0], '2' + key[1]]) {
    const list = famous.get(bucket);
    if (list) list.push(key); else famous.set(bucket, [key]);
  }
  return famous;
}
/**
 * En yakın bilinen ad. Kısa ya da küçük harfli eksiz sözcükte hata payı verilmez ("kopya" Konya, "paylaş" Payas olmasın):
 * `sure` = kesme işareti ya da cümle içinde büyük harf var; `placed` = -de/-den/-e eki var.
 */
function closestKey(key: string, sure = true, placed = true) {
  if (key.length < (sure ? 5 : placed ? 6 : 7)) return undefined;
  if (EVERYDAY.has(key) || NOT_INFLECTED.has(key) || WEAK.has(key) || SEMI.has(key)) return undefined;
  const limit = key.length >= (sure ? 8 : 10) ? 2 : 1;
  let best: { key: string; distance: number } | undefined;
  const names = famousKeys();
  for (const bucket of sure && key.length >= 7 ? ['1' + key[0], '2' + key[1]] : ['1' + key[0]]) {
    for (const name of names.get(bucket) ?? []) {
      // Ad günlük sözcük olmamalı: "hayat" Bayat, "arabanla" Araban değildir.
      if (Math.abs(name.length - key.length) > limit || WEAK.has(name) || SEMI.has(name)) continue;
      const distance = editDistance(key, name, best ? best.distance : limit);
      if (distance <= limit && (!best || distance < best.distance)) best = { key: name, distance };
    }
  }
  return best;
}

/* ───────────── Tanıma ───────────── */
const STRONG = 60;
const LOOSE = 46;
type Hit = { from: number; to: number; stem: Stem; score: number; ranked: Array<{ spot: Spot; score: number; base?: number; short?: boolean }>; guessed?: boolean };

function rank(entries: Entry[], context: NameContext, plates: ReadonlySet<number>) {
  return entries.map(({ spot, base, short }) => ({ spot, short, base, score: base + (plates.has(spot.plate) || (plates.size && spot.kind === 'il') ? 40 : 0)
    + (context.plate && spot.plate === context.plate ? 16 : 0)
    + (context.point && distanceMeters(context.point, spot.point) < 80_000 ? 5 : 0) })).sort((a, b) => b.score - a.score);
}

function evidence(tokens: Token[], from: number, to: number, stem: Stem, entry: Entry, context: NameContext) {
  const first = tokens[from];
  const last = tokens[to];
  const typed = tokens.slice(from, to + 1).map((token) => token.raw).join('');
  const before = tokens.slice(from, to).reduce((sum, token) => sum + token.key.length, 0);
  const omitted = omittedAccents(typed, entry.spot.name, before + stem.letters);
  let score = 12 * (to - from);
  // Takma ad ve kısa adda harfler asıl adla hizalanmaz.
  if (omitted < 0 && nameKey(entry.spot.name).startsWith(tokens.slice(from, to).map((token) => token.key).join('') + stem.key)) return -Infinity;
  if (omitted > 0) score -= 12;
  if (last.tail !== undefined) score += stem.role || /^(n?in|n?un|y?[iu]|y?l[ae]|s)$/.test(last.tail) ? 25 : 12;
  else if (stem.cased) score += 8;
  if (first.capital) score += first.first ? 4 : 12;
  const after = tokens[to + 1];
  if (after && (AFTER.has(after.key) || AFTER.has(after.key.replace(/(?:n?[dt][ae]n?|n?[ae])$/, '')))) score += 14;
  if (from === to) {
    const weak = WEAK.has(stem.key) || EVERYDAY.has(stem.key) || (context.foreign && FOREIGN_WEAK.has(stem.key));
    if (weak) score -= 60;
    else if (SEMI.has(stem.key)) score -= 25;
  } else if (stem.key.length + before < 7) score -= 40; // "o lay" → Olay gibi iki kısa sözcük yan yana.
  return score;
}

function scan(tokens: Token[], context: NameContext, plates: ReadonlySet<number>, fuzzy: boolean): Hit[] {
  const hits: Hit[] = [];
  for (let from = 0; from < tokens.length; from += 1) {
    let prefix = '';
    for (let to = from; to < Math.min(tokens.length, from + 6); to += 1) {
      if (to > from) {
        if (tokens[to - 1].tail !== undefined) break;
        prefix += tokens[to - 1].key;
      }
      let best: Hit | undefined;
      let bestOrder = 0;
      if (fuzzy && EVERYDAY.has(tokens[to].key)) continue;
      for (const stem of stemsOf(tokens[to])) {
        let key = prefix + stem.key;
        let penalty = 0;
        if (fuzzy) {
          if (to - from > 2) continue;
          const near = closestKey(key, tokens[to].tail !== undefined || (tokens[from].capital && !tokens[from].first), Boolean(stem.role));
          if (!near) continue;
          key = near.key;
          penalty = near.distance * 12;
        }
        const entries = entriesFor(key);
        if (!entries.length) continue;
        const ranked = rank(entries, context, plates).flatMap(({ spot, score, short, base }) => {
          const proof = fuzzy ? (tokens[from].capital ? 6 : 0) + (stem.cased ? 4 : 0) - penalty
            : evidence(tokens, from, to, stem, { spot, base: score }, context);
          return proof === -Infinity ? [] : [{ spot, short, base, score: score + proof }];
        }).sort((a, b) => b.score - a.score);
        if (!ranked.length) continue;
        // Eksiz tam ad, ek atılarak bulunandan önce gelir: "Troya" → "Troy" + "a" değil.
        const order = ranked[0].score - (stem.cased && tokens[to].tail === undefined ? 9 : 0);
        if (!best || order > bestOrder) { best = { from, to, stem, score: ranked[0].score, ranked, guessed: fuzzy }; bestOrder = order; }
      }
      if (best) hits.push(best);
    }
  }
  return hits;
}

/** Uzun ad kısa addan, güçlü kanıt zayıftan önce; çakışanlar elenir. */
function choose(hits: Hit[], threshold: number, known = 0) {
  const taken = new Set<number>();
  const out: Hit[] = [];
  for (const hit of hits.filter((item) => item.score >= threshold && (item.ranked[0].base ?? 0) >= known).sort((a, b) => (b.to - b.from) - (a.to - a.from) || b.score - a.score)) {
    let free = true;
    for (let i = hit.from; i <= hit.to; i += 1) if (taken.has(i)) free = false;
    if (!free) continue;
    for (let i = hit.from; i <= hit.to; i += 1) taken.add(i);
    out.push(hit);
  }
  return out;
}

/** Çok sayıda eş adlı küçük yer (60 "Ulu Cami") bağlam olmadan tahmin edilmez. */
function settled(hit: Hit) {
  const [top, next] = hit.ranked;
  return !next || top.score - next.score >= 3 || hit.ranked.filter((item) => top.score - item.score < 3).length <= 3;
}

const BETWEEN = /\b(?:arasi|arasinda|arasindaki|kac km|kac kilometre|mesafe|between|distance|how far|yoksa|veya|ya da|or|vs|oder|ou|o)\b|\bm[iu]\b.*\bm[iu]\b/;
const CASE_FROM = words('from von vom desde depuis dal dalla');
const CASE_TO = words('to nach bis hasta vers until');

function foreignMentions(query: string, context: NameContext): Mention[] {
  if (!/[\u0400-\u04ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(query)) return [];
  const text = query.toLowerCase();
  const out: Mention[] = [];
  for (const [part, name] of SCRIPTS) {
    const start = text.indexOf(part);
    if (start < 0 || out.some((item) => start < item.end && item.start < start + part.length)) continue;
    const [top, ...rest] = rank(entriesFor(nameKey(name)), context, new Set());
    if (top) out.push({ spot: top.spot, score: 90, start, end: start + part.length, others: rest.slice(0, 3).map((item) => item.spot) });
  }
  return out;
}

/**
 * Sorudaki yerler, metindeki sırayla. `context`: sohbetteki son yer ve konum; yalnız aynı adlı yerler arasında karar verir,
 * soruda ad yoksa hiçbir yer uydurulmaz.
 */
export function findMentions(query: string, context: NameContext = {}): Mention[] {
  const text = query.normalize('NFC').slice(0, context.answer ? 1_800 : 600);
  const other = foreignMentions(text, context);
  // "Asian side", "side trip": İngilizcede Side değil.
  const tokens = tokenize(context.foreign ? text.replace(/\b(?:asian|european|other|this|that|each|either|both|one|south|north|east|west)\s+side\b|\bside\s+(?:trips?|effects?|by|street|dish(?:es)?|of)\b/gi, (part) => ' '.repeat(part.length)) : text);
  if (!tokens.length || tokens.length > (context.answer ? 400 : 120)) return other;

  const read = (threshold: number, fuzzy = false, known = 0) => {
    const firstPass = choose(scan(tokens, context, new Set(), fuzzy), threshold, known);
    // Cümlede adı geçen il, aynı adlı yerlerde hangisinin sorulduğunu söyler: "Van Edremit", "Trabzon Ayasofya".
    const plates = new Set(firstPass.filter((hit) => hit.ranked[0].spot.kind === 'il').map((hit) => hit.ranked[0].spot.plate));
    return plates.size ? choose(scan(tokens, context, plates, fuzzy), threshold, known) : firstPass;
  };
  let hits = read(STRONG);
  if (!context.answer) {
    if (!hits.length && !other.length) hits = read(STRONG, true);
    if (!hits.length && !other.length) hits = read(LOOSE, false, 78);
  }

  const folded = tokens.map((token) => token.key).join(' ');
  let mentions = hits.filter(settled).map((hit): Mention => {
    const [top, ...rest] = hit.ranked;
    const previous = tokens[hit.from - 1];
    const role = hit.stem.role ?? (previous && context.foreign ? (CASE_FROM.has(previous.key) ? 'from' : CASE_TO.has(previous.key) ? 'to' : undefined) : undefined);
    return { spot: top.spot, role, score: hit.score, start: tokens[hit.from].start, end: tokens[hit.to].end, guessed: hit.guessed || undefined,
      others: rest.filter((item) => !item.short && top.score - item.score < 24 && distanceMeters(item.spot.point, top.spot.point) > 5_000).slice(0, 3).map((item) => item.spot) };
  }).concat(other).sort((a, b) => a.start - b.start);

  // Aynı yer iki kez yazılmışsa bir kez; yönü belli olan kalır.
  mentions = mentions.filter((item, index) => !mentions.some((twin, at) => twin.spot.key === item.spot.key && (item.role ? at < index && Boolean(twin.role) : at < index || Boolean(twin.role))));
  // "İzmir Şirince", "Selçuk'ta Efes": geniş yer dar olanın bağlamıdır. "İzmir'den Şirince'ye" ise iki ayrı uçtur.
  const pair = mentions.length === 2 && (BETWEEN.test(folded) || mentions.some((item) => item.role === 'from'));
  if (pair) return mentions;
  return mentions.filter((item) => !mentions.some((inner) => inner !== item && within(inner.spot, item.spot) && !(item.role === 'from' && inner.role !== 'from')));
}

const LEVEL: Record<SpotKind, number> = { bölge: 0, il: 1, ilçe: 2, belde: 3, yer: 4, adres: 4 };
function within(inner: Spot, outer: Spot) {
  if (LEVEL[inner.kind] <= LEVEL[outer.kind]) return false;
  if (outer.kind === 'bölge') return Boolean(outer.plates?.includes(inner.plate));
  return outer.plate === inner.plate && (outer.kind === 'il' || distanceMeters(outer.point, inner.point) < 25_000);
}

/**
 * Dizinde olmayan olası yer adları; internetten aranır (services/travelAssistant.ts): "Bostanlı'da", "Kumrucu Şevki nerede", "bostanlıda".
 * Yazım düzeltmesiyle bulunan ad da aranır: "Bostanlı" (Karşıyaka) dizindeki "Bostancı"ya benzetilmiş olabilir.
 * `sure`: yazım yer adı olduğunu gösteriyor (kesme işaretli ek, art arda büyük harf); değilse yalnız yerleşim adı kabul edilir.
 * Soruda tanınan bir yer varsa yalnız ek almış adlar aranır: "Selin ile İzmir'e" sorusunda Selin bir yer değildir.
 */
export function unknownNames(query: string, known: readonly Mention[], foreign = false) {
  const text = query.normalize('NFC').slice(0, 600);
  const tokens = tokenize(text);
  const out: Array<{ text: string; role?: SpotRole; sure: boolean; start: number; end: number }> = [];
  const usable = (token: Token) => !/^\d+$/.test(token.key) && !EVERYDAY.has(token.key) && !NOT_INFLECTED.has(token.key) && !known.some((item) => !item.guessed && token.start < item.end && item.start < token.end);
  for (let i = 0; i < tokens.length; i += 1) {
    if (!usable(tokens[i])) continue;
    let last = i;
    while (tokens[i].capital && tokens[last].tail === undefined && tokens[last + 1]?.capital && usable(tokens[last + 1])
      && !text.slice(tokens[last].end, tokens[last + 1].start).trim()) last += 1;
    const from = tokens[i];
    const to = tokens[last];
    const sure = last > i || (!foreign && to.tail !== undefined);
    const stem = to.tail === undefined ? stemsOf(to).find((item) => item.role && item.letters >= 5 && !EVERYDAY.has(item.key)) : undefined;
    const name = sure ? text.slice(from.start, to.start) + to.raw : stem ? to.raw.slice(0, stem.letters) : from.capital && !from.first ? to.raw : '';
    if (nameKey(name).length >= 4) out.push({ text: name, role: to.tail === undefined ? stem?.role : ROLE_OF.get(to.tail), sure, start: from.start, end: to.end });
    i = last;
  }
  return out.filter((item) => item.role || !known.some((mention) => !mention.guessed)).sort((a, b) => Number(b.sure) - Number(a.sure));
}

/** Noktaya en yakın il ya da ilçe merkezi; nokta bir ilin içindeyse yalnız o ilden. */
export function nearestTown(point: GeoPoint): Spot | undefined {
  const plate = provincePlateAt(point);
  let best: Spot | undefined;
  let far = 60_000;
  for (const entries of coreIndex().values()) for (const { spot } of entries) {
    if ((spot.kind !== 'il' && spot.kind !== 'ilçe') || (plate && spot.plate !== plate)) continue;
    const distance = distanceMeters(spot.point, point);
    if (distance < far) { far = distance; best = spot; }
  }
  // Büyükşehirlerin merkez ilçeleri (Karaköprü, Sur, Artuklu) şehrin adıyla bilinir.
  const city = best?.kind === 'ilçe' ? provinces.find((item) => item.plate === best!.plate) : undefined;
  return city && distanceMeters(city.point, best!.point) < 8_000 ? provinceSpot(city) : best;
}

/** Buluşma noktası adayları: il ve ilçe merkezleri ile bilinen belde ve semtler. İl merkezinin içindeki ilçeler ("Yunusemre") ilin adıyla geçer. */
export function townSpots(): Spot[] {
  const found = new Map<string, Spot>();
  for (const entries of coreIndex().values()) for (const { spot, base } of entries) {
    if (spot.kind === 'il' || spot.kind === 'ilçe' || (spot.kind === 'belde' && base >= 90 && spot.type !== 'Yürüyüş yolu')) found.set(spot.key, spot);
  }
  return [...found.values()];
}

/** Bilinen gezi yerleri (~200): belde, köy, koy, yayla, göl… (data/placeNames.json) ve tatil ilçeleri. `seaside`: denize kıyısı var. */
export function destinationSpots(): Array<{ spot: Spot; seaside: boolean }> {
  const found = new Map<string, { spot: Spot; seaside: boolean }>();
  for (const [key, entries] of coreIndex()) for (const { spot, base } of entries) {
    if (spot.kind === 'il' || spot.kind === 'bölge' || spot.type === 'Yürüyüş yolu' || (spot.kind === 'ilçe' ? !POPULAR.has(key) : base < 84)) continue;
    if (!found.has(spot.key)) found.set(spot.key, { spot, seaside: SEASIDE.has(key) || /^(Plaj|Koy|Sahil)$/.test(spot.type ?? '') });
  }
  return [...found.values()];
}

/** Tatil beldeleri, köyler ve ilçeler: yerin çevresinde ya da bölgenin (Ege, Karadeniz) illerinde. "Daha sakin bir yer" sorusunda ören yerleri yerine bunlar önerilir. */
export function holidayTowns(spot: Spot, meters: number, limit: number) {
  const found: Array<{ spot: Spot; far: number }> = [];
  for (const [key, entries] of coreIndex()) for (const { spot: town, base } of entries) {
    if (!(town.kind === 'belde' && base >= 90 && town.type !== 'Semt') && !(town.kind === 'ilçe' && POPULAR.has(key))) continue;
    const far = distanceMeters(town.point, spot.point);
    if (spot.plates ? !spot.plates.includes(town.plate) : far <= 3_000 || far > meters) continue;
    if (!found.some((item) => item.spot.key === town.key)) found.push({ spot: town, far });
  }
  found.sort((a, b) => a.far - b.far);
  if (!spot.plates || found.length <= limit) return found.slice(0, limit);
  // Bölgede her ilden sırayla bir yer: liste merkeze yakın tek ile yığılmasın.
  const queues = [...new Set(found.map((item) => item.spot.plate))].map((plate) => found.filter((item) => item.spot.plate === plate));
  const mixed: typeof found = [];
  for (let i = 0; mixed.length < limit; i++) for (const queue of queues) if (queue[i]) mixed.push(queue[i]);
  return mixed.slice(0, limit);
}

export const sameSpot = (a: Spot, b: Spot) => a.key === b.key || distanceMeters(a.point, b.point) < 250;
/** "Selçuk, İzmir" · il için "Türkiye" · bölge için boş. */
export function spotArea(spot: Spot) {
  if (spot.kind === 'il') return 'Türkiye';
  if (spot.kind === 'bölge') return '';
  return [spot.district === spot.name ? '' : spot.district, spot.province].filter(Boolean).join(', ');
}

/** Seçici boşken önerilenler. */
export const popularSpots = () => ['istanbul', 'kapadokya', 'izmir', 'antalya', 'bodrum', 'kas', 'sirince', 'trabzon'].flatMap((key) => entriesFor(key)[0]?.spot ?? []);
/** Yer seçici: yazılan başlangıca uyanlar, önemlisi önce. Boş aramada iller. */
export function searchSpots(text: string, limit = 12): Spot[] {
  const key = nameKey(text.normalize('NFC'));
  if (!key) return provinces.map(provinceSpot);
  const found: Array<{ spot: Spot; score: number }> = [];
  const add = (name: string, make: () => Entry[]) => {
    if (!name.startsWith(key)) return;
    for (const entry of make()) if (entry.spot.kind !== 'bölge') found.push({ spot: entry.spot, score: entry.base + (name.length === key.length ? 30 : 0) - name.length / 4 });
  };
  for (const name of coreIndex().keys()) add(name, () => entriesFor(name));
  if (key.length >= 3) for (const name of rowKeys.keys()) add(name, () => rowsOf(rowKeys, name).slice(0, 4).flatMap((index) => rowEntry(index, 0) ?? []));
  if (key.length >= 4) for (const name of Object.keys(ALIASES)) add(name, () => entriesFor(name));
  if (!found.length && key.length >= 5) { const near = closestKey(key); if (near) for (const entry of entriesFor(near.key)) found.push({ spot: entry.spot, score: entry.base }); }
  found.sort((a, b) => b.score - a.score);
  const out: Spot[] = [];
  for (const { spot } of found) {
    if (out.some((item) => item.key === spot.key || (nameKey(item.name) === nameKey(spot.name) && distanceMeters(item.point, spot.point) < 9_000))) continue;
    if (out.push(spot) >= limit) break;
  }
  return out;
}
