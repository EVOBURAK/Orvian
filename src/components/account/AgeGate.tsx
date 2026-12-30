import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useSocial } from '../../context/SocialContext';
import { accountMinAge } from '../../data/legal';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';
import { ageOn, formatBirthDate, parseBirthDate } from '../../services/birthDate';
import { api, ApiError } from '../../services/social/api';
import { Orvian } from '../Orvian';
import { Pressable } from '../Pressable';
import { TravelButton, TravelMaterial, travel } from '../TravelUI';
import { JellyGlyph } from '../JellyIcon';

/*
 * YAŞ ADIMI (27 Aralık 2026): topluluk hesabı `accountMinAge` yaş ve üzeri içindir (sebebi data/legal.ts). Doğum tarihi yalnız
 * telefonda karşılaştırılır; kaydedilmez, sunucuya gitmez. Hesaba yalnız "geçti" bilgisi yazılır (SocialContext), böylece bir kez sorulur. Yaşı tutmayanın hesabı sunucudan da silinir, gezileri
 * telefonda kalır ve üye olmadan devam eder.
 */
export function AgeGate() {
  const { confirmAge, leaveAsGuest, revokeAppleAccess, signOut } = useAuth();
  const social = useSocial();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [young, setYoung] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const complete = text.length === 10;

  const run = (task: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    task().catch(() => { haptics.error(); setError(t('İnternet bağlantını kontrol edip tekrar dene.')); })
      .finally(() => { running.current = false; setBusy(false); });
  };
  const check = () => {
    const birth = parseBirthDate(text);
    if (!birth) { haptics.error(); setError(t('Tarihi gün.ay.yıl olarak yaz.')); return; }
    if (ageOn(birth, new Date()) < accountMinAge) { haptics.warning(); setYoung(true); return; }
    haptics.success();
    run(confirmAge);
  };
  const leave = () => run(async () => {
    await revokeAppleAccess();
    // Sunucuda silinecek hesap yoksa (anahtar yok ya da hesap silinmiş) devam edilir; yalnız bağlantı sorunu durdurur.
    await api('/v1/me', { method: 'DELETE' }).catch((reason) => {
      if (!(reason instanceof ApiError) || ![401, 403, 404].includes(reason.status)) throw reason;
    });
    await social.deleteRemote();
    await leaveAsGuest();
  });

  return <LinearGradient colors={['#F4EFFB', '#FBF8FD', '#F9F5FA']} style={styles.fill}>
    <SafeAreaView style={styles.fill}>
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.top}>
            <Orvian width={128} />
            <Pressable accessibilityRole="button" disabled={busy} hitSlop={10} onPress={() => { void signOut(); }}>
              <Text style={styles.quiet}>{t('Çıkış yap')}</Text>
            </Pressable>
          </View>
          <View style={styles.card}>
            <TravelMaterial radius={30} />
            <View style={styles.badge}><JellyGlyph name={young ? 'compass-outline' : 'calendar-outline'} size={28} color={travel.pine} /></View>
            <Text accessibilityRole="header" style={styles.title}>{young ? t('Üye olmadan devam edebilirsin') : t('Doğum tarihin')}</Text>
            <Text style={styles.detail}>{young
              ? t('Topluluk hesabı {age} yaşını doldurmuş kişiler için. Üye olmadan yerleri ve haritayı gezebilir, rota çıkarabilirsin; hesabın kapatılır, gezilerin bu telefonda durur.', { age: accountMinAge })
              : t('Akış, arkadaşlık ve mesajlaşma {age} yaşını doldurmuş kişilere açık. Tarihin yalnızca telefonunda kontrol edilir ve kaydedilmez.', { age: accountMinAge })}</Text>
            {young ? null : <TextInput accessibilityLabel={t('Doğum tarihin')} value={text} editable={!busy} autoFocus
              keyboardType="number-pad" maxLength={10} autoComplete="off" textContentType="none"
              placeholder={t('GG.AA.YYYY')} placeholderTextColor={travel.faint} returnKeyType="done"
              onChangeText={(value) => { setText(formatBirthDate(value, text)); setError(''); }} onSubmitEditing={check}
              style={[styles.input, error ? styles.inputError : null]} />}
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
            <TravelButton title={young ? t('Üye olmadan devam et') : t('Devam et')} busy={busy || (young && social.status === 'connecting')} disabled={!young && !complete}
              onPress={young ? leave : check} style={styles.button} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </LinearGradient>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, padding: 20, gap: 22, width: '100%', maxWidth: 520, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  quiet: { color: travel.muted, fontSize: 15, fontWeight: '600' },
  card: { padding: 24, borderRadius: 30, borderCurve: 'continuous', gap: 12 },
  badge: { width: 56, height: 56, borderRadius: 20, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  title: { color: travel.ink, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.7 },
  detail: { color: travel.muted, fontSize: 16, lineHeight: 23 },
  input: { minHeight: 60, borderRadius: 20, borderCurve: 'continuous', borderWidth: 1.5, borderColor: travel.line, backgroundColor: '#FFFFFF',
    color: travel.ink, fontSize: 24, fontWeight: '700', letterSpacing: 1, textAlign: 'center', fontVariant: ['tabular-nums'], marginTop: 6 },
  inputError: { borderColor: '#C0314F' },
  error: { color: '#B0243F', fontSize: 14, lineHeight: 20 },
  button: { marginTop: 6 },
});
