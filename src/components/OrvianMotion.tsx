import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppForeground } from '../services/appForeground';
import { useReduceMotion } from './motion';

// Libraries.dev / thinking-orbs. See scripts/orvian-motion for the atlas renderer.
const strips = {
  searching: require('../../assets/experience/orb-searching.png'),
  working: require('../../assets/experience/orb-working.png'),
  listening: require('../../assets/experience/orb-listening.png'),
};
function useCycle(ms: number) {
  const reduce = useReduceMotion();
  const [active,setActive] = useState(AppState.currentState === 'active');
  const clock = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    clock.setValue(0);
    if (!active || reduce) return;
    const cycle = Animated.loop(Animated.timing(clock, {
      toValue: 1, duration: ms, easing: Easing.linear, isInteraction: false, useNativeDriver: true,
    }));
    cycle.start();
    return () => cycle.stop();
  }, [active,reduce,clock,ms]);
  return {clock, reduce};
}

export const TravelOrb = memo(function TravelOrb({state='working', size=22, color='#1161ca'}:{
  state?: keyof typeof strips; size?: number; color?: string;
}) {
  const {clock} = useCycle(2800);
  // Step through frames, then reverse. All positions are native, no JS frame callbacks.
  const translateX = useMemo(() => {
    const inputRange = [], outputRange = [];
    for (let i=0;i<62;i++) {
      const x = -Math.min(i,62-i)*size;
      inputRange.push(i/62,(i+.9999)/62);
      outputRange.push(x,x);
    }
    return clock.interpolate({inputRange,outputRange,extrapolate:'clamp'});
  }, [clock,size]);
  return <View pointerEvents="none" style={{width:size,height:size,overflow:'hidden',direction:'ltr'}}>
    <Animated.Image accessible={false} source={strips[state]} resizeMode="stretch" fadeDuration={0}
      style={{position:'absolute',left:0,top:0,width:size*32,height:size,tintColor:color,transform:[{translateX}]}}/>
  </View>;
});

// Border Beam adapted to native transforms: only the exposed 2 pt rim moves.
export function BeamFill({radius, colors}: {radius: number; colors: readonly [string,string]}) {
  const {clock,reduce} = useCycle(4200);
  const [width,setWidth] = useState(0);
  const travel = useMemo(() => clock.interpolate({
    inputRange:[0,.44,.5,.94,1], outputRange:[0,width,width,0,0],
  }), [clock,width]);
  const sweep = useMemo(() => clock.interpolate({
    inputRange:[0,.44,.5,.94,1],outputRange:[-radius,-radius,radius,radius,-radius],
  }), [clock,radius]);
  return <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} pointerEvents="none"
    style={[StyleSheet.absoluteFill,{borderRadius:radius,borderCurve:'continuous',overflow:'hidden',backgroundColor:colors[0]}]}>
    {!reduce && width>0 ? <Animated.View style={{position:'absolute',left:-58,top:'50%',marginTop:-20,height:40,width:116,
      transform:[{translateX:travel},{translateY:sweep}]}}>
      <LinearGradient colors={['#50eaff00','#18deff','#d9ffff','#4db9ff','#50eaff00']}
        start={{x:0,y:.5}} end={{x:1,y:.5}} style={StyleSheet.absoluteFill}/>
    </Animated.View> : null}
    <LinearGradient colors={colors} start={{x:0,y:0}} end={{x:1,y:1}}
      style={[StyleSheet.absoluteFill,{margin:reduce?0:2,borderRadius:radius-2,borderCurve:'continuous'}]}/>
  </View>;
}

