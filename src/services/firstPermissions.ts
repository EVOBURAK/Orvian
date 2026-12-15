import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { configureNotifications, loadPushPreference, pushAvailable, requestPushPermission, setPushPreference } from './pushNotifications';

// Independent of accounts and cloud backups. Replaying the tour must never reset this.
const deviceKey = 'orvian.firstPermissions.v1';
export type Access = 'notifications' | 'location' | 'camera' | 'photos' | 'motion';
type NativeStatus = {status:string; canAskAgain:boolean; granted:boolean};
const isIOS = Platform.OS === 'ios';
const isAndroid = Platform.OS === 'android';

export function availableAccess(): Access[] {
  if (!isIOS && !isAndroid) return [];
  const items: Access[] = [];
  if (pushAvailable()) items.push('notifications');
  items.push('location','camera');
  // Android 13+ uses the system picker. It never needs access to the entire library.
  if (isIOS || Number(Platform.Version) <= 32) items.push('photos');
  if (isIOS) items.push('motion');
  return items;
}

export async function needsAccessSetup() {
  if (!availableAccess().length) return false;
  try { return await AsyncStorage.getItem(deviceKey) !== 'done'; }
  catch { return false; }
}

async function askIfNew(current:NativeStatus, ask:()=>Promise<NativeStatus>) {
  if (current.granted || !current.canAskAgain || current.status !== 'undetermined') return;
  await ask();
}

async function request(kind:Access) {
  switch (kind) {
    case 'notifications': {
      if (await loadPushPreference() === 'off') return;
      configureNotifications();
      const status = await requestPushPermission();
      if (status !== 'unavailable') setPushPreference(status === 'granted' ? 'on' : 'off');
      return;
    }
    case 'location': {
      const location = require('expo-location') as typeof import('expo-location');
      await askIfNew(await location.getForegroundPermissionsAsync(), location.requestForegroundPermissionsAsync);
      return;
    }
    case 'camera': {
      const {Camera} = require('expo-camera') as typeof import('expo-camera');
      await askIfNew(await Camera.getCameraPermissionsAsync(), Camera.requestCameraPermissionsAsync);
      return;
    }
    case 'photos': {
      if (isAndroid) {
        const permission = PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
        if (!(await PermissionsAndroid.check(permission))) await PermissionsAndroid.request(permission);
      } else {
        const picker = require('expo-image-picker') as typeof import('expo-image-picker');
        await askIfNew(await picker.getMediaLibraryPermissionsAsync(), () => picker.requestMediaLibraryPermissionsAsync());
      }
      return;
    }
    case 'motion': {
      const {DeviceMotion} = require('expo-sensors') as typeof import('expo-sensors');
      if (await DeviceMotion.isAvailableAsync()) {
        await askIfNew(await DeviceMotion.getPermissionsAsync(), () => DeviceMotion.requestPermissionsAsync());
      }
    }
  }
}

const sleep = (ms:number) => new Promise<void>(resolve => setTimeout(resolve,ms));
async function waitForActive() {
  if (AppState.currentState === 'active' || AppState.currentState == null) return;
  await new Promise<void>(resolve => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') { sub.remove(); resolve(); }
    });
  });
}

// One native sheet at a time. A foreground event or a React remount cannot start a second run.
let running:Promise<void> | undefined;
let current:Access | undefined;
let skipped = false;
// A device API can hang even without a visible system sheet. Never lock a user out.
export function skipStalledSetup() {
  skipped = true;
  void AsyncStorage.setItem(deviceKey,'done').catch(() => undefined);
}
const listeners = new Set<(value: Access)=>void>();
export function startAccessSetup(progress:(value:Access)=>void, onDone:()=>void) {
  listeners.add(progress);
  if (current) progress(current);
  running ??= (async () => {
    await sleep(820);
    for (const kind of availableAccess()) {
      if (skipped) return;
      current = kind;
      listeners.forEach(listener => listener(kind));
      await waitForActive();
      // Leave room for the previous system dialog's dismissal transition.
      await sleep(360);
      await waitForActive();
      if (skipped) return;
      try { await request(kind); }
      catch (error) { if (__DEV__) console.warn('Permission unavailable',kind,error); }
    }
    await AsyncStorage.setItem(deviceKey,'done').catch(() => undefined);
    current = undefined;
  })();
  let mounted = true;
  const finish = () => { if (mounted) onDone(); };
  void running.then(finish,finish);
  return () => { mounted = false; listeners.delete(progress); };
}
