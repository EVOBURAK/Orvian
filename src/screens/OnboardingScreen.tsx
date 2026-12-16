import { Scout } from '../components/WelcomeMotion';
import { BeamFill, TravelOrb } from '../components/OrvianMotion';
import { type ComponentRef, useRef, useState } from 'react';
import { handleIssue, normalizeHandle } from '../services/social/identity';
import { Image,KeyboardAvoidingView,ScrollView,StyleSheet,Text,TextInput,useWindowDimensions,View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Orvian } from '../components/Orvian';
import { Glass } from '../components/Glass';
import { Rise, SpringPressable } from '../components/motion';
import { useAuth } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { ApiError } from '../services/social/api';
import { haptics } from '../services/haptics';
import { t } from '../i18n';

export function OnboardingScreen(){
  const {height,width}=useWindowDimensions();
  const {completeOnboarding}=useDiscovery();
  const {signOut}=useAuth();
  const social=useSocial();
  const [focused,setFocused]=useState(false);
  const [input,setInput]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const online=social.status==='ready';
  const connecting=social.status==='connecting';
  const sending=useRef(false);
  const issue=handleIssue(input);
  const valid=!!input&&!issue;
  const nameField=useRef<ComponentRef<typeof TextInput>>(null);
  const done=social.me?.chosen;
  async function save(){
    if(busy||connecting||sending.current)return;
    if(!online){social.connect();return;}
    if(!valid&&!done){nameField.current?.focus();return;}
    sending.current=true;
    setError('');setBusy(true);
    try{
      if(!done)await social.chooseHandle(input);
      haptics.success();
      completeOnboarding();
    }catch(e){
      haptics.error();
      const status=e instanceof ApiError?e.status:0;
      setError(status===409?t('Bu kullanıcı adı alınmış.'):status===400?t('Bu kullanıcı adı kullanılamaz.'):t('Kullanıcı adı kaydedilemedi. Tekrar dene.'));
      if(status===409 || status===400)nameField.current?.focus();
    }finally{sending.current=false;setBusy(false);}
  }
  if(connecting)return <View style={{flex:1,alignItems:'center',justifyContent:'center',gap:24,backgroundColor:'#fff'}}><Orvian width={170}/><TravelOrb state="searching" size={32}/></View>;
  return <LinearGradient colors={['#eaf7ff','#f4f5ff','#e3faf7']} style={{flex:1}}>
    <SafeAreaView style={{flex:1}}>
    <KeyboardAvoidingView style={{flex:1}} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
        <View style={{width:'100%',maxWidth:540}}>
          <Rise style={styles.top}><Orvian width={141}/>
            <Pressable disabled={busy} hitSlop={10} onPress={()=>void signOut()} accessibilityRole="button"><Text style={styles.logout}>{t('Çıkış yap')}</Text></Pressable>
          </Rise>
          <Rise delay={65} style={{overflow:'hidden',borderRadius:36,borderCurve:'continuous'}}>
            <Image source={require('../../assets/experience/orvian-route-bodrum.webp')} style={{width:'100%',height:focused?Math.min(115,height*.15):Math.min(295,width*.60,height*.30)}} resizeMode="cover"/>
            <View style={{position:'absolute',right:'5%',bottom:9}}>
              <Scout scene="journal" active={!focused} size={focused?Math.min(95,height*.14):Math.min(196,width*.4,height*.24)}/>
            </View>
          </Rise>
          <Rise delay={115} style={styles.card}>
            <Glass pointerEvents="none" radius={32} tint="#ffffffab" style={[StyleSheet.absoluteFill,{borderRadius:32}]}/>
            <Text accessibilityRole="header" style={styles.title}>{done?t('Yolculuk başlıyor'):t('Kullanıcı adını seç')}</Text>
            <Text style={styles.body}>{done?t('Rotan, kayıtların ve anıların tek yerde.'):t('Arkadaşların seni bu adla bulabilir.')}</Text>
            {online&&!done?<View style={{gap:6,marginTop:7}}>
              <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
                <Text style={{fontWeight:'600',color:'#152c52',fontSize:14,flexShrink:1}}>{t('Kullanıcı adı')}</Text>
                <Text style={styles.hint}>{input.length}/18</Text>
              </View>
              <View style={[styles.field,focused?{borderColor:'#216bdb',backgroundColor:'#fff',boxShadow:'0 0 0 3px #2684ff20'}:null,error?{borderColor:'#c0314f'}:null]}>
              <Text style={styles.at}>@</Text>
              <TextInput ref={nameField} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} accessibilityLabel={t('Kullanıcı adı')} value={input} editable={!busy} autoCorrect={false} autoCapitalize="none" maxLength={64} spellCheck={false} autoComplete="off" textContentType="none"
                placeholder="yolgezeri" placeholderTextColor="#8794ac" style={styles.input} returnKeyType="done"
                onChangeText={v=>{setInput(normalizeHandle(v));setError('');}} onSubmitEditing={save}/>
              {input&&!busy?<Pressable accessibilityRole="button" accessibilityLabel={t('Temizle')} hitSlop={10} onPress={()=>{setInput('');setError('');nameField.current?.focus();}}><Ionicons name="close-circle" color="#687894" size={22}/></Pressable>:null}
              </View>
            </View>:null}
            <Text accessibilityLiveRegion="polite" style={[styles.hint,error||issue?{color:'#b91b49'}:null]}>{error||(issue?t(issue):'')||
              (connecting?t('Hesabına bağlanılıyor…'):!online?t('Bağlantını kontrol et.'):done?'@'+social.me?.handle:t('3–18 karakter. a–z, 0–9, nokta veya alt çizgi.'))}</Text>
            {error && valid && input.length<=16?<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
              {['01','_7','24'].map(suffix=><Pressable key={suffix} accessibilityRole="button" onPress={()=>{setInput(input+suffix);setError('');}} style={{backgroundColor:'#ecf2ff',borderRadius:18,padding:10}}><Text style={styles.hint}>@{input+suffix}</Text></Pressable>)}
            </View>:null}
            <SpringPressable disabled={busy||connecting||(online&&!done&&!valid)} onPress={save} accessibilityRole="button"
              style={[styles.button,online&&!done&&!valid?{backgroundColor:'#61769d'}:null]}>
              {online&&(valid||done)&&!error?<BeamFill radius={30} colors={['#12338c','#145dcf']}/>:null}
              {busy||connecting?<TravelOrb color="white"/>:<><Text style={styles.action}>{online?t('Keşfetmeye başla'):t('Tekrar dene')}</Text><Ionicons name="arrow-forward" color="white" size={21}/></>}
            </SpringPressable>
          </Rise>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    </SafeAreaView>
  </LinearGradient>;
}
const styles=StyleSheet.create({
  content:{flexGrow:1,padding:18,paddingBottom:32,justifyContent:'center',alignItems:'center'},
  top:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:20,gap:12},
  logout:{color:'#445671',fontSize:14,fontWeight:'600'},
  card:{overflow:'hidden',marginTop:-18,padding:23,borderRadius:32,borderCurve:'continuous',backgroundColor:'#ffffffde',gap:11},
  title:{fontWeight:'800',fontSize:30,color:'#0b1a49',letterSpacing:-1},
  body:{fontSize:16,lineHeight:22,color:'#52627e'},
  field:{minHeight:56,flexDirection:'row',alignItems:'center',borderWidth:1.5,borderColor:'#bddafa',borderRadius:20,paddingHorizontal:16,gap:5,backgroundColor:'#f3f9ff'},
  at:{fontSize:22,color:'#176ac4',fontWeight:'800'},input:{flex:1,minHeight:53,fontSize:19,color:'#101b48',fontWeight:'600'},
  hint:{fontSize:13,lineHeight:19,color:'#486080'},button:{minHeight:56,paddingHorizontal:20,paddingVertical:12,backgroundColor:'#12298e',flexDirection:'row',gap:10,alignItems:'center',justifyContent:'center',borderRadius:30},
  action:{color:'#fff',fontWeight:'700',fontSize:17,flexShrink:1}
});
