import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Animated, Easing, I18nManager, LayoutAnimation, PanResponder, PixelRatio, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { travel } from '../components/TravelUI';
import { useReduceMotion } from '../components/motion';
import { ProfilePortrait } from '../components/profile/ProfileIdentity';
import { usePlannedStopCount, useProfileFace } from '../context/DiscoveryContext';
import { haptics } from '../services/haptics';
import { springs } from '../theme';
import { setTabBarMinimized, useTabBarHidden, useTabBarMinimized } from './chrome';
import { DockMaterial } from './DockMaterial';
import { travelTabs } from './travelTabs';
import type { RootTabParamList } from './types';

import { currentLocale, t } from '../i18n';
type TabRoute = keyof RootTabParamList;

// Keep the map dock and the four other screens on the same baseline.
export const tabHeight = 60;
const tabInset = 4;
const glyphSize = 22;
const tone = { ink: travel.ink, on: travel.pine as string, fill: '#6B44C924', lens: '#FFFFFFB3', rim: '#FFFFFF' };

export function TravelTabBar({ state, navigation }: BottomTabBarProps) {
  const { bottom, left, right } = useSafeAreaInsets();
  const stopCount = usePlannedStopCount();
  const hidden = useTabBarHidden();
  const current = state.routes[state.index]?.name;

  const go = useCallback((name: TabRoute) => {
    const latest = navigation.getState();
    const route = latest.routes.find((item) => item.name === name);
    if (!route) return;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (latest.routes[latest.index]?.key === route.key || event.defaultPrevented) return;
    navigation.navigate(name, route.params as never);
    haptics.selection();
  }, [navigation]);

  // iOS 26 gibi: aşağı kaydırınca çubuk seçili sekmenin kapsülüne iner (cam yerinde küçülür, solmaz).
  const reduceMotion = useReduceMotion();
  const minimized = useTabBarMinimized() && current !== 'Harita';
  const [space, setSpace] = useState(0);
  // One native resize instead of updating the glass width and margin on the
  // JS thread on every scroll frame. Only the glyphs change opacity.
  const [compact,resize]=useState(false);
  useLayoutEffect(()=>{setTabBarMinimized(false);},[current]);
  useLayoutEffect(()=>{
    if(compact===minimized)return;
    if(!reduceMotion && Platform.OS!=='web'){
      LayoutAnimation.configureNext({duration:205,update:{type:LayoutAnimation.Types.easeInEaseOut}});
    }
    resize(minimized);
  },[compact,minimized,reduceMotion]);
  const full = Math.min(space, 560);
  const tab = travelTabs.find(({ route }) => route === current);

  if (current === 'Harita' && hidden) return null;
  return <View pointerEvents="box-none" style={[styles.bar, { bottom: Math.max(bottom - 6, 10), left: left + 14, right: right + 14 }]}
    onLayout={({ nativeEvent }) => setSpace(Math.round(nativeEvent.layout.width))}>
    <View collapsable={false} style={[styles.row, space ? {
      width: compact ? tabHeight : full,
      marginLeft: compact ? 0 : (space-full)/2,
    } : styles.rowFull]}>
      <DockMaterial radius={tabHeight/2}/>
      <View pointerEvents={compact?'none':'auto'} accessibilityElementsHidden={compact}
        importantForAccessibility={compact?'no-hide-descendants':'auto'}
        style={[space?{width:full-2*tabInset}:null,compact&&{opacity:0}]}>
        <TravelTabItems current={current} stopCount={stopCount} onNavigate={go} />
      </View>
      {compact && tab ? <View style={styles.mini}>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: true }} accessibilityLabel={t(tab.label)}
          onPress={() => { haptics.selection(); setTabBarMinimized(false); }}
          style={({ pressed }) => [styles.miniHit, { backgroundColor: tone.fill }, pressed && styles.pressed]}>
          {tab.route === 'Profil' ? <TabFace selected size={glyphSize + 8} /> : <Ionicons name={tab.active} size={glyphSize + 2} color={tone.on} />}
        </Pressable>
      </View> : null}
    </View>
  </View>;
}

