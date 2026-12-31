import type { ImageSourcePropType } from 'react-native';
import { parsePlaceCoordinates, type Place } from './places';
import { provinceNameAt } from './provinceLocation';
import { lowerTr } from './turkishCase';

/*
 * GERÇEK 3B MODELİ OLAN YERLER (31 Aralık 2026). "3D gez" yalnız burada adı olan yerde görünür; model uydurulmaz.
 * Modeller Sketchfab'de, kendi yazarlarının Creative Commons Atıf (CC BY / BY-SA 4.0) izniyle duruyor ve Sketchfab'in kendi
 * görüntüleyicisinde açılıyor (help.sketchfab.com › Embedding your 3D models). Kurallar:
 *  - Yazarın adı, lisans ve Sketchfab logosu her zaman görünür; logo ve bilgi çubuğu gizlenmez.
 *  - Ticari kullanıma kapalı (NC), lisanssız ("None"), "Editorial" ve yapay zekâyla üretilmiş modeller alınmaz.
 *  - Her model gözle denetlendi: gerçekten o yer mi, bozuk mu. `scan` gerçek yerin fotoğraf ya da lazer taraması, `drawn` elle çizim.
 * Eşleşme önce kimlikle, sonra ad + konumla yapılır (aynı yer başka kaynaktan başka kimlikle gelebiliyor).
 */
export type PlaceModel = { uid: string; title?: string; author: string; kind: 'scan' | 'drawn'; license: 'CC BY' | 'CC BY-SA' };
export type ModelSite = { name: string; ids: string[]; at: [number, number]; reach: number; words: RegExp; models: PlaceModel[] };

const model = (uid: string, title: string | undefined, author: string, kind: PlaceModel['kind'], license: PlaceModel['license'] = 'CC BY'): PlaceModel =>
  ({ uid, title, author, kind, license });

