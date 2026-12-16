import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabBarProps, BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentType, PropsWithChildren } from 'react';
import { ActivityIndicator, Easing, I18nManager, Platform, StyleSheet, View } from 'react-native';
import { travel } from '../components/TravelUI';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { useReduceMotion } from '../components/motion';
import { FreezeDiscovery } from '../context/DiscoveryContext';
import { useAppForeground } from '../services/appForeground';
import { withPerfProbe } from '../services/perfProbe';
import { colors } from '../theme';
import { useNavigationRunning } from './chrome';
import { TravelTabBar } from './TravelTabBar';
import type { RootTabParamList } from './types';

function TabDiscovery({ children }: PropsWithChildren) {
  return <FreezeDiscovery active={useIsFocused()}>{children}</FreezeDiscovery>;
}

function MapDiscovery({ children }: PropsWithChildren) {
  const focused = useIsFocused();
  const navigating = useNavigationRunning();
  return <FreezeDiscovery active={focused || navigating}>{children}</FreezeDiscovery>;
}

function deferredTab<P extends object>(
  load: () => ComponentType<P>, label: string, DiscoveryBoundary = TabDiscovery, immediate = false, warmAfterMs?: number,
) {
  let Screen: ComponentType<P> | undefined;
  function prepare() {
    Screen ??= load();
    return Screen;
  }
  const ScreenContent = memo(function ScreenContent(props: P) {
    const Content = prepare();
    return <Content {...props} />;
  });
  function DeferredScreen(props: P) {
    const focused = useIsFocused();
    const [ready, setReady] = useState(immediate);
    const shown = useRef(immediate);
    const [warmed, setWarmed] = useState(false);
    const showContent = ready && (focused || shown.current || warmed);
    useLayoutEffect(() => {
      if (showContent) shown.current = true;
    }, [showContent]);
    // Harita (15 Aralık 2026, "harita çok geç yükleniyor"): açılıştan biraz sonra, boş bir anda arka planda kurulur.
    // WebView + MapLibre (1,1 MB) sekmeye geçmeden hazır olur. Konum/tarama gibi işler ekran odakta değilken çalışmaz.
    useEffect(() => {
      if (!warmAfterMs || ready || focused) return;
      let idle: number | undefined;
      const timer = setTimeout(() => {
        const warm = () => startTransition(() => { setReady(true); setWarmed(true); });
        if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(warm, { timeout: 2_500 });
        else warm();
      }, warmAfterMs);
      return () => {
        clearTimeout(timer);
        if (idle !== undefined) cancelIdleCallback(idle);
      };
    }, [ready, focused]);
    useEffect(() => {
      if (ready || !focused) return;
      let secondFrame: number | undefined;
      // Önce sekme seçimini ekrana bas, ağır ekranın ilk çizimini sonraki kareye bırak.
      const firstFrame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(() => startTransition(() => setReady(true)));
      });
      return () => {
        cancelAnimationFrame(firstFrame);
        if (secondFrame !== undefined) cancelAnimationFrame(secondFrame);
      };
    }, [ready, focused]);
    if (!showContent) return <TabLoading label={label} focused={focused} />;
    return <DiscoveryBoundary><ScreenContent {...props} /></DiscoveryBoundary>;
  }
  return { component: withErrorBoundary(withPerfProbe(DeferredScreen, label), label), prepare };
}

function TabLoading({ label, focused }: { label: string; focused: boolean }) {
  const [showIndicator, setShowIndicator] = useState(false);
  useEffect(() => {
    if (!focused) {
      setShowIndicator(false);
      return;
    }
    const timer = setTimeout(() => setShowIndicator(true), 180);
    return () => clearTimeout(timer);
  }, [focused]);
  return <View style={styles.loading} accessibilityRole="progressbar" accessibilityState={{ busy: true }}
    accessibilityLabel={label + ' yükleniyor'}>
    {focused && showIndicator ? <ActivityIndicator color={travel.pine} /> : null}
  </View>;
}

// Sekmeler ilk açılışa yük bindirmez. Ekran modülleri daha sonra, boş karelerde hazırlanabilir.
const SafeHome = deferredTab(() => (require('../screens/DiscoverScreen') as typeof import('../screens/DiscoverScreen')).DiscoverScreen, 'Keşfet', TabDiscovery, true);
const SafeMap = deferredTab(() => (require('../screens/MapScreen') as typeof import('../screens/MapScreen')).MapScreen, 'Harita', MapDiscovery, false, 3_000);
const SafeTrips = deferredTab(() => (require('../screens/TripsScreen') as typeof import('../screens/TripsScreen')).TripsScreen, 'Geziler');
const SafeFeed = deferredTab(() => (require('../screens/FeedScreen') as typeof import('../screens/FeedScreen')).FeedScreen, 'Akış');
const SafeProfile = deferredTab(() => (require('../screens/ProfileScreen') as typeof import('../screens/ProfileScreen')).ProfileScreen, 'Profil');
const Tab = createBottomTabNavigator<RootTabParamList>();
const deferredModules = [SafeMap.prepare, SafeFeed.prepare, SafeTrips.prepare, SafeProfile.prepare];

