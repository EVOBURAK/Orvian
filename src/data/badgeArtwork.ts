import type { ImageSourcePropType } from 'react-native';

export const cityArtwork: Partial<Record<string, ImageSourcePropType>> = {
  'tr-6': require('../../assets/passport/ankara.png'),
  'tr-7': require('../../assets/passport/antalya.png'),
  'tr-16': require('../../assets/passport/bursa.png'),
  'tr-34': require('../../assets/passport/istanbul.png'),
  'tr-35': require('../../assets/passport/izmir.png'),
  'tr-45': require('../../assets/passport/manisa.png'),
  'tr-50': require('../../assets/passport/nevsehir.png'),
  'it-roma': require('../../assets/passport/roma.png'),
};

export const discoveryArtwork = {
  heritage: require('../../assets/passport/heritage.png') as ImageSourcePropType,
  viewpoint: require('../../assets/passport/viewpoint.png') as ImageSourcePropType,
  micro: require('../../assets/passport/micro.png') as ImageSourcePropType,
  passport: require('../../assets/passport/passport.png') as ImageSourcePropType,
};
