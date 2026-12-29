import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Image, PixelRatio, Platform, View, type ImageSourcePropType } from 'react-native';
import { useAppForeground } from '../services/appForeground';
import { STAGE_MS } from './discover/editorialMotion';
import { useReduceMotion } from './motion';

// Keep each WebP under 2048px to avoid automatic texture downsampling.
// All sheets share one native clock. Only the current one is visible.
type SheetProps = {
  source: ImageSourcePropType;
  width: number; height: number; columns: number; count: number;
  start: number; clock: Animated.Value; holdLast?: boolean; onReady?: () => void;
};
const Sheet = memo(function Sheet({source,width,height,columns,count,start,clock,holdLast,onReady}: SheetProps) {
  const animation = useMemo(() => {
    const inputRange:number[] = [], x:number[] = [], y:number[] = [];
    const end = start + count;
    for (let i=0; i<count; i++) {
      const left = -(i%columns)*width;
      const top = -Math.floor(i/columns)*height;
      inputRange.push(start+i, start+i+.9999);
      x.push(left,left);
      y.push(top,top);
    }
    const offset = (outputRange:number[]) => clock.interpolate({inputRange, outputRange, extrapolate:'clamp'});
    return {
      opacity:holdLast ? 1 : clock.interpolate({inputRange:[start-.0001,start,end-.0001,end],outputRange:[0,1,1,0],extrapolate:'clamp'}),
      transform:[{translateX:offset(x)}, {translateY:offset(y)}],
    };
  }, [width,height,columns,start,count,clock,holdLast]);
  return <Animated.Image accessible={false} source={source} resizeMode="stretch" fadeDuration={0}
    onLoad={onReady} style={[{position:'absolute',left:0,top:0,width:width*columns,
      height:height*Math.ceil(count/columns)},animation]}/>;
});

/** `every`: iki oynatma arası (ms). `at`: oynatmanın bu aralık içindeki başlangıcı; aynı aralıktaki çizimler hizalı kalır. */
function useFrameClock(active:boolean, count:number, fps:number, every:number, at=0) {
  const clock = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    clock.setValue(0);
    if (!active) return;
    const motion = Animated.loop(Animated.timing(clock,{
      toValue:every*fps/1000, duration:every, easing:Easing.linear, isInteraction:false, useNativeDriver:true,
    }));
    const timer = setTimeout(() => motion.start(),at);
    return () => {clearTimeout(timer);motion.stop();};
  },[active,clock,count,fps,every,at]);
  return clock;
}

const clip = {overflow:'hidden', direction:'ltr'} as const;

