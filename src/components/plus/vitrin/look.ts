import type { ImageRequireSource } from 'react-native';
import { dual, pinAll } from '../../../appearance/darkColors';

/** Uygulamanın içindeki Plus kartları (PlusSpot, PlusBanner) iki temada da çizimin deniz rengindedir. */
export const deep = pinAll({
  page: '#082D39', ink: '#FFFFFF', soft: '#CFE2E8', gold: '#FFC247', goldDeep: '#FF9F2E', onGold: '#241500', clear: '#082D3900',
});
/** Üyelik ekranı temaya uyar: aydınlıkta buz beyazı, karanlıkta kömür. */
export const soft = {
  page: dual('#F3F7FD', '#15181E'), clear: dual('#F3F7FD00', '#15181E00'), haze: dual('#F3F7FDB8', '#15181EB8'),
  ink: dual('#0E1B33', '#F4F6FA'), muted: dual('#4B5A74', '#B4BDCC'), line: dual('#0E1B331F', '#FFFFFF24'),
  fill: dual('#0E1B330D', '#FFFFFF14'), lens: dual('#FFFFFF', '#343B47'), blue: dual('#1D5FE0', '#8DB8FF'), green: dual('#0F8A5A', '#5BD8A2'),
};
/** Çizimler (1 Ocak 2027, ChatGPT ile üretildi): 960×1440, konu üst üçte ikide. */
export const scenes = {
  cover: require('../../../../assets/plus/vitrin/kapak.webp') as ImageRequireSource,
  plan: require('../../../../assets/plus/vitrin/plan.webp') as ImageRequireSource,
  garage: require('../../../../assets/plus/vitrin/garaj.webp') as ImageRequireSource,
  night: require('../../../../assets/plus/vitrin/gece.webp') as ImageRequireSource,
};
