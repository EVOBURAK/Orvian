import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, BackHandler, Easing, Image, Keyboard, KeyboardAvoidingView, Linking, PanResponder, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rise, SpringPressable, useReduceMotion } from '../../components/motion';
import { isValidEmail, passwordStrength, useAuth } from '../../context/AuthContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import { downloadGooglePhoto } from '../../services/googleSignIn';
import { haptics } from '../../services/haptics';
import { spacing } from '../../theme';
import { TravelMaterial, TravelPanel, TravelTabs, travel } from '../../components/TravelUI';
import { brandWordmark } from '../../data/entryArtwork';
import { openLegal } from '../../components/LegalSheet';

type Mode = 'signUp' | 'signIn';
type Busy = Mode | 'apple' | 'google' | 'reset';

export function AuthFlow() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [emailDraft, setEmailDraft] = useState('');
  /** Şifre sıfırlama ekranı açıksa başlangıç e-postası. */
  const [resetEmail, setResetEmail] = useState<string>();
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState('');
  const pending = useRef(false);
  const { appleAvailable, googleAvailable, signInWithApple, signInWithGoogle, signUpWithEmail, signInWithEmail, requestPasswordReset, resetPassword } = useAuth();
  const { updateProfile, profilePhotoUri } = useDiscovery();

  const goBack = useCallback(() => {
    if (pending.current) return;
    Keyboard.dismiss();
    haptics.selection();
    setError('');
    if (resetEmail !== undefined) setResetEmail(undefined);
    else { setMode(null); setEmailDraft(''); }
  }, [resetEmail]);

  useEffect(() => {
    if (Platform.OS !== 'android' || (!mode && resetEmail === undefined)) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { goBack(); return true; });
    return () => back.remove();
  }, [goBack, mode, resetEmail]);

  async function run(operation: Busy, task: () => Promise<void>): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setBusy(operation);
    setError('');
    try {
      await task();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'İşlem tamamlanamadı. Tekrar dene.');
      haptics.error();
      return false;
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  const social = (provider: 'apple' | 'google') => run(provider, async () => {
    const account = await (provider === 'apple' ? signInWithApple() : signInWithGoogle());
    if (!account) return;
    if (account.name && account.name !== 'Gezgin') updateProfile({ name: account.name });
    // Google profil fotoğrafı: profilde fotoğraf yoksa arka planda indirilip profile konur.
    if (provider === 'google' && account.photo && !profilePhotoUri) {
      void downloadGooglePhoto(account.photo).then((uri) => { if (uri) updateProfile({ photoUri: uri }); });
    }
    haptics.success();
  });
  const onApple = appleAvailable ? () => { void social('apple'); } : undefined;
  const onGoogle = googleAvailable ? () => { void social('google'); } : undefined;

  const submit = (current: Mode, fields: { name: string; email: string; password: string }) => run(current, async () => {
    const account = current === 'signUp'
      ? await signUpWithEmail({ name: fields.name.trim(), email: fields.email, password: fields.password })
      : await signInWithEmail(fields.email, fields.password);
    updateProfile({ name: account.name });
    haptics.success();
  });

  if (resetEmail !== undefined) {
    return <ResetScreen initialEmail={resetEmail} busy={busy === 'reset'} error={error}
      onBack={goBack}
      onClearError={() => { if (error) setError(''); }}
      onRequest={(email) => run('reset', async () => { await requestPasswordReset(email); haptics.success(); })}
      onReset={(email, code, password) => run('reset', async () => {
        const account = await resetPassword(email, code, password);
        updateProfile({ name: account.name });
        haptics.success();
      })} />;
  }
  if (mode) {
    return <EmailScreen mode={mode} initialEmail={emailDraft} busy={busy} error={error}
      onForgot={(email) => { if (!pending.current) { Keyboard.dismiss(); haptics.selection(); setError(''); setEmailDraft(email); setResetEmail(email); } }}
      onMode={(next) => { if (!pending.current) { setError(''); setMode(next); } }}
      onBack={goBack}
      onClearError={() => { if (error) setError(''); }}
      onApple={onApple} onGoogle={onGoogle}
      onSubmit={(fields) => { void submit(mode, fields); }} />;
  }
  return <Welcome onEmail={(next) => { if (!pending.current) { haptics.selection(); setError(''); setMode(next); } }} />;
}

