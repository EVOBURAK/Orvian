import { getBundledNearbyPhoto } from '../data/placeGalleryPhotos';
import type { PlacePhoto } from '../data/placePhotos';
import type { Place } from '../data/places';
import { findProvince } from '../data/provinces';
import { routePhotos } from '../data/routePhotos';
import { normalizeSearch } from '../data/searchCatalog';
import type { PersonalRoute } from './personalRoutes';
import { getUserPlacePhotos } from './placePhotoCollection';
import { peekPlacePhoto } from './placePhotography';

export type RouteCover = {
  place: Place;
  city: string;
  photo?: PlacePhoto;
  exact: boolean;
};

function provinceOf(place: Place) {
  return findProvince(place.region) ?? findProvince(place.locality?.province ?? '');
}

function matchingPhoto(place: Place) {
  const bundled = getBundledNearbyPhoto(place);
  if (bundled && !bundled.archival) return bundled;
  const province = provinceOf(place);
  if (!province) return;
  const name = normalizeSearch(place.name.split(',')[0]);
  return routePhotos[province.plate]?.find(p => normalizeSearch((p.subject ?? '').split(',')[0]) === name);
}

// Only look at local data here. At most one live request per route, via usePlacePhoto.
// Reserve actual stop photos first so earlier fallback cards don't take the same frame.
export function routeCovers(routes: readonly PersonalRoute[]): RouteCover[] {
  const used = new Set<string>();
  const covers = routes.map(route => {
    const stops = Array.from(new Set([route.cover, ...route.highlights, ...route.stops.map(s => s.place)]));
    const personal = stops.find(p => getUserPlacePhotos(p.id).length || p.photoUri);
    const matches = stops.map(place => ({place, photo: matchingPhoto(place)}));
    const match = matches.find(m => m.photo && !used.has(m.photo.attributionUrl)) ?? matches.find(m => m.photo);
    const place = personal ?? match?.place ?? stops.find(p => peekPlacePhoto(p)) ?? route.cover;
    const province = provinceOf(place);
    const photo = match?.place === place ? match.photo : undefined;
    if (photo) used.add(photo.attributionUrl);
    return {place, city: province?.name ?? place.region, photo, exact: !!photo};
  });
  for (const cover of covers) {
    if (cover.photo) continue;
    const province = provinceOf(cover.place);
    const choices = province && routePhotos[province.plate];
    if (!choices?.length) continue;
    cover.photo = choices.find(p => !used.has(p.attributionUrl)) ?? choices[0];
    used.add(cover.photo.attributionUrl);
  }
  return covers;
}
