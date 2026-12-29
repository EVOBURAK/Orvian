import type { Place } from './places';
import { searchCatalog } from './searchCatalog';

type Site = readonly [number, string, 'Cultural' | 'Natural' | 'Mixed', string[], string[], Array<[number, number]>];
const sites = require('./unesco-sites.json') as readonly Site[];
const countryNames = new Map(searchCatalog.countries.map(([code, name]) => [code, name]));
const names: Record<number, string> = {
  75: 'Büyük Kanyon Millî Parkı',
  86: 'Memphis ve Nekropolü · Gize Piramitleri',
  91: 'Roma Tarihî Merkezi',
  174: 'Floransa Tarihî Merkezi',
  252: 'Tac Mahal',
  600: 'Paris · Seine Nehri Kıyıları',
  688: 'Antik Kyoto’nun Tarihî Anıtları',
  356: 'İstanbul’un Tarihî Alanları',
  357: 'Göreme Millî Parkı ve Kapadokya',
  358: 'Divriği Ulu Camii ve Darüşşifası',
  377: 'Hattuşa',
  448: 'Nemrut Dağı',
  485: 'Hierapolis-Pamukkale',
  614: 'Safranbolu',
  849: 'Troya',
  1018: 'Efes',
  1366: 'Selimiye Camii ve Külliyesi',
  1405: 'Çatalhöyük',
  1452: 'Bursa ve Cumalıkızık',
  1457: 'Bergama',
  1488: 'Diyarbakır Kalesi ve Hevsel Bahçeleri',
  1518: 'Ani',
  1519: 'Afrodisias',
  1572: 'Göbeklitepe',
  1622: 'Arslantepe',
  1694: 'Anadolu’nun Ortaçağ Ahşap Direkli Camileri',
  1731: 'Sardes ve Bin Tepe Tümülüsleri',
};

function placesOf([id, englishName, category, codes, countries, coordinates]: Site): Place[] {
  const country = codes.map((code, index) => countryNames.get(code) ?? countries[index] ?? code).join(' · ');
  const name = names[id] || englishName;
  return coordinates.map(([latitude, longitude], index) => ({
    id: 'unesco-' + id + (index ? ':' + index : ''),
    name,
    district: country,
    region: country,
    regionKeys: [...codes.map((code) => countryNames.get(code) ?? code), 'Tüm dünya'],
    country,
    locality: { name: country, countryCode: codes.length === 1 ? codes[0] : undefined, country },
    category: category === 'Natural' ? 'Doğa' : 'Tarih',
    kind: category === 'Natural' ? 'Keşif adayı' : 'Bilinen tarihî yer',
    typeLabel: category === 'Natural' ? 'Doğal miras' : 'Dünya Mirası',
    description: category === 'Natural' ? 'UNESCO Dünya Mirası Listesi’ndeki doğal alan.'
      : category === 'Mixed' ? 'UNESCO Dünya Mirası Listesi’ndeki karma miras alanı.' : 'UNESCO Dünya Mirası Listesi’ndeki kültürel alan.',
    duration: '',
    coordinateLabel: latitude + ', ' + longitude,
    verificationLabel: 'UNESCO · Dünya Mirası Listesi',
    sourceUrl: 'https://whc.unesco.org/en/list/' + id + '/',
    icon: category === 'Natural' ? 'leaf-outline' : 'business-outline',
    color: category === 'Natural' ? '#31594D' : '#A07848',
    details: { unesco: true },
    mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
  }));
}

/*
 * Türkiye'deki alanların UNESCO kaydı listelerde yok (28 Aralık 2026): adı İngilizceydi ("Historic Areas of Istanbul"),
 * noktası çoğunda 1–3 km yandaydı (Efes 2,2 km) ve aynı yerler gömülü veri setinde doğru konumuyla zaten var.
 */
export const worldHeritagePlaces: Place[] = sites.filter((site) => !site[3].includes('TR')).flatMap(placesOf);

/** Eskiden kaydedilmiş ya da geziye eklenmiş Türkiye alanı: kimliğiyle, Türkçe adıyla bulunur (data/retiredPlaces.ts). */
export function heritagePlaceById(id: string): Place | undefined {
  const site = sites.find(([number]) => heritageGroupId(id) === 'unesco-' + number);
  return site && placesOf(site).find((place) => place.id === id);
}

export function heritageGroupId(id: string) {
  return id.startsWith('unesco-') ? id.split(':')[0] : id;
}
