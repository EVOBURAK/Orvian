import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import {
  ActivityIndicator, Alert, Animated, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text,
  TextInput, View, useWindowDimensions,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Rise, SpringPressable, useReduceMotion } from '../../components/motion';
import { isValidEmail, passwordStrength, useAuth } from '../../context/AuthContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import { haptics } from '../../services/haptics';
import { spacing } from '../../theme';
import { TravelBackdrop, TravelMaterial, TravelPanel, travel } from '../../components/TravelUI';
import { brandSymbol } from '../../data/entryArtwork';

type Mode = 'signUp' | 'signIn';
type Busy = Mode | 'apple' | 'guest';

export function AuthFlow() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState('');
  const pending = useRef(false);
  const { appleAvailable, signInWithApple, signUpWithEmail, signInWithEmail } = useAuth();
  const { updateProfile } = useDiscovery();

  async function run(operation: Busy, task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(operation);
    setError('');
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'İşlem tamamlanamadı. Tekrar dene.');
      haptics.error();
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  const apple = () => run('apple', async () => {
    const account = await signInWithApple();
    if (!account) return;
    if (account.name && account.name !== 'Gezgin') updateProfile({ name: account.name });
    haptics.success();
  });

  const submit = (current: Mode, fields: { name: string; email: string; password: string }) => run(current, async () => {
    const account = current === 'signUp'
      ? await signUpWithEmail({ name: fields.name.trim(), email: fields.email, password: fields.password })
      : await signInWithEmail(fields.email, fields.password);
    updateProfile({ name: account.name });
    haptics.success();
  });

  if (mode) {
    return <EmailScreen mode={mode} busy={busy} error={error} appleAvailable={appleAvailable}
      onMode={(next) => { if (!pending.current) { haptics.selection(); setError(''); setMode(next); } }}
      onBack={() => { if (!pending.current) { haptics.selection(); setError(''); setMode(null); } }}
      onClearError={() => { if (error) setError(''); }}
      onApple={() => { void apple(); }}
      onSubmit={(fields) => { void submit(mode, fields); }} />;
  }
  return <Welcome busy={busy} error={error} appleAvailable={appleAvailable}
    onApple={() => { void apple(); }}
    onEmail={(next) => { if (!pending.current) { haptics.selection(); setError(''); setMode(next); } }} />;
}

/* ───────────────────────── Karşılama ───────────────────────── */

/*
 * KARŞILAMA (2 Aralık 2026, kullanıcının verdiği tasarıma göre).
 *   [simge] Veyora
 *   ╭~~~~~~~~~~~~~~~~╮   ← eğik, organik kenarlı fotoğraf; arkasında lavanta hale; 3 sahne yumuşak geçişle
 *   ━ • •
 *   Keşfet, planla,
 *   yola çık.            ← ikinci satır mor
 *   açıklama
 *   [   Hesap oluştur  → ]   mor
 *   [      Giriş yap      ]  beyaz + çizgi
 *   ── veya hızlıca devam et ──
 *   [  Apple ile devam et  ] Apple'ın kendi düğmesi
 *   koşullar · gizlilik
 * "Atla"/"Göz at" yok (kullanıcı isteği). Google/Facebook düğmesi yok: uygulamada sunucu yok, hesaplar yalnız cihazda;
 * çalışmayan düğme konmaz. Fotoğraflar Wikimedia Commons (lisans gereği kaynak altta yazılı).
 */
const welcomeScenes = [
  { image: require('../../../assets/places/commons-pasabag.jpg'), place: 'Paşabağları, Kapadokya', credit: 'Rıfat Ağar · CC BY-SA 4.0' },
  { image: require('../../../assets/places/commons-istanbul.jpg'), place: 'Ayasofya, İstanbul', credit: 'Adli Wahid · CC BY-SA 3.0' },
  { image: require('../../../assets/places/lake-bafa.jpg'), place: 'Bafa Gölü', credit: 'Robin & Bazylek · CC BY 2.0' },
];
const SCENE_MS = 5_000;

