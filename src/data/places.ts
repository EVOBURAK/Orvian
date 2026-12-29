import type { IconName } from '../icons';
import { coordinateOverrides } from './coordinateOverrides';
import { turkeyGems } from './turkeyGems';
import { geonamesPlaces } from './geonamesPlaces';
import { worldHeritagePlaces } from './worldHeritage';
import { cityMuseums } from './cityStarterPlaces';

export type PlaceKind = 'Bilinen tarihî yer' | 'Gizli seyir noktası' | 'Keşif adayı';
export type PlaceCategory = 'Tarih' | 'Doğa' | 'Manzara' | 'Mimari miras' | 'Yürüyüş' | 'Konaklama' | 'Lezzet';

export type Place = {
  id: string;
  name: string;
  district: string;
  region: string;
  regionKeys: string[];
  country: string;
  locality?: { name: string; countryCode?: string; country?: string; province?: string };
  category: PlaceCategory;
  kind: PlaceKind;
  description: string;
  duration: string;
  coordinateLabel: string;
  verificationLabel: string;
  sourceUrl?: string;
  icon: IconName;
  color: string;
  mapX: number;
  mapY: number;
  worldX: number;
  worldY: number;
  photoUri?: string;
  author?: string;
  /** Wikipedia/Wikidata'da az yer alan, kalabalıktan uzak yerler. */
  lesserKnown?: boolean;
  /** "Müze", "Şelale", "Seyir noktası" gibi tür etiketi. */
  typeLabel?: string;
  /** Wikimedia Commons veya kaynağın verdiği fotoğraf. */
  imageUrl?: string;
  /** OpenStreetMap etiketlerinden gelen pratik bilgiler. */
  details?: PlaceDetails;
  /** Ücretli tanıtım: haritada ve listelerde her zaman "Sponsorlu" etiketiyle görünür (services/sponsoredPlaces). */
  sponsored?: boolean;
};

export type PlaceDetails = {
  openingHours?: string;
  fee?: string;
  website?: string;
  phone?: string;
  /** Sponsorlu işletmenin kampanyası ve kupon kodu. */
  offer?: string;
  offerCode?: string;
  elevation?: string;
  wheelchair?: 'yes' | 'limited' | 'no';
  /** Kültür Varlıkları tescil numarası (OpenStreetMap ref:kulturvarliklari). */
  heritageRef?: string;
  /** UNESCO Dünya Mirası alanı. */
  unesco?: boolean;
  /** Wikidata'daki Vikipedi bağlantı sayısı: bilinirlik ölçüsü (planlayıcı ve sıralama). */
  sitelinks?: number;
  /** OpenTripMap popülerlik puanı (1–3, h: miras listesinde). */
  popularity?: string;
  /** Google Maps puanı ve yorum sayısı (yalnızca oturum içinde, saklanmaz). */
  rating?: string;
  /** Fotoğraf atfı (ör. Google fotoğrafları için). */
  photoCredit?: string;
  /** Google place_id: Google şartlarına göre saklanabilen tek Google alanı. */
  googlePlaceId?: string;
  /** Wikidata kimliği (Q…): farklı kaynaklardaki aynı yeri kesin olarak eşleştirmek için. */
  wikidata?: string;
  /** Otel yıldızı (OpenStreetMap stars). */
  stars?: string;
};

export type PlaceCoordinates = { latitude: number; longitude: number };

