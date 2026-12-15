import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Switch } from 'react-native';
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

import { t } from '../../i18n';
function when(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'Az önce';
  if (minutes < 60) return minutes + ' dk önce';
  if (minutes < 24 * 60) return Math.round(minutes / 60) + ' sa önce';
  return new Date(at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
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
    setBusy('Hazırlanıyor');
    void runBackup(account.id, { force: true, onProgress: setBusy }).then((result) => {
      setBusy(undefined);
      if (result.sent) { haptics.success(); refresh(); } else Alert.alert(t('Yedeklenemedi'), result.error ?? 'Biraz sonra tekrar dene.');
    });
  };
  const remove = () => Alert.alert(t('Bulut yedeği silinsin mi?'), t('Sunucudaki yedek ve yedeklenen fotoğraflar kalıcı olarak silinir. Bu telefondaki verilere dokunulmaz.'), [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Yedeği sil', style: 'destructive', onPress: () => { void deleteCloudBackup(account.id).then(refresh).catch(() => Alert.alert(t('Silinemedi'), t('Biraz sonra tekrar dene.'))); } },
  ]);
  const linkApple = () => {
    haptics.light();
    void auth.signInWithApple().then((signed) => { if (signed) social.connect(); }).catch((failure) => {
      Alert.alert(t('Bağlanamadı'), failure instanceof Error ? failure.message : 'Tekrar dene.');
    });
  };

  const last = info?.updatedAt ?? local.at;
  const subtitle = busy ?? (last
    ? (info?.photos ? info.photos + ' fotoğraf dahil' : 'Gezi, kayıt, rota ve araç verilerin')
    : ready ? 'Bu hesapla henüz yedek yok' : 'Sunucuya bağlanılıyor…');
  const appleMissing = account.provider === 'apple' && ready && !social.appleLinked;
  const emailAccount = account.provider === 'email';

  return <>
    <Group title={t('Yedekleme ve giriş')} footer={t('Otomatik yedekleme açıkken gezilerin, kayıtların ve fotoğrafların hesabınla eşitlenir.')}>
      <Row icon="cloud-upload-outline" title={t('Son yedek')} subtitle={subtitle} value={busy ? undefined : last ? when(last) : 'Yok'} />
      <Row icon="sync-outline" title={t('Otomatik yedekle')} subtitle={t('Uygulamadan çıkınca, veri değiştiyse')}
        trailing={<Switch accessibilityLabel={t('Otomatik yedekle')} value={local.auto !== false} disabled={!local.known}
          onValueChange={(next) => { haptics.selection(); void setAutoBackup(account.id, next); }}
          trackColor={{ true: travel.pine, false: travel.mint }} ios_backgroundColor={travel.mint} thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} />} />
      <Row icon="cloud-done-outline" title={t('Şimdi yedekle')} onPress={ready && !busy ? backupNow : undefined} />
      {appleMissing ? <Row icon="logo-apple" title={t('Apple hesabını bağla')} subtitle={t('Yeni telefonda aynı profil ve yedek için')} onPress={linkApple} /> : null}
      {emailAccount ? <Row icon={account.emailVerified ? 'mail-open-outline' : 'mail-unread-outline'}
        title={account.emailVerified ? 'E-posta doğrulandı' : account.serverLinked ? 'E-postanı doğrula' : 'E-postayı hesaba bağla'}
        subtitle={account.emailVerified ? account.email : 'Şifreni unutursan sıfırlayabilmen için'}
        onPress={account.emailVerified ? undefined : () => setVerifyOpen(true)} last={!info} /> : null}
      {info ? <Row icon="trash-outline" destructive title={t('Bulut yedeğini sil')} onPress={busy ? undefined : remove} last /> : null}
    </Group>
    <EmailVerifySheet visible={verifyOpen} onClose={() => setVerifyOpen(false)} />
  </>;
}
