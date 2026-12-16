import { FlightTrail } from '../components/FlightTrail';
import { Scout } from '../components/WelcomeMotion';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, Easing, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../components/Glass';
import { Orvian } from '../components/Orvian';
import { BeamFill, MotionGlyph } from '../components/OrvianMotion';
import { Rise, SpringPressable, useReduceMotion } from '../components/motion';
import { useAppForeground } from '../services/appForeground';
import { haptics } from '../services/haptics';
import { t, useLanguage } from '../i18n';

const slides = [
  {image:require('../../assets/experience/orvian-discover-cappadocia.webp'), place:'Kapadokya',
    scene:'lookout', glyph:'Compass', tint:'#1455d5'},
  {image:require('../../assets/experience/orvian-route-bodrum.webp'),place:'Bodrum',
    scene:'flight', glyph:'Navigation', tint:'#005b9e'},
  {image:require('../../assets/experience/orvian-route-sardes.webp'),scene:'camera',place:'Sardes',
    glyph:'Map', tint:'#3c46c0'},
] as const;

function content() {
  return [
    [t('Yeni yerler'),t('keşfet.'),t('Saklı koyları, antik kentleri ve seyir noktalarını haritada bul. Sevdiklerini kaydet.')],
    [t('Rotanı çiz,'),t('yola çık.'),t('Duraklarını sırala, günlerini planla. Yolda sesli yönlendirmeyi aç.')],
    [t('Anılarını'),t('yanında taşı.'),t('Gezdiğin şehirleri pasaportuna ekle. Fotoğraflarını ve rotalarını arkadaşlarınla paylaş.')],
  ];
}

type TourProps = {onDone:()=>void; replay?:boolean; onLanguage?:()=>void; signedIn?:boolean};
const last = slides.length - 1;

// Yalnız ekrandaki resim hareket eder. Kaydırmada JS tarafında kare başına işlem yok.
function Scenery({index,active,size,wide}:{index:number;active:boolean;size:number;wide:boolean}){
  const row=slides[index];
  const phase=useRef(new Animated.Value(0)).current;
  const entrance=useRef(new Animated.Value(0)).current;
  const reduce=useReduceMotion();
  useEffect(()=>{
    if(!active||reduce){entrance.setValue(1);phase.setValue(0);return;}
    entrance.setValue(0);
    const enter=Animated.spring(entrance,{toValue:1,stiffness:90,damping:13,mass:1,useNativeDriver:true,isInteraction:false});
    const glide=Animated.loop(Animated.timing(phase,{toValue:1,duration:index===1?4250:5600,easing:Easing.linear,isInteraction:false,useNativeDriver:true}));
    enter.start(); glide.start();
    return ()=>{enter.stop();glide.stop();};
  },[active,entrance,phase,reduce,index]);
  const sway=phase.interpolate({inputRange:[0,.25,.5,.75,1],outputRange:[0,-10,0,-7,0]});
  const twirl=phase.interpolate({inputRange:[0,.25,.5,.75,1],outputRange:['0deg','-4deg','0deg','3deg','0deg']});
  const zoom=phase.interpolate({inputRange:[0,.5,1],outputRange:[1,1.064,1],easing:Easing.inOut(Easing.sin)});
  return <View style={{flex:1}} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <Animated.Image source={row.image} fadeDuration={0} resizeMode="cover" style={[styles.art,{transform:[{scale:zoom}]}]}/>
    <LinearGradient colors={['#deefffd4','#ffffff30','#ffffff00','#07103000','#04134194']} locations={[0,.26,.5,.64,1]} style={StyleSheet.absoluteFill}/>
    {index===0?<Animated.Image source={require('../../assets/experience/orvian-shortcut-plan.webp')} resizeMode="contain" fadeDuration={0}
      style={{position:'absolute',left:'12%',top:'36%',width:size*.39,height:size*.48,transform:[{translateY:sway},{rotate:twirl}]}}/>:null}
     {index===1?<View style={{position:'absolute',left:'6%',top:'35%',transform:[{rotate:'-18deg'}]}}>
      <FlightTrail clock={phase} width={Math.min(234,size*1.13)} color="white" trail="white" still={reduce||!active}/>
    </View>:null}
    {index===2?<Animated.Image source={require('../../assets/experience/orvian-feed-swallow.webp')} resizeMode="contain" fadeDuration={0}
      style={{position:'absolute',left:'9%',top:'40%',width:size*.53,height:size*.47,transform:[{translateY:sway},{rotate:twirl}]}}/>:null}
    <Animated.View style={{position:'absolute',right:wide?'7%':'3%',bottom:wide?14:29,width:size,height:size,transform:[
      {translateY:entrance.interpolate({inputRange:[0,1],outputRange:[68,0]})},
      {scale:entrance.interpolate({inputRange:[0,1],outputRange:[.68,1]})}]}}>
      <Scout scene={row.scene} size={size} active={active}/>
    </Animated.View>
    <View style={[styles.location,{bottom:wide?30:62}]}>
      <Glass dark pointerEvents="none" radius={20} tint="#102347a8" style={StyleSheet.absoluteFill}/>
      <Ionicons name="location" size={15} color="white"/><Text maxFontSizeMultiplier={1.25} style={styles.locationName}>{row.place}</Text>
    </View>
  </View>;
}

