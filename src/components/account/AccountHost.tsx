import { isNavigationRunning } from '../../navigation/chrome';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSocial } from '../../context/SocialContext';
import { backupState, prepareBackup, restoreBackup, runBackup } from '../../services/cloudBackup';
import { haptics } from '../../services/haptics';
import { apiEnabled } from '../../services/social/api';
import { colors, displayFont, radius, spacing } from '../../theme';
import { EmailVerifySheet } from './EmailVerifySheet';

import { t, tx } from '../../i18n';
const VERIFY_PROMPTED = 'roamly.verify.prompted.v1:';
const AUTO_GAP_MS = 2 * 60_000;

/**
 * Oturum açıkken arka planda çalışan hesap işleri:
 *  - Bulutta başka cihazdan yedek varsa otomatik olarak eşitlenir.
 *  - Uygulama arka plana geçince (en çok 2 dakikada bir) otomatik yedek; veri değişmediyse bir şey gönderilmez.
 *  - E-postayla yeni açılan hesapta bir kez doğrulama sayfası.
 */
export function AccountHost() {
  const { account } = useAuth();
  const social = useSocial();
  const [restoring, setRestoring] = useState<string>();
  const [verifyOpen, setVerifyOpen] = useState(false);

  const lastAuto = useRef(0);
  const accountId = account?.id;
  const ready = social.status === 'ready';

  useEffect(() => {
    if (!ready || !accountId) return;
    let alive=true, syncing=false, settled=false;
    async function sync(id:string) {
      if(isNavigationRunning()||syncing||!alive||AppState.currentState==='background')return;
      syncing=true;
      try {
        if(settled){
          const state=await backupState(id);
          if(alive && state.auto!==false && state.known)await runBackup(id);
          return;
        }
        const decision=await prepareBackup(id);
        if(!alive || decision.kind==='offline')return;
        if(decision.kind==='offer'){
          setRestoring(t('Seyahatlerin eşitleniyor'));
          await restoreBackup(id,text=>{if(alive)setRestoring(text);});
        }else if(alive){settled=true;await runBackup(id);}
      }catch{if(alive)setRestoring(undefined);}
      finally{syncing=false;}
    }
    void sync(accountId);
    const first=setTimeout(()=>{if(settled)void sync(accountId);},15000);
    const timer=setInterval(()=>{if(AppState.currentState==='active')void sync(accountId);},180000);
    return ()=>{alive=false;clearTimeout(first);clearInterval(timer);};
  },[accountId,ready]);

  // Otomatik yedek: arka plana geçerken.
  useEffect(() => {
    if (!ready || !accountId) return undefined;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'background' || Date.now() - lastAuto.current < AUTO_GAP_MS) return;
      lastAuto.current = Date.now();
      void backupState(accountId).then((state) => {
        if (state.known && state.auto !== false) void runBackup(accountId).catch(()=>{});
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
          <Text style={styles.title}>{t('Bulut eşitleme')}</Text>
          <Text style={styles.detail}>{tx(restoring)}</Text>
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
