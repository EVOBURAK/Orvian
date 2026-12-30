import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useAuth } from '../../context/AuthContext';
import { colors, radius, spacing } from '../../theme';
import { EmailVerifyForm } from './EmailVerifySheet';

import { t, tSplit } from '../../i18n';
/**
 * ZORUNLU E-POSTA DOĞRULAMA (11 Aralık 2026). E-postayla açılan hesap, adrese gelen 6 haneli kod girilmeden
 * uygulamaya giremez. Kod sunucudan (noreply@evocorp.dev) gelir; doğrulanınca `markEmail` hesabı işaretler ve
 * bu ekran kendiliğinden kapanır. Apple ve Google hesaplarında e-postayı sağlayıcı zaten doğruladığı için yoktur.
 */
export function EmailVerifyGate() {
  const { account, signOut } = useAuth();
  const lead = tSplit('Hesabını açmak için {email} gönderdiğimiz 6 haneli kodu gir.', 'email');
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.badge}><Ionicons name="mail-unread-outline" size={34} color={colors.green} /></View>
        <Text accessibilityRole="header" style={styles.title}>{t('E-postanı doğrula')}</Text>
        <Text style={styles.lead}>{account?.email ? <>{lead[0]}<Text style={styles.strong}>{account.email}</Text>{lead[1]}</> : t('Hesabını açmak için e-postana gönderdiğimiz 6 haneli kodu gir.')}</Text>
        <View style={styles.card}><EmailVerifyForm onDone={() => undefined} /></View>
        <Pressable accessibilityRole="button" onPress={() => { void signOut(); }} hitSlop={8} style={styles.signOut}>
          <Text style={styles.signOutText}>{t('Adres yanlış mı? Başka bir hesapla devam et')}</Text>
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
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  signOut: { alignSelf: 'center', paddingVertical: spacing.sm },
  signOutText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
});
