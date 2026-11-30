import type { Place } from './places';
import { searchCatalog } from './searchCatalog';

type Starter = readonly [number, string, 'HTL' | 'MUS', string, string, number, number];
const rows = require('./city-starter-places.json') as readonly Starter[];
const countries = new Map(searchCatalog.countries.map(([code, name]) => [code, name]));

function fromRecord([id, name, feature, city, countryCode, latitude, longitude]: Starter): Place {
  const hotel = feature === 'HTL';
  const country = countries.get(countryCode) ?? countryCode;
  return {
    id: (hotel ? 'gn-stay-' : 'gn-') + id,
    name,
    district: city,
    region: city,
    regionKeys: [city, country, 'Tüm dünya'],
    country,
    locality: { name: city, country, countryCode },
    category: hotel ? 'Konaklama' : 'Tarih',
    kind: hotel ? 'Keşif adayı' : 'Bilinen tarihî yer',
    description: hotel ? 'GeoNames konaklama kaydı. Güncel durum için tesisi veya rezervasyon sayfasını kontrol et.'
      : 'GeoNames kataloğundaki müze konumu.',
    duration: '',
    coordinateLabel: latitude + ', ' + longitude,
    verificationLabel: 'GeoNames · konum kaydı',
    sourceUrl: 'https://www.geonames.org/' + id + '/',
    typeLabel: hotel ? 'Otel' : 'Müze',
    icon: hotel ? 'bed-outline' : 'business-outline',
    color: hotel ? '#6A55B0' : '#A07848',
    mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
  };
}

/**
 * En fazla 2 ondalıklı (≈1 km) koordinatlar GeoNames'te şehir/ilçe merkezine yapıştırılmış kayıtlardır
 * (ör. Bodrum'daki pek çok otel tam "37.04, 27.43"). Haritada yanlış yerde görünmesinler diye alınmaz.
 */
const decimals = (value: number) => (String(value).split('.')[1] ?? '').replace(/0+$/, '').length;
const precise = (row: Starter) => decimals(row[5]) >= 3 && decimals(row[6]) >= 3;

export const cityHotels = rows.filter((row) => row[2] === 'HTL' && precise(row)).map(fromRecord);
export const cityMuseums = rows.filter((row) => row[2] === 'MUS' && row[4] !== 'TR' && precise(row)).map(fromRecord);