export const modelSites: ModelSite[] = [
  { name: 'Ayasofya', ids: ['wd-Q12506'], at: [41.0085, 28.98], reach: 160, words: /^ayasofya( camii.*| müze.*| kebir.*|-i kebir.*)?$|^hagia sophia$/, models: [
    model('04b270ff57b34b10a787eadb7081366e', undefined, 'mikaillbayramm18', 'drawn'),
  ] },
  { name: 'Galata Kulesi', ids: ['wd-Q91274'], at: [41.0256, 28.9742], reach: 120, words: /galata kulesi|galata tower/, models: [
    model('f8cf2b1df2764cabb1ae0f4a744515fc', undefined, 'mikaillbayramm18', 'drawn'),
  ] },
  { name: 'Kız Kulesi', ids: ['wd-Q848397'], at: [41.0211, 29.0042], reach: 200, words: /kız kulesi|maiden/, models: [
    model('37f24564b1c446e7b2e99d5ae635ceda', undefined, 'Erbay Çelik', 'drawn'),
  ] },
  { name: 'Yerebatan Sarnıcı', ids: ['wd-Q216511'], at: [41.0084, 28.9779], reach: 120, words: /yerebatan|basilica cistern/, models: [
    model('8aa718b0f8524cee99f2e56326b14988', 'Medusa başı', 'Arnadi Murtiyoso', 'scan'),
  ] },
  { name: 'Eyüp Sultan Camii', ids: ['wd-Q956677'], at: [41.048, 28.9338], reach: 150, words: /eyüp sultan camii/, models: [
    model('0d92f9bea27a4a19b04da511e92a2244', 'İçeriden mihrap tarafı', 'KORUMA', 'scan'),
  ] },
  { name: 'Saliha Sultan Çeşmesi', ids: ['wd-Q31189993'], at: [41.0254, 28.9686], reach: 120, words: /saliha sultan/, models: [
    model('2e345604bc2946bfa4ddee138fd97522', undefined, 'yaren.altuntas.96', 'scan'),
  ] },
  { name: 'Tophane Çeşmesi', ids: [], at: [41.0263, 28.9822], reach: 160, words: /tophane çeşme|tophane meydan/, models: [
    model('a55e61f365ec43d29610c019c5d4d86e', undefined, 'hanifedag', 'scan'),
  ] },
  { name: 'Asariye Camii', ids: [], at: [41.0447, 29.0128], reach: 400, words: /asariye/, models: [
    model('69df75d9b1c0473a903ee7ecff583a7f', undefined, 'KORUMA', 'scan'),
  ] },
  { name: 'Selimiye Camii', ids: ['wd-Q184534'], at: [41.6781, 26.5594], reach: 300, words: /selimiye cami|selimiye mosque/, models: [
    model('d5c9ca1635a14d0d9514312bffe2cfec', undefined, 'KORUMA', 'scan'),
  ] },
  { name: 'Efes', ids: ['wd-Q47611', 'wd-Q16676981'], at: [37.941, 27.3419], reach: 900, words: /^(efes|ephesus)( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('1cc6ad6af508422398f60f902cb70e88', 'Celsus Kütüphanesi', 'Miguel Bandera', 'scan'),
  ] },
  { name: 'Celsus Kütüphanesi', ids: ['wd-Q744406'], at: [37.9391, 27.3407], reach: 120, words: /celsus/, models: [
    model('1cc6ad6af508422398f60f902cb70e88', undefined, 'Miguel Bandera', 'scan'),
  ] },
  { name: 'Şirince', ids: ['wd-Q4116807'], at: [37.943, 27.433], reach: 900, words: /^şirince( köyü)?$/, models: [
    model('22814af285d54a02b74e663009592167', 'Vaftizci Yahya Kilisesi', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
  ] },
  { name: 'İzmir Saat Kulesi', ids: ['wd-Q3696052'], at: [38.4189, 27.1287], reach: 160, words: /saat kulesi|konak meydanı/, models: [
    model('938a0f25e55f45339d2af0494fe9d2c4', undefined, 'Efes3DStudio', 'drawn'),
  ] },
  { name: 'Sardes', ids: ['wd-Q232615', 'sardes', 'wd-Q851700'], at: [38.4883, 28.0403], reach: 1300, words: /^(sardes|sardis)( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('19b1b82514eb4c0a82a6afaa1bfb3df1', 'Gymnasion ve sinagog', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
    model('c6e39ec3aead45c1963ed4c4b29b8029', 'Mermer avlu', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
  ] },
  { name: 'Afrodisias', ids: ['wd-Q618495'], at: [37.7085, 28.724], reach: 900, words: /^(afrodisias|aphrodisias)( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('621bdb936705408da23779d85a409a7d', 'Tetrapylon', 'LazyReptile5397', 'scan', 'CC BY-SA'),
  ] },
  { name: 'Pamukkale', ids: ['wd-Q105893254'], at: [37.9236, 29.1223], reach: 900, words: /^pamukkale( travertenleri)?$|traverten/, models: [
    model('85bc3f0ab54344eea9e6abf30038625e', 'Travertenler', 'Sircher', 'scan'),
    model('98b7346d378e4bdf98309596dc7c4761', 'Hierapolis Tiyatrosu', 'Arqueomodel3D', 'scan'),
  ] },
  { name: 'Hierapolis', ids: ['wd-Q7428276'], at: [37.929, 29.126], reach: 900, words: /^hierapolis( tiyatrosu| antik tiyatrosu)?( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('98b7346d378e4bdf98309596dc7c4761', 'Hierapolis Tiyatrosu', 'Arqueomodel3D', 'scan'),
    model('85bc3f0ab54344eea9e6abf30038625e', 'Travertenler', 'Sircher', 'scan'),
  ] },
  { name: 'Laodikeia', ids: ['wd-Q849709'], at: [37.8358, 29.1075], reach: 900, words: /^(laodikeia|laodikya|laodicea)( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('cb9d4d2a8fa9414295e7bb056cebd1bf', 'Kuzey Tiyatro', '3BATS', 'scan'),
  ] },
  { name: 'Kaunos Kaya Mezarları', ids: ['wd-Q134728223', 'wd-Q608095'], at: [36.831, 28.63], reach: 900, words: /^kaunos( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$|kaya mezar/, models: [
    model('1b8455b013184b4ca6f995dd3ed2551e', 'Kaya mezarları', '333DDD', 'scan'),
  ] },
  { name: 'Amintas Kaya Mezarı', ids: ['wd-Q7818606', 'wd-Q134728172'], at: [36.6187, 29.1179], reach: 300, words: /amintas|amyntas|telmessos kaya/, models: [
    model('d9e312ac6236471dac7382fc9dc93fe9', 'Kaya mezarları', 'Sircher', 'scan'),
  ] },
  { name: 'Bodrum Kalesi', ids: ['wd-Q1113602'], at: [37.0318, 27.4293], reach: 300, words: /bodrum kalesi|bodrum sualtı|bodrum castle/, models: [
    model('3bacb00ccf5749f088ff94f17fcc5268', undefined, 'scan3d.pro', 'scan'),
  ] },
  { name: 'Aspendos', ids: ['wd-Q633757'], at: [36.9389, 31.1722], reach: 900, words: /^aspendos( tiyatrosu| antik tiyatrosu)?( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('d126e0606ce044268220c4f3df5f612a', 'Aspendos Tiyatrosu', 'aysenur', 'scan'),
    model('4603ed81b7844eb383c0a77f3b491958', 'Sahne ve oturma sıraları', 'Arqueomodel3D', 'scan'),
  ] },
  { name: 'Perge', ids: ['wd-Q719815'], at: [36.9603, 30.8537], reach: 1000, words: /^perge( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('96f99c56da8d48b99b91ebfbec9d3a26', 'Hadrianus Çeşmesi', 'kulturschokolade.org', 'scan'),
    model('2fe8951f44b3453abe45705f3cf7d52f', 'Perge Stadyumu', 'Arqueomodel3D', 'scan'),
  ] },
  { name: 'Antiocheia ad Cragum', ids: ['wd-Q579389'], at: [36.1573, 32.416], reach: 900, words: /cragum/, models: [
    model('fa94d763e89d437e84c31d5110a3c6a4', 'Akropolis', 'Ben Kreimer', 'scan'),
    model('286c81d0cb964b16a5b1f0701f76e613', 'Roma tapınağı', 'Ben Kreimer', 'scan'),
  ] },
  { name: 'Sagalassos', ids: ['wd-Q279191'], at: [37.6781, 30.5194], reach: 900, words: /^sagalassos( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('8f4801d612454395b297e422bf6efe41', 'Roma Hamamı canlandırması', 'KarmalabKU', 'drawn'),
  ] },
  { name: 'Göreme Açık Hava Müzesi', ids: ['wd-Q115453100', 'wd-Q620593'], at: [38.64, 34.8452], reach: 700, words: /^göreme (açık|ören|tarih|mill)/, models: [
    model('c9a3f745da944741babf3ff157a8384d', 'Kaya kiliseleri', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
    model('dba61489cb3c4800a40960cd966fff56', 'Müzenin bir bölümü', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
    model('1266277c02b2440fbc7f45e848030e9c', 'Meryem Ana Kilisesi, içeriden', 'andrea.notarstefano', 'scan'),
    model('59534c416655438a8d61fc606081afd8', 'Aziz Eustathios Kilisesi, içeriden', 'andrea.notarstefano', 'scan'),
  ] },
  { name: 'Paşabağ Vadisi', ids: [], at: [38.6776, 34.8553], reach: 700, words: /paşabağ|rahipler vadisi/, models: [
    model('7bb8d79c09324d7aaea3d0e41e4a9e2b', 'Peribacaları', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
  ] },
  { name: 'Hacı Bektaş-ı Veli Müzesi', ids: ['wd-Q132682066', 'wd-Q127643321', 'wd-Q20474091'], at: [38.9424, 34.5624], reach: 200, words: /hacı bektaş/, models: [
    model('a5779c88cc9841bab4709deabaa4634a', 'Tekke Camii', 'surveyhands', 'scan'),
  ] },
  { name: 'Çatalhöyük', ids: ['wd-Q192522'], at: [37.6675, 32.8283], reach: 900, words: /^çatalhöyük( neolitik.*)?( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('71747d55bf4f45aca3593ef48f8de3bc', 'Bir evin canlandırması', 'Alicia Walsh', 'drawn'),
  ] },
  { name: 'Meke Gölü', ids: ['osm-relation-272120'], at: [37.6869, 33.6442], reach: 1500, words: /meke/, models: [
    model('48e79c51ad484b08a2844487231772ff', 'Meke Krater Gölü', '3BATS', 'scan'),
  ] },
  { name: 'Döner Kümbet', ids: ['wd-Q6021890'], at: [38.7141, 35.4957], reach: 150, words: /döner kümbet/, models: [
    model('f8b309dd3a1e47f08d05fb3441a6580d', undefined, 'abceness', 'scan'),
  ] },
  { name: 'Odunpazarı', ids: ['wd-Q130470'], at: [39.7645, 30.5235], reach: 1100, words: /odunpazarı( evleri)?$/, models: [
    model('022198d7744a47ddaa60dd3ba1cda9a6', 'Osmanlı evleri', 'headfinger', 'scan'),
  ] },
  { name: 'Büyük Saat', ids: ['wd-Q251099'], at: [36.9839, 35.3303], reach: 150, words: /büyük saat/, models: [
    model('c86ecd9e4a8048ee8ac9d282f57127cf', 'Büyük Saat Kulesi', 'Havadan Harita / Buğrahan Yeni', 'scan'),
  ] },
  { name: 'Safranbolu Kent Tarihi Müzesi', ids: ['wd-Q125465035'], at: [41.2456, 32.6905], reach: 150, words: /kent tarih/, models: [
    model('8c6bb3e481e14adca0ecacf64149d855', 'Eski Hükûmet Konağı', 'okansafak', 'scan'),
  ] },
  { name: 'Yason Kilisesi', ids: ['wd-Q118869476'], at: [41.1338, 37.6824], reach: 300, words: /yason/, models: [
    model('424ac61155f745e5aebb920f08885ec2', undefined, 'ihafotogrametri', 'scan'),
  ] },
  { name: 'Sümela Manastırı', ids: ['wd-Q1419157'], at: [40.6901, 39.6584], reach: 500, words: /sümela|sumela/, models: [
    model('ed2ddfbc785c40cf9dc882961a7511a0', 'Sümela Manastırı', 'Azad Balabanian', 'scan'),
    model('7cb7d110bf224807b05a81607deeea1c', 'Kayalıkla birlikte', 'GeopilotXYZ Drone Hizmetleri', 'scan'),
  ] },
  { name: 'Kov Kalesi', ids: ['wd-Q97205392'], at: [40.3691, 39.5466], reach: 500, words: /kov kalesi/, models: [
    model('32bc5997dd8c4c1aab9be5c04a4d3b25', undefined, 'Dynamica Mühendislik', 'scan'),
  ] },
  { name: 'Yakutiye Medresesi', ids: ['wd-Q15818405'], at: [39.9064, 41.2721], reach: 150, words: /yakutiye/, models: [
    model('511c4ed3ffe446dea19e34c5aa67f23d', undefined, 'ayasinyigit', 'scan'),
  ] },
  { name: 'Ani', ids: ['wd-Q546010'], at: [40.5075, 43.5728], reach: 300, words: /^ani( antik kenti| ören ?yeri| arkeolojik.*| harabeleri)?$/, models: [
    model('6871244840db4dbaae7cce7860702632', 'Aziz Gregor Kilisesi', 'Azad Balabanian', 'scan'),
    model('cf601ec14670437d848c429eb7ebe0cb', 'Kurtarıcı Kilisesi', 'Azad Balabanian', 'scan'),
    model('ef5170e226ca462e8fb56e58fd2e29c7', 'Bakireler Manastırı', 'Azad Balabanian', 'scan'),
    model('7589fabe8026472bb1e5b7277847f47e', 'Kutsal Havariler Kilisesi', 'Azad Balabanian', 'scan'),
  ] },
  { name: 'Aziz Gregory Abughamrents Kilisesi', ids: ['wd-Q195419'], at: [40.5076, 43.5689], reach: 60, words: /abugham/, models: [
    model('6871244840db4dbaae7cce7860702632', 'Aziz Gregor Kilisesi', 'Azad Balabanian', 'scan'),
  ] },
  { name: 'Ani Kutsal Kurtarıcı Kilisesi', ids: ['wd-Q195431'], at: [40.5071, 43.5768], reach: 60, words: /kurtarıcı/, models: [
    model('cf601ec14670437d848c429eb7ebe0cb', 'Kurtarıcı Kilisesi', 'Azad Balabanian', 'scan'),
  ] },
  { name: 'Bakireler Manastırı', ids: ['wd-Q195425', 'wd-Q131527033'], at: [40.5045, 43.5758], reach: 80, words: /bakireler|genç kızlar/, models: [
    model('ef5170e226ca462e8fb56e58fd2e29c7', undefined, 'Azad Balabanian', 'scan'),
  ] },
  { name: 'Ani Kutsal Havariler Kilisesi', ids: ['wd-Q196156'], at: [40.5088, 43.5707], reach: 60, words: /havariler/, models: [
    model('7589fabe8026472bb1e5b7277847f47e', 'Kutsal Havariler Kilisesi', 'Azad Balabanian', 'scan'),
  ] },
  { name: 'Beşkilise', ids: ['wd-Q2626115'], at: [40.3806, 43.3764], reach: 600, words: /beşkilise|khtzkonk/, models: [
    model('b35c467004624668b9ea76763c02b97e', 'Aziz Sargis Kilisesi', 'Azad Balabanian', 'scan'),
  ] },
  { name: 'Şeytan Kalesi', ids: [], at: [41.15, 43.139], reach: 700, words: /şeytan kalesi|seytan kalesi/, models: [
    model('8917ad1fdded411ca0d6a11b3e95c906', undefined, '3BATS', 'scan'),
  ] },
  { name: 'Akdamar Kilisesi', ids: ['wd-Q1281985'], at: [38.3417, 43.0353], reach: 500, words: /akdamar|ahtamar/, models: [
    model('c1eaff819a374eacab94484a80761aa4', undefined, 'LazyReptile5397', 'scan', 'CC BY-SA'),
  ] },
  { name: 'Göbeklitepe', ids: ['wd-Q214944'], at: [37.2231, 38.9225], reach: 600, words: /göbekli/, models: [
    model('5a4d25c355ff48d59ab76c36812b9cf3', 'Kazı alanı', 'rmark', 'scan'),
  ] },
  { name: 'Karahantepe', ids: ['wd-Q5996986'], at: [37.0916, 39.3027], reach: 600, words: /karahan/, models: [
    model('116f3fe9b4834f3c928ab3d258b0ca61', 'Kazı alanı', '333DDD', 'scan'),
  ] },
  { name: 'Rumkale', ids: ['wd-Q1477613'], at: [37.2708, 37.8379], reach: 900, words: /rumkale/, models: [
    model('6fe2acda324f4334b2092d12e6c4b4fd', 'Rumkale ve Fırat', 'Azad Balabanian', 'scan'),
  ] },
];

/** Modellerin kendi önizlemeleri (yüklenirken ve listede gösterilir). */
const previews: Record<string, ImageSourcePropType> = {
  '04b270ff57b34b10a787eadb7081366e': require('../../assets/models3d/04b270ff.webp'),
  'f8cf2b1df2764cabb1ae0f4a744515fc': require('../../assets/models3d/f8cf2b1d.webp'),
  '37f24564b1c446e7b2e99d5ae635ceda': require('../../assets/models3d/37f24564.webp'),
  '8aa718b0f8524cee99f2e56326b14988': require('../../assets/models3d/8aa718b0.webp'),
  '0d92f9bea27a4a19b04da511e92a2244': require('../../assets/models3d/0d92f9be.webp'),
  '2e345604bc2946bfa4ddee138fd97522': require('../../assets/models3d/2e345604.webp'),
  'a55e61f365ec43d29610c019c5d4d86e': require('../../assets/models3d/a55e61f3.webp'),
  '69df75d9b1c0473a903ee7ecff583a7f': require('../../assets/models3d/69df75d9.webp'),
  'd5c9ca1635a14d0d9514312bffe2cfec': require('../../assets/models3d/d5c9ca16.webp'),
  '1cc6ad6af508422398f60f902cb70e88': require('../../assets/models3d/1cc6ad6a.webp'),
  '22814af285d54a02b74e663009592167': require('../../assets/models3d/22814af2.webp'),
  '938a0f25e55f45339d2af0494fe9d2c4': require('../../assets/models3d/938a0f25.webp'),
  '19b1b82514eb4c0a82a6afaa1bfb3df1': require('../../assets/models3d/19b1b825.webp'),
  'c6e39ec3aead45c1963ed4c4b29b8029': require('../../assets/models3d/c6e39ec3.webp'),
  '621bdb936705408da23779d85a409a7d': require('../../assets/models3d/621bdb93.webp'),
  '85bc3f0ab54344eea9e6abf30038625e': require('../../assets/models3d/85bc3f0a.webp'),
  '98b7346d378e4bdf98309596dc7c4761': require('../../assets/models3d/98b7346d.webp'),
  'cb9d4d2a8fa9414295e7bb056cebd1bf': require('../../assets/models3d/cb9d4d2a.webp'),
  '1b8455b013184b4ca6f995dd3ed2551e': require('../../assets/models3d/1b8455b0.webp'),
  'd9e312ac6236471dac7382fc9dc93fe9': require('../../assets/models3d/d9e312ac.webp'),
  '3bacb00ccf5749f088ff94f17fcc5268': require('../../assets/models3d/3bacb00c.webp'),
  'd126e0606ce044268220c4f3df5f612a': require('../../assets/models3d/d126e060.webp'),
  '4603ed81b7844eb383c0a77f3b491958': require('../../assets/models3d/4603ed81.webp'),
  '96f99c56da8d48b99b91ebfbec9d3a26': require('../../assets/models3d/96f99c56.webp'),
  '2fe8951f44b3453abe45705f3cf7d52f': require('../../assets/models3d/2fe8951f.webp'),
  'fa94d763e89d437e84c31d5110a3c6a4': require('../../assets/models3d/fa94d763.webp'),
  '286c81d0cb964b16a5b1f0701f76e613': require('../../assets/models3d/286c81d0.webp'),
  '8f4801d612454395b297e422bf6efe41': require('../../assets/models3d/8f4801d6.webp'),
  'c9a3f745da944741babf3ff157a8384d': require('../../assets/models3d/c9a3f745.webp'),
  'dba61489cb3c4800a40960cd966fff56': require('../../assets/models3d/dba61489.webp'),
  '1266277c02b2440fbc7f45e848030e9c': require('../../assets/models3d/1266277c.webp'),
  '59534c416655438a8d61fc606081afd8': require('../../assets/models3d/59534c41.webp'),
  '7bb8d79c09324d7aaea3d0e41e4a9e2b': require('../../assets/models3d/7bb8d79c.webp'),
  'a5779c88cc9841bab4709deabaa4634a': require('../../assets/models3d/a5779c88.webp'),
  '71747d55bf4f45aca3593ef48f8de3bc': require('../../assets/models3d/71747d55.webp'),
  '48e79c51ad484b08a2844487231772ff': require('../../assets/models3d/48e79c51.webp'),
  'f8b309dd3a1e47f08d05fb3441a6580d': require('../../assets/models3d/f8b309dd.webp'),
  '022198d7744a47ddaa60dd3ba1cda9a6': require('../../assets/models3d/022198d7.webp'),
  'c86ecd9e4a8048ee8ac9d282f57127cf': require('../../assets/models3d/c86ecd9e.webp'),
  '8c6bb3e481e14adca0ecacf64149d855': require('../../assets/models3d/8c6bb3e4.webp'),
  '424ac61155f745e5aebb920f08885ec2': require('../../assets/models3d/424ac611.webp'),
  'ed2ddfbc785c40cf9dc882961a7511a0': require('../../assets/models3d/ed2ddfbc.webp'),
  '7cb7d110bf224807b05a81607deeea1c': require('../../assets/models3d/7cb7d110.webp'),
  '32bc5997dd8c4c1aab9be5c04a4d3b25': require('../../assets/models3d/32bc5997.webp'),
  '511c4ed3ffe446dea19e34c5aa67f23d': require('../../assets/models3d/511c4ed3.webp'),
  '6871244840db4dbaae7cce7860702632': require('../../assets/models3d/68712448.webp'),
  'cf601ec14670437d848c429eb7ebe0cb': require('../../assets/models3d/cf601ec1.webp'),
  'ef5170e226ca462e8fb56e58fd2e29c7': require('../../assets/models3d/ef5170e2.webp'),
  '7589fabe8026472bb1e5b7277847f47e': require('../../assets/models3d/7589fabe.webp'),
  'b35c467004624668b9ea76763c02b97e': require('../../assets/models3d/b35c4670.webp'),
  '8917ad1fdded411ca0d6a11b3e95c906': require('../../assets/models3d/8917ad1f.webp'),
  'c1eaff819a374eacab94484a80761aa4': require('../../assets/models3d/c1eaff81.webp'),
  '5a4d25c355ff48d59ab76c36812b9cf3': require('../../assets/models3d/5a4d25c3.webp'),
  '116f3fe9b4834f3c928ab3d258b0ca61': require('../../assets/models3d/116f3fe9.webp'),
  '6fe2acda324f4334b2092d12e6c4b4fd': require('../../assets/models3d/6fe2acda.webp'),
};
export const modelPreview = (uid: string) => previews[uid];
/** Yerin ili. Kıyıdaki noktalar (Tophane, Kız Kulesi) sadeleştirilmiş il sınırının dışında kalabiliyor: o zaman çok yakınına bakılır. */
export function modelProvince({ at: [latitude, longitude] }: ModelSite) {
  for (const [north, east] of [[0, 0], [0.01, 0], [-0.01, 0], [0, 0.013], [0, -0.013]]) {
    const name = provinceNameAt({ latitude: latitude + north, longitude: longitude + east }, '');
    if (name) return name;
  }
  return '';
}

export const modelPage = (uid: string) => 'https://sketchfab.com/3d-models/' + uid;

const byId = new Map(modelSites.flatMap((site) => site.ids.map((id) => [id, site] as const)));

/** Yerin gerçek 3B modeli varsa kaydı, yoksa undefined. */
export function modelSiteOf(place: Pick<Place, 'id' | 'name' | 'coordinateLabel' | 'sponsored'>): ModelSite | undefined {
  if (place.sponsored) return undefined;
  const known = byId.get(place.id);
  if (known) return known;
  const point = parsePlaceCoordinates(place.coordinateLabel);
  if (!point) return undefined;
  const { latitude, longitude } = point;
  const name = lowerTr(place.name).trim();
  return modelSites.find(({ at, reach, words }) => {
    const north = (latitude - at[0]) * 111_320;
    const east = (longitude - at[1]) * 111_320 * Math.cos(at[0] * Math.PI / 180);
    return north * north + east * east < reach * reach && words.test(name);
  });
}
