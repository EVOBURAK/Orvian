import { MotionGlyph } from './OrvianMotion';
import {createContext, useContext, useRef, useState} from 'react';
import type {PropsWithChildren} from 'react';
import { Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../services/appAlert';
import { Modal } from './Modal';
import { Pressable } from './Pressable';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import {t} from '../i18n';
import {useReduceMotion} from './motion';
import {travel} from './TravelUI';
import { liquid } from './liquid';
import { SPONSOR_FORM_URL } from '../data/houseAds';
import { Sheet } from './Sheet';
import { SponsorForm } from './sponsor/SponsorForm';

const RequestLink = createContext<((url:string)=>void) | null>(null);

export function useExternalLink(){
  const request = useContext(RequestLink);
  if (!request) throw new Error('Missing ExternalLinkProvider');
  return request;
}

function destination(raw:string){
  if(raw.startsWith('mailto:iletisim@evocorp.dev?')) return 'iletisim@evocorp.dev';
  try {
    const url = new URL(raw);
    if(url.protocol==='https:' && !url.username && !url.password) return url.host;
  } catch {}
  return '';
}

// Native adaptation of shadcn/ui's Alert Dialog. Capture the exact destination
// when tapped: the ad feed may refresh while the confirmation is open.
export function ExternalLinkProvider({children}:PropsWithChildren){
  const [url,setUrl] = useState('');
  const [business,setBusiness] = useState(false);
  const reduce = useReduceMotion();
  const {width,fontScale}=useWindowDimensions();
  const host=destination(url);
  const open=useRef(false);
  const cancel=()=>{open.current=false;setUrl('');};
  const [request]=useState(()=> (value:string)=>{
    if(value===SPONSOR_FORM_URL){setBusiness(true);return;}
    if(!destination(value)){Alert.alert(t('Bağlantı açılamadı'));return;}
    if(!open.current){open.current=true;setUrl(value);}
  });
  const confirm=()=>{
    if(!host||!open.current)return;
    cancel();
    void Linking.openURL(url).catch(()=>Alert.alert(t('Bağlantı açılamadı')));
  };
  return <RequestLink.Provider value={request}>
    {children}
    <Sheet title={t('İşletmeni öne çıkar')} visible={business} onClose={()=>setBusiness(false)} appearance="minimal" swipeToClose avoidKeyboard>
      {business ? <SponsorForm onSent={()=>setBusiness(false)}/> : null}
    </Sheet>
    {!!host && <Modal transparent statusBarTranslucent animationType={reduce?'none':'fade'} onRequestClose={cancel}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={styles.card}>
          <ScrollView bounces={false} contentContainerStyle={styles.body}>
            <View style={styles.icon}>{url.startsWith('mailto:')?<MotionGlyph name="Mail" size={24} color={travel.pine}/>:<MotionGlyph name="ExternalLink" size={24}/>}</View>
            <Text accessibilityRole="header" style={styles.title}>{t('Orvian’dan ayrılıyorsun')}</Text>
            <Text style={styles.copy}>{t('Devam edersen {site} uygulama dışında açılacak.',{site:host})}</Text>
            <View style={styles.domain}><Ionicons name="link-outline" size={18} color={travel.pine}/><Text style={styles.host}>{host}</Text></View>
            <View style={{flexDirection:fontScale>1.15||width<360?'column':'row',gap:10,marginTop:8}}>
              <Pressable accessibilityRole="button" onPress={cancel} style={({pressed})=>[styles.button,pressed&&styles.pressed]}>
                <Text style={styles.label}>{t('Vazgeç')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={confirm} style={({pressed})=>[styles.button,liquid.primary,pressed&&styles.pressed]}>
                <Text style={[styles.label,{color:'white'}]}>{t('Devam et')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>}
  </RequestLink.Provider>;
}

const styles=StyleSheet.create({
  overlay:{flex:1,paddingHorizontal:20,paddingVertical:32,justifyContent:'center',alignItems:'center',backgroundColor:'#1C103580'},
  card:{maxWidth:422,width:'100%',maxHeight:'95%',backgroundColor:'#fff',overflow:'hidden',borderRadius:28,borderCurve:'continuous'},
  body:{gap:12,padding:22},
  icon:{width:46,height:46,backgroundColor:travel.mint,alignItems:'center',justifyContent:'center',borderRadius:16},
  title:{fontSize:22,fontWeight:'700',letterSpacing:-.6,color:travel.ink},
  copy:{fontSize:15,lineHeight:22,color:travel.muted},
  domain:{padding:13,gap:8,borderWidth:1,borderColor:travel.line,borderRadius:15,backgroundColor:travel.subtle,flexDirection:'row',alignItems:'center'},
  host:{fontSize:15,color:travel.ink,fontWeight:'600',flexShrink:1,writingDirection:'ltr'},
  button:{minHeight:48,flexGrow:1,flexShrink:1,padding:12,borderRadius:24,alignItems:'center',justifyContent:'center',backgroundColor:travel.mint},
  label:{fontWeight:'600',color:travel.ink,textAlign:'center',fontSize:16},
  pressed:{opacity:.75},
});
