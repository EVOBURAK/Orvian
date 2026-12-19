import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { memo, startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentType, PropsWithChildren } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { travel } from '../components/TravelUI';
import { withErrorBoundary } from '../components/ErrorBoundary';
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

// Module evaluation and WebView mounting used to wake up on independent
// timers. A focus change defers both without rerendering the five scenes.
let quietAfter = 0;
function rememberTabSwitch() { quietAfter = performance.now() + 850; }

function scheduleTabWork(delay: number, run: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  let idle: number | undefined;
  let retries = 0;
  function check() {
    const remaining = quietAfter - performance.now();
    if (remaining > 0) { schedule(Math.ceil(remaining)); return; }
    run();
    quietAfter = Math.max(quietAfter, performance.now() + 320);
  }
  function schedule(ms: number) {
    timer = setTimeout(() => {
      if (typeof requestIdleCallback !== 'function') { check(); return; }
      idle = requestIdleCallback((deadline) => {
        idle = undefined;
        if (!deadline.didTimeout && deadline.timeRemaining() < 6 && retries++ < 3) schedule(240);
        else check();
      }, { timeout: 1_000 });
    }, ms);
  }
  schedule(delay);
  return () => {
    clearTimeout(timer);
    if (idle !== undefined) cancelIdleCallback(idle);
  };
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
    const foreground = useAppForeground();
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
      if (!warmAfterMs || ready || focused || !foreground) return;
      return scheduleTabWork(warmAfterMs, () => startTransition(() => { setReady(true); setWarmed(true); }));
    }, [ready, focused, foreground]);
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
const deferredModules = [
  SafeMap.prepare,
  () => (require('../components/map/veyoraMapHtml') as typeof import('../components/map/veyoraMapHtml')).prepareMapPage(),
  SafeFeed.prepare, SafeTrips.prepare, SafeProfile.prepare,
];

function renderTabBar(props: BottomTabBarProps) {
  return <TravelTabBar {...props} />;
}

function usePrepareTabModules() {
  const foreground = useAppForeground();
  const navigating = useNavigationRunning();
  const next = useRef(0);
  useEffect(() => {
    if (!foreground || navigating || next.current === deferredModules.length) return;
    let cancel = scheduleTabWork(1_100, prepare);
    function prepare() {
      try { deferredModules[next.current++](); } catch { /* The screen boundary handles errors on actual mount. */ }
      if (next.current < deferredModules.length) cancel = scheduleTabWork(320, prepare);
    }
    return () => cancel();
  }, [foreground, navigating]);
}

export function TabNavigator() {
  usePrepareTabModules();
  // Keep one scene on screen even on a five-tab jump. A spring/shift on the
  // scene keeps both the WebView and glass layers composited during a reversal.
  // FreezeDiscovery already isolates inactive tabs. Suspense freezing also
  // disconnects layout effects, forcing a full native reattach on the next tap.
  return (
    <Tab.Navigator initialRouteName="Ana Menü" tabBar={renderTabBar}
      screenListeners={{ focus: rememberTabSwitch }}
      screenOptions={({ route }) => ({
        headerShown: false,
        animation: 'none',
        freezeOnBlur: false,
        lazy: route.name !== 'Harita',
        sceneStyle: { backgroundColor: route.name === 'Harita' ? colors.background : travel.background },
      })}>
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

