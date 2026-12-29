import { useCallback, useEffect, useState } from 'react';
import { Platform, Switch } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Group, Row } from '../ProfileUI';
import { travel } from '../TravelUI';
import { useAuth } from '../../context/AuthContext';
import { useSocial } from '../../context/SocialContext';
import {
  backupState, deleteCloudBackup, fetchBackupInfo, onBackupState, restoreBackup, runBackup, setAutoBackup,
} from '../../services/cloudBackup';
import type { BackupInfo } from '../../services/cloudBackup';
import { haptics } from '../../services/haptics';
import { EmailVerifySheet } from './EmailVerifySheet';

import { currentLocale, t, tn, tType, tx } from '../../i18n';
function when(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return t('Az önce');
  if (minutes < 60) return t('{n} dk önce', { n: minutes });
  if (minutes < 24 * 60) return t('{n} sa önce', { n: Math.round(minutes / 60) });
  return new Date(at).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
}

/** Ayarlar › Hesap ve profil: bulut yedeği, Apple bağlantısı ve e-posta doğrulama. */
export function BackupSettings() {
  const auth = useAuth();
  const social = useSocial();
  const account = auth.account;
  const [info, setInfo] = useState<BackupInfo | null>();
  const [local, setLocal] = useState<{ at?: number; auto?: boolean; known?: boolean }>({});
  const [busy, setBusy] = useState<string>();
  const [verifyOpen, setVerifyOpen] = useState(false);
  const ready = social.status === 'ready';

  const refresh = useCallback(() => {
    if (!account) return;
    void backupState(account.id).then(setLocal);
    if (ready) void fetchBackupInfo().then(setInfo).catch(() => setInfo(undefined));
  }, [account, ready]);
  useEffect(() => { refresh(); return onBackupState(refresh); }, [refresh]);

  if (!account || !social.enabled) return null;

  const backupNow = () => {
    if (busy) return;
    haptics.light();
    setBusy(t('Hazırlanıyor'));
    void runBackup(account.id, { force: true, onProgress: setBusy }).then((result) => {
      setBusy(undefined);
      if (result.sent) { haptics.success(); refresh(); } else Alert.alert(t('Yedeklenemedi'), result.error ? tx(result.error) : t('Biraz sonra tekrar dene.'));
    });
  };
  const remove = () => Alert.alert(t('Bulut yedeği silinsin mi?'), t('Sunucudaki yedek ve yedeklenen fotoğraflar kalıcı olarak silinir. Bu telefondaki verilere dokunulmaz.'), [
    { text: t('Vazgeç'), style: 'cancel' },
    { text: t('Yedeği sil'), style: 'destructive', onPress: () => { void deleteCloudBackup(account.id).then(refresh).catch(() => Alert.alert(t('Silinemedi'), t('Biraz sonra tekrar dene.'))); } },
  ]);
  const linkApple = () => {
    haptics.light();
    void auth.signInWithApple().then((signed) => { if (signed) social.connect(); }).catch((failure) => {
      Alert.alert(t('Bağlanamadı'), failure instanceof Error ? tx(failure.message) : t('Tekrar dene.'));
    });
  };

  const last = info?.updatedAt ?? local.at;
  const subtitle = busy ?? (last
    ? (info?.photos ? tn('{n} fotoğraf dahil', info.photos) : t('Gezi, kayıt, rota ve araç verilerin'))
    : ready ? t('Bu hesapla henüz yedek yok') : t('Sunucuya bağlanılıyor…'));
  const appleMissing = account.provider === 'apple' && ready && !social.appleLinked;
  const emailAccount = account.provider === 'email';

  return <>
    <Group title={t('Yedekleme ve giriş')} footer={t('Otomatik yedekleme açıkken gezilerin, kayıtların ve fotoğrafların hesabınla eşitlenir.')}>
      <Row icon="cloud-upload-outline" title={t('Son yedek')} subtitle={subtitle} value={busy ? undefined : last ? when(last) : tType('Yok')} />
      <Row icon="sync-outline" title={t('Otomatik yedekle')} subtitle={t('Uygulamadan çıkınca, veri değiştiyse')}
        trailing={<Switch accessibilityLabel={t('Otomatik yedekle')} value={local.auto !== false} disabled={!local.known}
          onValueChange={(next) => { haptics.selection(); void setAutoBackup(account.id, next); }}
          trackColor={{ true: travel.pine, false: travel.mint }} ios_backgroundColor={travel.mint} thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} />} />
      <Row icon="cloud-done-outline" title={t('Şimdi yedekle')} onPress={ready && !busy ? backupNow : undefined} />
      {appleMissing ? <Row icon="logo-apple" title={t('Apple hesabını bağla')} subtitle={t('Yeni telefonda aynı profil ve yedek için')} onPress={linkApple} /> : null}
      {emailAccount ? <Row icon={account.emailVerified ? 'mail-open-outline' : 'mail-unread-outline'}
        title={account.emailVerified ? t('E-posta doğrulandı') : account.serverLinked ? t('E-postanı doğrula') : t('E-postayı hesaba bağla')}
        subtitle={account.emailVerified ? account.email : t('Şifreni unutursan sıfırlayabilmen için')}
        onPress={account.emailVerified ? undefined : () => setVerifyOpen(true)} last={!info} /> : null}
      {info ? <Row icon="trash-outline" destructive title={t('Bulut yedeğini sil')} onPress={busy ? undefined : remove} last /> : null}
    </Group>
    <EmailVerifySheet visible={verifyOpen} onClose={() => setVerifyOpen(false)} />
  </>;
}
