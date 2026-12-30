import type { ImageSourcePropType } from 'react-native';
import { commonsPhotos } from './commonsPhotos';
import { normalizeSearch } from './searchCatalog';
import type { GeoPoint } from '../services/geocoding';
import type { Place } from './places';

export type PlacePhoto = {
  source: ImageSourcePropType;
  subject?: string;
  archival?: boolean;
  author: string;
  license: string;
  licenseUrl: string;
  attributionUrl: string;
};

const bafa: PlacePhoto = {
  source: require('../../assets/places/lake-bafa.jpg'),
  subject: 'Bafa Gölü',
  author: 'Robin & Bazylek',
  license: 'CC BY 2.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:Bafa_Lake_(Turkey).jpg',
};

const goreme: PlacePhoto = {
  source: require('../../assets/places/goreme.jpg'),
  subject: 'Göreme Açık Hava Müzesi',
  author: 'prilfish',
  license: 'CC BY 2.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:Göreme_open_air_museum.jpg',
};

const muradiye: PlacePhoto = {
  source: require('../../assets/places/muradiye-manisa.jpg'),
  subject: 'Muradiye Camii, Manisa',
  author: 'Dosseman',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:Manisa_Muradiye_Camii_from_garden_6079.jpg',
};

const sultanMosque: PlacePhoto = {
  source: require('../../assets/places/sultan-camii-manisa.jpg'),
  subject: 'Sultan Camii, Manisa',
  author: 'Ziegler175',
  license: 'CC BY-SA 3.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:IzManisaS01.jpg',
};

export const placePhotos: Partial<Record<string, PlacePhoto>> = {
  sardes: {
    source: require('../../assets/places/sardis.jpg'),
    subject: 'Sardes Antik Kenti',
    author: 'Basak',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    attributionUrl: 'https://commons.wikimedia.org/wiki/File:20230429_Gymnasium_at_Sardis.jpg',
  },
  goreme,
  'bafa-park': bafa,
  'wd-Q17011687': muradiye,
  'osm-way-327748816': muradiye,
  'wd-Q7636705': sultanMosque,
  'osm-relation-5910974': sultanMosque,
  kybele: {
    source: require('../../assets/places/kybele-manisa.jpg'),
    subject: 'Kybele Kaya Anıtı',
    author: 'Klaus-Peter Simon',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    attributionUrl: 'https://commons.wikimedia.org/wiki/File:KybeleManisa.JPG',
  },
  aigai: commonsPhotos.aigai,
  spil: commonsPhotos.spil,
  pasabag: commonsPhotos.pasabag,
  'bodrum-castle': commonsPhotos.bodrum,
  sumela: commonsPhotos.sumela,
  lauterbrunnen: commonsPhotos.laut,
  'amalfi-cathedral': commonsPhotos.amalfi,
  geirangerfjord: commonsPhotos.geiranger,
  'gn-2997319': commonsPhotos.louvre,
  'gn-7302952': commonsPhotos.cairo,
  'gn-6458949': commonsPhotos.mexico,
  'unesco-91': commonsPhotos.rome,
  'unesco-252': commonsPhotos.taj,
  'unesco-356': commonsPhotos.istanbul,
  'unesco-426': commonsPhotos.london,
  'unesco-600': commonsPhotos.seine,
  'unesco-688': commonsPhotos.kyoto,
};

export function getBundledPlacePhoto(place: Place) {
  return placePhotos[place.id] ?? (place.details?.wikidata ? placePhotos['wd-' + place.details.wikidata] : undefined);
}

/** Uygulamaya gömülmeyen, Commons'tan açılan şehir fotoğrafları (lisans bilgisi Commons API'sinden, 30 Aralık 2026). */
const antalya: PlacePhoto = {
  source: { uri: 'https://commons.wikimedia.org/wiki/Special:FilePath/Antalya%20Kalei%C3%A7i.jpg?width=960' },
  subject: 'Kaleiçi, Antalya', author: 'Qubated', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:Antalya_Kalei%C3%A7i.jpg',
};
const pamukkale: PlacePhoto = {
  source: { uri: 'https://commons.wikimedia.org/wiki/Special:FilePath/TR%20Pamukkale%20White%20Terraces%20asv2020-02%20img16.jpg?width=960' },
  subject: 'Pamukkale, Denizli', author: 'A.Savin', license: 'FAL', licenseUrl: 'http://artlibre.org/licence/lal/en',
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:TR_Pamukkale_White_Terraces_asv2020-02_img16.jpg',
};

const destinationPhotos: Array<{ names: string[]; point: GeoPoint; photo: PlacePhoto }> = [
  { names: ['manisa'], point: { latitude: 38.62, longitude: 27.43 }, photo: commonsPhotos.spil },
  { names: ['izmir'], point: { latitude: 38.42, longitude: 27.14 }, photo: commonsPhotos.izmir },
  { names: ['istanbul'], point: { latitude: 41.01, longitude: 28.98 }, photo: commonsPhotos.istanbul },
  { names: ['nevsehir', 'kapadokya', 'cappadocia', 'goreme'], point: { latitude: 38.64, longitude: 34.84 }, photo: goreme },
  { names: ['bodrum'], point: { latitude: 37.04, longitude: 27.43 }, photo: commonsPhotos.bodrum },
  { names: ['antalya', 'kaleici'], point: { latitude: 36.885, longitude: 30.705 }, photo: antalya },
  { names: ['pamukkale', 'denizli'], point: { latitude: 37.92, longitude: 29.12 }, photo: pamukkale },
  { names: ['paris'], point: { latitude: 48.86, longitude: 2.35 }, photo: commonsPhotos.seine },
  { names: ['roma', 'rome'], point: { latitude: 41.90, longitude: 12.50 }, photo: commonsPhotos.rome },
  { names: ['kyoto'], point: { latitude: 35.01, longitude: 135.77 }, photo: commonsPhotos.kyoto },
  { names: ['londra', 'london'], point: { latitude: 51.51, longitude: -0.13 }, photo: commonsPhotos.london },
  { names: ['kahire', 'cairo'], point: { latitude: 30.04, longitude: 31.24 }, photo: commonsPhotos.cairo },
  { names: ['meksiko', 'mexico city'], point: { latitude: 19.43, longitude: -99.13 }, photo: commonsPhotos.mexico },
  { names: ['cape town'], point: { latitude: -33.93, longitude: 18.42 }, photo: commonsPhotos.cape },
  { names: ['agra'], point: { latitude: 27.18, longitude: 78.02 }, photo: commonsPhotos.taj },
  { names: ['trabzon', 'macka', 'sumela'], point: { latitude: 40.69, longitude: 39.66 }, photo: commonsPhotos.sumela },
  { names: ['isvicre alpleri', 'lauterbrunnen'], point: { latitude: 46.59, longitude: 7.91 }, photo: commonsPhotos.laut },
  { names: ['amalfi', 'amalfi kiyilari'], point: { latitude: 40.64, longitude: 14.60 }, photo: commonsPhotos.amalfi },
  { names: ['norvec fiyortlari', 'geiranger', 'geirangerfjord'], point: { latitude: 62.10, longitude: 7.17 }, photo: commonsPhotos.geiranger },
];

export function destinationPhoto(name: string, point?: GeoPoint) {
  if (!point) return undefined;
  const key = normalizeSearch(name);
  return destinationPhotos.find((entry) => entry.names.includes(key)
    && Math.hypot(point.latitude - entry.point.latitude,
      (point.longitude - entry.point.longitude) * Math.cos(point.latitude * Math.PI / 180)) < 0.4)?.photo;
}
