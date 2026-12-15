import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Orvian } from './Orvian';
import { Scout } from './AnimatedArtwork';
import { FlightTrail } from './FlightTrail';
export { Scout } from './AnimatedArtwork';

export function LaunchMotion({play,onFinish}:{play:boolean;onFinish:()=>void}){
  const [loaded,setLoaded]=useState(false);
  const clock=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(!play||loaded)return;
    const timer=setTimeout(()=>setLoaded(true),1200);
    return ()=>clearTimeout(timer);
  },[play,loaded]);
  useEffect(()=>{
    if(!play||!loaded)return;
    let active=true;
    const finish=()=>{if(active){active=false;onFinish();}};
    const animation=Animated.timing(clock,{toValue:1,duration:1750,easing:Easing.linear,useNativeDriver:true,isInteraction:false});
    animation.start(({finished})=>{if(finished)finish();});
    const fallback=setTimeout(finish,2400);
    return ()=>{active=false;clearTimeout(fallback);animation.stop();};
  },[clock,play,loaded,onFinish]);
  const frames=(inputRange:number[],outputRange:number[])=>clock.interpolate({inputRange,outputRange,extrapolate:'clamp'});
  return <View style={{flex:1,backgroundColor:'white',alignItems:'center',justifyContent:'center'}}>
    <LinearGradient colors={['#dbf4ff','#fff','#fff','#e4faf8']} style={StyleSheet.absoluteFill}/>
    <Animated.View style={{alignItems:'center',opacity:play?frames([0,.93,1],[1,1,0]):1,
      transform:[{translateY:play?frames([0,.22,.35,.85,1],[15,-4,0,0,-15]):0}]}}>
      <Animated.View style={{transform:[{scale:play?frames([0,.15,.24,.92,1],[.83,1.025,1,1,1.015]):1}]}}>
        <Scout scene="wave" size={178} active={play} onReady={play?()=>setLoaded(true):undefined}/>
      </Animated.View>
      <Animated.View style={{marginTop:13,transform:[{scale:play?frames([0,.34,.45,1],[.85,1.06,1,1]):1}]}}>
        <Orvian width={208}/>
      </Animated.View>
      <View style={{marginTop:10,height:52}}>{play?<FlightTrail clock={clock}/>:null}</View>
    </Animated.View>
  </View>;
}
