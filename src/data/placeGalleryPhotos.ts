import { commonsPhotos } from './commonsPhotos';
import { getBundledPlacePhoto, placePhotos } from './placePhotos';
import type { PlacePhoto } from './placePhotos';
import type { Place } from './places';

const shareAlike = { license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' } as const;
const magnesiaSource = 'https://commons.wikimedia.org/wiki/File:Magn%C3%A9sie_du_Sipyle_(carte_postale_ancienne_-_entre_milieu_et_fin_XIXe_si%C3%A8cle).jpg';

const spilGallery: readonly PlacePhoto[] = [
  commonsPhotos.spil,
  {
    source: require('../../assets/places/gallery-spil-gediz.webp'),
    subject: 'Spil Dağı’ndan Gediz Havzası', author: 'Egemenakgul', ...shareAlike,
    attributionUrl: 'https://commons.wikimedia.org/wiki/File:Spil_National_Park_and_Gediz_Basin.jpg',
  },
  {
    source: require('../../assets/places/gallery-spil-seyir.webp'),
    subject: 'Tarzan Seyir Tepesi · Spil Dağı', author: 'Mugederel', ...shareAlike,
    attributionUrl: 'https://commons.wikimedia.org/wiki/File:Tarzan_Seyir_Tepesi.jpg',
  },
  {
    source: require('../../assets/places/gallery-spil-yilki.webp'),
    subject: 'Spil Dağı’nda yılkı atları', author: 'Okansoyluturk', ...shareAlike,
    attributionUrl: 'https://commons.wikimedia.org/wiki/File:Spil_National_Park_-_Spil_Milli_Park%C4%B1.jpg',
  },
];

const saruhanGallery: readonly PlacePhoto[] = [{
  source: require('../../assets/places/gallery-saruhan-bey-turbesi.webp'),
  subject: 'Saruhan Bey Türbesi', author: 'Brock1990', ...shareAlike,
  attributionUrl: 'https://commons.wikimedia.org/wiki/File:Saruhan_Bey_T%C3%BCrbesi%60nin_d%C4%B1%C5%9Ftan_genel_g%C3%B6r%C3%BCn%C3%BCm%C3%BC.jpg',
}];

const magnesiaGallery: readonly PlacePhoto[] = [{
  source: require('../../assets/places/gallery-magnesia-kartpostal.webp'),
  archival: true,
  subject: 'Magnesia ad Sipylum · 19. yüzyıl kartpostalı', author: 'Anonim · Boston Public Library',
  license: 'Kamu malı', licenseUrl: magnesiaSource + '#Licensing', attributionUrl: magnesiaSource,
}];

const noPhotos: readonly PlacePhoto[] = [];
const muradiye = placePhotos['wd-Q17011687'];
const muradiyeGallery = muradiye ? [muradiye] : noPhotos;

// Aynı yerin katalog, Wikidata ve OSM kayıtları için doğrulanmış kimlikler.
const galleries: Partial<Record<string, readonly PlacePhoto[]>> = {
  spil: spilGallery,
  'wd-Q6011467': spilGallery,
  'osm-way-126623874': spilGallery,
  'wd-Q131390922': saruhanGallery,
  'osm-way-328763205': saruhanGallery,
  'wd-Q920866': magnesiaGallery,
  'wd-Q127430674': magnesiaGallery,
  'wd-Q126014667': muradiyeGallery,
  'osm-way-1285325750': muradiyeGallery,
};

function curatedGallery(place: Place) {
  return galleries[place.id] ?? (place.details?.wikidata ? galleries['wd-' + place.details.wikidata] : undefined);
}

export function getBundledPlaceGallery(place: Place): readonly PlacePhoto[] {
  const primary = getBundledPlacePhoto(place);
  const curated = curatedGallery(place);
  if (!curated) return primary ? [primary] : noPhotos;
  return primary && !curated.some((photo) => photo.attributionUrl === primary.attributionUrl) ? [primary, ...curated] : curated;
}

export function getBundledNearbyPhoto(place: Place): PlacePhoto | undefined {
  return getBundledPlacePhoto(place) ?? curatedGallery(place)?.[0];
}
