import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { memo, startTransition, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentType, PropsWithChildren } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { travel } from '../components/TravelUI';
import { withErrorBoundary } from '../components/ErrorBoundary';
import { FreezeDiscovery } from '../context/DiscoveryContext';
import { useAppForeground } from '../services/appForeground';
import { withPerfProbe } from '../services/perfProbe';
import { holdWork, whenQuiet } from '../services/quietTime';
import { colors } from '../theme';
import { nativeTabs, useNavigationRunning } from './chrome';
import { SceneFocus, useSceneFocused } from './sceneFocus';
import { t } from '../i18n';
import { TravelTabBar } from './TravelTabBar';
import { travelTabs } from './travelTabs';
import type { RootTabParamList, TabScenes } from './types';

function TabDiscovery({ children }: PropsWithChildren) {
  return <FreezeDiscovery active={useSceneFocused()}>{children}</FreezeDiscovery>;
}

function MapDiscovery({ children }: PropsWithChildren) {
  const focused = useSceneFocused();
  const navigating = useNavigationRunning();
  return <FreezeDiscovery active={focused || navigating}>{children}</FreezeDiscovery>;
}

// Yeni açılan sekme önce kendi çizimini bitirsin; arka plan hazırlıkları bekler (services/quietTime).
const rememberTabSwitch = () => holdWork(850);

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
    const settled = useDeferredValue(focused);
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
      return whenQuiet(warmAfterMs, () => startTransition(() => { setReady(true); setWarmed(true); }));
    }, [ready, focused, foreground]);
    useEffect(() => {
      if (ready || !focused) return;
      // A warm screen can finish mounting immediately after the selection frame.
      // Cancel pending cold work if the user taps another tab in the meantime.
      const frame=requestAnimationFrame(()=>startTransition(()=>setReady(true)));
      return ()=>cancelAnimationFrame(frame);
    }, [ready, focused]);
    if (!showContent) return <TabLoading label={label} focused={focused} />;
    return <SceneFocus value={settled}><DiscoveryBoundary><ScreenContent {...props} /></DiscoveryBoundary></SceneFocus>;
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
    accessibilityLabel={t('{name} yükleniyor', { name: t(label) })}>
    {focused && showIndicator ? <ActivityIndicator color={travel.pine} /> : null}
  </View>;
}

// Sekmeler ilk açılışa yük bindirmez. Ekran modülleri daha sonra, boş karelerde hazırlanabilir.
const SafeHome = deferredTab(() => (require('../screens/DiscoverScreen') as typeof import('../screens/DiscoverScreen')).DiscoverScreen, 'Keşfet', TabDiscovery, true);
const SafeMap = deferredTab(() => (require('../screens/MapScreen') as typeof import('../screens/MapScreen')).MapScreen, 'Harita', MapDiscovery, false, 3_000);
const SafeTrips = deferredTab(() => (require('../screens/TripsScreen') as typeof import('../screens/TripsScreen')).TripsScreen, 'Geziler');
const SafeFeed = deferredTab(() => (require('../screens/FeedScreen') as typeof import('../screens/FeedScreen')).FeedScreen, 'Akış');
const SafeProfile = deferredTab(() => (require('../screens/ProfileScreen') as typeof import('../screens/ProfileScreen')).ProfileScreen, 'Profil');
const scenes: TabScenes = {
  'Ana Menü': SafeHome.component,
  Harita: SafeMap.component,
  Akış: SafeFeed.component,
  Geziler: SafeTrips.component,
  Profil: SafeProfile.component,
};
const LiquidTabs = nativeTabs ? (require('./LiquidTabs') as typeof import('./LiquidTabs')).LiquidTabs : undefined;
const Tab = createBottomTabNavigator<RootTabParamList>();
const deferredModules = [
  SafeMap.prepare,
  () => (require('../components/map/veyoraMapHtml') as typeof import('../components/map/veyoraMapHtml')).prepareMapPage(),
  SafeFeed.prepare, SafeTrips.prepare, SafeProfile.prepare,
  () => require('../components/TravelAssistantSheet'),
];

const renderTabBar = (props: BottomTabBarProps) => <TravelTabBar {...props} />;

function usePrepareTabModules() {
  const foreground = useAppForeground();
  const navigating = useNavigationRunning();
  const next = useRef(0);
  useEffect(() => {
    if (!foreground || navigating || next.current === deferredModules.length) return;
    let cancel = whenQuiet(1_100, prepare);
    function prepare() {
      try { deferredModules[next.current++](); } catch { /* The screen boundary handles errors on actual mount. */ }
      if (next.current < deferredModules.length) cancel = whenQuiet(320, prepare);
    }
    return () => cancel();
  }, [foreground, navigating]);
}

export function TabNavigator() {
  usePrepareTabModules();
  return LiquidTabs ? <LiquidTabs scenes={scenes} onFocus={rememberTabSwitch} /> : <DrawnTabs />;
}

/** Eski iOS ve Android: uygulamanın çizdiği yüzen çubuk. */
function DrawnTabs() {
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
      {travelTabs.map(({ route }) => <Tab.Screen key={route} name={route} component={scenes[route]} />)}
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

