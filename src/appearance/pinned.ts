import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { StatusBarProps } from 'expo-status-bar';
import { pin } from './darkColors';

/** Renkleri karanlık temada çevrilmeyen stiller: navigasyon, kamera, fotoğraf ve hazır resim üstü. */
export const PinnedStyles = {
  create: ((styles: Record<string, Record<string, unknown>>) => StyleSheet.create(Object.fromEntries(Object.entries(styles).map(([name, style]) =>
    [name, Object.fromEntries(Object.entries(style).map(([key, value]) => [key, typeof value === 'string' && /color$/i.test(key) ? pin(value) : value]))])))
  ) as unknown as typeof StyleSheet.create,
};
/** Durum çubuğu haritanın kendi temasına uyar, uygulamanınkine değil. */
export function PinnedStatusBar(props: StatusBarProps) { return StatusBar(props); }
