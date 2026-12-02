import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import type { NativeBottomTabIcon, NativeBottomTabNavigationOptions, NativeBottomTabScreenProps } from '@react-navigation/bottom-tabs/unstable';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import type { ComponentType } from 'react';
import { Easing, Platform } from 'react-native';
import { travel } from '../components/TravelUI';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { useReduceMotion } from '../components/motion';
import { FreezeDiscovery, useDiscovery } from '../context/DiscoveryContext';
import { FeedScreen } from '../screens/FeedScreen';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { MapScreen } from '../screens/MapScreen';
import { withPerfProbe } from '../services/perfProbe';
import { ProfileScreen } from '../screens/ProfileScreen';
import { TripsScreen } from '../screens/TripsScreen';
import { colors, illustration } from '../theme';
import { GlassTabBar } from './GlassTabBar';
import { TravelTabBar } from './TravelTabBar';
import { useTabBarHidden } from './chrome';
import type { RootTabParamList } from './types';

type SceneInterpolator = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;
type SymbolName = Extract<NativeBottomTabIcon, { type: 'sfSymbol' }>['name'];

/**
 * Görünmeyen sekme bağlam güncellemelerinde yeniden çizilmez (bkz. FreezeDiscovery). Bu sarmalayıcı bağlamı kendisi
 * okumaz; yalnız odak değişince çizilir, ekran öğesi de aynı kaldığı için bağlam değişiminde ekran uyanmaz.
 * HARİTA sarılmaz: navigasyon oturumu ve konum takibi arka planda da güncel veriyle çalışmalı.
 */
function freezeWhenBlurred<P extends object>(Screen: ComponentType<P>): ComponentType<P> {
  return function FrozenWhenBlurred(props: P) {
    const focused = useIsFocused();
    return <FreezeDiscovery active={focused}><Screen {...props} /></FreezeDiscovery>;
  };
}

// Keşfet sekmesi: sıfırdan tasarlanan yeni ekran (eski HomeScreen dosyası duruyor ama kullanılmıyor).
// Geliştirmede çizim/JS donma ölçümü Metro terminaline yazılır (services/perfProbe.tsx).
const SafeHome = withErrorBoundary(withPerfProbe(freezeWhenBlurred(DiscoverScreen), 'Keşfet'), 'Keşfet');
const SafeMap = withErrorBoundary(withPerfProbe(MapScreen, 'Harita'), 'Harita');
const SafeTrips = withErrorBoundary(withPerfProbe(freezeWhenBlurred(TripsScreen), 'Geziler'), 'Geziler');
const SafeFeed = withErrorBoundary(withPerfProbe(freezeWhenBlurred(FeedScreen), 'Akış'), 'Akış');
const SafeProfile = withErrorBoundary(withPerfProbe(freezeWhenBlurred(ProfileScreen), 'Profil'), 'Profil');
const NativeTab = createNativeBottomTabNavigator<RootTabParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();

function nativeOptions(title: string, normal: SymbolName, selected: SymbolName): NativeBottomTabNavigationOptions {
  return {
    title,
    tabBarIcon: ({ focused }) => ({ type: 'sfSymbol', name: focused ? selected : normal }),
  };
}

/**
 * Harita sekmesindeki planlı yer rozeti. Eskiden sayı NativeTabs'te bağlamdan okunuyordu: her bağlam değişiminde gezgin
 * ve bütün sekmeler yeniden çiziliyordu. Şimdi bu küçük bileşen bağlamı okur, yalnız sayı değişince rozeti günceller.
 */
function PlannedBadge({ navigation }: { navigation: NativeBottomTabScreenProps<RootTabParamList, 'Harita'>['navigation'] }) {
  const count = useDiscovery().plannedPlaceIds.length;
  useEffect(() => {
    navigation.setOptions({ tabBarBadge: count ? count > 9 ? '9+' : count : undefined });
  }, [count, navigation]);
  return null;
}

function NativeMap(props: NativeBottomTabScreenProps<RootTabParamList, 'Harita'>) {
  return <>
    <PlannedBadge navigation={props.navigation} />
    <SafeMap navigation={props.navigation} route={props.route} />
  </>;
}

function NativeTabs() {
  const hidden = useTabBarHidden();
  const reduceMotion = useReduceMotion();

  return (
    <NativeTab.Navigator initialRouteName="Ana Menü" screenOptions={({ route }) => ({
      headerShown: false,
      overrideScrollViewContentInsetAdjustmentBehavior: false,
      tabBarActiveTintColor: route.name === 'Harita' ? illustration.violet : travel.pine,
      tabBarMinimizeBehavior: reduceMotion ? 'none' : 'onScrollDown',
      tabBarStyle: hidden ? { display: 'none' } : undefined,
    })}>
      <NativeTab.Screen name="Ana Menü" component={SafeHome} options={nativeOptions('Keşfet', 'safari', 'safari.fill')} />
      <NativeTab.Screen name="Harita" component={NativeMap} options={nativeOptions('Harita', 'map', 'map.fill')} />
      <NativeTab.Screen name="Geziler" component={SafeTrips} options={nativeOptions('Geziler', 'suitcase', 'suitcase.fill')} />
      <NativeTab.Screen name="Akış" component={SafeFeed} options={nativeOptions('Akış', 'rectangle.stack', 'rectangle.stack.fill')} />
      <NativeTab.Screen name="Profil" component={SafeProfile} options={nativeOptions('Profil', 'person.crop.circle', 'person.crop.circle.fill')} />
    </NativeTab.Navigator>
  );
}

const forFade: SceneInterpolator = ({ current }) => ({
  sceneStyle: { opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0], extrapolate: 'clamp' }) },
});

const forSlide: SceneInterpolator = (props) => ({
  sceneStyle: {
    ...forFade(props).sceneStyle,
    transform: [{ translateX: props.current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-18, 0, 18], extrapolate: 'clamp' }) }],
  },
});

const slideTransition: BottomTabNavigationOptions['transitionSpec'] = {
  animation: 'timing',
  config: { duration: 240, easing: Easing.bezier(0.22, 0.61, 0.36, 1) },
};

function JsTabs() {
  const reduceMotion = useReduceMotion();
  return (
    <Tab.Navigator initialRouteName="Ana Menü" tabBar={(props) => (
      props.state.routes[props.state.index]?.name === 'Harita' ? <GlassTabBar {...props} /> : <TravelTabBar {...props} />
    )} screenOptions={({ route }) => ({
      headerShown: false,
      sceneStyle: { backgroundColor: route.name === 'Harita' ? colors.background : travel.background },
      ...(reduceMotion ? { animation: 'none' } : { sceneStyleInterpolator: forSlide, transitionSpec: slideTransition }),
    })}>
      <Tab.Screen name="Ana Menü" component={SafeHome} />
      <Tab.Screen name="Harita" component={SafeMap} options={reduceMotion ? undefined : { sceneStyleInterpolator: forFade }} />
      <Tab.Screen name="Geziler" component={SafeTrips} />
      <Tab.Screen name="Akış" component={SafeFeed} />
      <Tab.Screen name="Profil" component={SafeProfile} />
    </Tab.Navigator>
  );
}

export function TabNavigator() {
  return Platform.OS === 'ios' ? <NativeTabs /> : <JsTabs />;
}

