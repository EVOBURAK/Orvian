import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState, type PropsWithChildren } from 'react';
import { useAuth } from '../context/AuthContext';
import { phoneLanguage, useLanguage } from '../i18n';
import { useMotionReady, useReduceMotion } from './motion';
import { LaunchMotion } from './WelcomeMotion';

// Tanıtım cihazda saklanır. Hesap yedeği, kullanıcı adı ve dil seçiminden bağımsızdır.
// v3 (28 Aralık 2026): sekiz sahnelik tanıtım; herkes bir kez görür. İzinler açılışta art arda sorulmaz (App Store 5.1.1):
// konum tanıtımın son sayfasında, diğerleri özelliği kullanınca sorulur.
const introKey = 'orvian.intro.travel.v3';
let launched = false;
// A language switch remounts the provider subtree. Resume only in this app launch.
let tourPage = 0;
function rememberPage(index:number) { tourPage = index; }

export function IntroGate({children}: PropsWithChildren) {
  const {status}=useAuth();
  const {chosen,language,setLanguage}=useLanguage();
  const motionReady=useMotionReady();
  const reduce=useReduceMotion();
  const [seen,setSeen]=useState<boolean>();
  const [started,setStarted]=useState(launched);
  const [askLocation,setAskLocation]=useState(false);
  const [picker,setPicker]=useState(false);
  const finishLaunch=useCallback(()=>{launched=true;setStarted(true);},[]);
  useEffect(()=>{
    let active=true;
    void (async()=>{
      const done=await AsyncStorage.getItem(introKey).then(value=>value==='done').catch(()=>false);
      if(!done){
        const {getForegroundPermissionsAsync}=require('expo-location') as typeof import('expo-location');
        const undecided=await getForegroundPermissionsAsync().then(({status:value})=>value==='undetermined').catch(()=>false);
        if(active)setAskLocation(undecided);
      }
      if(active)setSeen(done);
    })();
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(motionReady&&reduce)finishLaunch();
  },[finishLaunch,motionReady,reduce]);

  // Notifications can resume the app before the native animation callback fires.
  useEffect(()=>{
    if(started)return;
    const timer=setTimeout(finishLaunch,3800);
    return ()=>clearTimeout(timer);
  },[started,finishLaunch]);

  function finishTour(){
    if(!chosen)void setLanguage(language);
    void AsyncStorage.setItem(introKey,'done').catch(()=>undefined);
    tourPage = 0;
    setSeen(true);
  }
  if(!started||seen===undefined||(seen&&status==='loading')){
    return <LaunchMotion play={motionReady&&!reduce&&!started} onFinish={finishLaunch}/>;
  }
  if(picker){
    const {LanguagePicker}=require('./account/LanguagePicker') as typeof import('./account/LanguagePicker');
    return <LanguagePicker onDone={()=>setPicker(false)}/>;
  }
  if(!seen){
    const {IntroTour}=require('../screens/IntroTour') as typeof import('../screens/IntroTour');
    const phone=phoneLanguage();
    return <IntroTour otherLanguage={!chosen&&phone!==language?phone:undefined} onOtherLanguage={()=>{if(phone)void setLanguage(phone);}} initialPage={tourPage} onPage={rememberPage} signedIn={status==='signedIn'} askLocation={askLocation} onDone={finishTour} onLanguage={()=>setPicker(true)}/>;
  }
  return <>{children}</>;
}
