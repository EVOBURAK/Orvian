import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import type { UpdateScreenKind } from '../components/update/AppUpdateScreen';
import { currentRelease } from '../data/releaseNotes';
import { isNavigationRunning, useNavigationRunning } from '../navigation/chrome';
import { useAppForeground } from '../services/appForeground';
import { haptics } from '../services/haptics';
import { findStoreUpdate } from '../services/storeVersion';
import type { StoreRelease } from '../services/storeVersion';
import { mustUpdate, offerUpdate, RESUME_AFTER_MS } from '../services/updateUrgency';
import { useAuth } from './AuthContext';

export const UpdateVisibleContext = createContext(false);

const minimumCheckInterval = 5 * 60_000;
const foregroundCheckInterval = 15 * 60_000;
const releaseSeenKey = 'roamly.release.seen.v1';
const storeSkippedKey = 'roamly.store.skipped.v1';

function getUpdates() {
  if (__DEV__ || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return undefined;
  try {
    const updates = require('expo-updates') as typeof import('expo-updates');
    return updates.isEnabled ? updates : undefined;
  } catch {
    return undefined;
  }
}

const updates = getUpdates();
const useUpdatesState: () => { downloadProgress?: number; isUpdatePending?: boolean } | undefined = updates ? updates.useUpdates : () => undefined;

function canUpdate() {
  const state = AppState.currentState;
  return !isNavigationRunning() && (state == null || state === 'active');
}

function markReleaseSeen() {
  void AsyncStorage.setItem(releaseSeenKey, currentRelease.id).catch(() => undefined);
}

export function AppUpdateProvider({ children }: PropsWithChildren) {
  const [ota, setOta] = useState<'idle' | 'available' | 'downloaded'>('idle');
  /** Yalnız acil güncelleme ekran açar; gerisi sessizce iner (services/updateUrgency). */
  const [urgent, setUrgent] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState(false);
  const [store, setStore] = useState<StoreRelease>();
  const [storeError, setStoreError] = useState(false);
  const [whatsNew, setWhatsNew] = useState(false);
  const [screenMounted, setScreenMounted] = useState(false);
  const foreground = useAppForeground();
  const navigationRunning = useNavigationRunning();
  const lastCheck = useRef(0);
  const operation = useRef<'check' | 'install' | null>(null);
  const openingStore = useRef(false);
  const { status } = useAuth();
  const updateState = useUpdatesState();
  const progress = updateState?.downloadProgress;
  /** İnmiş sürüm telefonda bekliyor. Arayüz baştan kurulunca (tema değişimi) bilgi buradan geri gelir. */
  const pending = Boolean(updateState?.isUpdatePending);
  useEffect(() => { if (pending) setOta((now) => now === 'idle' ? 'downloaded' : now); }, [pending]);

  const check = useCallback(async () => {
    if (!updates || operation.current || !canUpdate()) return;
    operation.current = 'check';
    lastCheck.current = Date.now();
    try {
      const result = await updates.checkForUpdateAsync();
      if (!result.isAvailable && !result.isRollBackToEmbedded) return;
      setInstallError(false);
      if (mustUpdate(result.manifest, updates.createdAt)) { setUrgent(true); setOta('available'); return; }
      const fetched = await updates.fetchUpdateAsync();
      if (fetched.isNew || fetched.isRollBackToEmbedded) setOta('downloaded');
    } catch {
      // Çevrimdışıyken normal kullanım sürer. Öndeki bir sonraki denetim tekrar dener.
    } finally {
      operation.current = null;
    }
  }, []);

  useEffect(() => {
    // Sessizce inmiş sürüm beklerken de sorulur: ardından acil bir güncelleme gelmiş olabilir.
    if (!updates || !foreground || navigationRunning || urgent) return;
    const wait = Math.max(0, lastCheck.current + minimumCheckInterval - Date.now());
    const first = setTimeout(() => { void check(); }, wait);
    const interval = setInterval(() => { void check(); }, foregroundCheckInterval);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, [check, foreground, navigationRunning, urgent]);

  // İnen sürüm uygulama kapanıp açılınca kendiliğinden gelir. Bir saatten uzun aradan sonra dönülünce de o an açılır.
  const away = useRef(0);
  useEffect(() => {
    if (!updates || urgent || ota !== 'downloaded') { offerUpdate(undefined); return undefined; }
    const open = () => { if (canUpdate()) void updates.reloadAsync().catch(() => undefined); };
    offerUpdate(open);
    const watch = AppState.addEventListener('change', (next) => {
      if (next === 'background') away.current = Date.now();
      else if (next === 'active' && away.current && Date.now() - away.current > RESUME_AFTER_MS) open();
    });
    return () => { watch.remove(); offerUpdate(undefined); };
  }, [ota, urgent]);

  const install = useCallback(async () => {
    if (!updates || ota === 'idle' || operation.current || !canUpdate()) return;
    operation.current = 'install';
    haptics.medium();
    setInstalling(true);
    setInstallError(false);
    try {
      if (ota !== 'downloaded') {
        const result = await updates.fetchUpdateAsync();
        if (!result.isNew && !result.isRollBackToEmbedded && !pending) {
          lastCheck.current = 0;
          setOta('idle');
          setUrgent(false);
          return;
        }
        setOta('downloaded');
      }
      // İndirme sırasında navigasyon başlamış veya uygulama arka plana geçmiş olabilir.
      if (canUpdate() && AppState.currentState === 'active') await updates.reloadAsync();
    } catch {
      setInstallError(true);
      haptics.error();
    } finally {
      operation.current = null;
      setInstalling(false);
    }
  }, [ota, pending]);

  const canPresent = status !== 'loading' && foreground && !navigationRunning;
  const showReleaseNotes = (status === 'signedIn' || status === 'guest') && canPresent;
  const kind: UpdateScreenKind | null = !canPresent ? null
    : urgent ? 'update'
      : store ? 'store'
        : showReleaseNotes && whatsNew ? 'whatsNew' : null;

  useEffect(() => {
    if (kind) setScreenMounted(true);
  }, [kind]);

  useEffect(() => {
    if (!showReleaseNotes) return;
    let active = true;
    const timer = setTimeout(() => {
      void AsyncStorage.getItem(releaseSeenKey).then((seen) => {
        if (!active || seen === currentRelease.id) return;
        if (seen || (updates && !updates.isEmbeddedLaunch)) setWhatsNew(true);
        else markReleaseSeen();
      }).catch(() => undefined);
    }, 1_200);
    return () => { active = false; clearTimeout(timer); };
  }, [showReleaseNotes]);

  useEffect(() => {
    if (!canPresent || Platform.OS !== 'ios' || __DEV__) return;
    let active = true;
    void findStoreUpdate().then(async (release) => {
      // "Sonra" denen mağaza sürümü bir daha sorulmaz; sonraki sürüm sorulur.
      if (release && await AsyncStorage.getItem(storeSkippedKey) === release.version) return;
      if (active) setStore(release);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [canPresent]);

  const close = useCallback(() => {
    if (kind === 'store') {
      if (store) void AsyncStorage.setItem(storeSkippedKey, store.version).catch(() => undefined);
      setStore(undefined);
      return;
    }
    markReleaseSeen();
    setWhatsNew(false);
  }, [kind, store]);

  const primary = useCallback(async () => {
    if (kind === 'update') { await install(); return; }
    if (kind === 'whatsNew') { close(); return; }
    if (kind !== 'store' || !store || !canUpdate() || openingStore.current) return;
    openingStore.current = true;
    haptics.medium();
    setStoreError(false);
    try {
      await Linking.openURL(store.url);
    } catch {
      setStoreError(true);
      haptics.error();
    } finally {
      openingStore.current = false;
    }
  }, [close, install, kind, store]);

  // Görseli ancak ilk kez ihtiyaç olduğunda yükle, sonraki kapanışlar için bileşeni bağlı tut.
  const AppUpdateScreen = screenMounted || kind
    ? (require('../components/update/AppUpdateScreen') as typeof import('../components/update/AppUpdateScreen')).AppUpdateScreen
    : undefined;
  return <>
    <UpdateVisibleContext.Provider value={Boolean(kind)}>{children}</UpdateVisibleContext.Provider>
    {AppUpdateScreen ? <AppUpdateScreen kind={kind} release={currentRelease} store={store}
      installing={installing} downloaded={ota === 'downloaded'} progress={progress}
      error={kind === 'store' ? storeError : installError} navigationRunning={navigationRunning}
      onPrimary={() => { void primary(); }} onClose={close} /> : null}
  </>;
}