// AnimateIcons Lucide paths and keyframes, rendered by scripts/orvian-motion/icons.mjs.
const glyphs = {
  Volume2: [require('../../assets/animations/lucide/Volume2.png'),800],
  MapPin: [require('../../assets/animations/lucide/MapPin.png'),700],
  Globe: [require('../../assets/animations/lucide/Globe.png'),900],
  Cloud: [require('../../assets/animations/lucide/Cloud.png'),700],
  MessageCircle: [require('../../assets/animations/lucide/MessageCircle.png'),650],
  Route: [require('../../assets/animations/lucide/Route.png'),750],
  TriangleAlert: [require('../../assets/animations/lucide/TriangleAlert.png'),600],
  Settings: [require('../../assets/animations/lucide/Settings.png'),900],
  ArrowRight: [require('../../assets/animations/lucide/ArrowRight.png'),600],
  Sparkles: [require('../../assets/animations/lucide/Sparkles.png'),1050],
  Camera: [require('../../assets/animations/lucide/Camera.png'),700],
  Calendar: [require('../../assets/animations/lucide/Calendar.png'),600],
  Plus: [require('../../assets/animations/lucide/Plus.png'),500],
  Minus: [require('../../assets/animations/lucide/Minus.png'),500],
  Share: [require('../../assets/animations/lucide/Share.png'),600],
  Mail: [require('../../assets/animations/lucide/Mail.png'),800],
  X: [require('../../assets/animations/lucide/X.png'),500],
  SlidersHorizontal: [require('../../assets/animations/lucide/SlidersHorizontal.png'),750],
  Bell: [require('../../assets/animations/lucide/Bell.png'),1100],
  Search: [require('../../assets/animations/lucide/Search.png'),1000],
  Navigation: [require('../../assets/animations/lucide/Navigation.png'),750],
  Map: [require('../../assets/animations/lucide/Map.png'),800],
  Compass: [require('../../assets/animations/lucide/Compass.png'),1000],
  ExternalLink: [require('../../assets/animations/lucide/ExternalLink.png'),600],
  Languages: [require('../../assets/animations/lucide/Languages.png'),750],
  User: [require('../../assets/animations/lucide/User.png'),600],
  Info: [require('../../assets/animations/lucide/Info.png'),680],
  History: [require('../../assets/animations/lucide/History.png'),900],
  LockKeyhole: [require('../../assets/animations/lucide/LockKeyhole.png'),550],
 } as const;
export type GlyphName=keyof typeof glyphs;

export const MotionGlyph=memo(function MotionGlyph({name, size=20, color='#1955b6', trigger=true, repeatMs=0}:{
  name:GlyphName; size?:number; color?:string; trigger?:boolean|number; repeatMs?:number;
}){
  const reduce=useReduceMotion();
  const clock=useRef(new Animated.Value(0)).current;
  const [ready,setReady]=useState<GlyphName>();
  const active=useAppForeground();
  const [source,duration]=glyphs[name];
  const side=Math.round(size*28/24);
  const translateX=useMemo(()=>{
    const inputRange=[], outputRange=[];
    for(let i=0;i<24;i++){
      inputRange.push(i/24,(i+.9999)/24);
      outputRange.push(-side*i,-side*i);
    }
    return clock.interpolate({inputRange, outputRange,extrapolate:'clamp'});
  },[side,clock]);
  useEffect(()=>{
    clock.setValue(0);
    if (reduce || !trigger || !active || ready!==name) return;
    // Begin only once the bitmap is on screen. A rest is part of the native animation.
    const length=Math.max(duration,repeatMs);
    const motion=Animated.timing(clock,{toValue:length/duration,duration:length,easing:Easing.linear,isInteraction:false,useNativeDriver:true});
    const animation=repeatMs?Animated.loop(motion):motion;
    animation.start();
    return ()=>animation.stop();
  },[clock,name,duration,trigger,reduce,active,ready,repeatMs]);
  return <View pointerEvents="none" style={{width:side,height:side,margin:(size-side)/2,direction:'ltr',overflow:'hidden'}}>
    <Animated.Image key={name} onLoad={()=>setReady(name)} accessible={false} source={source} fadeDuration={0} resizeMode="stretch"
      style={{position:'absolute',left:0,top:0,width:side*24,height:side,tintColor:color,transform:[{translateX}]}}/>
  </View>;
});