/* ───────────────────────── Karşılama ───────────────────────── */

const welcomeScenes = [
  { image: require('../../../assets/experience/orvian-entry-lycian.webp'), place: 'Likya Yolu', region: 'Muğla' },
  { image: require('../../../assets/experience/entry-istanbul.webp'), place: 'İstanbul Boğazı', region: 'İstanbul' },
  { image: require('../../../assets/experience/entry-bafa.webp'), place: 'Bafa Gölü', region: 'Aydın · Muğla' },
];
const sceneDuration = 2_800;
const authModes = ['signUp', 'signIn'] as const;
const authModeLabels = { signUp: 'Kayıt ol', signIn: 'Giriş yap' };

function Welcome({ onEmail }: { onEmail: (mode: Mode) => void }) {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, right, bottom, left } = useSafeAreaInsets();
  const availableHeight = height - top - bottom;
  const safeWidth = width - left - right;
  const compact = availableHeight < 735 || safeWidth < 365;
  const canScroll = availableHeight < 540 || fontScale > 1.25;
  const artworkHeight = Math.round(Math.max(126, Math.min(safeWidth * 0.69, availableHeight - (compact ? 360 : 426), 306)));

  const content = <View style={[styles.welcomePage, compact && styles.welcomePageCompact]}>
    <Rise style={styles.welcomeHeader}>
      <Image source={brandWordmark} style={styles.wordmark} resizeMode="contain" accessible accessibilityLabel="Orvian" />
    </Rise>

    <WelcomeCarousel height={artworkHeight} />

    <Rise delay={80} style={styles.welcomeCopy}>
      <Text accessibilityRole="header" style={[styles.welcomeTitle, compact && styles.welcomeTitleCompact]}>
        Keşfet, planla,{'\n'}<Text style={styles.welcomeTitleAccent}>yola çık.</Text>
      </Text>
      <Text style={styles.welcomeLead}>Yeni yerler bul, rotanı oluştur ve gezilerini kaydet.</Text>
    </Rise>

    <Rise delay={150} style={styles.welcomeActions}>
      <PrimaryButton title="Hesap oluştur" compact={compact} onPress={() => onEmail('signUp')} />
      <SpringPressable accessibilityRole="button" accessibilityLabel="Giriş yap" scaleTo={0.98}
        onPress={() => onEmail('signIn')} style={[styles.signInButton, compact && styles.buttonCompact]}>
        <Text style={styles.signInText}>Giriş yap</Text>
      </SpringPressable>
    </Rise>

    <View style={styles.welcomeFooter}>
      <LegalLink kind="terms" label="Kullanım Koşulları" />
      <LegalLink kind="privacy" label="Gizlilik Politikası" />
    </View>
  </View>;

  return <SafeAreaView style={styles.welcome} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <AuthBackground glow />
    {canScroll ? <ScrollView contentContainerStyle={styles.welcomeScroll} showsVerticalScrollIndicator={false}>{content}</ScrollView> : content}
  </SafeAreaView>;
}

