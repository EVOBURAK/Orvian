import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import { Shake } from '../motion';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { haptics } from '../../services/haptics';
import { colors, radius, spacing } from '../../theme';
import { liquid } from '../liquid';

import { t, tSplit, tx } from '../../i18n';
/**
 * GİRİŞ KODU (11 Aralık 2026): e-postayla her girişte, şifreden sonra e-postaya giden 6 haneli kod istenir.
 * Kod doğrulanınca oturum açılır; "Vazgeç" giriş ekranına döner. Kayıttaki kod için `EmailVerifyGate`.
 */
export function LoginCodeGate() {
  const { loginChallenge, confirmLoginCode, resendLoginCode, cancelLoginChallenge } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(45);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1_000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { cancelLoginChallenge(); return true; });
    return () => back.remove();
  }, [cancelLoginChallenge]);

  async function confirm(value = code) {
    if (value.length !== 6 || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await confirmLoginCode(value);
      haptics.success();
    } catch (problem) {
      haptics.warning();
      setError(problem instanceof Error ? problem.message : t('Kod doğrulanamadı.'));
      setCode('');
      input.current?.focus();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError('');
    try {
      await resendLoginCode();
      setNotice(t('Yeni kod gönderildi. Önceki kod artık geçersiz.'));
      setCooldown(45);
      haptics.selection();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : t('Kod gönderilemedi.'));
    } finally {
      setBusy(false);
    }
  }

  const lead = tSplit('{email} adresine 6 haneli bir kod gönderdik. Gelmediyse istenmeyen klasörüne bak.', 'email');
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.badge}><Ionicons name="shield-checkmark-outline" size={34} color={colors.green} /></View>
        <Text accessibilityRole="header" style={styles.title}>{t('Giriş kodunu gir')}</Text>
        <Text style={styles.lead}>
          {lead[0]}{loginChallenge ? <Text style={styles.strong}>{loginChallenge.email}</Text> : t('E-posta')}{lead[1]}
        </Text>
        <View style={styles.card}>
          <TextInput ref={input} value={code} autoFocus editable={!busy} maxLength={6}
            onChangeText={(value) => {
              const next = value.replace(/\D/g, '').slice(0, 6);
              setCode(next);
              setError('');
              if (next.length === 6) void confirm(next);
            }}
            keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" placeholder="000000"
            placeholderTextColor={colors.line} accessibilityLabel={t('Giriş kodu')} style={styles.code} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('Giriş yap')} accessibilityState={{ disabled: code.length !== 6, busy }}
            disabled={code.length !== 6 || busy} onPress={() => { void confirm(); }}
            style={({ pressed }) => [styles.button, code.length !== 6 && !busy && styles.buttonDim, pressed && styles.buttonPressed]}>
            {busy ? <ActivityIndicator color={colors.onDark} /> : <Text style={styles.buttonText}>{t('Giriş yap')}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy || cooldown > 0} onPress={() => { void resend(); }} hitSlop={8} style={styles.linkButton}>
            <Text style={[styles.link, cooldown > 0 && styles.linkDim]}>{cooldown > 0 ? t('Kodu tekrar gönder ({n})', { n: cooldown }) : t('Kodu tekrar gönder')}</Text>
          </Pressable>
          {notice && !error ? <Text accessibilityLiveRegion="polite" style={styles.note}>{tx(notice)}</Text> : null}
          {error ? <Shake trigger={error}><Text accessibilityRole="alert" style={styles.error}>{tx(error)}</Text></Shake> : null}
        </View>
        <Pressable accessibilityRole="button" onPress={cancelLoginChallenge} hitSlop={8} style={styles.cancel}>
          <Text style={styles.cancelText}>{t('Vazgeç')}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  badge: { alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  title: { fontWeight: '800', fontSize: 28, letterSpacing: -0.6, color: colors.ink, textAlign: 'center' },
  lead: { fontSize: 16, lineHeight: 22, color: colors.muted, textAlign: 'center' },
  strong: { color: colors.ink, fontWeight: '600' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    padding: spacing.lg, gap: spacing.md },
  code: { minHeight: 64, borderRadius: radius.md, backgroundColor: colors.background, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    fontWeight: '700', fontSize: 28, letterSpacing: 10, fontVariant: ['tabular-nums'], textAlign: 'center', color: colors.ink },
  button: { minHeight: 52, ...liquid.primary, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  buttonDim: { opacity: 0.45 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { color: colors.onDark, fontSize: 17, fontWeight: '600' },
  linkButton: { alignSelf: 'center', paddingVertical: spacing.xs },
  link: { color: colors.green, fontSize: 15, fontWeight: '600' },
  linkDim: { color: colors.muted },
  note: { color: colors.muted, fontSize: 13, textAlign: 'center' },
  error: { color: colors.coral, fontSize: 14, lineHeight: 19, textAlign: 'center' },
  cancel: { alignSelf: 'center', paddingVertical: spacing.sm },
  cancelText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
});
