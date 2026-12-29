import { createNativeBottomTabNavigator } from '@react-navigation/bottom-tabs/unstable';
import type { NativeBottomTabNavigationOptions } from '@react-navigation/bottom-tabs/unstable';
import { useReduceMotion } from '../components/motion';
import { isDark } from '../appearance/appearance';
import { calm, lightColor } from '../appearance/darkColors';
import { travel } from '../components/TravelUI';
import { usePlannedStopCount } from '../context/DiscoveryContext';
import { t } from '../i18n';
import { haptics } from '../services/haptics';
import { useMapBarHidden } from './chrome';
import { useTabFace } from './useTabFace';
import type { RootTabParamList, TabScenes } from './types';

/**
 * iOS 26+ sekme çubuğu: Apple'ın kendi çubuğu (UITabBarController). Cam, kırılma, basılı tutunca kayan mercek,
 * kaydırınca küçülme ve "Saydamlığı azalt" gibi ayarlar sistemden gelir; bu yüzden çubuğa zemin, bulanıklık ya da
 * gölge verilmez (verilirse sistem camı kapatır). Eski iOS ve Android TabNavigator.tsx'teki çizilmiş çubuğu kullanır.
 */
const Tabs = createNativeBottomTabNavigator<RootTabParamList>();

type TabName = keyof RootTabParamList;
type TabSymbol = Extract<Exclude<NativeBottomTabNavigationOptions['tabBarIcon'], undefined | ((...args: never[]) => unknown)>, { type: 'sfSymbol' }>['name'];

// Apple: sekme çubuğunda dolu simgeler kullanılır, seçili olan yalnız renkle ayrılır.
const tabs: readonly { name: TabName; label: string; symbol: TabSymbol }[] = [
  { name: 'Ana Menü', label: 'Keşfet', symbol: 'house.fill' },
  { name: 'Harita', label: 'Harita', symbol: 'map.fill' },
  { name: 'Akış', label: 'Akış', symbol: 'rectangle.stack.fill' },
  { name: 'Geziler', label: 'Geziler', symbol: 'suitcase.fill' },
  { name: 'Profil', label: 'Profil', symbol: 'person.crop.circle.fill' },
];
const badgeStyle = { backgroundColor: travel.pine, color: '#FFFFFF' };
// Sistemin kendi sekme yazısı (10 pt); boyut verilmezse kütüphane 14 pt'ye düşebiliyor.
const labelStyle = { fontSize: 10, fontWeight: '500' } as const;
const hiddenBar = { display: 'none' } as const;

export function LiquidTabs({ scenes, onFocus }: { scenes: TabScenes; onFocus: () => void }) {
  const reduceMotion = useReduceMotion();
  const stops = usePlannedStopCount();
  const mapBarHidden = useMapBarHidden();
  const activeTint = isDark() ? calm('#BFA5FF') : lightColor(travel.pine);
  const { shots, stage } = useTabFace(activeTint);
  return <><Tabs.Navigator initialRouteName="Ana Menü"
    screenListeners={{ focus: onFocus, tabPress: () => haptics.selection() }}
    screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: activeTint,
      tabBarLabelStyle: labelStyle,
      // Sistem camına dokunma: bulanıklık/zemin verilmez.
      tabBarBlurEffect: 'systemDefault',
      tabBarMinimizeBehavior: reduceMotion ? 'none' : 'onScrollDown',
      tabBarVisibilityAnimationEnabled: !reduceMotion,
      // Alt boşluğu ekranlar kendileri veriyor; sistem ikinci kez eklemesin.
      overrideScrollViewContentInsetAdjustmentBehavior: false,
    }}>
    {tabs.map(({ name, label, symbol }) => <Tabs.Screen key={name} name={name} component={scenes[name]} options={{
      title: t(label),
      lazy: name !== 'Harita',
      tabBarIcon: name === 'Profil' && shots
        ? ({ focused }) => ({ type: 'image', source: focused ? shots.active : shots.idle, tinted: false })
        : { type: 'sfSymbol', name: symbol },
      ...(name === 'Harita' ? {
        tabBarBadge: stops ? (stops > 9 ? '9+' : stops) : undefined,
        tabBarBadgeStyle: badgeStyle,
        tabBarStyle: mapBarHidden ? hiddenBar : undefined,
      } : null),
    }} />)}
  </Tabs.Navigator>{stage}</>;
}
