import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import type { ComponentType } from 'react';
import { Easing } from 'react-native';
import { travel } from '../components/TravelUI';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { useReduceMotion } from '../components/motion';
import { FreezeDiscovery } from '../context/DiscoveryContext';
import { FeedScreen } from '../screens/FeedScreen';
import { DiscoverScreen } from '../screens/DiscoverScreen';
import { MapScreen } from '../screens/MapScreen';
import { withPerfProbe } from '../services/perfProbe';
import { ProfileScreen } from '../screens/ProfileScreen';
import { TripsScreen } from '../screens/TripsScreen';
import { colors } from '../theme';
import { TravelTabBar } from './TravelTabBar';
import type { RootTabParamList } from './types';

type SceneInterpolator = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;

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
const Tab = createBottomTabNavigator<RootTabParamList>();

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
    <Tab.Navigator initialRouteName="Ana Menü" tabBar={(props) => <TravelTabBar {...props} />} screenOptions={({ route }) => ({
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
  // iOS'ta da uygulamanın kendi çubuğu (2 Aralık 2026): tasarımdaki ortadaki mor "+ Planla" düğmesi iOS'un kendi
  // sekme çubuğuna konamıyor. Akış sekmesi çubukta yok ama ekran gezginde duruyor (Keşfet'in sağ üstünden açılır).
  return <JsTabs />;
}

