import type { ImageRequireSource } from 'react-native';

export const vehicleSprites = {
  car: require('../../assets/vehicle/touring-car.png'),
  bike: require('../../assets/vehicle/cyclist.png'),
  walk: require('../../assets/vehicle/pedestrian.png'),
  hike: require('../../assets/vehicle/trekker.png'),
} satisfies Record<string, ImageRequireSource>;

export const vehicleLights = {
  headlights: require('../../assets/vehicle/headlights.png'),
  beam: require('../../assets/map/beam.png'),
} satisfies Record<string, ImageRequireSource>;

export const vehicleMarkerProjection = { perspective: 260, lift: 4 } as const;

export type VehicleKind = keyof typeof vehicleSprites;