function WelcomeCarousel({ height }: { height: number }) {
  const reduce = useReduceMotion();
  const [playing, setPlaying] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const [screenReader, setScreenReader] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [scene, setScene] = useState({ index: 0, direction: 1 });
  const previous = useRef(0);
  const playbackRun = useRef(0);
  const remaining = useRef(sceneDuration);
  const [progress] = useState(() => new Animated.Value(0));
  const [layers] = useState(() => welcomeScenes.map((_, index) => ({
    opacity: new Animated.Value(index === 0 ? 1 : 0), translation: new Animated.Value(0),
  })));

  const advance = useCallback((direction: number) => {
    playbackRun.current += 1;
    setScene((value) => ({ index: (value.index + direction + welcomeScenes.length) % welcomeScenes.length, direction }));
  }, []);
  const togglePlayback = useCallback(() => {
    playbackRun.current += 1;
    setPlaying((value) => !value);
  }, []);

  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5,
    onPanResponderGrant: () => setDragging(true),
    onPanResponderTerminate: () => setDragging(false),
    onPanResponderRelease: (_, { dx }) => {
      setDragging(false);
      if (Math.abs(dx) < 34) return;
      haptics.selection();
      advance(dx < 0 ? 1 : -1);
    },
  }), [advance]);

  useEffect(() => {
    let alive = true;
    let readerChanged = false;
    const state = AppState.addEventListener('change', (next) => setForeground(next === 'active'));
    const reader = AccessibilityInfo.addEventListener('screenReaderChanged', (value) => { readerChanged = true; setScreenReader(value); });
    void AccessibilityInfo.isScreenReaderEnabled().then((value) => { if (alive && !readerChanged) setScreenReader(value); }).catch(() => undefined);
    return () => { alive = false; state.remove(); reader.remove(); };
  }, []);

  const motionAllowed = !reduce && !screenReader;
  const autoplay = motionAllowed && playing && foreground && !dragging;
  useEffect(() => {
    remaining.current = sceneDuration;
    progress.setValue(0);
  }, [progress, scene]);

  useEffect(() => {
    if (!autoplay) return;
    const run = ++playbackRun.current;
    const duration = remaining.current;
    const started = performance.now();
    progress.setValue(1 - duration / sceneDuration);
    const playback = Animated.timing(progress, {
      toValue: 1, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    playback.start(({ finished }) => {
      if (finished && playbackRun.current === run) advance(1);
    });
    return () => {
      if (playbackRun.current === run) playbackRun.current += 1;
      playback.stop();
      remaining.current = Math.max(0, duration - (performance.now() - started));
    };
  }, [advance, autoplay, progress, scene]);

  useEffect(() => {
    const outgoing = previous.current;
    previous.current = scene.index;
    if (!motionAllowed || outgoing === scene.index) {
      layers.forEach(({ opacity, translation }, index) => {
        opacity.setValue(index === scene.index ? 1 : 0);
        translation.setValue(0);
      });
      return;
    }

    layers[scene.index].translation.setValue(scene.direction * 32);
    const timing = { duration: 320, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false };
    const transition = Animated.parallel(layers.flatMap(({ opacity, translation }, index) => [
      Animated.timing(opacity, { ...timing, delay: index === outgoing ? 24 : 0, toValue: index === scene.index ? 1 : 0 }),
      Animated.timing(translation, { ...timing, toValue: index === outgoing ? -scene.direction * 22 : 0 }),
    ]));
    transition.start();
    return () => transition.stop();
  }, [layers, motionAllowed, scene]);

  const current = welcomeScenes[scene.index];
  return <View style={[styles.hero, { height }]}>
    <View style={StyleSheet.absoluteFill} {...swipe.panHandlers} accessible accessibilityRole="image" accessibilityLabel={current.place + ', ' + current.region}>
      {welcomeScenes.map((item, index) => {
        const { opacity, translation } = layers[index];
        return <Animated.View pointerEvents="none" key={item.place} style={[StyleSheet.absoluteFill, {
          opacity, transform: [{ translateX: translation }],
        }]}>
          <Image source={item.image} resizeMode="cover" accessible={false} fadeDuration={0} style={styles.heroImage} />
        </Animated.View>;
      })}
      <LinearGradient pointerEvents="none" colors={['#21123200', '#21123221', '#180F23DB']} locations={[0.4, 0.66, 1]} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.heroCaption} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={styles.heroPlace} numberOfLines={1}>{current.place}</Text>
        <View style={styles.heroRegion}>
          <Ionicons name="location-outline" color="#FFFFFF" size={14} />
          <Text style={styles.heroRegionText} numberOfLines={1}>{current.region}</Text>
        </View>
      </View>
    </View>
    <Pressable style={styles.dots} accessibilityRole="adjustable" accessibilityLabel="Karşılama görselleri"
      accessibilityValue={{ now: scene.index + 1, min: 1, max: welcomeScenes.length, text: current.place }}
      accessibilityActions={[
        { name: 'increment', label: 'Sonraki görsel' }, { name: 'decrement', label: 'Önceki görsel' },
        ...(motionAllowed ? [{ name: 'togglePlayback', label: playing ? 'Otomatik geçişi duraklat' : 'Otomatik geçişi başlat' }] : []),
      ]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === 'togglePlayback') { togglePlayback(); return; }
        advance(actionName === 'increment' ? 1 : -1);
      }}
      onLongPress={motionAllowed ? togglePlayback : undefined}
      onPress={() => { haptics.selection(); advance(1); }}>
      {welcomeScenes.map((item, index) => {
        const selected = index === scene.index;
        return <View key={item.place} style={[styles.dot, selected && styles.dotActive, selected && !motionAllowed && styles.dotStatic]}>
          {selected && motionAllowed ? <Animated.View pointerEvents="none"
            style={[styles.dotFill, { transform: [{ scaleX: progress }] }]} /> : null}
        </View>;
      })}
    </Pressable>
  </View>;
}

