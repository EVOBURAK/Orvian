import { lowerTr } from './turkishCase';
import type { IconName } from '../icons';
import type { Place } from './places';
import { searchCatalog, type HeritageRow } from './searchCatalog';

const types: Record<string, { label: string; icon: IconName }> = {
  MUS: { label: 'Müze', icon: 'business-outline' },
  HSTS: { label: 'Tarihî yer', icon: 'flag-outline' },
  RUIN: { label: 'Kalıntı', icon: 'layers-outline' },
  CSTL: { label: 'Kale', icon: 'shield-outline' },
  ANS: { label: 'Arkeolojik alan', icon: 'compass-outline' },
  MNMT: { label: 'Anıt', icon: 'flag-outline' },
  TMPL: { label: 'Tapınak', icon: 'business-outline' },
  AMTH: { label: 'Antik tiyatro', icon: 'layers-outline' },
  PAL: { label: 'Saray', icon: 'business-outline' },
};

function placeOf([id, name, province, kind, latitude, longitude]: HeritageRow): Place {
  const detail = types[kind] ?? types.HSTS;
  return {
    id: 'gn-' + id,
    name,
    district: province,
    region: province || 'Türkiye',
    regionKeys: [province, 'Türkiye', 'Tüm dünya'],
    country: 'Türkiye',
    locality: province ? { name: province, countryCode: 'TR', province } : undefined,
    category: kind === 'CSTL' || kind === 'PAL' ? 'Mimari miras' : 'Tarih',
    kind: 'Bilinen tarihî yer',
    typeLabel: detail.label,
    description: 'GeoNames kataloğundaki ' + lowerTr(detail.label) + ' konumu.',
    duration: '',
    coordinateLabel: latitude + ', ' + longitude,
    verificationLabel: 'GeoNames · konum kaydı',
    sourceUrl: 'https://www.geonames.org/' + id + '/',
    icon: detail.icon,
    color: '#CDB896',
    mapX: 0, mapY: 0, worldX: 0, worldY: 0,
  };
}

/** Gömülü veri setinde olmayan, yeri OpenStreetMap ile doğrulanmış birkaç kayıt (scripts/heritage-seeds.mjs). */
export const geonamesPlaces: Place[] = searchCatalog.heritage.map(placeOf);

/** Listelerden çıkarılan eski kayıt, yalnız kimliğiyle (data/retiredPlaces.ts). */
export function retiredSeedById(id: string): Place | undefined {
  if (!/^gn-\d+$/.test(id)) return undefined;
  const rows = require('./geonames-retired.json') as readonly HeritageRow[];
  const row = rows.find((item) => item[0] === Number(id.slice(3)));
  return row && placeOf(row);
}
