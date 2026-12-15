import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

import { t } from '../i18n';
/**
 * Rust çekirdeği bu derlemede yok (Expo Go, çekirdeksiz eski derleme ya da ABI uyuşmazlığı). 9 Aralık 2026'dan beri
 * harita/rota hesaplarının JS yedeği olmadığı için uygulama açılmaz; güncel sürümün kurulması istenir.
 */
export function CoreMissingScreen() {
  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <Text style={styles.title}>{t('Bu sürüm güncel değil')}</Text>
      <Text style={styles.body}>
        Orvian&apos;ın harita ve rota hesap çekirdeği bu sürümde yok. App Store&apos;dan ya da TestFlight&apos;tan güncel sürümü kur.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: colors.background },
  title: { fontSize: 22, fontWeight: '700', color: colors.ink, textAlign: 'center', marginBottom: 12 },
  body: { fontSize: 16, lineHeight: 22, color: colors.muted, textAlign: 'center' },
});
