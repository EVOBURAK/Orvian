import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSocial } from '../../context/SocialContext';
import { backupState, keepLocalData, prepareBackup, restoreBackup, runBackup } from '../../services/cloudBackup';
import { haptics } from '../../services/haptics';
import { apiEnabled } from '../../services/social/api';
import { colors, displayFont, radius, spacing } from '../../theme';
import { EmailVerifySheet } from './EmailVerifySheet';

const VERIFY_PROMPTED = 'roamly.verify.prompted.v1:';
const AUTO_GAP_MS = 2 * 60_000;

/**
 * Oturum açıkken arka planda çalışan hesap işleri:
 *  - Bulutta başka cihazdan yedek varsa bir kez "geri yükleyelim mi?" sorusu (yanıt verilmeden otomatik yedek yok).
 *  - Uygulama arka plana geçince (en çok 2 dakikada bir) otomatik yedek; veri değişmediyse bir şey gönderilmez.
 *  - E-postayla yeni açılan hesapta bir kez doğrulama sayfası.
 */
export function AccountHost() {
  const { account } = useAuth();
  const social = useSocial();
  const [restoring, setRestoring] = useState<string>();
  const [verifyOpen, setVerifyOpen] = useState(false);
  const asked = useRef<string | undefined>(undefined);
  const lastAuto = useRef(0);
  const accountId = account?.id;
  const ready = social.status === 'ready';

  // Yedek kararı: hesap başına oturumda bir kez.
  useEffect(() => {
    if (!ready || !accountId || asked.current === accountId) return;
    asked.current = accountId;
    void prepareBackup(accountId).then((decision) => {
      if (decision.kind !== 'offer') return;
      const date = new Date(decision.info.updatedAt).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const photos = decision.info.photos ? ` ve ${decision.info.photos} fotoğraf` : '';
      Alert.alert('Yedeğin bulundu', `${date} tarihli yedekte gezilerin, kayıtların${photos} var. Bu telefona yükleyelim mi?`, [
        { text: 'Bu telefondakini kullan', style: 'destructive', onPress: () => {
          Alert.alert('Emin misin?', 'Buluttaki yedek bir sonraki yedeklemede bu telefondaki verilerle değişir.', [
            { text: 'Vazgeç', style: 'cancel', onPress: () => { asked.current = undefined; } },
            { text: 'Bu telefondakini kullan', style: 'destructive', onPress: () => { void keepLocalData(accountId); } },
          ]);
        } },
        { text: 'Geri yükle', style: 'default', onPress: () => {
          setRestoring('Yedek indiriliyor');
          void restoreBackup(accountId, setRestoring).catch((failure) => {
            setRestoring(undefined);
            haptics.error();
            Alert.alert('Geri yüklenemedi', failure instanceof Error ? failure.message : 'Tekrar dene.');
            asked.current = undefined;
          });
        } },
      ]);
    });
  }, [accountId, ready]);

  // Otomatik yedek: arka plana geçerken.
  useEffect(() => {
    if (!ready || !accountId) return undefined;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'background' || Date.now() - lastAuto.current < AUTO_GAP_MS) return;
      lastAuto.current = Date.now();
      void backupState(accountId).then((state) => {
        if (state.known && state.auto !== false) void runBackup(accountId);
      });
    });
    return () => subscription.remove();
  }, [accountId, ready]);

  // Yeni e-posta hesabı: doğrulama artık zorunlu kapıda (EmailVerifyGate); bu eski tek seferlik sayfa yalnız sunucusuz durumda.
  useEffect(() => {
    if (apiEnabled || !ready || !account || account.provider !== 'email' || !account.serverLinked || account.emailVerified) return;
    const key = VERIFY_PROMPTED + account.id;
    void AsyncStorage.getItem(key).then((seen) => {
      if (seen) return;
      void AsyncStorage.setItem(key, '1');
      setTimeout(() => setVerifyOpen(true), 1200);
    });
  }, [account, ready]);

  return <>
    <EmailVerifySheet visible={verifyOpen} onClose={() => setVerifyOpen(false)} />
    <Modal visible={Boolean(restoring)} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.scrim} accessibilityViewIsModal>
        <View style={styles.card} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.green} size="large" />
          <Text style={styles.title}>Yedeğin yükleniyor</Text>
          <Text style={styles.detail}>{restoring}</Text>
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0F2A5C66', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  card: { backgroundColor: colors.background, borderRadius: radius.xl, padding: spacing.xl, alignItems: 'center', gap: spacing.sm, minWidth: 260 },
  title: { fontFamily: displayFont, fontSize: 22, color: colors.ink, marginTop: spacing.xs },
  detail: { color: colors.muted, fontSize: 15, textAlign: 'center' },
});