export function IntroTour({onDone,replay=false,onLanguage,signedIn=false}:TourProps) {
  const {width:screenW,height:screenH,fontScale}=useWindowDimensions();
  const [bounds,setBounds]=useState({width:screenW,height:screenH});
  const {width,height}=bounds;
  const {top,bottom,left,right}=useSafeAreaInsets();
  const {language}=useLanguage();
  const reduce=useReduceMotion();
  const foreground=useAppForeground();
  const [reader,setReader]=useState(true);
  // shadcn/ui Carousel pattern: the active page drives previous, next and direct selection.
  const [index,setIndex]=useState(0);
  const [manual,setManual]=useState(false);
  const [dragging,setDragging]=useState(false);
  const pager=useRef<ComponentRef<typeof ScrollView>>(null);
  const progress=useRef(new Animated.Value(0)).current;
  const wide=width>=720 && width>height*.87;
  const tight=height-top-bottom<680 || width<355;
  const heroW=wide?Math.floor(width*.48):width;
  const heroH=wide?height:Math.max(208,Math.min(height*.6,height-bottom-(tight?278:323)));
  const mascot=Math.min(heroW*.51,heroH*.65,wide?315:254);
  const slide=slides[index];
  const [title,accent,detail]=content()[index];
  const atEnd=index===last;
  const run=foreground&&!manual&&!reader&&!reduce&&!dragging&&!atEnd&&fontScale<=1.25;
  const size=Math.min(tight?33:43, (wide?width-heroW:width)*.102);
  useEffect(()=>{
    let alive=true;
    const sub=AccessibilityInfo.addEventListener('screenReaderChanged',setReader);
    void AccessibilityInfo.isScreenReaderEnabled().then(enabled=>{if(alive)setReader(enabled);}).catch(()=>{});
    return ()=>{alive=false;sub.remove();};
  },[]);
  const activeIndex=useRef(0);
  useEffect(()=>{
    pager.current?.scrollTo({x:activeIndex.current*heroW,animated:false});
  },[heroW]);
  useEffect(()=>{
    progress.setValue(0);
    if(!run)return;
    let active=true;
    const timer=Animated.timing(progress,{toValue:1,duration:4900,easing:Easing.linear,useNativeDriver:true,isInteraction:false});
    timer.start(({finished})=>{
      if(!finished||!active||activeIndex.current!==index)return;
      activeIndex.current=index+1;
      setIndex(index+1);
      pager.current?.scrollTo({x:(index+1)*heroW,animated:true});
    });
    return ()=>{active=false;timer.stop();};
  },[run,progress,index,heroW]);
  function move(next:number,scroll=true){
    const target=Math.max(0,Math.min(last,next));
    setManual(true);
    if(activeIndex.current!==target)haptics.selection();
    activeIndex.current=target;
    setIndex(target);
    if(scroll)pager.current?.scrollTo({x:target*heroW,animated:!reduce});
  }
  const panelPad=wide?32:tight?21:26;
  const inset=wide?top+14:top+8;
  return <View style={[styles.root,wide&&styles.horizontal]} onLayout={e=>{
    const {width:w,height:h}=e.nativeEvent.layout;
    if(w>0&&h>0&&(w!==width||h!==height))setBounds({width:w,height:h});
  }}>
    <StatusBar style="dark"/>
    <View style={{width:heroW,height:heroH}}>
      <ScrollView horizontal pagingEnabled ref={pager} bounces={false} scrollEnabled={!reader} showsHorizontalScrollIndicator={false}
        accessible accessibilityRole="adjustable" accessibilityLabel={t('Tanıtım')}
        accessibilityValue={{min:1,max:slides.length,now:index+1,text:slide.place+' '+(index+1)+' / '+slides.length}}
        accessibilityActions={[{name:'increment'},{name:'decrement'}]}
        onAccessibilityAction={({nativeEvent})=>{
          if(nativeEvent.actionName==='increment')move(index+1);
          if(nativeEvent.actionName==='decrement')move(index-1);
        }}
        onScrollBeginDrag={()=>{setDragging(true);setManual(true);}}
        onScrollEndDrag={e=>{setDragging(false);if(!e.nativeEvent.velocity?.x)move(Math.round(e.nativeEvent.contentOffset.x/heroW),false);}}
        onMomentumScrollEnd={e=>{
          if(manual)move(Math.round(e.nativeEvent.contentOffset.x/heroW),false);
        }}>
        {slides.map((item,i)=><View key={item.place} style={{width:heroW,height:heroH,overflow:'hidden'}}>
          <Scenery index={i} size={mascot} active={foreground&&i===index} wide={wide}/>
        </View>)}
      </ScrollView>
      <View pointerEvents="box-none" style={[styles.top,{top:inset,left:left+18,right:right+18}]}>
        <View style={styles.brand}><Orvian width={tight?105:122}/></View>
        <SpringPressable accessibilityRole="button" accessibilityLabel={replay?t('Kapat'):t('Dil')} onPress={replay?onDone:onLanguage} style={styles.language}>
          <Glass radius={23} pointerEvents="none" tint="#ffffffed" style={StyleSheet.absoluteFill}/>
          {replay?<Ionicons name="close" color="#0b1d4b" size={23}/>:<>
            <MotionGlyph name="Globe" color="#09235a" size={19}/>
            <Text style={styles.languageText}>{language.toUpperCase()}</Text>
            <Ionicons name="chevron-down" color="#09235a" size={14}/>
          </>}
        </SpringPressable>
      </View>
    </View>
    <View style={[styles.panel,wide?{marginTop:0,borderRadius:0,paddingTop:top}:{marginTop:-35},
      {paddingHorizontal:panelPad,paddingBottom:Math.max(bottom,12)}]}>
      <View style={{flex:1,width:'100%',maxWidth:510,alignSelf:'center',justifyContent:'center'}}>
        <ScrollView key={index} bounces={false} showsVerticalScrollIndicator={false} style={wide?{flexGrow:0}:{flex:1}}
          contentContainerStyle={{paddingTop:tight?5:12,paddingBottom:10}}>
          <View style={styles.rail}>
            <View style={styles.steps} accessibilityRole="tablist">
              {slides.map((item,i)=><Pressable key={item.place} accessibilityRole="tab" accessibilityState={{selected:i===index}}
                accessibilityLabel={item.place+' '+(i+1)+' / '+slides.length} onPress={()=>move(i)} style={styles.stepTouch}>
                <View style={[styles.step,{backgroundColor:i<index||i===index&&!run?slide.tint:'#dde6f7'}]}>
                  {i===index&&run?<Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:slide.tint,transformOrigin:'left center',transform:[{scaleX:progress}]}]}/>:null}
                </View>
              </Pressable>)}
            </View>
            <MotionGlyph repeatMs={3700} name={slide.glyph} size={24} color={slide.tint}/>
          </View>
          <Rise>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.title,{fontSize:size,lineHeight:Math.ceil(size*1.16)}]}>{title}{'\n'}<Text style={{color:slide.tint}}>{accent}</Text></Text>
          </Rise>
          <Rise delay={85}>
            <Text style={[styles.detail,tight&&{fontSize:15,lineHeight:21,marginTop:9}]}>{detail}</Text>
          </Rise>
        </ScrollView>
        <View style={[styles.actions,wide&&{marginTop:22}]}>
          {index>0?<SpringPressable accessibilityLabel={t('Geri')} accessibilityRole="button" onPress={()=>move(index-1)} style={styles.back}>
            <Ionicons name="arrow-back" size={23} color="#113c98"/>
          </SpringPressable>:null}
          <SpringPressable accessibilityRole="button" style={styles.cta} onPress={atEnd?onDone:()=>move(index+1)}>
            <BeamFill colors={['#10288a',slide.tint]} radius={29}/>
            <Text style={styles.go}>{atEnd?(replay?t('Kapat'):signedIn?t('Keşfetmeye başla'):t('Başlayalım')):t('Devam et')}</Text>
            {atEnd&&replay?<Ionicons name="checkmark" size={22} color="white"/>:<MotionGlyph name="ArrowRight" repeatMs={3100} size={22} color="white"/>}
          </SpringPressable>
        </View>
        {!replay&&!signedIn?<Pressable accessibilityRole="button" onPress={onDone} style={styles.login}>
          <Text style={styles.loginText}>{t('Zaten hesabım var')}</Text>
        </Pressable>:<View style={{height:10}}/>}
      </View>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:'#eff7ff'},
  horizontal:{flexDirection:'row'},
  art:{width:'100%',height:'100%',position:'absolute',top:0,left:0},
  location:{position:'absolute',left:21,paddingHorizontal:13,paddingVertical:9,flexDirection:'row',alignItems:'center',gap:5,
    backgroundColor:'#08153972',borderColor:'#ffffff6e',borderWidth:1,borderRadius:20,overflow:'hidden'},
  locationName:{fontSize:14,color:'white',fontWeight:'600'},
  top:{position:'absolute',flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  brand:{paddingHorizontal:13,height:48,backgroundColor:'white',borderRadius:19,justifyContent:'center',boxShadow:'0 2px 10px #0f196014'},
  language:{overflow:'hidden',minWidth:44,minHeight:44,borderRadius:24,backgroundColor:'#ffffff80',paddingHorizontal:12,flexDirection:'row',gap:6,alignItems:'center',justifyContent:'center'},
  languageText:{fontSize:14,fontWeight:'700',color:'#09235a'},
  panel:{flex:1,backgroundColor:'#fff',borderTopLeftRadius:35,borderTopRightRadius:35,borderCurve:'continuous'},
  rail:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',minHeight:45,marginBottom:2},
  steps:{flexDirection:'row'},
  stepTouch:{width:46,height:44,justifyContent:'center'},
  step:{height:5,width:39,overflow:'hidden',borderRadius:3},
  title:{fontWeight:'800',letterSpacing:-.85,color:'#091945'},
  detail:{fontSize:17,lineHeight:24,marginTop:13,color:'#4e6181'},
  actions:{alignItems:'center',flexDirection:'row',gap:12,paddingVertical:5},
  back:{width:56,height:56,borderRadius:28,alignItems:'center',justifyContent:'center',backgroundColor:'#ebf3ff'},
  cta:{minHeight:56,paddingVertical:12,paddingHorizontal:21,gap:12,flexDirection:'row',justifyContent:'center',alignItems:'center',flex:1,borderRadius:29,boxShadow:'0 7px 14px #123bba23',backgroundColor:'#1443ba'},
  go:{color:'white',fontSize:17,textAlign:'center',fontWeight:'700',flexShrink:1},
  login:{minHeight:44,justifyContent:'center',alignItems:'center',padding:7},
  loginText:{fontSize:15,fontWeight:'600',color:'#244579'},
});