// One poster and four 15-frame sequences per scene, rendered with perform.py.
// The active screen alone mounts its animated texture. Inactive pages only decode a poster.
const scenes = {
  luggage: {
    sheets: [require('../../assets/animations/guide/luggage-0.webp'),
      require('../../assets/animations/guide/luggage-1.webp'),
      require('../../assets/animations/guide/luggage-2.webp'),
      require('../../assets/animations/guide/luggage-3.webp')],
    poster: require('../../assets/animations/guide/luggage-still.webp'),
    rest: 2700,
  },
  surprise: {
    sheets: [require('../../assets/animations/guide/surprise-0.webp'),
      require('../../assets/animations/guide/surprise-1.webp'),
      require('../../assets/animations/guide/surprise-2.webp'),
      require('../../assets/animations/guide/surprise-3.webp')],
    poster: require('../../assets/animations/guide/surprise-still.webp'),
    rest: 2100,
  },
  wave: {
    sheets: [require('../../assets/animations/guide/wave-0.webp'),
      require('../../assets/animations/guide/wave-1.webp'),
      require('../../assets/animations/guide/wave-2.webp'),
      require('../../assets/animations/guide/wave-3.webp')],
    poster: require('../../assets/animations/guide/wave-still.webp'),
    rest: 900,
  },
  lookout: {
    sheets: [require('../../assets/animations/guide/lookout-0.webp'),
      require('../../assets/animations/guide/lookout-1.webp'),
      require('../../assets/animations/guide/lookout-2.webp'),
      require('../../assets/animations/guide/lookout-3.webp')],
    poster: require('../../assets/animations/guide/lookout-still.webp'),
    rest: 1950,
  },
  flight: {
    sheets: [require('../../assets/animations/guide/flight-0.webp'),
      require('../../assets/animations/guide/flight-1.webp'),
      require('../../assets/animations/guide/flight-2.webp'),
      require('../../assets/animations/guide/flight-3.webp')],
    poster: require('../../assets/animations/guide/flight-still.webp'),
    rest: 1250,
  },
  camera: {
    sheets: [require('../../assets/animations/guide/camera-0.webp'),
      require('../../assets/animations/guide/camera-1.webp'),
      require('../../assets/animations/guide/camera-2.webp'),
      require('../../assets/animations/guide/camera-3.webp')],
    poster: require('../../assets/animations/guide/camera-still.webp'),
    rest: 1900,
  },
  compass: {
    sheets: [require('../../assets/animations/guide/compass-0.webp'),
      require('../../assets/animations/guide/compass-1.webp'),
      require('../../assets/animations/guide/compass-2.webp'),
      require('../../assets/animations/guide/compass-3.webp')],
    poster: require('../../assets/animations/guide/compass-still.webp'),
    rest: 3200,
  },
  journal: {
    sheets: [require('../../assets/animations/guide/journal-0.webp'),
      require('../../assets/animations/guide/journal-1.webp'),
      require('../../assets/animations/guide/journal-2.webp'),
      require('../../assets/animations/guide/journal-3.webp')],
    poster: require('../../assets/animations/guide/journal-still.webp'),
    rest: 2400,
  },
  summit: {
    sheets: [require('../../assets/animations/guide/summit-0.webp'),
      require('../../assets/animations/guide/summit-1.webp'),
      require('../../assets/animations/guide/summit-2.webp'),
      require('../../assets/animations/guide/summit-3.webp')],
    poster: require('../../assets/animations/guide/summit-still.webp'),
    rest: 2500,
  },
  tools: {
    sheets: [require('../../assets/animations/guide/tools-0.webp'),
      require('../../assets/animations/guide/tools-1.webp'),
      require('../../assets/animations/guide/tools-2.webp'),
      require('../../assets/animations/guide/tools-3.webp')],
    poster: require('../../assets/animations/guide/tools-still.webp'),
    rest: 3300,
  },
  launch: {
    sheets: [require('../../assets/animations/guide/launch-0.webp'),
      require('../../assets/animations/guide/launch-1.webp'),
      require('../../assets/animations/guide/launch-2.webp'),
      require('../../assets/animations/guide/launch-3.webp')],
    poster: require('../../assets/animations/guide/launch-still.webp'),
    rest: 1650,
  },
  shield: {
    sheets: [require('../../assets/animations/guide/shield-0.webp'),
      require('../../assets/animations/guide/shield-1.webp'),
      require('../../assets/animations/guide/shield-2.webp'),
      require('../../assets/animations/guide/shield-3.webp')],
    poster: require('../../assets/animations/guide/shield-still.webp'),
    rest: 2400,
  },
};
export type ScoutScene = keyof typeof scenes;
/*
 * Android ekran kartı önbelleği ekranın piksel sayısına bağlıdır (piksel × 48 bayt). Maskotun dört dokusu 59 MB; 720p
 * telefonun bütçesi 55 MB. Sığmayınca ekrandaki BÜTÜN resimler her karede baştan yükleniyor: Keşfet boşta dururken bile
 * kare 17 yerine 110 ms sürüyordu (25 Aralık 2026, ölçüldü). Bütçe yetmeyen telefonda maskot hareketsiz durur.
 */