const googleIcon = require('../../../assets/experience/auth-google-g.png');

function AuthBackground({ glow }: { glow?: boolean }) {
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    if (!glow || reduce) { progress.setValue(1); return; }
    progress.setValue(0);
    const entrance = Animated.timing(progress, { toValue: 1, duration: 1_100, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false });
    entrance.start();
    return () => entrance.stop();
  }, [glow, progress, reduce]);

  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <LinearGradient colors={['#ECE6FA', '#F8F4FE', '#F6F2FD']} locations={[0, 0.55, 1]}
      start={{ x: 0.12, y: 0 }} end={{ x: 0.86, y: 1 }} style={StyleSheet.absoluteFill} />
    {glow ? <Animated.View style={[StyleSheet.absoluteFill, {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [34, 0] }) }],
    }]}>
      <LinearGradient colors={['#C8ADF078', '#E1C8F735', '#F5EDFC00']} locations={[0, 0.37, 0.86]}
        start={{ x: 1, y: 0.18 }} end={{ x: 0, y: 0.58 }} style={StyleSheet.absoluteFill} />
    </Animated.View> : null}
  </View>;
}

/** Şifremi unuttum: e-postaya 6 haneli kod gider, kod + yeni şifreyle oturum açılır. */
function ResetScreen({ initialEmail, busy, error, onBack, onClearError, onRequest, onReset }: {
  initialEmail: string; busy: boolean; error: string; onBack: () => void; onClearError: () => void;
  onRequest: (email: string) => Promise<boolean>; onReset: (email: string, code: string, password: string) => Promise<boolean>;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const emailOk = isValidEmail(email);
  const ready = sent ? code.length === 6 && password.length >= 8 : emailOk;

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const request = async () => {
    if (!emailOk || busy) { haptics.error(); return; }
    if (!(await onRequest(email.trim()))) return;
    setSent(true);
    setCooldown(45);
  };
  const send = () => {
    if (!ready || busy) { haptics.error(); return; }
    if (!sent) { void request(); return; }
    void onReset(email.trim(), code, password);
  };
  const change = (setter: (value: string) => void) => (value: string) => { setter(value); onClearError(); };

  return <SafeAreaView style={styles.formScreen} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <AuthBackground />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Geri" disabled={busy} onPress={onBack} style={styles.back}>
          <TravelMaterial radius={22} floating />
          <Ionicons name="chevron-back" size={22} color={travel.ink} />
        </Pressable>
        <Image source={brandWordmark} style={styles.headerBrand} resizeMode="contain" accessible accessibilityLabel="Orvian" />
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
        <Rise key={sent ? 'code' : 'email'}>
          <TravelPanel style={styles.formPanel}>
            <Text accessibilityRole="header" style={styles.formTitle}>{sent ? 'Kodu yaz' : 'Şifreni sıfırla'}</Text>
            <Text style={styles.formLead}>{sent
              ? email.trim() + ' adresine 6 haneli bir kod gönderdik. Gelmediyse istenmeyen klasörüne bak.'
              : 'Hesabının e-postasını yaz, sana bir kod gönderelim.'}</Text>
            <View style={styles.fields}>
              {sent ? <>
                <Field label="Kod" icon="keypad-outline" value={code} editable={!busy}
                  onChangeText={change((value) => setCode(value.replace(/\D/g, '').slice(0, 6)))}
                  keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6}
                  returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
                <Field inputRef={passwordRef} label="Yeni şifre" icon="lock-closed-outline" value={password} editable={!busy}
                  onChangeText={change(setPassword)} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
                  textContentType="newPassword" autoComplete="new-password" returnKeyType="go" onSubmitEditing={send}
                  hint={password && password.length < 8 ? 'En az 8 karakter.' : undefined}
                  trailing={<Pressable accessibilityRole="button" accessibilityLabel={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    disabled={busy} onPress={() => setShow((value) => !value)} style={styles.eyeButton}>
                    <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={travel.muted} />
                  </Pressable>} />
                <Pressable accessibilityRole="button" disabled={busy || cooldown > 0} onPress={() => { void request(); }} style={styles.forgot} hitSlop={6}>
                  <Text style={[styles.link, cooldown > 0 && { color: travel.muted }]}>{cooldown > 0 ? `Kodu tekrar gönder (${cooldown})` : 'Kodu tekrar gönder'}</Text>
                </Pressable>
              </> : <Field label="E-posta" icon="mail-outline" value={email} editable={!busy} onChangeText={change(setEmail)}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress"
                autoComplete="email" returnKeyType="send" onSubmitEditing={send} valid={emailOk} />}
            </View>
          </TravelPanel>
        </Rise>
      </ScrollView>
      <View style={styles.formFooter}>
        <TravelMaterial radius={29} floating />
        {error ? <ErrorBanner error={error} /> : null}
        <PrimaryButton title={sent ? 'Şifreyi değiştir ve giriş yap' : 'Kod gönder'} busy={busy} disabled={busy} dim={!ready} onPress={send} />
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function EmailScreen({ mode, initialEmail, busy, error, onMode, onBack, onClearError, onApple, onGoogle, onSubmit, onForgot }: {
  mode: Mode; initialEmail: string; busy?: Busy; error: string; onForgot: (email: string) => void;
  onMode: (mode: Mode) => void; onBack: () => void; onClearError: () => void; onApple?: () => void; onGoogle?: () => void;
  onSubmit: (fields: { name: string; email: string; password: string }) => void;
}) {
  const creating = mode === 'signUp';
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialEmail);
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
  const strengthColor = [travel.muted, travel.muted, '#6A4F9E', travel.pine][strength] ?? travel.muted;

  const change = (setter: (value: string) => void) => (value: string) => { setter(value); onClearError(); };
  const send = () => {
    setTouched({ name: true, email: true, password: true });
    if (!ready || disabled) { haptics.error(); return; }
    Keyboard.dismiss();
    onSubmit({ name, email, password });
  };

  return <SafeAreaView style={styles.formScreen} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <AuthBackground glow />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Geri" disabled={disabled} onPress={onBack} style={styles.back}>
          <TravelMaterial radius={22} floating />
          <Ionicons name="chevron-back" size={22} color={travel.ink} />
        </Pressable>
        <Image source={brandWordmark} style={styles.headerBrand} resizeMode="contain" accessible accessibilityLabel="Orvian" />
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
        <TravelTabs values={authModes} labels={authModeLabels} value={mode} disabled={disabled} onChange={(next) => {
          if (mode === next) return;
          Keyboard.dismiss();
          setTouched({});
          onMode(next);
        }} />

        <Rise key={mode} style={styles.formBody}>
          <View style={styles.formHeading}>
            <Text accessibilityRole="header" style={styles.formTitle}>{creating ? 'İlk rotanı çiz' : 'Tekrar hoş geldin'}</Text>
            <Text style={styles.formLead}>{creating ? 'Yerleri kaydetmek ve gezi planı oluşturmak için hesabını aç.' : 'Kaydettiğin yerlere ve gezi planlarına dön.'}</Text>
          </View>
          <TravelPanel style={styles.formPanel}>

            <View style={styles.fields}>
              {creating ? <Field label="Adın" icon="person-outline" value={name} editable={!disabled} onChangeText={change(setName)}
                onBlur={() => setTouched((value) => ({ ...value, name: true }))}
                hint={touched.name && !nameOk ? 'Adını yaz (en az 2 harf).' : undefined} valid={nameOk}
                autoCapitalize="words" textContentType="name" autoComplete="name" returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()} /> : null}
              <Field inputRef={emailRef} label="E-posta" icon="mail-outline" value={email} editable={!disabled} onChangeText={change(setEmail)}
                onBlur={() => setTouched((value) => ({ ...value, email: true }))}
                hint={touched.email && !emailOk ? email ? 'E-posta adresini kontrol et.' : 'E-posta adresini yaz.' : undefined} valid={emailOk}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType={creating ? 'username' : 'emailAddress'}
                autoComplete="email" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
              <Field inputRef={passwordRef} label="Şifre" icon="lock-closed-outline" value={password} editable={!disabled} onChangeText={change(setPassword)}
                hint={touched.password ? creating && password.length < 8 ? 'En az 8 karakter yaz.' : !password ? 'Şifreni yaz.' : undefined : undefined}
                onBlur={() => setTouched((value) => ({ ...value, password: true }))}
                secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
                textContentType={creating ? 'newPassword' : 'password'} autoComplete={creating ? 'new-password' : 'current-password'}
                returnKeyType="go" onSubmitEditing={send}
                trailing={<Pressable accessibilityRole="button" accessibilityLabel={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
                  disabled={disabled} onPress={() => setShow((value) => !value)} style={styles.eyeButton}>
                  <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={travel.muted} />
                </Pressable>} />

              {creating && !password ? <Text style={styles.passwordHint}>En az 8 karakter. Büyük ve küçük harflerle rakam kullanabilirsin.</Text> : null}
              {creating && password ? <View style={styles.strength}>
                <View style={styles.strengthBars}>{[1, 2, 3].map((level) => <View key={level}
                  style={[styles.strengthBar, { backgroundColor: password && strength >= level ? strengthColor : travel.line }]} />)}</View>
                {password ? <Text style={[styles.strengthLabel, { color: strengthColor }]}>{strengthLabel}</Text> : null}
                <View style={styles.rules}>{rules.map((rule) => <View key={rule.label} style={styles.rule2}>
                  <Ionicons name={rule.ok ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={rule.ok ? travel.ink : travel.muted} />
                  <Text style={[styles.ruleText, rule.ok && styles.ruleOk]}>{rule.label}</Text>
                </View>)}</View>
              </View> : creating ? null : <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onForgot(email.trim())}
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

            {onApple || onGoogle ? <>
              <View style={styles.divider}><View style={styles.rule} /><Text style={styles.dividerText}>ya da</Text><View style={styles.rule} /></View>
              {onApple ? <AppleButton disabled={disabled} busy={busy === 'apple'} onPress={onApple} /> : null}
              {onGoogle ? <GoogleButton disabled={disabled} busy={busy === 'google'} onPress={onGoogle} /> : null}
            </> : null}

          </TravelPanel>
        </Rise>
      </ScrollView>
      {/* Ana düğme klavyenin üstünde sabit: uzun formda kaydırmadan gönderilebilir. */}
      <View style={styles.formFooter}>
        <TravelMaterial radius={29} floating />
        {error ? <ErrorBanner error={error} /> : null}
        <PrimaryButton title={creating ? 'Hesabımı oluştur' : 'Giriş yap'} busy={busy === mode}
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

function AppleButton({ disabled, busy, onPress }: { disabled: boolean; busy: boolean; onPress: () => void }) {
  if (busy) return <View style={styles.appleBusy} accessibilityState={{ busy }}><ActivityIndicator color={travel.ink} /></View>;
  return <View pointerEvents={disabled ? 'none' : 'auto'} style={disabled && styles.dimmed}>
    <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE} cornerRadius={25} style={styles.apple} onPress={onPress} />
  </View>;
}

/**
 * Google marka kurallarına uygun "Google ile devam et" düğmesi (açık tema): beyaz zemin, #747775 1 px çerçeve,
 * #1F1F1F yazı, solda standart dört renkli G (20 pt), logo ile yazı arasında 10 pt. Logo ve yazı değiştirilmez.
 */
function GoogleButton({ disabled, busy, onPress }: { disabled: boolean; busy: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Google ile devam et" accessibilityState={{ disabled, busy }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.googleButton, pressed && styles.googlePressed, disabled && !busy && styles.dimmed]}>
    {busy ? <ActivityIndicator color="#1F1F1F" /> : <>
      <Image source={googleIcon} resizeMode="contain" accessible={false} style={styles.googleMark} />
      <Text maxFontSizeMultiplier={1.6} style={styles.googleText}>Google ile devam et</Text>
    </>}
  </Pressable>;
}

/** Metin içi koşul / gizlilik bağlantısı: uygulama içindeki tam metni açar. */
function LegalLink({ kind, label: custom }: { kind: 'terms' | 'privacy'; label?: string }) {
  const label = custom ?? (kind === 'terms' ? 'kullanım koşullarını' : 'gizlilik ilkelerini');
  // Tam metin uygulama içinde (src/data/legal.ts, LegalSheet).
  const open = () => openLegal(kind);
  return <Text accessibilityRole="link" onPress={open} style={styles.legalLink}>{label}</Text>;
}

function PrimaryButton({ title, onPress, busy, disabled, dim, compact }: {
  title: string; onPress: () => void; busy?: boolean; disabled?: boolean; dim?: boolean; compact?: boolean;
}) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled, busy }} disabled={disabled}
    onPress={onPress} scaleTo={0.98} style={[styles.primary, compact && styles.buttonCompact, (disabled || dim) && !busy && styles.dimmed]}>
    <LinearGradient pointerEvents="none" colors={['#6135B5', '#4B2799']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[StyleSheet.absoluteFill, styles.primaryShape, compact && styles.primaryShapeCompact]} />
    {busy ? <ActivityIndicator color="#FFFFFF" /> : <>
      <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.primaryText}>{title}</Text>
      <Ionicons name="arrow-forward" size={20} color="#FFFFFF" style={styles.primaryArrow} />
    </>}
  </SpringPressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  welcome: { flex: 1, backgroundColor: travel.background },
  welcomeScroll: { flexGrow: 1 },
  welcomePage: { width: '100%', maxWidth: 532, flexGrow: 1, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 14, paddingBottom: 10, gap: 17 },
  welcomePageCompact: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6, gap: 13 },
  welcomeHeader: { alignItems: 'flex-start' },
  wordmark: { width: 121, height: 43 },
  hero: { borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#382C50' },
  heroImage: { width: '100%', height: '100%' },
  heroCaption: { position: 'absolute', left: 16, right: 94, bottom: 13, gap: 3 },
  heroPlace: { color: '#FFFFFF', fontSize: 18, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3 },
  heroRegion: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroRegionText: { color: '#FFFFFF', flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '600' },
  dots: { position: 'absolute', bottom: 6, right: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 78, gap: 5, paddingHorizontal: 7 },
  dot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#FFFFFF70' },
  dotActive: { width: 24, backgroundColor: '#FFFFFF58', overflow: 'hidden' },
  dotStatic: { backgroundColor: '#FFFFFF' },
  dotFill: { ...StyleSheet.absoluteFill, borderRadius: 4, backgroundColor: '#FFFFFF', transformOrigin: 'left center' },
  welcomeCopy: { gap: 7, paddingHorizontal: 2 },
  welcomeTitle: { fontSize: 44, lineHeight: 47, fontWeight: '900', color: travel.ink, letterSpacing: -1.7 },
  welcomeTitleCompact: { fontSize: 36, lineHeight: 40, letterSpacing: -1.2 },
  welcomeTitleAccent: { color: travel.pine },
  welcomeLead: { color: travel.muted, fontSize: 16, lineHeight: 23, maxWidth: 374 },
  welcomeActions: { gap: 8, marginTop: 'auto' },
  signInButton: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#E0D6ED', padding: 9, boxShadow: '0px 4px 14px #48306A0A' },
  signInText: { color: travel.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  buttonCompact: { minHeight: 46, borderRadius: 23, paddingVertical: 7 },
  googleButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 50, borderRadius: 25,
    borderCurve: 'continuous', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#747775', marginTop: 10 },
  googlePressed: { backgroundColor: '#F2F2F2' },
  googleMark: { width: 20, height: 20 },
  googleText: { color: '#1F1F1F', fontSize: 16, fontWeight: '500', letterSpacing: 0.25, flexShrink: 1 },
  welcomeFooter: { minHeight: 34, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', columnGap: 17, rowGap: 5 },
  legalLink: { color: travel.pine, fontWeight: '700' },
  // Form eklemeleri
  passwordHint: { color: travel.muted, fontSize: 12.5, lineHeight: 17 },
  consent: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4, marginBottom: spacing.sm },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: travel.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn: { backgroundColor: travel.ink, borderColor: travel.ink },
  checkboxMissing: { borderColor: travel.muted },
  consentText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 20 },
  formFooter: { width: '100%', maxWidth: 498, alignSelf: 'center', padding: 7, gap: spacing.xs },
  link: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 15, marginBottom: 11 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: travel.line },
  dividerText: { color: travel.muted, fontSize: 14, fontWeight: '500' },
  // Butonlar
  primary: { minHeight: 52, paddingHorizontal: 43, paddingVertical: 10, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.pine,
    alignItems: 'center', justifyContent: 'center', boxShadow: '0px 7px 17px #532BA02E' },
  primaryShape: { borderRadius: 26, borderCurve: 'continuous' },
  primaryShapeCompact: { borderRadius: 23 },
  primaryText: { color: '#FFFFFF', fontSize: 16, flexShrink: 1, textAlign: 'center', fontWeight: '700' },
  primaryArrow: { position: 'absolute', right: 17 },
  apple: { width: '100%', height: 50 },
  appleBusy: { height: 50, borderRadius: 25, borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
  // Form
  formScreen: { flex: 1, backgroundColor: travel.background },
  formHeader: { width: '100%', maxWidth: 520, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: 4 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  headerBrand: { width: 90, height: 35 },
  formScroll: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: spacing.lg, gap: spacing.sm },
  formBody: { gap: 14 },
  formHeading: { paddingHorizontal: 3, paddingTop: 6 },
  formPanel: { borderRadius: 28, borderCurve: 'continuous', padding: 16 },
  formTitle: { color: travel.ink, fontWeight: '900', fontSize: 32, lineHeight: 37, letterSpacing: -0.75 },
  formLead: { color: travel.muted, fontSize: 15, lineHeight: 21, marginTop: 4 },
  fields: { gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.sm },
  fieldLabel: { color: travel.ink, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 13, borderRadius: 18, borderCurve: 'continuous',
    borderWidth: 1, borderColor: travel.line, backgroundColor: '#F4EEFC' },
  fieldFocused: { borderColor: travel.accent, backgroundColor: '#FFFFFF' },
  fieldInvalid: { borderColor: travel.muted },
  input: { flex: 1, color: travel.ink, fontSize: 16, paddingVertical: 12 },
  eyeButton: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', marginRight: -7 },
  hint: { color: travel.muted, fontSize: 12.5, marginTop: 5, fontWeight: '600' },
  strength: { gap: 8, marginTop: 2 },
  strengthBars: { flexDirection: 'row', gap: 6 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 12.5, fontWeight: '700' },
  rules: { gap: 5 },
  rule2: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  ruleText: { color: travel.muted, fontSize: 13 },
  ruleOk: { color: travel.ink, fontWeight: '600' },
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: spacing.sm, borderRadius: 14, backgroundColor: travel.subtle, marginBottom: spacing.sm },
  errorText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
});