function Welcome({ busy, error, appleAvailable, onApple, onEmail }: {
  busy?: Busy; error: string; appleAvailable: boolean; onApple: () => void; onEmail: (mode: Mode) => void;
}) {
  const { width, height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [scene, setScene] = useState(0);
  const fades = useRef(welcomeScenes.map((_, index) => new Animated.Value(index === 0 ? 1 : 0))).current;
  // Sahneler kendiliğinden geçer (hareket azaltma açıksa durur; noktalara dokunarak geçilir).
  useEffect(() => {
    if (reduce) return undefined;
    const timer = setTimeout(() => setScene((value) => (value + 1) % welcomeScenes.length), SCENE_MS);
    return () => clearTimeout(timer);
  }, [scene, reduce]);
  useEffect(() => {
    fades.forEach((fade, index) => {
      if (reduce) fade.setValue(index === scene ? 1 : 0);
      else Animated.timing(fade, { toValue: index === scene ? 1 : 0, duration: 700, useNativeDriver: true }).start();
    });
  }, [scene, reduce, fades]);
  const blobWidth = Math.min(width - 28, 500);
  const blobHeight = Math.round(Math.min(height * 0.33, blobWidth * 0.74));
  const disabled = Boolean(busy);

  return <SafeAreaView style={styles.welcome} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <LinearGradient pointerEvents="none" colors={['#F1EBFD', '#F8F5FE', '#FCFBFF']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
    <ScrollView contentContainerStyle={styles.welcomePage} showsVerticalScrollIndicator={false}>
      <View style={styles.wordmark} accessible accessibilityRole="header" accessibilityLabel="Veyora">
        <Image source={brandSymbol} style={styles.brandIcon} accessible={false} />
        <Text style={styles.wordmarkText}>Veyora</Text>
      </View>

      {/* Eğik, organik kenarlı fotoğraf + arkasında lavanta hale */}
      <View style={[styles.blobArea, { height: blobHeight + 24 }]} accessible accessibilityRole="image"
        accessibilityLabel={welcomeScenes[scene].place}>
        <View pointerEvents="none" style={[styles.blobGlow, blobShape(blobWidth, blobHeight), { width: blobWidth, height: blobHeight }]} />
        <View style={[styles.blobShadow, { width: blobWidth, height: blobHeight }]}>
          <View style={[styles.blob, blobShape(blobWidth, blobHeight), { width: blobWidth, height: blobHeight }]}>
            {welcomeScenes.map((item, index) => <Animated.Image key={item.place} source={item.image} resizeMode="cover" accessible={false}
              style={[styles.blobImage, { opacity: fades[index] }]} />)}
          </View>
        </View>
      </View>

      <View style={styles.dots} accessibilityRole="tablist">
        {welcomeScenes.map((item, index) => <Pressable key={item.place} accessibilityRole="tab" accessibilityLabel={item.place}
          accessibilityState={{ selected: index === scene }} hitSlop={14} onPress={() => { haptics.selection(); setScene(index); }}
          style={[styles.dot, index === scene && styles.dotActive]} />)}
      </View>

      <Text accessibilityRole="header" style={styles.welcomeTitle}>Keşfet, planla,{'\n'}<Text style={styles.welcomeTitleAccent}>yola çık.</Text></Text>
      <Text style={styles.welcomeLead}>Türkiye’nin saklı köşelerini keşfet, rotanı planla, gittiğin her yeri pasaportuna kaydet.</Text>

      <View style={styles.welcomeActions}>
        <SpringPressable accessibilityRole="button" accessibilityLabel="Hesap oluştur" accessibilityState={{ disabled }} disabled={disabled} scaleTo={0.97}
          onPress={() => onEmail('signUp')} style={[styles.createButton, disabled && styles.dimmed]}>
          <Text style={styles.createText}>Hesap oluştur</Text>
          <Ionicons name="arrow-forward" size={22} color="#FFFFFF" style={styles.createArrow} />
        </SpringPressable>
        <SpringPressable accessibilityRole="button" accessibilityLabel="Giriş yap" accessibilityState={{ disabled }} disabled={disabled} scaleTo={0.97}
          onPress={() => onEmail('signIn')} style={[styles.signInButton, disabled && styles.dimmed]}>
          <Text style={styles.signInText}>Giriş yap</Text>
        </SpringPressable>
      </View>

      {appleAvailable ? <>
        <View style={styles.divider}>
          <View style={styles.rule} /><Text style={styles.dividerText}>veya hızlıca devam et</Text><View style={styles.rule} />
        </View>
        <AppleButton disabled={disabled} busy={busy === 'apple'} onPress={onApple} light />
      </> : null}
      {error ? <ErrorBanner error={error} /> : null}

      <Text style={styles.welcomeLegal}>
        Devam ederek <LegalLink kind="terms" label="Kullanım Koşulları" />’nı ve <LegalLink kind="privacy" label="Gizlilik Politikası" />’nı kabul etmiş olursun.
      </Text>
      <Text style={styles.photoCredit}>Fotoğraf: {welcomeScenes[scene].place} · {welcomeScenes[scene].credit} · Wikimedia Commons</Text>
    </ScrollView>
  </SafeAreaView>;
}

/** Organik kenar: dört köşeye farklı yarıçap (en çok kenarın yarısı). */
function blobShape(width: number, height: number) {
  const max = Math.min(width, height) / 2;
  return {
    borderTopLeftRadius: max * 0.95,
    borderTopRightRadius: max * 0.55,
    borderBottomRightRadius: max * 0.9,
    borderBottomLeftRadius: max * 0.45,
  };
}

function EmailScreen({ mode, busy, error, appleAvailable, onMode, onBack, onClearError, onApple, onSubmit }: {
  mode: Mode; busy?: Busy; error: string; appleAvailable: boolean;
  onMode: (mode: Mode) => void; onBack: () => void; onClearError: () => void; onApple: () => void;
  onSubmit: (fields: { name: string; email: string; password: string }) => void;
}) {
  const creating = mode === 'signUp';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; password?: boolean }>({});
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const disabled = Boolean(busy);

  const rules = useMemo(() => [
    { label: 'En az 8 karakter', ok: password.length >= 8 },
    { label: 'Büyük ve küçük harf', ok: /[A-ZÇĞİÖŞÜ]/.test(password) && /[a-zçğıöşü]/.test(password) },
    { label: 'Rakam ya da sembol', ok: /\d|[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/.test(password) },
  ], [password]);
  const emailOk = isValidEmail(email);
  const nameOk = name.trim().length >= 2;
  const ready = creating ? nameOk && emailOk && password.length >= 8 && agreed : emailOk && password.length > 0;
  const strength = passwordStrength(password);
  const strengthLabel = ['Çok kısa', 'Zayıf', 'İyi', 'Güçlü'][strength] ?? 'Çok kısa';
  const strengthColor = [travel.muted, travel.muted, '#444444', travel.ink][strength] ?? travel.muted;

  const change = (setter: (value: string) => void) => (value: string) => { setter(value); onClearError(); };
  const send = () => {
    setTouched({ name: true, email: true, password: true });
    if (!ready || disabled) { haptics.error(); return; }
    onSubmit({ name, email, password });
  };

  // Kayıt ol / Giriş yap geçişinde kayan seçim göstergesi.
  const slide = useRef(new Animated.Value(creating ? 0 : 1)).current;
  const [segmentWidth, setSegmentWidth] = useState(0);
  useEffect(() => {
    Animated.spring(slide, { toValue: creating ? 0 : 1, useNativeDriver: true, speed: 22, bounciness: 6 }).start();
  }, [creating, slide]);

  return <SafeAreaView style={styles.formScreen} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <TravelBackdrop />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Geri" disabled={disabled} onPress={onBack} style={styles.back}>
          <TravelMaterial radius={22} />
          <Ionicons name="chevron-back" size={22} color={travel.ink} />
        </Pressable>
        <View style={styles.headerBrand}>
          <Image source={brandSymbol} style={styles.headerIcon} accessible={false} />
          <Text style={styles.headerWord}>Veyora</Text>
        </View>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
        <View accessibilityRole="tablist" style={styles.segment} onLayout={(event) => setSegmentWidth((event.nativeEvent.layout.width - 8) / 2)}>
          <TravelMaterial radius={25} />
          {segmentWidth ? <Animated.View style={[styles.segmentThumb, { width: segmentWidth,
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, segmentWidth] }) }] }]} /> : null}
          {(['signUp', 'signIn'] as const).map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: mode === item }}
            disabled={disabled} onPress={() => { if (mode !== item) { setTouched({}); onMode(item); } }} style={styles.segmentItem}>
            <Text style={[styles.segmentText, mode === item && styles.segmentTextActive]}>{item === 'signUp' ? 'Kayıt ol' : 'Giriş yap'}</Text>
          </Pressable>)}
        </View>

        <Rise key={mode}>
          <TravelPanel style={styles.formPanel}>
            <Text accessibilityRole="header" style={styles.formTitle}>{creating ? 'Yolculuğun burada başlıyor' : 'Tekrar hoş geldin'}</Text>
            <Text style={styles.formLead}>{creating ? 'Kaydettiğin yerler, rotaların ve pasaportun hep seninle.' : 'Kayıtlı yerlerine ve rotalarına kaldığın yerden dön.'}</Text>

            <View style={styles.fields}>
              {creating ? <Field label="Adın" icon="person-outline" value={name} editable={!disabled} onChangeText={change(setName)}
                onBlur={() => setTouched((value) => ({ ...value, name: true }))}
                hint={touched.name && !nameOk ? 'Adını yaz (en az 2 harf).' : undefined} valid={nameOk}
                autoCapitalize="words" textContentType="name" autoComplete="name" returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()} /> : null}
              <Field inputRef={emailRef} label="E-posta" icon="mail-outline" value={email} editable={!disabled} onChangeText={change(setEmail)}
                onBlur={() => setTouched((value) => ({ ...value, email: true }))}
                hint={touched.email && email && !emailOk ? 'E-posta adresi eksik ya da hatalı görünüyor.' : undefined} valid={emailOk}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType={creating ? 'username' : 'emailAddress'}
                autoComplete="email" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
              <Field inputRef={passwordRef} label="Şifre" icon="lock-closed-outline" value={password} editable={!disabled} onChangeText={change(setPassword)}
                onBlur={() => setTouched((value) => ({ ...value, password: true }))}
                secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
                textContentType={creating ? 'newPassword' : 'password'} autoComplete={creating ? 'new-password' : 'current-password'}
                returnKeyType="go" onSubmitEditing={send}
                trailing={<Pressable accessibilityRole="button" accessibilityLabel={show ? 'Şifreyi gizle' : 'Şifreyi göster'} hitSlop={10} onPress={() => setShow((value) => !value)}>
                  <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={travel.muted} />
                </Pressable>} />

              {creating && !password ? <Text style={styles.passwordHint}>En az 8 karakter; büyük-küçük harf ve rakam kullanırsan daha güvenli.</Text> : null}
              {creating && password ? <View style={styles.strength}>
                <View style={styles.strengthBars}>{[1, 2, 3].map((level) => <View key={level}
                  style={[styles.strengthBar, { backgroundColor: password && strength >= level ? strengthColor : travel.line }]} />)}</View>
                {password ? <Text style={[styles.strengthLabel, { color: strengthColor }]}>{strengthLabel}</Text> : null}
                <View style={styles.rules}>{rules.map((rule) => <View key={rule.label} style={styles.rule2}>
                  <Ionicons name={rule.ok ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={rule.ok ? travel.ink : travel.muted} />
                  <Text style={[styles.ruleText, rule.ok && styles.ruleOk]}>{rule.label}</Text>
                </View>)}</View>
              </View> : creating ? null : <Pressable accessibilityRole="button" onPress={() => Alert.alert('Şifre sıfırlama',
                'Hesabın bu cihazda saklandığı için şifre sunucudan sıfırlanamaz. Yeni bir hesap açabilir ya da Apple ile giriş yapabilirsin.')}
                style={styles.forgot} hitSlop={6}>
                <Text style={styles.link}>Şifremi unuttum</Text>
              </Pressable>}
            </View>

            {creating ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} disabled={disabled}
              accessibilityLabel="Kullanım koşullarını ve gizlilik ilkelerini okudum, kabul ediyorum"
              onPress={() => { haptics.selection(); setAgreed((value) => !value); onClearError(); }} style={styles.consent}>
              <View style={[styles.checkbox, agreed && styles.checkboxOn, touched.name && !agreed && styles.checkboxMissing]}>
                {agreed ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
              </View>
              <Text style={styles.consentText}><LegalLink kind="terms" /> ve <LegalLink kind="privacy" /> okudum, kabul ediyorum.</Text>
            </Pressable> : null}

            {appleAvailable ? <>
              <View style={styles.divider}><View style={styles.rule} /><Text style={styles.dividerText}>ya da</Text><View style={styles.rule} /></View>
              <AppleButton disabled={disabled} busy={busy === 'apple'} onPress={onApple} />
            </> : null}

            <View style={styles.trust}>
              <Ionicons name="shield-checkmark-outline" size={15} color={travel.muted} />
              <Text style={styles.trustText}>Bilgilerin yalnızca bu cihazda tutulur, hiçbir sunucuya gönderilmez.</Text>
            </View>
          </TravelPanel>
        </Rise>
      </ScrollView>
      {/* Ana düğme klavyenin üstünde sabit: uzun formda kaydırmadan gönderilebilir. */}
      <View style={styles.formFooter}>
        <TravelMaterial radius={26} />
        {error ? <ErrorBanner error={error} /> : null}
        <PrimaryButton title={creating ? 'Hesabımı oluştur' : 'Giriş yap'} icon="arrow-forward" busy={busy === mode}
          disabled={disabled} dim={!ready} onPress={send} />
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

/* ───────────────────────── Parçalar ───────────────────────── */

function Field({ label, icon, inputRef, trailing, hint, valid, onFocus, onBlur, ...props }: TextInputProps & {
  label: string; icon: ComponentProps<typeof Ionicons>['name']; inputRef?: Ref<ComponentRef<typeof TextInput>>;
  trailing?: ReactNode; hint?: string; valid?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const invalid = Boolean(hint);
  return <View>
    <Text style={styles.fieldLabel}>{label}</Text>
    <View style={[styles.field, focused && styles.fieldFocused, invalid && styles.fieldInvalid]}>
      <Ionicons name={icon} size={19} color={invalid ? travel.muted : focused ? travel.ink : travel.muted} />
      <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor={travel.faint} style={styles.input}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }} {...props} />
      {trailing ?? (valid && props.value ? <Ionicons name="checkmark-circle" size={19} color="#4F2C8D" /> : null)}
    </View>
    {hint ? <Text accessibilityLiveRegion="polite" style={styles.hint}>{hint}</Text> : null}
  </View>;
}

