import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import type { NativeBottomTabIcon, NativeBottomTabNavigationOptions, NativeBottomTabScreenProps } from '@react-navigation/bottom-tabs/unstable';
import { Easing, Platform } from 'react-native';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { useReduceMotion } from '../components/motion';
import { useDiscovery } from '../context/DiscoveryContext';
import { FeedScreen } from '../screens/FeedScreen';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { MapScreen } from '../screens/MapScreen';
import { withPerfProbe } from '../services/perfProbe';
import { ProfileScreen } from '../screens/ProfileScreen';
import { TripsScreen } from '../screens/TripsScreen';
import { colors, illustration } from '../theme';
import { GlassTabBar } from './GlassTabBar';
import { useTabBarHidden } from './chrome';
import type { RootTabParamList } from './types';

type SceneInterpolator = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;
type SymbolName = Extract<NativeBottomTabIcon, { type: 'sfSymbol' }>['name'];

// Keşfet sekmesi: sıfırdan tasarlanan yeni ekran (eski HomeScreen dosyası duruyor ama kullanılmıyor).
const SafeHome = withErrorBoundary(DiscoverScreen, 'Keşfet');
// Geliştirmede harita çizim/JS donma ölçümü Metro terminaline yazılır (services/perfProbe.tsx).
const SafeMap = withErrorBoundary(withPerfProbe(MapScreen, 'Harita'), 'Harita');
const SafeTrips = withErrorBoundary(TripsScreen, 'Geziler');
const SafeFeed = withErrorBoundary(FeedScreen, 'Akış');
const SafeProfile = withErrorBoundary(ProfileScreen, 'Profil');
const NativeTab = createNativeBottomTabNavigator<RootTabParamList>();
const Tab = createBottomTabNavigator<RootTabParamList>();

function nativeOptions(title: string, normal: SymbolName, selected: SymbolName): NativeBottomTabNavigationOptions {
  return {
    title,
    tabBarIcon: ({ focused }) => ({ type: 'sfSymbol', name: focused ? selected : normal }),
  };
}

function NativeMap(props: NativeBottomTabScreenProps<RootTabParamList, 'Harita'>) {
  return <SafeMap navigation={props.navigation} route={props.route} />;
}

function NativeTabs() {
  const { plannedPlaceIds } = useDiscovery();
  const hidden = useTabBarHidden();
  const reduceMotion = useReduceMotion();
  const count = plannedPlaceIds.length;

  return (
    <NativeTab.Navigator initialRouteName="Ana Menü" screenOptions={{
      headerShown: false,
      overrideScrollViewContentInsetAdjustmentBehavior: false,
      tabBarActiveTintColor: illustration.violet,
      tabBarMinimizeBehavior: reduceMotion ? 'none' : 'onScrollDown',
      tabBarStyle: hidden ? { display: 'none' } : undefined,
    }}>
      <NativeTab.Screen name="Ana Menü" component={SafeHome} options={nativeOptions('Keşfet', 'safari', 'safari.fill')} />
      <NativeTab.Screen name="Harita" component={NativeMap} options={{
        ...nativeOptions('Harita', 'map', 'map.fill'), tabBarBadge: count ? count > 9 ? '9+' : count : undefined,
      }} />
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
    <Tab.Navigator initialRouteName="Ana Menü" tabBar={(props) => <GlassTabBar {...props} />} screenOptions={{
      headerShown: false,
      sceneStyle: { backgroundColor: colors.background },
      ...(reduceMotion ? { animation: 'none' } : { sceneStyleInterpolator: forSlide, transitionSpec: slideTransition }),
    }}>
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