export const TravelTabItems = memo(function TravelTabItems({ current, stopCount = 0, onNavigate }: {
  current?: string; stopCount?: number; onNavigate: (name: TabRoute) => void;
}) {
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(0));
  const lastWidth = useRef(0);
  const lastTarget = useRef(0);
  const index = travelTabs.findIndex(({ route }) => route === current);
  const itemWidth = width / travelTabs.length;
  const indicatorVisible = itemWidth > 0 && index >= 0;
  const { box, handlers, hover, lift } = useLensDrag({ index, itemWidth, position, lastTarget, reduceMotion, onNavigate });
  useLayoutEffect(() => {
    if (!indicatorVisible) return;
    const target = index * itemWidth * (I18nManager.isRTL ? -1 : 1);
    const previousTarget = lastTarget.current;
    lastTarget.current = target;
    if (reduceMotion || lastWidth.current !== itemWidth) {
      lastWidth.current = itemWidth;
      position.setValue(target);
      return;
    }
    // Don't sweep across unrelated tabs. On a long jump the selected
    // icon and its background must agree in the very first frame.
    if (Math.abs(target - previousTarget) > itemWidth * 1.1) {
      position.setValue(target);
      return;
    }
    const animation = Animated.timing(position, {
      toValue: target,
      duration: 145,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [index, indicatorVisible, itemWidth, position, reduceMotion]);

  return <View ref={box} accessibilityRole="tablist" style={styles.items} {...handlers}
    onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    {indicatorVisible ? <Animated.View pointerEvents="none" accessible={false}
      style={[styles.indicator, { backgroundColor: tone.fill, width: itemWidth, transform: [{ translateX: position },
        { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] }) }] }]}>
      <Animated.View style={[styles.lens, { backgroundColor: tone.lens, borderColor: tone.rim, opacity: lift }]} />
    </Animated.View> : null}
    {travelTabs.map((tab, order) => {
      const entry = tab.route;
      const selected = hover < 0 ? current === entry : hover === order;
      const stops = entry === 'Harita' ? stopCount : 0;
      return <TabItem key={entry} tab={tab} selected={selected} still={hover >= 0} highlight={selected && !indicatorVisible} stops={stops} onNavigate={onNavigate} />;
    })}
  </View>;
});

type LensDrag = {
  index: number; itemWidth: number; reduceMotion: boolean;
  position: Animated.Value; lastTarget: { current: number }; onNavigate: (name: TabRoute) => void;
};
const CATCH_UP_MS = 120;

/**
 * Apple'ın çubuğundaki gibi sürükleyerek geçiş (25 Aralık 2026): parmak çubukta yana kayınca mercek kalkar ve parmağı
 * izler, her sekmede hafif titreşir, bırakılan sekme açılır. iOS 26'da bunu sistem çubuğu kendisi yapar (LiquidTabs).
 */