const screen = Dimensions.get('screen');
const roomForPerformance = Platform.OS !== 'android' || screen.width * screen.height * PixelRatio.get() ** 2 * 48 >= 108e6;
type ScoutProps = {scene: ScoutScene; size?:number; active?:boolean; every?:number; onReady?:()=>void};

function Performance({scene,size,every,onReady}: Required<Pick<ScoutProps,'scene'|'size'>> & Pick<ScoutProps,'every'|'onReady'>) {
  const {sheets,poster,rest} = scenes[scene];
  const [loaded,setLoaded] = useState(0);
  const ready = loaded === 15;
  const clock = useFrameClock(ready,60,60,every ?? 1000+rest);
  const w = PixelRatio.roundToNearestPixel(size);
  const handlers = useMemo(() => sheets.map((_,index) => () => setLoaded(bits => bits | (1<<index))), [sheets]);
  const still = useMemo(() => clock.interpolate({
    inputRange:[59.9999,60],outputRange:[0,1],extrapolate:'clamp',
  }),[clock]);
  // Signal the launch timeline only when every sheet is ready, even on slow storage.
  const notify = useRef(onReady);
  notify.current = onReady;
  useEffect(() => { if (ready) notify.current?.(); },[ready]);
  return <View accessible={false} pointerEvents="none" style={[clip,{width:w,height:w}]}>
    <View style={{position:"absolute",width:w,height:w,opacity:ready?1:0}}>
      {sheets.map((source,i) => <Sheet key={i} source={source} columns={4} count={15} start={i*15}
        width={w} height={w} clock={clock} onReady={handlers[i]}/>)}
    </View>
    <Animated.Image accessible={false} source={poster} resizeMode="contain" fadeDuration={0}
      style={{width:w,height:w,opacity:ready?still:1}}/>
  </View>;
}

export const Scout = memo(function Scout({scene,size=76,active=true,every,onReady}:ScoutProps) {
  const reduce = useReduceMotion() || !roomForPerformance;
  const foreground = useAppForeground();
  const [settled,setSettled]=useState(false);
  useEffect(()=>{
    if(!active || !foreground || reduce){setSettled(false);return;}
    // Avoid decoding four large sheets while switching tabs. The launch
    // timeline waits for all textures, so it can start loading immediately.
    const timer=setTimeout(()=>setSettled(true),onReady?0:290);
    return ()=>clearTimeout(timer);
  },[active,foreground,reduce,!!onReady]);
  if (!settled || reduce || !active || !foreground) return <Image accessible={false} source={scenes[scene].poster}
    fadeDuration={0} onLoadEnd={reduce || !active || !foreground?onReady:undefined} resizeMode="contain" style={{width:size,height:size}}/>;
  return <Performance key={scene} scene={scene} size={size} every={every} onReady={onReady}/>;
});

export const ShortcutArt = memo(function ShortcutArt({source,index,active}: {
  source:ImageSourcePropType; index:number; active:boolean;
}) {
  const reduce = useReduceMotion();
  const foreground = useAppForeground();
  const [width,setWidth] = useState(0);
  const [loaded,setLoaded] = useState(false);
  const clock = useFrameClock(active && foreground && !reduce && loaded,32,30,STAGE_MS,240+index*330);
  const w = PixelRatio.roundToNearestPixel(width);
  const h = PixelRatio.roundToNearestPixel(width/1.2);
  return <View pointerEvents="none" style={{width:'100%',height:'100%',alignItems:'center',justifyContent:'center'}}
    onLayout={({nativeEvent:{layout}})=>setWidth(Math.min(layout.width,layout.height*1.2))}>
    {w>0?<View style={[clip,{width:w,height:h}]}>
      <Sheet source={source} width={w} height={h} columns={8} holdLast count={32} start={0}
        clock={clock} onReady={()=>setLoaded(true)}/>
    </View>:null}
  </View>;
});
