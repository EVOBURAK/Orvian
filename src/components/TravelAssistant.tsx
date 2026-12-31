import { TravelMark } from './TravelMark';
import { TravelMaterial } from './TravelUI';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';
import { accountNeeded } from '../services/accountGate';
import { Pressable } from './Pressable';

export const TravelAssistant = memo(function TravelAssistant() {
  const [open, setOpen] = useState(false);
  const AssistantSheet = open
    ? (require('./TravelAssistantSheet') as typeof import('./TravelAssistantSheet')).TravelAssistantSheet : null;
  return <>
    <Pressable accessibilityRole="button" onPress={() => { if (!accountNeeded('assistant')) setOpen(true); }} style={s.card}>
      <TravelMaterial floating radius={22} />
      <LinearGradient colors={['#CAB1FF55','#FFFFFF0A','#85E7DB4A']} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill} />
      <TravelMark name="ask" size={46} delay={100} />
      <View style={{flex:1}}>
        <Text style={s.title}>{t("Orvian'a sor")}</Text>
        <Text style={s.hint}>{t('Gezi planı')}  ·  {t('Güzergâh')}  ·  {t('Sesli sor')}</Text>
      </View>
      <Ionicons name="arrow-forward" size={19} color="#5839AD" />
    </Pressable>
    {AssistantSheet && <AssistantSheet close={() => setOpen(false)} />}
  </>;
});
const s = StyleSheet.create({
  card:{borderWidth:1,borderColor:'#FFFFFF',borderRadius:22,overflow:'hidden',minHeight:65,flexDirection:'row',alignItems:'center',gap:11,paddingHorizontal:13,paddingVertical:10},
  title:{fontSize:16,fontWeight:'800',color:'#21173D'},
  hint:{fontSize:12,lineHeight:17,color:'#60577B',marginTop:2},
});