export function parsePlaceCoordinates(label: string): PlaceCoordinates | undefined {
  const values = label.match(/-?\d+(?:\.\d+)?/g);
  if (!values || values.length < 2) return undefined;

  let latitude = Number(values[0]);
  let longitude = Number(values[1]);
  // Yön harfleri (N/S/E/W) ASCII: yerel ayarsız toUpperCase aynı sonucu verir ve çok daha hızlıdır.
  const directions = label.toUpperCase();
  if (/\bS\b/.test(directions)) latitude = -Math.abs(latitude);
  if (/\bN\b/.test(directions)) latitude = Math.abs(latitude);
  if (/\bW\b/.test(directions)) longitude = -Math.abs(longitude);
  if (/\bE\b/.test(directions)) longitude = Math.abs(longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  return { latitude, longitude };
}

// Konum metni ayrıştırma önbelleği: harita her çizimde binlerce yerin konumunu soruyor (işaret seçimi, birleştirme,
// kümeleme); her seferinde düzenli ifadeyle yeniden ayrıştırmak JS iş parçacığını kilitliyordu.
const parsedLabels = new Map<string, PlaceCoordinates | null>();

export function getPlaceCoordinates(place: Place): PlaceCoordinates | undefined {
  // Yaklaşık konumu doğrulanmış yerler (services/coordinateRefine.ts) önce gelir.
  // Sponsorlu işletmenin yerini yönetim girer: ada göre düzeltme onu başka bir işletmeye taşıyordu.
  const override = place.sponsored ? undefined : coordinateOverrides.get(place.id);
  if (override) return override;
  const label = place.coordinateLabel;
  const cached = parsedLabels.get(label);
  if (cached !== undefined) return cached ?? undefined;
  const parsed = parsePlaceCoordinates(label);
  if (parsedLabels.size >= 30_000) parsedLabels.clear();
  parsedLabels.set(label, parsed ?? null);
  return parsed;
}

export const regionOptions = [
  'Manisa',
  'İzmir → Bodrum',
  'Karadeniz',
  'Kapadokya',
  'İsviçre Alpleri',
  'Amalfi Kıyıları',
  'Norveç Fiyortları',
  'Türkiye',
  'Tüm dünya',
];

const verified = 'Bilinen yer · konum yaklaşık';

const basePlaces: Place[] = [
  {
    id: 'sardes', name: 'Sardes Antik Kenti', district: 'Salihli', region: 'Manisa', regionKeys: ['Manisa', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Tarih', kind: 'Bilinen tarihî yer', description: 'Lidya başkentinin kalıntıları, Artemis Tapınağı ve antik sinagogla geniş bir tarih alanı.', duration: '2–3 saat',
    coordinateLabel: '38.48833° N · 28.04028° E', verificationLabel: verified, icon: 'business-outline', color: '#D39A4E', mapX: 0.69, mapY: 0.35, worldX: 0.54, worldY: 0.43,
  },
  {
    id: 'aigai', name: 'Aigai Antik Kenti', district: 'Yuntdağı · Yunusemre', region: 'Manisa', regionKeys: ['Manisa', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Tarih', kind: 'Bilinen tarihî yer', description: 'Yunt Dağı’ndaki Aiol kentinin agora, tiyatro ve sur kalıntıları.', duration: '2–3 saat',
    coordinateLabel: '38.83111° N · 27.18861° E', verificationLabel: verified, icon: 'trail-sign-outline', color: '#C98261', mapX: 0.25, mapY: 0.36, worldX: 0.535, worldY: 0.43,
  },
  {
    id: 'spil', name: 'Spil Dağı Milli Parkı', district: 'Manisa Merkez', region: 'Manisa', regionKeys: ['Manisa', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Doğa', kind: 'Bilinen tarihî yer', description: 'Manisa’ya bakan yamaçları, manzara alanları ve yürüyüş imkânlarıyla bilinen milli park.', duration: 'Yarım gün',
    coordinateLabel: '38.55496° N · 27.43949° E', verificationLabel: verified, icon: 'leaf-outline', color: '#7C9B74', mapX: 0.47, mapY: 0.76, worldX: 0.537, worldY: 0.435,
  },
  {
    id: 'kybele', name: 'Kybele Kaya Anıtı', district: 'Akpınar · Şehzadeler', region: 'Manisa', regionKeys: ['Manisa', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Mimari miras', kind: 'Keşif adayı', description: 'Spil eteklerinde, Gediz Ovası’na bakan kaya kabartması. Ziyaret koşullarını yerelden doğrula.', duration: '30–60 dk',
    coordinateLabel: '38.59780° N · 27.50000° E', verificationLabel: 'Daha az bilinen durak · erişim bilgisi kontrol edilmeli', icon: 'sparkles-outline', color: '#C98261', mapX: 0.39, mapY: 0.66, worldX: 0.537, worldY: 0.435,
  },
  {
    id: 'bafa-park', name: 'Bafa Gölü Tabiat Parkı', district: 'Söke–Milas yolu', region: 'İzmir → Bodrum', regionKeys: ['İzmir → Bodrum', 'Aydın', 'Muğla', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Doğa', kind: 'Bilinen tarihî yer', description: 'Söke–Milas karayolunun kıyısından geçtiği göl ve sulak alan manzarası.', duration: '30–60 dk',
    coordinateLabel: '37.50000° N · 27.41700° E', verificationLabel: verified, icon: 'water-outline', color: '#66879A', mapX: 0.54, mapY: 0.49, worldX: 0.54, worldY: 0.44,
  },
  {
    id: 'herakleia', name: 'Herakleia Antik Kenti', district: 'Kapıkırı · Milas', region: 'İzmir → Bodrum', regionKeys: ['İzmir → Bodrum', 'Muğla', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Tarih', kind: 'Bilinen tarihî yer', description: 'Bafa Gölü kıyısında, antik Latmos’un kaya oluşumlarıyla iç içe kalıntıları.', duration: '1–2 saat',
    coordinateLabel: '37.50213° N · 27.52485° E', verificationLabel: verified, icon: 'business-outline', color: '#D39A4E', mapX: 0.65, mapY: 0.57, worldX: 0.541, worldY: 0.44,
  },
  {
    id: 'bodrum-castle', name: 'Bodrum Kalesi', district: 'Bodrum', region: 'İzmir → Bodrum', regionKeys: ['İzmir → Bodrum', 'Muğla', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Tarih', kind: 'Bilinen tarihî yer', description: 'Yarımadanın kıyı siluetinde öne çıkan tarihî kale ve Sualtı Arkeoloji Müzesi.', duration: '1–2 saat',
    coordinateLabel: '37.03167° N · 27.42944° E', verificationLabel: verified, icon: 'business-outline', color: '#D39A4E', mapX: 0.89, mapY: 0.83, worldX: 0.543, worldY: 0.447,
  },
  {
    id: 'sumela', name: 'Sümela Manastırı', district: 'Maçka · Trabzon', region: 'Karadeniz', regionKeys: ['Karadeniz', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Mimari miras', kind: 'Bilinen tarihî yer', description: 'Altındere Vadisi’ndeki kaya manastırı ve ormanlık dağ çevresi.', duration: '2–3 saat',
    coordinateLabel: '40.69000° N · 39.65833° E', verificationLabel: verified, icon: 'business-outline', color: '#D39A4E', mapX: 0.51, mapY: 0.32, worldX: 0.56, worldY: 0.39,
  },
  {
    id: 'goreme', name: 'Göreme Açık Hava Müzesi', district: 'Nevşehir', region: 'Kapadokya', regionKeys: ['Kapadokya', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Mimari miras', kind: 'Bilinen tarihî yer', description: 'Kaya içine oyulmuş kilise ve manastırlarıyla bilinen vadi yerleşimi.', duration: '2–3 saat',
    coordinateLabel: '38.64014° N · 34.84538° E', verificationLabel: verified, icon: 'business-outline', color: '#D39A4E', mapX: 0.47, mapY: 0.42, worldX: 0.55, worldY: 0.43,
  },
  {
    id: 'pasabag', name: 'Paşabağları', district: 'Avanos · Nevşehir', region: 'Kapadokya', regionKeys: ['Kapadokya', 'Türkiye', 'Tüm dünya'], country: 'Türkiye',
    category: 'Doğa', kind: 'Bilinen tarihî yer', description: 'Peribacası oluşumları ve kısa yürüyüş yollarıyla Kapadokya’nın bilinen duraklarından.', duration: '1–2 saat',
    coordinateLabel: '38.67778° N · 34.85583° E', verificationLabel: verified, icon: 'leaf-outline', color: '#7C9B74', mapX: 0.67, mapY: 0.55, worldX: 0.552, worldY: 0.431,
  },
  {
    id: 'lauterbrunnen', name: 'Lauterbrunnen Vadisi', district: 'Bernese Oberland', region: 'İsviçre Alpleri', regionKeys: ['İsviçre Alpleri', 'İsviçre', 'Tüm dünya'], country: 'İsviçre',
    category: 'Doğa', kind: 'Bilinen tarihî yer', description: 'Şelalelerle çevrili Alp vadisi ve dağ köyleri arasında yürüyüş rotaları.', duration: 'Yarım gün',
    coordinateLabel: '46.59500° N · 7.90745° E', verificationLabel: verified, icon: 'leaf-outline', color: '#7C9B74', mapX: 0.51, mapY: 0.48, worldX: 0.49, worldY: 0.27,
  },
  {
    id: 'amalfi-cathedral', name: 'Amalfi Katedrali', district: 'Amalfi', region: 'Amalfi Kıyıları', regionKeys: ['Amalfi Kıyıları', 'İtalya', 'Tüm dünya'], country: 'İtalya',
    category: 'Mimari miras', kind: 'Bilinen tarihî yer', description: 'Amalfi merkezindeki kıyı yerleşiminin tarihî katedrali ve meydanı.', duration: '45–90 dk',
    coordinateLabel: '40.63428° N · 14.60295° E', verificationLabel: verified, icon: 'business-outline', color: '#D39A4E', mapX: 0.49, mapY: 0.57, worldX: 0.51, worldY: 0.3,
  },
  {
    id: 'geirangerfjord', name: 'Geirangerfjord', district: 'Møre og Romsdal', region: 'Norveç Fiyortları', regionKeys: ['Norveç Fiyortları', 'Norveç', 'Tüm dünya'], country: 'Norveç',
    category: 'Doğa', kind: 'Bilinen tarihî yer', description: 'Fiyort, şelale ve dağ manzaralarıyla bilinen Norveç kıyı bölgesi.', duration: 'Yarım gün',
    coordinateLabel: '62.12100° N · 7.12900° E', verificationLabel: verified, icon: 'water-outline', color: '#66879A', mapX: 0.48, mapY: 0.46, worldX: 0.52, worldY: 0.18,
  },
];

/** Başlangıç verisi: örnek bölgeler + Türkiye seçkisi. Canlı OpenStreetMap ve Wikidata kayıtları haritada bunlara eklenir. */
export const places: Place[] = [...basePlaces, ...turkeyGems, ...geonamesPlaces, ...worldHeritagePlaces, ...cityMuseums];

/** Elle seçilmiş, tanıtım yazısı ve süresi olan yerler: Vikipedi ölçüsü taşımazlar ama listede geriye düşmemeliler. */
export const curatedPlaceIds: ReadonlySet<string> = new Set([...basePlaces, ...turkeyGems].map((place) => place.id));

/** Seçkideki yerin gömülü veri setinde başka adla duran kaydı: listede ikisi birden çıkmaz (services/placeScope.ts). */
export const catalogTwins: ReadonlyMap<string, string> = new Map([
  ['sardes', 'wd-Q232615'], ['aigai', 'wd-Q404200'], ['herakleia', 'wd-Q1313279'], ['goreme', 'wd-Q115453100'], ['tr-ani', 'wd-Q546010'],
  ['tr-dara', 'wd-Q585145'], ['tr-akdamar', 'wd-Q1281985'], ['tr-ahlat', 'wd-Q19610409'], ['tr-frig-midas', 'wd-Q110661070'],
  ['tr-sanliurfa-museum', 'wd-Q28136210'], ['tr-karagol-artvin', 'wd-Q6100677'], ['tr-yedigoller', 'wd-Q6981621'], ['tr-babadag', 'wd-Q4837427'],
]);

function distanceKm(a: PlaceCoordinates, b: PlaceCoordinates) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const latA = radians(a.latitude);
  const latB = radians(b.latitude);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function getPlacesForRegion(region: string, additions: Place[] = [], center?: PlaceCoordinates): Place[] {
  const allPlaces = [...places, ...additions];
  if (region === 'Tüm dünya') return allPlaces;
  if (region === 'Türkiye') return allPlaces.filter((place) => place.country === 'Türkiye' || place.regionKeys.includes('Türkiye'));
  const named = allPlaces.filter((place) => place.region === region || place.regionKeys.includes(region));
  if (!center) return named;
  const nearby = allPlaces.filter((place) => {
    const point = getPlaceCoordinates(place);
    return point && distanceKm(center, point) <= 65;
  });
  return Array.from(new Map([...named, ...nearby].map((place) => [place.id, place])).values());
}

export type FeedPost = {
  id: string;
  author: string;
  initials: string;
  location: string;
  title?: string;
  text: string;
  placeId?: string;
  coordinates?: string;
  tags: string[];
  color: string;
  photoUri?: string;
  photoAspectRatio?: number;
  createdAt?: number;
  routeId?: string;
  isStory?: boolean;
};

export const feedPosts: FeedPost[] = [
  {
    id: 'feed-capadocia', author: 'Deniz Aydın', initials: 'DA', location: 'Göreme · Nevşehir',
    text: 'Göreme Açık Hava Müzesi’nde kaya kiliseleri vadi boyunca birbirine kısa yürüyüşlerle bağlanıyor.', placeId: 'goreme',
    coordinates: '38.64° N · 34.84° E', tags: ['Müze', 'Kapadokya'], color: '#E9D9C5',
  },
  {
    id: 'feed-spil', author: 'Ece Yılmaz', initials: 'EY', location: 'Spil Dağı · Manisa',
    text: 'Spil Dağı’nın yamaçlarından Gediz Ovası’na bakmak için gün batımına doğru çık.', placeId: 'spil',
    coordinates: '38.59° N · 27.42° E · örnek pin', tags: ['Manzara', 'Örnek konum'], color: '#DDE9DC',
  },
  {
    id: 'feed-bafa', author: 'Mert Aksoy', initials: 'MA', location: 'Bafa Gölü · Aydın–Muğla',
    text: 'İzmir’den Bodrum’a giderken Bafa Gölü çevresinde kısa bir mola planı.', placeId: 'bafa-park',
    coordinates: '37.50° N · 27.45° E', tags: ['Bafa', 'Mola'], color: '#F2E1D1', routeId: 'izmir-bodrum',
  },
  {
    id: 'feed-alps', author: 'Sara Müller', initials: 'SM', location: 'İsviçre Alpleri',
    text: 'Lauterbrunnen Vadisi, şelaleleri görmek ve vadi tabanında yürümek için bir başlangıç noktası.', placeId: 'lauterbrunnen',
    coordinates: '46.59° N · 7.91° E', tags: ['Alpler', 'Yürüyüş'], color: '#DFE8EF', routeId: 'alps-view',
  },
  {
    id: 'feed-amalfi', author: 'Luca Rinaldi', initials: 'LR', location: 'Amalfi · İtalya',
    text: 'Kıyı rotasında merkezdeki katedral ve önündeki meydan için zaman ayır.', placeId: 'amalfi-cathedral',
    coordinates: '40.63° N · 14.60° E', tags: ['Amalfi', 'Mimari'], color: '#F5E6D9', routeId: 'amalfi-coast',
  },
];
