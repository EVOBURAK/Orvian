import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, I18nManager, PixelRatio, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TravelMaterial, travel } from '../components/TravelUI';
import { useReduceMotion } from '../components/motion';
import { usePlannedStopCount } from '../context/DiscoveryContext';
import { haptics } from '../services/haptics';
import { useTabBarHidden } from './chrome';
import { travelTabs } from './travelTabs';
import type { RootTabParamList } from './types';

import { t } from '../i18n';
type TabRoute = keyof RootTabParamList;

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

  if (current === 'Harita' && hidden) return null;
  return <View pointerEvents="box-none" style={[styles.bar, { bottom: Math.max(bottom - 6, 10), left: left + 14, right: right + 14 }]}>
    {/* Liquid Glass (3 Aralık 2026): sekme çubuğu içeriğin üstünde yüzen işlev katmanı; bütün sekmelerde aynı cam
        (haritadaki MapDock da). "Saydamlığı azalt" açıkken ve Android'de opak/yarı opak yüzey (TravelMaterial). */}
    <View style={styles.row}>
      <TravelMaterial floating radius={36} />
      <TravelTabItems current={current} stopCount={stopCount} onNavigate={go} />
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

  return <View accessibilityRole="tablist" style={styles.items}
    onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    {indicatorVisible ? <Animated.View pointerEvents="none" accessible={false}
      style={[styles.indicator, styles.active, { width: itemWidth, transform: [{ translateX: position }] }]} /> : null}
    {travelTabs.map((tab) => {
      const entry = tab.route;
      const selected = current === entry;
      const stops = entry === 'Harita' ? stopCount : 0;
      return <TabItem key={entry} tab={tab} selected={selected} highlight={selected && !indicatorVisible} stops={stops} onNavigate={onNavigate} />;
    })}
  </View>;
});

const art = {
  'Ana Menü': require('../../assets/animations/tab-home.png'),
  'Harita': require('../../assets/animations/tab-map.png'),
  'Akış': require('../../assets/animations/tab-feed.png'),
  'Geziler': require('../../assets/animations/tab-trips.png'),
  'Profil': require('../../assets/animations/tab-profile.png'),
} satisfies Record<TabRoute, number>;

// The selected icon alone mounts a 36-pose strip. Position changes are native,
// and the surrounding badge, touch area and sliding glass indicator stay still.
const TabGlyph = memo(function TabGlyph({tab, replay}: {
  tab: (typeof travelTabs)[number]; replay:number;
}) {
  const [ready, setReady] = useState(false);
  const [frame] = useState(() => new Animated.Value(0));
  const side = PixelRatio.roundToNearestPixel(30);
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
  return <View pointerEvents="none" style={{width:side,height:side,margin:(25-side)/2,overflow:'hidden',direction:'ltr'}}>
    {!ready && <View style={{alignSelf:'center',marginTop:(side-25)/2}}>
      <Ionicons name={tab.active} size={25} color={travel.pine}/>
    </View>}
    <Animated.Image source={art[tab.route]} resizeMode="stretch" fadeDuration={0} accessible={false}
      onLoad={()=>setReady(true)} style={{position:'absolute',top:0,left:0,width:side*36,height:side,
        opacity:ready?1:0,tintColor:travel.pine,transform:[{translateX}]}}/>
  </View>;
});

const TabItem = memo(function TabItem({ tab, selected, highlight, stops, onNavigate }: {
  tab: (typeof travelTabs)[number]; selected: boolean; highlight: boolean; stops: number; onNavigate: (name: TabRoute) => void;
}) {
  const reduce = useReduceMotion();
  const [replay,setReplay] = useState(0);
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLanguage="tr-TR"
    accessibilityLabel={t(tab.label) + (stops ? ', ' + t('{n} planlı durak', { n: stops }) : '')}
    onPress={() => {
      if (selected && !reduce) setReplay(n => n + 1);
      onNavigate(tab.route);
    }} style={({ pressed }) => [styles.item, highlight && styles.active, pressed && styles.pressed]}>
    <View>
      {selected && !reduce ? <TabGlyph tab={tab} replay={replay}/>
        : <Ionicons name={selected ? tab.active : tab.idle} size={25} color={selected ? travel.pine : travel.ink} />}
      {stops ? <View style={styles.badge}><Text style={styles.badgeText}>{stops > 9 ? '9+' : stops}</Text></View> : null}
    </View>
    <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, selected && styles.selected]}>{t(tab.label)}</Text>
  </Pressable>;
});

const styles = StyleSheet.create({
  bar: { position: 'absolute', alignItems: 'center' },
  row: { width: '100%', maxWidth: 560, padding: 6, minHeight: 72, justifyContent: 'center', borderRadius: 36, borderCurve: 'continuous',
    boxShadow: '0px 10px 26px #1C10352B' },
  items: { flexDirection: 'row', alignItems: 'center' },
  indicator: { position: 'absolute', start: 0, top: 0, bottom: 0, borderRadius: 30, borderCurve: 'continuous' },
  item: { flex: 1, minWidth: 0, minHeight: 60, gap: 3, paddingHorizontal: 2, borderRadius: 30, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  // Seçili sekme: camın üstünde hafif mor dolgu (opak nane yerine; cam altındaki içeriği tamamen kapatmasın).
  active: { backgroundColor: '#6B44C924' },
  label: { color: travel.ink, fontSize: 12, fontWeight: '500', textAlign: 'center' },
  selected: { color: travel.pine, fontWeight: '700' },
  badge: { position: 'absolute', top: -5, right: -10, minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, borderColor: travel.surface, borderWidth: 1 },
  badgeText: { color: travel.inverse, fontSize: 9, fontWeight: '800' },
  pressed: { opacity: 0.7 },
});