function useLensDrag(input: LensDrag) {
  const latest = useRef(input);
  latest.current = input;
  const box = useRef<ComponentRef<typeof View>>(null);
  const [hover, setHover] = useState(-1);
  const [lift] = useState(() => new Animated.Value(0));
  const [pan] = useState(() => {
    const sign = I18nManager.isRTL ? -1 : 1;
    const count = travelTabs.length;
    let left = 0;
    let over = -1;
    let startedAt = 0;
    const glide = (toValue: number, duration: number) => Animated.timing(latest.current.position, {
      toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    }).start();
    function raise(up: boolean) {
      if (latest.current.reduceMotion) { lift.setValue(0); return; }
      Animated.spring(lift, { toValue: up ? 1 : 0, ...(up ? springs.press : springs.release), useNativeDriver: Platform.OS !== 'web', isInteraction: false }).start();
    }
    function follow(pageX: number) {
      const { itemWidth, position } = latest.current;
      const along = sign < 0 ? left + itemWidth * count - pageX : pageX - left;
      const centre = Math.min(Math.max(along, itemWidth / 2), itemWidth * (count - 0.5));
      const target = (centre - itemWidth / 2) * sign;
      // Mercek seçili sekmeden parmağın altına sıçramaz, kısa sürede yetişir.
      const remaining = CATCH_UP_MS - (Date.now() - startedAt);
      if (remaining > 16) glide(target, remaining); else position.setValue(target);
      const next = Math.min(count - 1, Math.floor(centre / itemWidth));
      if (next === over) return;
      over = next;
      setHover(next);
      haptics.selection();
    }
    function finish(select: boolean) {
      const { index, itemWidth, lastTarget, onNavigate } = latest.current;
      const chosen = select && over >= 0 ? over : index;
      over = -1;
      setHover(-1);
      raise(false);
      lastTarget.current = chosen * itemWidth * sign;
      glide(lastTarget.current, 145);
      if (chosen === index) return;
      onNavigate(travelTabs[chosen].route);
      // Haritanın kendi çubuğunda seçili sekme hep Harita: ekran değişince mercek sessizce yerine döner.
      setTimeout(() => {
        const now = latest.current;
        if (now.index === chosen || over >= 0) return;
        now.lastTarget.current = now.index * now.itemWidth * sign;
        now.position.setValue(now.lastTarget.current);
      }, 450);
    }
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        box.current?.measureInWindow((x) => { left = x; });
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        latest.current.itemWidth > 0 && latest.current.index >= 0 && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => { startedAt = Date.now(); raise(true); follow(nativeEvent.pageX); },
      onPanResponderMove: ({ nativeEvent }) => follow(nativeEvent.pageX),
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
    });
  });
  return { box, handlers: pan.panHandlers, hover, lift };
}

const art = {
  'Ana Menü': require('../../assets/animations/tab-home.png'),
  'Harita': require('../../assets/animations/tab-map.png'),
  'Akış': require('../../assets/animations/tab-feed.png'),
  'Geziler': require('../../assets/animations/tab-trips.png'),
  'Profil': require('../../assets/animations/tab-profile.png'),
} satisfies Record<TabRoute, number>;

// The selected icon alone mounts a 36-pose strip. Position changes are native,
// and the surrounding badge, touch area and sliding glass indicator stay still.
const TabGlyph = memo(function TabGlyph({tab, replay, color}: {
  tab: (typeof travelTabs)[number]; replay:number; color:string;
}) {
  const [ready, setReady] = useState(false);
  const [frame] = useState(() => new Animated.Value(0));
  const side = PixelRatio.roundToNearestPixel(26);
  const translateX = useMemo(() => {
    const inputRange = [], outputRange = [];
    for (let i = 0; i < 36; i++) {
      inputRange.push(i, i + .9999);
      outputRange.push(-side*i, -side*i);
    }
    return frame.interpolate({inputRange, outputRange, extrapolate:'clamp'});
  },[side,frame]);
  useLayoutEffect(() => {
    if (!ready) return;
    frame.setValue(0);
    const play = Animated.timing(frame, {toValue:36, duration:420, easing:Easing.linear,
      isInteraction:false, useNativeDriver:Platform.OS !== 'web'});
    play.start();
    return () => play.stop();
  },[ready,frame,replay]);
  return <View pointerEvents="none" style={{width:side,height:side,margin:(glyphSize-side)/2,overflow:'hidden',direction:'ltr'}}>
    {!ready && <View style={{alignSelf:'center',marginTop:(side-glyphSize)/2}}>
      <Ionicons name={tab.active} size={glyphSize} color={color}/>
    </View>}
    <Animated.Image source={art[tab.route]} resizeMode="stretch" fadeDuration={0} accessible={false}
      onLoad={()=>setReady(true)} style={{position:'absolute',top:0,left:0,width:side*36,height:side,
        opacity:ready?1:0,tintColor:color,transform:[{translateX}]}}/>
  </View>;
});

