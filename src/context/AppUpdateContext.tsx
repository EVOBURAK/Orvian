import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import type { UpdateScreenKind } from '../components/update/AppUpdateScreen';
import { currentRelease } from '../data/releaseNotes';
import { isNavigationRunning, useNavigationRunning } from '../navigation/chrome';
import { useAppForeground } from '../services/appForeground';
import { haptics } from '../services/haptics';
import { findStoreUpdate } from '../services/storeVersion';
import type { StoreRelease } from '../services/storeVersion';
import { useAuth } from './AuthContext';

const minimumCheckInterval = 10_000;
const foregroundCheckInterval = 60_000;
const releaseSeenKey = 'roamly.release.seen.v1';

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
const useUpdatesState: () => { downloadProgress?: number } | undefined = updates ? updates.useUpdates : () => undefined;

function canUpdate() {
  const state = AppState.currentState;
  return !isNavigationRunning() && (state == null || state === 'active');
}

function markReleaseSeen() {
  void AsyncStorage.setItem(releaseSeenKey, currentRelease.id).catch(() => undefined);
}

export function AppUpdateProvider({ children }: PropsWithChildren) {
  const [ota, setOta] = useState<'idle' | 'available' | 'downloaded'>('idle');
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
  const progress = useUpdatesState()?.downloadProgress;

  const check = useCallback(async () => {
    if (!updates || operation.current || !canUpdate()) return;
    operation.current = 'check';
    lastCheck.current = Date.now();
    try {
      const result = await updates.checkForUpdateAsync();
      if (result.isAvailable || result.isRollBackToEmbedded) {
        setInstallError(false);
        setOta('available');
      }
    } catch {
      // Çevrimdışıyken normal kullanım sürer. Öndeki bir sonraki denetim tekrar dener.
    } finally {
      operation.current = null;
    }
  }, []);

  useEffect(() => {
    if (!updates || !foreground || navigationRunning || ota !== 'idle') return;
    const wait = Math.max(0, lastCheck.current + minimumCheckInterval - Date.now());
    const first = setTimeout(() => { void check(); }, wait);
    const interval = setInterval(() => { void check(); }, foregroundCheckInterval);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, [check, foreground, navigationRunning, ota]);

  const install = useCallback(async () => {
    if (!updates || ota === 'idle' || operation.current || !canUpdate()) return;
    operation.current = 'install';
    haptics.medium();
    setInstalling(true);
    setInstallError(false);
    try {
      if (ota !== 'downloaded') {
        const result = await updates.fetchUpdateAsync();
        if (!result.isNew && !result.isRollBackToEmbedded) {
          lastCheck.current = 0;
          setOta('idle');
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
  }, [ota]);

  const canPresent = status !== 'loading' && foreground && !navigationRunning;
  const showReleaseNotes = (status === 'signedIn' || status === 'guest') && canPresent;
  const kind: UpdateScreenKind | null = !canPresent ? null
    : ota !== 'idle' ? 'update'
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
    void findStoreUpdate().then((release) => {
      if (active) setStore(release);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [canPresent]);

  const close = useCallback(() => {
    markReleaseSeen();
    setWhatsNew(false);
  }, []);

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
    {children}
    {AppUpdateScreen ? <AppUpdateScreen kind={kind} release={currentRelease} store={store}
      installing={installing} downloaded={ota === 'downloaded'} progress={progress}
      error={kind === 'store' ? storeError : installError} navigationRunning={navigationRunning}
      onPrimary={() => { void primary(); }} onClose={close} /> : null}
  </>;
}
