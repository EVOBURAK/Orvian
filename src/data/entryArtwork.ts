import type { ImageSourcePropType } from 'react-native';
import type { PassportCoverId } from './passportStyle';

export const onboardingArtwork: Record<'discover' | 'plan' | 'passport' | 'name', ImageSourcePropType> = {
  discover: require('../../assets/experience/welcome-discover.png'),
  plan: require('../../assets/experience/welcome-plan.png'),
  passport: require('../../assets/experience/welcome-passport.png'),
  name: require('../../assets/experience/welcome-name.png'),
};

export const homeEntryArtwork: ImageSourcePropType = require('../../assets/experience/home-entry.jpg');
export const appIcon: ImageSourcePropType = require('../../assets/brand/orvian-icon.png');
export const brandWordmark: ImageSourcePropType = require('../../assets/brand/orvian-clear.png');
/** Koyu zemin için: harfler beyaz, V ve noktalar kendi renginde. */
export const brandWordmarkDark: ImageSourcePropType = require('../../assets/brand/orvian-clear-dark.png');

export const passportCoverArtwork: Record<PassportCoverId, ImageSourcePropType> = {
  coast: require('../../assets/experience/cover-coast.jpg'),
  trail: require('../../assets/experience/cover-trail.jpg'),
  stone: require('../../assets/experience/cover-stone.jpg'),
  illustrated: require('../../assets/experience/veyora-passport-cartoon.webp'),
};
