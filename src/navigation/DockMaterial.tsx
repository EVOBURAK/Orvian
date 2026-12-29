import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useGlassMode } from '../components/Glass';

// This is the floating navigation layer, even when a parent provides a card
// context. Its effect must not inherit the solid fill of the current screen.
// iOS 26: yalnız sistemin camı. Üstüne degrade ya da çizgi konursa cam buzlu beyaz bir plakaya dönüyor (25 Aralık 2026).
// Android: canlı bulanıklık yok (bütün ekranı her karede ikinci kez çizdiriyordu; Glass.tsx), açık zemin tam kapalı: %96 beyazın arkasından bile yazı sızıyordu.
export const DockMaterial = memo(function DockMaterial({radius}:{radius:number}){
  const mode=useGlassMode();
  const shape={borderRadius:radius,borderCurve:'continuous' as const};
  if(mode==='liquid')return <GlassView pointerEvents="none" glassEffectStyle="regular" colorScheme="light" isInteractive={false}
    style={[StyleSheet.absoluteFill,shape]}/>;
  return <View collapsable={false} pointerEvents="none" importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFill,shape]}>
    <View style={[StyleSheet.absoluteFill,shape,styles.clip]}>
      {mode==='blur' && <BlurView intensity={80} tint="systemUltraThinMaterialLight" style={StyleSheet.absoluteFill}/>}
    </View>
    {mode==='solid'?<View style={[StyleSheet.absoluteFill,shape,styles.solid]}/>:
      <LinearGradient start={{x:0.25,y:0}} end={{x:.4,y:1}}
        colors={mode==='blur'?['#FFFFFF8C','#FAF7FF67','#F0E8FF79']:['#FFFFFF','#FCFAFF','#F6F1FF']}
        style={[StyleSheet.absoluteFill,shape,styles.clip]}/>}
    <View style={[StyleSheet.absoluteFill,shape,styles.rim,mode==='solid'&&styles.strong]}/>
  </View>;
});
const styles=StyleSheet.create({
  clip:{overflow:'hidden'},solid:{backgroundColor:'#FFFFFF'},strong:{borderColor:'#817693'},
  rim:{borderWidth:1,borderTopColor:'#FFFFFFFA',borderLeftColor:'#FFFFFFD6',borderRightColor:'#FFFFFFAD',borderBottomColor:'#FFFFFF85'},
});