function ErrorBanner({ error }: { error: string }) {
  return <Rise><View accessibilityRole="alert" style={styles.error}>
    <Ionicons name="alert-circle" size={18} color={travel.muted} />
    <Text style={styles.errorText}>{error}</Text>
  </View></Rise>;
}

function AppleButton({ disabled, busy, onPress, light }: { disabled: boolean; busy: boolean; onPress: () => void; light?: boolean }) {
  if (busy) return <View style={[styles.appleBusy, light && styles.appleBusyLight]}><ActivityIndicator color={light ? '#000000' : '#FFFFFF'} /></View>;
  // Apple'ın kendi düğmesi (Sign in with Apple kuralları). Açık zeminde çerçeveli beyaz.
  return <View pointerEvents={disabled ? 'none' : 'auto'} style={disabled && styles.dimmed}>
    <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={light ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={28} style={styles.apple} onPress={onPress} />
  </View>;
}

const legalUrls = {
  terms: process.env.EXPO_PUBLIC_VEYORA_TERMS_URL,
  privacy: process.env.EXPO_PUBLIC_VEYORA_PRIVACY_URL,
};
const legalSummary = {
  terms: ['Kullanım koşulları', 'Veyora gezi planlama ve keşif uygulamasıdır. Harita, rota ve yer bilgileri OpenStreetMap, Wikidata ve '
    + 'açık rota servislerinden gelir; yolda trafik kurallarına ve tabelalara uy. Rota ve hız sınırı bilgileri yol gösterir, '
    + 'kesinlik garanti etmez.'],
  privacy: ['Gizlilik', 'Hesabın, şifrenin özeti ve bütün kayıtların yalnızca bu cihazda saklanır; Veyora sunucusu yoktur. Harita ve '
    + 'rota için konumun yalnızca rota servislerine (OSRM, Valhalla) ve yer aramaya (Photon) gönderilir, hesabınla eşleştirilmez.'],
} as const;

/** Metin içi koşul / gizlilik bağlantısı: adres tanımlıysa açar, değilse kısa özeti gösterir. */
function LegalLink({ kind, light, label: custom }: { kind: 'terms' | 'privacy'; light?: boolean; label?: string }) {
  const label = custom ?? (kind === 'terms' ? 'kullanım koşullarını' : 'gizlilik ilkelerini');
  const open = () => {
    const url = legalUrls[kind];
    if (url) { void Linking.openURL(url).catch(() => undefined); return; }
    Alert.alert(legalSummary[kind][0], legalSummary[kind][1]);
  };
  return <Text accessibilityRole="link" onPress={open} style={[styles.legalLink, light && styles.legalLinkLight]}>{label}</Text>;
}

function PrimaryButton({ title, icon, onPress, busy, disabled, dim, variant }: {
  title: string; icon: ComponentProps<typeof Ionicons>['name']; onPress: () => void; busy?: boolean; disabled?: boolean; dim?: boolean;
  /** Koyu zeminde altın düğme (karşılama ekranı). */
  variant?: 'gold';
}) {
  const gold = variant === 'gold';
  const ink = gold ? travel.ink : '#FFFFFF';
  return <SpringPressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || dim), busy: Boolean(busy) }} disabled={disabled}
    onPress={onPress} style={[styles.primary, gold && styles.primaryGold, (disabled || dim) && !busy && styles.dimmed]}>
    <TravelMaterial radius={26} dark={!gold} />
    {busy ? <ActivityIndicator color={ink} /> : <>
      <Text style={[styles.primaryText, { color: ink }]}>{title}</Text>
      <Ionicons name={icon} size={18} color={ink} />
    </>}
  </SpringPressable>;
}

