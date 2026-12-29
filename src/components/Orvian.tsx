import { Image, View } from 'react-native';
import { brandWordmark } from '../data/entryArtwork';

/** Preserve the transparent padding around the lettering when scaling the artwork. */
export function Orvian({ width = 120, light = false }: { width?: number; /** Koyu zeminde beyaz. */ light?: boolean }) {
  const scale=width/1890;
  return <View style={{width,height:536*scale,overflow:'hidden'}}>
    <Image source={brandWordmark} accessible accessibilityLabel="Orvian" fadeDuration={0}
      style={{width:2172*scale,height:724*scale,position:'absolute',left:-141*scale,top:-96*scale,tintColor:light?'#FFFFFF':undefined}} />
  </View>;
}
