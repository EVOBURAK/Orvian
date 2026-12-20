import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { useAuth } from '../../context/AuthContext';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import { verifyEmail } from '../../services/social/emailAccount';
import { colors, displayFont, radius, spacing } from '../../theme';

import { t, tx } from '../../i18n';
/**
 * E-posta doğrulama: adrese gelen 6 haneli kod. Hesap sunucuya henüz bağlı değilse (eski, yalnız cihazdaki hesap)
 * önce şifreyle bağlanır; sunucu kodu o anda gönderir.
 */
export function EmailVerifySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return <Sheet title={t('E-postanı doğrula')} visible={visible} onClose={onClose} swipeToClose>
    <EmailVerifyForm active={visible} onDone={onClose} />
  </Sheet>;
}

/** Doğrulama formu: açılır sayfada (Ayarlar) ve hesap açılışındaki zorunlu kapıda (`EmailVerifyGate`) kullanılır. */
export function EmailVerifyForm({ active = true, onDone }: { active?: boolean; onDone: () => void }) {
  const onClose = onDone;
  const visible = active;
  const { account, linkEmailAccount, markEmail } = useAuth();
  const social = useSocial();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<ComponentRef<typeof TextInput>>(null);
  const linked = Boolean(account?.serverLinked);
  const ready = social.status === 'ready';

  useEffect(() => {
    if (!visible) { setPassword(''); setCode(''); setError(''); setMessage(''); }
  }, [visible]);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function act(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'İşlem tamamlanamadı.');
      haptics.error();
    } finally { setBusy(false); }
  }

  const link = () => act(async () => {
    await linkEmailAccount(password);
    social.connect();
    setMessage('Kodu ' + (account?.email ?? 'e-postana') + ' adresine gönderdik.');
    setCooldown(45);
    setTimeout(() => codeRef.current?.focus(), 300);
  });
  const resend = () => act(async () => {
    const result = await verifyEmail();
    if (result.verified) { await markEmail({ verified: true }); haptics.success(); onClose(); return; }
    setMessage('Yeni kodu ' + (account?.email ?? 'e-postana') + ' adresine gönderdik. Gelmediyse istenmeyen (spam) klasörüne bak ve adresi kontrol et.');
    setCooldown(45);
  });
  const confirm = () => act(async () => {
    const result = await verifyEmail(code.replace(/\D/g, ''));
    if (!result.verified) throw new Error('Kod hatalı.');
    await markEmail({ verified: true });
    haptics.success();
    onClose();
  });

  return <View style={styles.body}>
      {!linked ? <>
        <Text style={styles.lead}>{t('Hesabını sunucuya bağlayalım: başka telefondan e-postanla girebilir, şifreni unutursan sıfırlayabilirsin. Onay için şifreni yaz.')}</Text>
        <TextInput value={password} onChangeText={(value) => { setPassword(value); setError(''); }} secureTextEntry autoCapitalize="none"
          textContentType="password" autoComplete="current-password" placeholder={t('Şifren')} placeholderTextColor={colors.muted}
          accessibilityLabel={t('Şifre')} style={styles.input} editable={!busy} returnKeyType="go" onSubmitEditing={() => { void link(); }} />
        <Button title={t('Bağla ve kod gönder')} busy={busy} disabled={!password || !ready} onPress={() => { void link(); }} />
        {!ready ? <Text style={styles.note}>{t('Sunucuya bağlanılıyor…')}</Text> : null}
      </> : <>
        <Text style={styles.lead}>{message || ((account?.email ?? 'E-posta') + ' adresine 6 haneli bir kod gönderdik. Gelmediyse istenmeyen klasörüne bak.')}</Text>
        <TextInput ref={codeRef} value={code} onChangeText={(value) => { setCode(value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
          keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" placeholder="000000"
          placeholderTextColor={colors.line} accessibilityLabel={t('Doğrulama kodu')} style={[styles.input, styles.code]} editable={!busy} maxLength={6} />
        <Button title={t('Doğrula')} busy={busy} disabled={code.length !== 6 || !ready} onPress={() => { void confirm(); }} />
        <Pressable accessibilityRole="button" disabled={busy || cooldown > 0 || !ready} onPress={() => { void resend(); }} hitSlop={8} style={styles.linkButton}>
          <Text style={[styles.link, (cooldown > 0 || !ready) && styles.linkDim]}>{cooldown > 0 ? `Kodu tekrar gönder (${cooldown})` : 'Kodu tekrar gönder'}</Text>
        </Pressable>
      </>}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{tx(error)}</Text> : null}
    </View>;
}

function Button({ title, busy, disabled, onPress }: { title: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled, busy }} disabled={disabled || busy}
    onPress={onPress} style={({ pressed }) => [styles.button, (disabled && !busy) && styles.buttonDim, pressed && styles.buttonPressed]}>
    {busy ? <ActivityIndicator color={colors.onDark} /> : <Text style={styles.buttonText}>{tx(title)}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.md },
  lead: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  input: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    paddingHorizontal: spacing.md, fontSize: 17, color: colors.ink },
  code: { fontFamily: displayFont, fontSize: 30, letterSpacing: 10, textAlign: 'center', minHeight: 64 },
  button: { minHeight: 52, borderRadius: radius.pill, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  buttonDim: { opacity: 0.45 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { color: colors.onDark, fontSize: 17, fontWeight: '600' },
  linkButton: { alignSelf: 'center', paddingVertical: spacing.xs },
  link: { color: colors.green, fontSize: 15, fontWeight: '600' },
  linkDim: { color: colors.muted },
  note: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  error: { color: colors.coral, fontSize: 14, lineHeight: 19 },
});
