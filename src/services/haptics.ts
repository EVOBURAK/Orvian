import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Dokunsal geri bildirim noktaları (expo-haptics). Uygulamada ~160 çağrı noktası var; art arda gelenler (kart şeridini
// hızlı kaydırmak, tarama bitişi + seçim) telefonu vızıldatmasın diye çok kısa aralıklar birleştirilir.
// Modül yoksa (web, eski derleme) sessizce geçer: titreşim hiçbir zaman bir işlemi bozmamalı.
const MIN_GAP_MS = 45;
let last = 0;

function fire(run: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  const now = Date.now();
  if (now - last < MIN_GAP_MS) return;
  last = now;
  try { void run().catch(() => undefined); } catch { /* modül yok */ }
}

export const haptics = {
  /** Sekme, filtre veya seçim değişimi. */
  selection: () => fire(() => Haptics.selectionAsync()),
  /** Kaydet, beğen, durak ekle gibi hafif dokunuşlar. */
  light: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Belirgin bir eylem: rota hesapla, keşif ekle, iğne bırak. */
  medium: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
