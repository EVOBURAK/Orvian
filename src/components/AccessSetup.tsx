import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Pressable';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../i18n';
import { availableAccess, skipStalledSetup, startAccessSetup, type Access } from '../services/firstPermissions';
import { Scout } from './AnimatedArtwork';
import { MotionGlyph, type GlyphName } from './OrvianMotion';
import { Rise } from './motion';
import { Orvian } from './Orvian';

const labels: Record<Access, [GlyphName,string]> = {
  notifications:['Bell','Bildirimler'],
  location:['MapPin','Konum'],
  camera:['Camera','Kamera'],
  photos:['Sparkles','Fotoğraflar'],
  motion:['Compass','Hareket sensörleri'],
};

export function AccessSetup({onDone}:{onDone:()=>void}) {
  const {width,height} = useWindowDimensions();
  const [steps] = useState(availableAccess);
  const [step,setStep] = useState(steps[0]);
  const [stalled,setStalled] = useState(false);
  useEffect(() => {
    setStalled(false);
    const timeout = setTimeout(() => setStalled(true),12000);
    return () => clearTimeout(timeout);
  }, [step]);
  useEffect(() => startAccessSetup(setStep,onDone), [onDone]);
  return <LinearGradient colors={['#e6f5ff','#f9fcff','#e6faf6']} style={styles.fill}>
    <SafeAreaView style={styles.fill}>
      <ScrollView contentContainerStyle={styles.center} showsVerticalScrollIndicator={false} bounces={false}>
        <Rise style={styles.panel}>
          <Orvian width={124}/>
          <Scout scene="shield" size={Math.min(172,width*.42,height*.21)}/>
          <Text accessibilityRole="header" style={styles.title}>{t('Uygulama izinleri')}</Text>
          <Text style={styles.detail}>{t('Hangi özelliklere erişim vereceğini sen seç. İzinleri daha sonra ayarlardan değiştirebilirsin.')}</Text>
          <View style={styles.card}>
            {steps.map(item => {
              const active = step === item;
              const [icon,label] = labels[item];
              return <View key={item} style={[styles.row,active && styles.active]}>
                <MotionGlyph name={icon} size={22} color={active?'#005ac7':'#516882'} trigger={active}/>
                <Text style={[styles.label,active && styles.ink]}>{t(label)}</Text>
                {active?<View style={styles.dot}/>:null}
              </View>;
            })}
          </View>
          {stalled ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => {
            skipStalledSetup();
            onDone();
          }} style={styles.row}><Text style={[styles.label,styles.ink,{textAlign:'center'}]}>{t('Devam et')}</Text></Pressable> : null}
        </Rise>
      </ScrollView>
    </SafeAreaView>
  </LinearGradient>;
}
const styles = StyleSheet.create({
  fill:{flex:1},
  center:{alignItems:'center',justifyContent:'center',padding:22,flexGrow:1},
  panel:{width:'100%',maxWidth:400,alignItems:'center',gap:12},
  title:{fontWeight:'800',fontSize:27,letterSpacing:-.7,color:'#071d42',textAlign:'center'},
  detail:{fontSize:15,lineHeight:22,color:'#455d77',textAlign:'center',paddingHorizontal:10},
  card:{marginTop:6,width:'100%',backgroundColor:'#ffffffde',borderRadius:28,padding:8,borderCurve:'continuous'},
  row:{minHeight:48,paddingHorizontal:15,paddingVertical:8,flexDirection:'row',gap:14,alignItems:'center',borderRadius:20},
  active:{backgroundColor:'#e5f2ff'},
  label:{flex:1,fontSize:16,fontWeight:'600',color:'#3d5770'},
  ink:{color:'#0051ae'},
  dot:{width:8,height:8,borderRadius:4,backgroundColor:'#0875e3'},
});