// Sekme geçişi (16 Aralık 2026, düzeltme): ilk sürüm yaylıydı ve taşıyordu; taşma sırasında sayfa öbür yöne
// geçip geri dönüyor, bütün sayfa (harita WebView'ı, camlar dahil) ölçekleniyor, Android'de iki sayfa birden
// yarı saydam çiziliyordu → titreme ve kasma. Şimdi: kısa, taşmasız zamanlı kayma; yalnız translateX (ucuz),
// ölçek yok; Android'de yalnız gelen sayfa hızla belirir, giden sayfa hemen çekilir.
const tabTransition: BottomTabNavigationOptions['transitionSpec'] = {
  animation: 'timing',
  config: { duration: 210, easing: Easing.bezier(0.22, 1, 0.36, 1) },
};

type SceneInterpolator = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;
// Yöne göre ayrı eğri (16 Aralık 2026, "sondan başa tıklarken sıkıntı var"): tek eğride gelen sayfa ileri giderken
// hemen, geri giderken ancak yolun yarısında beliriyordu; giden sayfa da geri giderken daha uzun kalıyordu. Şimdi
// iki yön aynası: gelen sayfa (dir tarafından gelir) hemen belirir, giden sayfa hızla çekilir.
function tabSlide(dir: 1 | -1): SceneInterpolator {
  return ({ current }) => {
    const offset = I18nManager.isRTL ? -22 : 22;
    const translateX = current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-offset, 0, offset], extrapolate: 'clamp' });
    // iOS: Liquid Glass ilk kez yarı saydam bir üst görünüm altında çizilirse görünmez kalabilir; orada solma yok.
    if (Platform.OS === 'ios') return { sceneStyle: { transform: [{ translateX }] } };
    const opacity = dir > 0
      ? current.progress.interpolate({ inputRange: [-1, -0.5, 0, 0.85, 1], outputRange: [0, 0, 1, 0, 0], extrapolate: 'clamp' })
      : current.progress.interpolate({ inputRange: [-1, -0.85, 0, 0.5, 1], outputRange: [0, 0, 1, 0, 0], extrapolate: 'clamp' });
    return { sceneStyle: { transform: [{ translateX }], opacity } };
  };
}
const slideForward = tabSlide(1);
const slideBack = tabSlide(-1);

function renderTabBar(props: BottomTabBarProps) {
  return <TravelTabBar {...props} />;
}

function usePrepareTabModules() {
  const foreground = useAppForeground();
  const navigating = useNavigationRunning();
  const next = useRef(0);
  const lastSwitch = useRef(0);
  useEffect(() => {
    if (!foreground || navigating || next.current === deferredModules.length) return;
    let timer: ReturnType<typeof setTimeout>;
    let idle: number | undefined;
    function schedule(delay: number) {
      timer = setTimeout(() => {
        if (typeof requestIdleCallback === 'function') {
          idle = requestIdleCallback((deadline) => {
            idle = undefined;
            if (deadline.timeRemaining() < 6) schedule(240);
            else prepare();
          });
        } else prepare();
      }, delay);
    }
    function prepare() {
      if (Date.now() - lastSwitch.current < 850) {
        schedule(850);
        return;
      }
      try { deferredModules[next.current++](); } catch { /* Sekmenin kendi hata sınırı açılışta gösterir. */ }
      if (next.current < deferredModules.length) schedule(320);
    }
    schedule(1_100);
    return () => {
      clearTimeout(timer);
      if (idle !== undefined) cancelIdleCallback(idle);
    };
  }, [foreground, navigating]);
  return useCallback(() => { lastSwitch.current = Date.now(); }, []);
}

export function TabNavigator() {
  const reduceMotion = useReduceMotion();
  const rememberTabSwitch = usePrepareTabModules();
  // Geçiş yönü: seçeneklerin hesaplandığı çizim yeni sekmeyle yapılır, animasyon ondan sonra başlar.
  const lastIndex = useRef(0);
  const direction = useRef<1 | -1>(1);
  return (
    <Tab.Navigator initialRouteName="Ana Menü" tabBar={renderTabBar} screenListeners={{ focus: rememberTabSwitch }} screenOptions={({ route, navigation }) => {
      const index = navigation.getState().index;
      if (index !== lastIndex.current) {
        direction.current = index > lastIndex.current ? 1 : -1;
        lastIndex.current = index;
      }
      return {
      headerShown: false,
      // Keşfet de dondurulmaz (16 Aralık 2026): dondurulmuş sekme açılırken React bütün effect'lerini yeniden bağlıyor,
      // Harita'dan Keşfet'e dönüş 0,45–0,9 sn donuyordu (dondurmadan 0,15–0,2 sn). Arka plandaki bedeli küçük:
      // haritada gezinirken 10 sn'de ~5 çizim (~175 ms, emülatör), ağır işleri odak dışındayken kapalı.
      freezeOnBlur: route.name !== 'Harita' && route.name !== 'Ana Menü',
      // Harita açılışta (görünmeden) kurulur; diğer sekmeler ilk açılışta.
      lazy: route.name !== 'Harita',
      sceneStyle: { backgroundColor: route.name === 'Harita' ? colors.background : travel.background },
      ...(reduceMotion ? { animation: 'none' } : {
        animation: 'shift', transitionSpec: tabTransition, sceneStyleInterpolator: direction.current > 0 ? slideForward : slideBack,
      }),
    };
    }}>
      <Tab.Screen name="Ana Menü" component={SafeHome.component} />
      <Tab.Screen name="Harita" component={SafeMap.component} />
      <Tab.Screen name="Akış" component={SafeFeed.component} />
      <Tab.Screen name="Geziler" component={SafeTrips.component} />
      <Tab.Screen name="Profil" component={SafeProfile.component} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

