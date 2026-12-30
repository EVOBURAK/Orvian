import type { ImageRequireSource } from 'react-native';
import type { CarBody } from './carBodies';

export const vehicleSprites = {
  car: require('../../assets/vehicle/touring-car.png'),
  bike: require('../../assets/vehicle/cyclist.png'),
  walk: require('../../assets/vehicle/pedestrian.png'),
  hike: require('../../assets/vehicle/trekker.png'),
} satisfies Record<string, ImageRequireSource>;

/** Garajdaki aracın gövdesi: boya (tintColor ile renklenir) ve üstündeki ayrıntı. scripts/build-car-bodies.mjs üretir, çizim data/carBodies.ts'te. */
export const bodySprites: Record<CarBody, { paint: ImageRequireSource; detail: ImageRequireSource }> = {
  hatchback: { paint: require('../../assets/vehicle/bodies/hatchback-boya.png'), detail: require('../../assets/vehicle/bodies/hatchback-ayrinti.png') },
  sedan: { paint: require('../../assets/vehicle/bodies/sedan-boya.png'), detail: require('../../assets/vehicle/bodies/sedan-ayrinti.png') },
  station: { paint: require('../../assets/vehicle/bodies/station-boya.png'), detail: require('../../assets/vehicle/bodies/station-ayrinti.png') },
  suv: { paint: require('../../assets/vehicle/bodies/suv-boya.png'), detail: require('../../assets/vehicle/bodies/suv-ayrinti.png') },
  pikap: { paint: require('../../assets/vehicle/bodies/pikap-boya.png'), detail: require('../../assets/vehicle/bodies/pikap-ayrinti.png') },
  minivan: { paint: require('../../assets/vehicle/bodies/minivan-boya.png'), detail: require('../../assets/vehicle/bodies/minivan-ayrinti.png') },
  spor: { paint: require('../../assets/vehicle/bodies/spor-boya.png'), detail: require('../../assets/vehicle/bodies/spor-ayrinti.png') },
  karavan: { paint: require('../../assets/vehicle/bodies/karavan-boya.png'), detail: require('../../assets/vehicle/bodies/karavan-ayrinti.png') },
  motosiklet: { paint: require('../../assets/vehicle/bodies/motosiklet-boya.png'), detail: require('../../assets/vehicle/bodies/motosiklet-ayrinti.png') },
};

export const vehicleLights = {
  headlights: require('../../assets/vehicle/headlights.png'),
  beam: require('../../assets/map/beam.png'),
} satisfies Record<string, ImageRequireSource>;

export const vehicleMarkerProjection = { perspective: 260, lift: 4 } as const;

export type VehicleKind = keyof typeof vehicleSprites;