const green = travel.ink;
const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  welcome: { flex: 1, backgroundColor: travel.background },
  welcomePage: { width: '100%', maxWidth: 520, flexGrow: 1, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 20, paddingBottom: 16 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'flex-start' },
  brandIcon: { width: 52, height: 52, resizeMode: 'contain', borderRadius: 14 },
  wordmarkText: { fontSize: 38, lineHeight: 44, fontWeight: '800', color: travel.ink, letterSpacing: -1.2 },
  // Fotoğraf alanı: ekran kenarlarına taşar (sayfa boşluğu 24, fotoğraf 14).
  blobArea: { marginHorizontal: -10, marginTop: 14, alignItems: 'center', justifyContent: 'center' },
  blobGlow: { position: 'absolute', backgroundColor: '#E6DCFA', transform: [{ rotate: '-11deg' }, { translateX: 6 }, { translateY: -10 }, { scale: 1.04 }] },
  blobShadow: { transform: [{ rotate: '-4deg' }], shadowColor: '#7B4DE0', shadowOpacity: 0.22, shadowRadius: 26, shadowOffset: { width: 0, height: 14 }, elevation: 8 },
  blob: { overflow: 'hidden', backgroundColor: '#D9CFEA' },
  // Fotoğraf eğimi geri alınır (yatay kalsın) ve köşeler boş kalmasın diye büyütülür.
  blobImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', transform: [{ rotate: '4deg' }, { scale: 1.16 }] },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18, marginBottom: 22 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#D9CFEA' },
  dotActive: { width: 30, backgroundColor: travel.pine },
  welcomeTitle: { fontSize: 40, lineHeight: 46, fontWeight: '800', color: travel.ink, letterSpacing: -1.1 },
  welcomeTitleAccent: { color: travel.pine },
  welcomeLead: { color: travel.muted, fontSize: 17, lineHeight: 24, marginTop: 12 },
  welcomeActions: { gap: 12, marginTop: 28 },
  createButton: { minHeight: 58, borderRadius: 29, borderCurve: 'continuous', backgroundColor: travel.pine, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#522AA2', shadowOpacity: 0.28, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  createText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  createArrow: { position: 'absolute', right: 24 },
  signInButton: { minHeight: 58, borderRadius: 29, borderCurve: 'continuous', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: travel.line, shadowColor: '#1C1035', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  signInText: { color: travel.ink, fontSize: 18, fontWeight: '700' },
  welcomeLegal: { color: travel.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 24 },
  legalLink: { color: travel.pine, fontWeight: '700' },
  photoCredit: { color: travel.faint, fontSize: 11, lineHeight: 15, textAlign: 'center', marginTop: 10 },
  legalLinkLight: { color: '#FFFFFF' },
  primaryGold: { backgroundColor: travel.subtle, shadowColor: '#000000' },
  appleBusyLight: { backgroundColor: '#FFFFFF' },
  // Form eklemeleri
  passwordHint: { color: travel.muted, fontSize: 12.5, lineHeight: 17 },
  consent: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4, marginBottom: spacing.sm },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: travel.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn: { backgroundColor: travel.ink, borderColor: travel.ink },
  checkboxMissing: { borderColor: travel.muted },
  consentText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 20 },
  trust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.md },
  trustText: { color: travel.muted, fontSize: 12.5, flexShrink: 1 },
  formFooter: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.sm, gap: spacing.xs },
  link: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 22, marginBottom: 14 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: travel.line },
  dividerText: { color: travel.muted, fontSize: 14, fontWeight: '500' },
  // Butonlar
  primary: { minHeight: 52, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 26, backgroundColor: travel.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
     },
  primaryText: { color: '#FFFFFF', fontSize: 16, flexShrink: 1, textAlign: 'center', fontWeight: '700' },
  apple: { width: '100%', height: 56 },
  appleBusy: { height: 56, borderRadius: 28, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
  // Form
  formScreen: { flex: 1, backgroundColor: travel.mint },
  formHeader: { width: '100%', maxWidth: 520, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: 4 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  headerBrand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerIcon: { width: 26, height: 26, resizeMode: 'contain', borderRadius: 8 },
  headerWord: { color: travel.ink, fontWeight: '800', fontSize: 17 },
  formScroll: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: spacing.lg, gap: spacing.sm },
  formPanel: { borderRadius: 27, padding: 14 },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 25, marginTop: spacing.xs },
  segmentThumb: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 22, backgroundColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segmentItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  segmentText: { color: travel.muted, fontSize: 15, fontWeight: '700' },
  segmentTextActive: { color: travel.ink },
  formTitle: { color: travel.ink, fontWeight: '800', fontSize: 28, lineHeight: 33, letterSpacing: -0.5, marginTop: spacing.sm },
  formLead: { color: travel.muted, fontSize: 15, lineHeight: 21, marginTop: 4 },
  fields: { gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  fieldLabel: { color: travel.ink, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, borderRadius: 16,
    borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFFB3' },
  fieldFocused: { borderColor: travel.ink },
  fieldInvalid: { borderColor: travel.muted },
  input: { flex: 1, color: travel.ink, fontSize: 16, paddingVertical: 12 },
  hint: { color: travel.muted, fontSize: 12.5, marginTop: 5, fontWeight: '600' },
  strength: { gap: 8, marginTop: 2 },
  strengthBars: { flexDirection: 'row', gap: 6 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 12.5, fontWeight: '700' },
  rules: { gap: 5 },
  rule2: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  ruleText: { color: travel.muted, fontSize: 13 },
  ruleOk: { color: green, fontWeight: '600' },
  forgot: { alignSelf: 'flex-end', paddingVertical: 4 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: spacing.sm, borderRadius: 14, backgroundColor: travel.subtle, marginBottom: spacing.sm },
  errorText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
});
