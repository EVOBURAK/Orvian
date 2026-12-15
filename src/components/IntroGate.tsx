import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState, type PropsWithChildren } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n';
import { useMotionReady, useReduceMotion } from './motion';
import { needsAccessSetup } from '../services/firstPermissions';
import { LaunchMotion } from './WelcomeMotion';

// Tanıtım cihazda saklanır. Hesap yedeği, kullanıcı adı ve dil seçiminden bağımsızdır.
const introKey = 'orvian.intro.travel.v1';
let launched = false;

export function IntroGate({children}: PropsWithChildren) {
  const {status}=useAuth();
  const {chosen,language,setLanguage}=useLanguage();
  const motionReady=useMotionReady();
  const reduce=useReduceMotion();
  const [seen,setSeen]=useState<boolean>();
  const [started,setStarted]=useState(launched);
  const [access,setAccess]=useState<boolean>();
  const finishAccess=useCallback(()=>setAccess(false),[]);
  const [picker,setPicker]=useState(false);
  const finishLaunch=useCallback(()=>{launched=true;setStarted(true);},[]);
  useEffect(()=>{
    let active=true;
    void needsAccessSetup().then(value=>{if(active)setAccess(value);});
    AsyncStorage.getItem(introKey).then(value=>{if(active)setSeen(value==='done');})
      .catch(()=>{if(active)setSeen(false);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(motionReady&&reduce)finishLaunch();
  },[finishLaunch,motionReady,reduce]);

  function finishTour(){
    if(!chosen)void setLanguage(language);
    void AsyncStorage.setItem(introKey,'done').catch(()=>undefined);
    setSeen(true);
  }
  if(!started||seen===undefined||access===undefined||(!access&&status==='loading')){
    return <LaunchMotion play={motionReady&&!reduce&&!started} onFinish={finishLaunch}/>;
  }
  if(access){
    const { AccessSetup }=require('./AccessSetup') as typeof import('./AccessSetup');
    return <AccessSetup onDone={finishAccess}/>;
  }
  if(picker){
    const {LanguagePicker}=require('./account/LanguagePicker') as typeof import('./account/LanguagePicker');
    return <LanguagePicker onDone={()=>setPicker(false)}/>;
  }
  if(!seen){
    const {IntroTour}=require('../screens/IntroTour') as typeof import('../screens/IntroTour');
    return <IntroTour signedIn={status==='signedIn'} onDone={finishTour} onLanguage={()=>setPicker(true)}/>;
  }
  return <>{children}</>;
}
