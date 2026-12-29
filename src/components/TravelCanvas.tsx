import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { dual } from '../appearance/darkColors';

export const journal = { ink:'#1D1435', muted:'#625873', accent:'#5934B7', mist:'#EDE6FF', line:'#E8E2F3', paper:'#FFFEFF' };

const glow = [dual('#C7F0D4B8', '#2F80662E'), dual('#E8F5CD88', '#3E6B4A1A'), dual('#F9F4FF00', '#1B142900')] as const;
// Same lavender paper and corner glow as the home screen, without another blur pass.
export function TravelCanvas() {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, {overflow:'hidden'}]}>
    <LinearGradient colors={['#F3F0FD','#FAF8FE','#F3F0FC']} style={StyleSheet.absoluteFill}/>
    <LinearGradient colors={glow} start={{x:.8,y:0}} end={{x:.2,y:1}}
      style={{position:'absolute',top:-105,right:-52,width:248,height:248,borderRadius:120}}/>
    <LinearGradient colors={['#E4DCFF00','#D2DAFF8F']} style={{position:'absolute',bottom:0,left:0,height:120,width:'100%'}}/>
  </View>;
}
