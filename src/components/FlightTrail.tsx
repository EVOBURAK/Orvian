import { useMemo } from 'react';
import { Animated, View } from 'react-native';

// The plane, heading and trail use the same parametric flight path. The source faces right.
export function FlightTrail({clock,width=222,color='#092e96',trail='#08aadd',still=false}:{
  clock:Animated.Value;width?:number;color?:string;trail?:string;still?:boolean;
}){
  const path=useMemo(()=>{
    const dx=width-34;
    const point=(u:number)=>({
      x:17+dx*u,
      y:29+7*Math.sin(2*Math.PI*u)-12*u,
      angle:Math.atan2(14*Math.PI*Math.cos(2*Math.PI*u)-12,dx)*180/Math.PI+'deg',
    });
    const progress=Array.from({length:61},(_,i)=>.11+.76*i/60);
    const poses=progress.map((_,i)=>point(.5-.5*Math.cos(Math.PI*i/60)));
    const last=poses[60];
    const transform=still?[{translateX:last.x},{translateY:last.y},{rotate:last.angle}]:[
      {translateX:clock.interpolate({inputRange:progress,outputRange:poses.map(p=>p.x),extrapolate:'clamp'})},
      {translateY:clock.interpolate({inputRange:progress,outputRange:poses.map(p=>p.y),extrapolate:'clamp'})},
      {rotate:clock.interpolate({inputRange:progress,outputRange:poses.map(p=>p.angle),extrapolate:'clamp'})},
    ];
    const opacity=still?1:clock.interpolate({inputRange:[0,.08,.15,.89,.98],outputRange:[0,0,1,1,0],extrapolate:'clamp'});
    const dots=Array.from({length:14},(_,i)=>{
      const u=i/15.5;
      const t=.11+.76*Math.acos(1-2*(u+.068))/Math.PI;
      return {...point(u),alpha:still ? .8 : clock.interpolate({inputRange:[t,t+.034],outputRange:[0,.88],extrapolate:'clamp'})};
    });
    return {transform,opacity,dots};
  },[clock,width,still]);
  return <Animated.View accessible={false} pointerEvents="none" style={{width,height:52,opacity:path.opacity,direction:'ltr'}}>
    {path.dots.map(({x,y,angle,alpha},i)=><Animated.View key={i} style={{position:'absolute',left:x-3.5,top:y-1.7,
      width:7,height:3.4,borderRadius:2,backgroundColor:trail,opacity:alpha,transform:[{rotate:angle}]}}/>)}
    <Animated.Image accessible={false} source={require('../../assets/animations/flight.png')} fadeDuration={0}
      style={{position:'absolute',left:-15,top:-15,width:30,height:30,tintColor:color,transform:path.transform}}/>
  </Animated.View>;
}