/** Profil sekmesinde kişinin kendi portresi; ad da fotoğraf da yoksa kişi simgesi. */
const TabFace = memo(function TabFace({ selected, size = glyphSize }: { selected: boolean; size?: number }) {
  const face = useProfileFace();
  const color = selected ? tone.on : tone.ink;
  if (!face.uri && !face.name) return <Ionicons name={selected ? 'person' : 'person-outline'} size={size} color={color} />;
  return <View style={[styles.face, { borderColor: selected ? color : 'transparent' }]}>
    <ProfilePortrait name={face.name} uri={face.uri} accent={face.accent} size={size - 1} rim={0} />
  </View>;
});

const TabItem = memo(function TabItem({ tab, selected, still, highlight, stops, onNavigate }: {
  /** still: mercek sürüklenirken simge canlanmaz, yalnız rengi değişir. */
  tab: (typeof travelTabs)[number]; selected: boolean; still: boolean; highlight: boolean; stops: number; onNavigate: (name: TabRoute) => void;
}) {
  const reduce = useReduceMotion();
  const [replay,setReplay] = useState(0);
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLanguage={currentLocale()}
    accessibilityLabel={t(tab.label) + (stops ? ', ' + t('{n} planlı durak', { n: stops }) : '')}
    onPress={() => {
      if (selected && !reduce) setReplay(n => n + 1);
      onNavigate(tab.route);
    }} style={({ pressed }) => [styles.item, highlight && { backgroundColor: tone.fill }, pressed && styles.pressed]}>
    <View>
      {tab.route === 'Profil' ? <TabFace selected={selected} /> : selected && !reduce && !still ? <TabGlyph tab={tab} replay={replay} color={tone.on}/>
        : <Ionicons name={selected ? tab.active : tab.idle} size={glyphSize} color={selected ? tone.on : tone.ink} />}
      {stops ? <View style={styles.badge}><Text style={styles.badgeText}>{stops > 9 ? '9+' : stops}</Text></View> : null}
    </View>
    <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, { color: selected ? tone.on : tone.ink }, selected && styles.selected]}>{t(tab.label)}</Text>
  </Pressable>;
});

const styles = StyleSheet.create({
  bar: { position: 'absolute', alignItems: 'flex-start' },
  row: { width: '100%', maxWidth: 560, padding: tabInset, minHeight: tabHeight, justifyContent: 'center', borderRadius: tabHeight/2, borderCurve: 'continuous',
    boxShadow: '0px 10px 26px #1C10352B' },
  rowFull: { alignSelf: 'center' },
  // Küçülmüş çubuk: seçili sekmenin simgesi, camın tam ortasında.
  mini: { position: 'absolute', top: 0, left: 0, width: tabHeight, height: tabHeight, padding: tabInset },
  miniHit: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: tabHeight / 2 - tabInset },
  items: { flexDirection: 'row', alignItems: 'center' },
  indicator: { position: 'absolute', start: 0, top: 0, bottom: 0, borderRadius: tabHeight/2 - tabInset, borderCurve: 'continuous' },
  lens: { ...StyleSheet.absoluteFill, borderRadius: tabHeight/2 - tabInset, borderCurve: 'continuous', borderWidth: 1, boxShadow: '0px 4px 14px #1C10352E' },
  item: { flex: 1, minWidth: 0, minHeight: tabHeight - 2*tabInset, gap: 2, paddingHorizontal: 2, borderRadius: tabHeight/2 - tabInset, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  // Simgelerle aynı satır boyu: portre biraz taşar, altındaki yazı kaymaz.
  face: { borderWidth: 2, borderRadius: 40, padding: 1, margin: -2.5 },
  label: { fontSize: 11.5, fontWeight: '500', textAlign: 'center' },
  selected: { fontWeight: '700' },
  badge: { position: 'absolute', top: -5, right: -10, minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, borderColor: travel.surface, borderWidth: 1 },
  badgeText: { color: travel.inverse, fontSize: 9, fontWeight: '800' },
  pressed: { opacity: 0.7 },
});
