import type { IconName } from '../icons';

export type TravelMode = 'Araç' | 'Bisiklet' | 'Yaya' | 'Trekking';

export type RouteVariant = {
  via: string[];
  distance: string;
  duration: string;
  note: string;
  stopIds: string[];
  feeLabel: string;
};

export type RouteExample = {
  id: string;
  title: string;
  origin: string;
  destination: string;
  region: string;
  description: string;
  tollFree: RouteVariant;
  tollRoad?: RouteVariant;
  trekking?: RouteVariant;
  featuredLabel: string;
  icon: IconName;
  color: string;
};

export const routeExamples: RouteExample[] = [
  {
    id: 'izmir-bodrum',
    title: 'İzmir’den Bodrum’a · Bafa kıyısı',
    origin: 'İzmir',
    destination: 'Bodrum',
    region: 'İzmir → Bodrum',
    description: 'Ücretli yol ve ücretsiz alternatifleri karşılaştır; Bafa çevresindeki bilinen ve yol üstü duraklarını gör.',
    tollFree: {
      via: ['İzmir', 'Torbalı', 'Selçuk', 'Söke', 'Bafa Gölü', 'Milas', 'Bodrum'],
      distance: '≈ 250 km',
      duration: '≈ 4 sa',
      note: 'Ücretsiz yol öncelikli · tahminî rota',
      stopIds: ['herakleia', 'bodrum-castle'],
      feeLabel: 'Ücretli yol kullanma',
    },
    tollRoad: {
      via: ['İzmir', 'Aydın Otoyolu', 'Söke', 'Bafa Gölü', 'Milas', 'Bodrum'],
      distance: '≈ 250 km',
      duration: '≈ 3 sa 35 dk',
      note: 'Otoyol seçeneği · geçiş ücretleri ve trafik canlı veriden alınmıyor',
      stopIds: ['herakleia', 'bodrum-castle'],
      feeLabel: 'Ücretli geçiş içerebilir',
    },
    trekking: {
      via: ['Bafa kıyı yürüyüşü', 'Kapıkırı', 'Herakleia çevresi'],
      distance: '≈ 5 km',
      duration: '≈ 2 saat',
      note: 'Yerel yürüyüş fikri · patika ve erişim önceden doğrulanmalı',
      stopIds: ['bafa-park', 'herakleia'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'EGE ROTASI',
    icon: 'water-outline',
    color: '#66879A',
  },
  {
    id: 'bafa-lake',
    title: 'Bafa Gölü · Söke–Milas',
    origin: 'Söke',
    destination: 'Milas',
    region: 'Aydın',
    description: 'Söke’den Milas’a, Bafa Gölü kıyısında mola veren bir keşif rotası.',
    tollFree: {
      via: ['Söke', 'Bafa Gölü Tabiat Parkı', 'Milas'],
      distance: '≈ 75 km',
      duration: '≈ 1 sa 30 dk',
      note: 'Bafa Gölü kıyısında mola',
      stopIds: ['bafa-park'],
      feeLabel: 'Ücretsiz yol',
    },
    featuredLabel: 'GÖL KIYISI',
    icon: 'water-outline',
    color: '#3E776D',
  },
  {
    id: 'manisa-loop',
    title: 'Manisa · dağ ve miras döngüsü',
    origin: 'Manisa',
    destination: 'Manisa',
    region: 'Manisa',
    description: 'Şehirden Spil yamaçlarına, oradan tarih duraklarına uzanan esnek bir günlük keşif fikri.',
    tollFree: {
      via: ['Manisa merkez', 'Spil Dağı', 'Akpınar', 'Sardes'],
      distance: '≈ 175 km',
      duration: '≈ 3 sa sürüş',
      note: 'Ücretsiz yol öncelikli · tahminî rota',
      stopIds: ['spil', 'kybele', 'sardes'],
      feeLabel: 'Ücretsiz yol',
    },
    tollRoad: {
      via: ['Manisa merkez', 'Spil Dağı', 'Akpınar', 'Sardes'],
      distance: '≈ 175 km',
      duration: '≈ 3 sa sürüş',
      note: 'Bu örnek döngüde ücretli yol farkı gösterilmedi',
      stopIds: ['spil', 'kybele', 'sardes'],
      feeLabel: 'Ücretli yol farkı yok',
    },
    trekking: {
      via: ['Spil yamaç yürüyüşü', 'Manzara alanı', 'Kybele çevresi'],
      distance: '≈ 8 km',
      duration: '≈ 3 sa',
      note: 'Demo yürüyüş planı · resmî parkur ve saha koşullarını kontrol et',
      stopIds: ['spil', 'kybele'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'DAĞ & TARİH',
    icon: 'leaf-outline',
    color: '#7C9B74',
  },
  {
    id: 'karadeniz-road',
    title: 'Karadeniz · vadi yolları',
    origin: 'Trabzon',
    destination: 'Rize',
    region: 'Karadeniz',
    description: 'Bilinen miras duraklarını topluluk katkısıyla doğrulanacak seyir noktalarına bağlayan örnek rota.',
    tollFree: {
      via: ['Trabzon', 'Maçka', 'Sümela', 'Rize', 'Kaçkar çevresi'],
      distance: '≈ 170 km',
      duration: '≈ 2 sa 30 dk',
      note: 'Ücretsiz yol öncelikli · tahminî rota',
      stopIds: ['sumela'],
      feeLabel: 'Ücretsiz yol',
    },
    trekking: {
      via: ['Vadi yürüyüşü', 'Seyir noktası fikri'],
      distance: '≈ 6 km',
      duration: '≈ 2 sa 30 dk',
      note: 'Demo yürüyüş fikri · yerel parkur doğrulaması gerekir',
      stopIds: ['sumela'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'KARADENİZ',
    icon: 'trail-sign-outline',
    color: '#66879A',
  },
  {
    id: 'cappadocia-walk',
    title: 'Kapadokya · vadi yürüyüşü',
    origin: 'Göreme',
    destination: 'Paşabağları',
    region: 'Kapadokya',
    description: 'Kaya mirası durakları ve doğrulanmayı bekleyen gün doğumu seyir noktası fikri.',
    tollFree: {
      via: ['Göreme', 'Vadi rotası', 'Paşabağları'],
      distance: '≈ 12 km',
      duration: '≈ 3 sa yürüyüş',
      note: 'Yürüyüş ağırlıklı örnek rota',
      stopIds: ['goreme', 'pasabag'],
      feeLabel: 'Trekking · örnek parkur',
    },
    trekking: {
      via: ['Göreme', 'Vadi rotası', 'Paşabağları'],
      distance: '≈ 12 km',
      duration: '≈ 3 sa yürüyüş',
      note: 'Demo yürüyüş fikri · patika ve izinleri yerinde kontrol et',
      stopIds: ['goreme', 'pasabag'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'KAPADOKYA',
    icon: 'walk-outline',
    color: '#C98261',
  },
  {
    id: 'alps-view',
    title: 'İsviçre Alpleri · vadi geçidi',
    origin: 'Lauterbrunnen',
    destination: 'Alp geçidi',
    region: 'İsviçre Alpleri',
    description: 'Alp vadisi ve örnek yol kenarı seyir cebiyle uluslararası keşif rotası.',
    tollFree: {
      via: ['Lauterbrunnen', 'Vadi yolu', 'Alp geçidi'],
      distance: '≈ 42 km',
      duration: '≈ 1 sa 15 dk',
      note: 'Demo rota · geçitlerin mevsimsel açık olup olmadığı canlı doğrulanmalı',
      stopIds: ['lauterbrunnen'],
      feeLabel: 'Ücret bilgisi yok · doğrulanmalı',
    },
    trekking: {
      via: ['Lauterbrunnen vadi yolu', 'Seyir noktası fikri'],
      distance: '≈ 7 km',
      duration: '≈ 2 sa 30 dk',
      note: 'Demo yürüyüş planı · Alp hava ve patika koşullarını kontrol et',
      stopIds: ['lauterbrunnen'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'ALPLER',
    icon: 'snow-outline',
    color: '#66879A',
  },
  {
    id: 'amalfi-coast',
    title: 'Amalfi kıyı yolu · İtalya',
    origin: 'Amalfi',
    destination: 'Positano',
    region: 'Amalfi Kıyıları',
    description: 'Kıyı mimarisi ve dikkatle doğrulanması gereken yol kenarı manzara molası fikri.',
    tollFree: {
      via: ['Amalfi', 'Kıyı yolu', 'Positano'],
      distance: '≈ 17 km',
      duration: '≈ 1 sa',
      note: 'Demo tahmini · dar yolda park ve trafik kurallarına uy',
      stopIds: ['amalfi-cathedral'],
      feeLabel: 'Ücret bilgisi yok · doğrulanmalı',
    },
    trekking: {
      via: ['Amalfi', 'Kıyı patikası'],
      distance: '≈ 6 km',
      duration: '≈ 2 sa 30 dk',
      note: 'Demo yürüyüş planı · yerel patika durumunu kontrol et',
      stopIds: ['amalfi-cathedral'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'İTALYA',
    icon: 'sunny-outline',
    color: '#D39A4E',
  },
  {
    id: 'fjord-drive',
    title: 'Norveç · fiyort yolu',
    origin: 'Geiranger',
    destination: 'Fiyort seyir rotası',
    region: 'Norveç Fiyortları',
    description: 'Fiyort kıyısı ile topluluk doğrulaması bekleyen panoramik mola fikrini birleştirir.',
    tollFree: {
      via: ['Geiranger', 'Fiyort yolu', 'Panoramik mola'],
      distance: '≈ 35 km',
      duration: '≈ 1 sa',
      note: 'Demo tahmini · mevsimsel yol koşulları doğrulanmalı',
      stopIds: ['geirangerfjord'],
      feeLabel: 'Ücret bilgisi yok · doğrulanmalı',
    },
    trekking: {
      via: ['Fiyort patikası', 'Panoramik mola fikri'],
      distance: '≈ 5 km',
      duration: '≈ 2 sa',
      note: 'Demo yürüyüş planı · hava ve patika durumunu kontrol et',
      stopIds: ['geirangerfjord'],
      feeLabel: 'Trekking · örnek parkur',
    },
    featuredLabel: 'NORVEÇ',
    icon: 'water-outline',
    color: '#66879A',
  },
];

/**
 * Öneri olarak gösterilen rotalar. Harita şimdilik yalnız Türkiye'yi kapsıyor: yurt dışı örnekler gri, yazısız bir
 * haritaya açılıyordu (28 Aralık 2026). `routeExamples` içinde duruyorlar; daha önce kaydeden arşivinde görmeye devam eder.
 */
const abroadRouteIds = new Set(['alps-view', 'amalfi-coast', 'fjord-drive']);
export const turkeyRouteExamples = routeExamples.filter(({ id }) => !abroadRouteIds.has(id));

export function findRoute(origin: string, destination: string) {
  const clean = (value: string) => value.trim().toLocaleLowerCase('tr-TR');
  return routeExamples.find((route) => clean(route.origin) === clean(origin) && clean(route.destination) === clean(destination));
}
