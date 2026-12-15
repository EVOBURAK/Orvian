import { Image, View } from 'react-native';
import { brandWordmark } from '../data/entryArtwork';

/** Keep the supplied wordmark intact. Clip only its white margins at layout time. */
export function Orvian({ width = 120 }: { width?: number }) {
  const scale=width/1890;
  return <View style={{width,height:536*scale,overflow:'hidden',borderRadius:110*scale,backgroundColor:'white'}}>
    <Image source={brandWordmark} accessible accessibilityLabel="Orvian" fadeDuration={0}
      style={{width:2172*scale,height:724*scale,position:'absolute',left:-141*scale,top:-96*scale}} />
  </View>;
}
