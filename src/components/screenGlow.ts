import type { ViewStyle } from 'react-native';
import { dualImage } from '../appearance/darkColors';
import { nativeTabs } from '../navigation/chrome';
import { travel } from './TravelUI';

/*
 * iOS 26'nın sekme çubuğu, kaydırınca küçülmek ve dokununca başa sarmak için ekrandaki listeyi arar; yalnız her
 * düzeydeki İLK alt görünüme bakar. Ekranın zemini ayrı bir katmansa ilk sırada o durur ve liste bulunamaz. Bu yüzden
 * orada aynı ışık, kök görünümün kendi arka planı olarak çizilir. Diğer cihazlarda zemin katmanları olduğu gibi kalır.
 */
const lavender = 'linear-gradient(180deg, #F0EAFF 0%, #F5F4FC 52%, #F5F4FC 100%)';

/** Karanlıkta aynı ışık, sönük: açık temanın pastel lekeleri koyu zeminde keskin bir daire gibi duruyordu. */
const night = (glow: string, corner?: string) => 'radial-gradient(circle 200px at 88% 0px, ' + glow + ', #1B142900 100%), '
  + (corner ? 'radial-gradient(circle 150px at 4% 100%, ' + corner + '), ' : '') + 'linear-gradient(180deg, #191329 0%, #110C1E 60%, #0F0A1B 100%)';

const glows = {
  discover: dualImage('radial-gradient(circle 210px at 84% -34px, #C0F0C2 0%, #D8EEDC 58%, #F7EBC100 100%), '
    + 'radial-gradient(circle 128px at 4% 100%, #BAB4F1B0 0%, #A8DCF200 100%), '
    + 'linear-gradient(180deg, #F4F3FC 0%, #F7F6FD 62%, #F1F1FC 100%)', night('#2F80663D 0%, #2F6B6A24 58%', '#5B45B03D 0%, #2B6C8F00 100%')),
  feed: dualImage('radial-gradient(circle 190px at 88% 8px, #C7F0D4B8 0%, #E8F5CD88 55%, #F9F4FF00 100%), '
    + 'linear-gradient(180deg, #F3F0FD 0%, #FAF8FE 50%, #F3F0FC 100%)', night('#2F80662E 0%, #3E6B4A1A 55%')),
  trips: dualImage('radial-gradient(circle 190px at 88% 14px, #D9F4E8 0%, #E4F4D7 55%, #F5F4FC00 100%), ' + lavender, night('#2F80662E 0%, #3E6B4A1A 55%')),
  profile: 'linear-gradient(160deg, #F0EAFF 0%, ' + travel.background + ' 60%, ' + travel.ice + ' 100%)',
};

/** Yerel çubukta kök görünümün zemini; diğer cihazlarda undefined (ekran kendi zemin katmanlarını çizer). */
export function rootGlow(screen: keyof typeof glows): ViewStyle | undefined {
  return nativeTabs ? { experimental_backgroundImage: glows[screen] } : undefined;
}
