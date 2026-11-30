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
};

export const worldHeritagePlaces: Place[] = sites.flatMap(([id, englishName, category, codes, countries, coordinates]) => {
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
});

export function heritageGroupId(id: string) {
  return id.startsWith('unesco-') ? id.split(':')[0] : id;
}
