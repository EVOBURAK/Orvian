import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, Easing, Image, KeyboardAvoidingView, Linking, PanResponder, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rise, SpringPressable, useReduceMotion } from '../../components/motion';
import { isValidEmail, passwordStrength, useAuth } from '../../context/AuthContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import { haptics } from '../../services/haptics';
import { spacing } from '../../theme';
import { TravelMaterial, travel } from '../../components/TravelUI';
import { brandWordmark } from '../../data/entryArtwork';

type Mode = 'signUp' | 'signIn';
type Busy = Mode | 'apple';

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

const welcomeScenes = [
  { image: require('../../../assets/experience/entry-cappadocia-hero.webp'), place: 'Kapadokya’da gün doğumu' },
  { image: require('../../../assets/experience/entry-istanbul-hero.webp'), place: 'İstanbul Boğazı’nda akşam' },
  { image: require('../../../assets/experience/entry-bafa-hero.webp'), place: 'Bafa Gölü’nde gün doğumu' },
];
const sceneDuration = 2_800;

function Welcome({ busy, error, appleAvailable, onApple, onEmail }: {
  busy?: Busy; error: string; appleAvailable: boolean; onApple: () => void; onEmail: (mode: Mode) => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, right, bottom, left } = useSafeAreaInsets();
  const availableHeight = height - top - bottom;
  const compact = availableHeight < 735 || width - left - right < 365 || fontScale > 1.5;
  const shortScreen = availableHeight < 570 || (availableHeight < 660 && fontScale > 1.25);
  const artworkWidth = Math.min(width - left - right - 26, 500);
  const artworkHeight = Math.round(Math.max(132, Math.min(artworkWidth * 0.66, availableHeight * (compact ? 0.31 : 0.34), 314)));
  const headerTop = shortScreen ? 5 : compact ? 9 : Math.round(Math.max(13, Math.min(height * 0.083, 78) - top));
  const disabled = Boolean(busy);

  return <SafeAreaView style={styles.welcome} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <AuthBackground glow />
    <View style={[styles.welcomePage, compact && styles.welcomePageCompact, { paddingTop: headerTop }]}>
      <Rise style={styles.welcomeHeader}>
        <Image source={brandWordmark} style={[styles.wordmark, compact && styles.wordmarkCompact, shortScreen && styles.wordmarkShort]}
          resizeMode="contain" accessible accessibilityLabel="Veroya" />
      </Rise>

      <WelcomeCarousel width={artworkWidth} height={artworkHeight} busy={disabled} />

      <Rise delay={80}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={shortScreen ? 1.3 : compact ? 1.4 : 1.65}
          style={[styles.welcomeTitle, compact && styles.welcomeTitleCompact, shortScreen && styles.welcomeTitleShort]}>
          Keşfet, planla,{'\n'}<Text style={styles.welcomeTitleAccent}>yola çık.</Text>
        </Text>
        <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={[styles.welcomeLead, compact && styles.welcomeLeadCompact]}>
          {shortScreen ? 'Yeni yerler keşfet ve gezilerini planla.'
            : 'Yeni şehirler keşfet, rotanı planla,' + (compact ? ' ' : '\n') + 'seyahatlerini kaydet ve toplulukla paylaş.'}
        </Text>
      </Rise>

      <Rise delay={150} style={[styles.welcomeActions, compact && styles.welcomeActionsCompact]}>
        <PrimaryButton title="Hesap oluştur" compact={compact} disabled={disabled} onPress={() => onEmail('signUp')} />
        <SpringPressable accessibilityRole="button" accessibilityLabel="Giriş yap" accessibilityState={{ disabled }} disabled={disabled} scaleTo={0.97}
          onPress={() => onEmail('signIn')} style={[styles.signInButton, compact && styles.buttonCompact, disabled && styles.dimmed]}>
          <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.signInText}>Giriş yap</Text>
        </SpringPressable>
      </Rise>

      <Rise delay={220} style={styles.welcomeSocial}>
        <View style={[styles.welcomeDivider, compact && styles.welcomeDividerCompact]}>
          <View style={styles.rule} /><Text maxFontSizeMultiplier={1.4} style={styles.dividerText}>veya hızlıca devam et</Text><View style={styles.rule} />
        </View>
        <View style={styles.socialRow}>
          <SocialButton provider="Apple" busy={busy === 'apple'} compact={compact} disabled={disabled} onPress={appleAvailable ? onApple : undefined} />
          <SocialButton provider="Google" compact={compact} disabled={disabled} />
          <SocialButton provider="Facebook" compact={compact} disabled={disabled} />
        </View>
      </Rise>
      {error ? <ErrorBanner error={error} /> : null}

      <View style={[styles.welcomeFooter, compact && styles.welcomeFooterCompact]}>
        {shortScreen ? <Text maxFontSizeMultiplier={1.4} style={styles.welcomeLegal}>
          <LegalLink kind="terms" label="Kullanım Koşulları" /> · <LegalLink kind="privacy" label="Gizlilik Politikası" />
        </Text> : <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.welcomeLegal}>
          Devam ederek <LegalLink kind="terms" label="Kullanım Koşulları" />’nı ve{compact ? ' ' : '\n'}<LegalLink kind="privacy" label="Gizlilik Politikası" />’nı kabul etmiş olursun.
        </Text>}
      </View>
    </View>
  </SafeAreaView>;
}

function WelcomeCarousel({ width, height, busy }: { width: number; height: number; busy: boolean }) {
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
  const autoplay = motionAllowed && playing && foreground && !busy && !dragging;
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
  return <>
    <View style={[styles.blobArea, { height: height + 7 }]} {...swipe.panHandlers} accessible accessibilityRole="image" accessibilityLabel={current.place}>
      {welcomeScenes.map((item, index) => {
        const { opacity, translation } = layers[index];
        return <Animated.View pointerEvents="none" key={item.place} style={[styles.blobLayer, {
          opacity, transform: [
            { translateX: translation },
            { translateY: translation.interpolate({ inputRange: [-32, 0, 32], outputRange: [5, 0, 5] }) },
            { scale: translation.interpolate({ inputRange: [-32, 0, 32], outputRange: [0.974, 1, 0.974] }) },
          ],
        }]}>
          <Image source={item.image} resizeMode="contain" accessible={false} fadeDuration={0} style={{ width, height: '100%' }} />
        </Animated.View>;
      })}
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
  </>;
}

function SocialButton({ provider, onPress, busy, disabled, compact }: {
  provider: 'Apple' | 'Google' | 'Facebook'; onPress?: () => void; busy?: boolean; disabled: boolean; compact: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={provider + ' ile devam et'}
    accessibilityHint={onPress ? undefined : 'Bu giriş seçeneğinin durumunu gösterir'}
    accessibilityState={{ disabled, busy }} disabled={disabled}
    style={({ pressed }) => [styles.socialButton, compact && styles.socialButtonCompact, pressed && styles.dimmed]}
    onPress={onPress ?? (() => Alert.alert(provider + ' ile giriş', 'Bu giriş seçeneği şu anda kullanılamıyor. E-posta ile devam edebilirsin.'))}>
    {busy ? <ActivityIndicator color={travel.ink} /> : <Image source={socialIcons[provider]} resizeMode="contain" accessible={false}
      style={provider === 'Apple' ? styles.appleMark : styles.socialMark} />}
  </Pressable>;
}

const socialIcons = {
  Apple: require('../../../assets/experience/auth-apple.png'),
  Google: require('../../../assets/experience/auth-google.png'),
  Facebook: require('../../../assets/experience/auth-facebook.png'),
};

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
    <LinearGradient colors={['#F4EFFB', '#FBF8FD', '#F9F5FA']} locations={[0, 0.62, 1]}
      start={{ x: 0.12, y: 0 }} end={{ x: 0.86, y: 1 }} style={StyleSheet.absoluteFill} />
    {glow ? <Animated.View style={[StyleSheet.absoluteFill, {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [34, 0] }) }],
    }]}>
      <LinearGradient colors={['#C69CEB5C', '#DDC2F12A', '#F5EDFC00']} locations={[0, 0.37, 0.82]}
        start={{ x: 1, y: 0.18 }} end={{ x: 0, y: 0.58 }} style={StyleSheet.absoluteFill} />
    </Animated.View> : null}
  </View>;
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
  const reduceMotion = useReduceMotion();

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
    onSubmit({ name, email, password });
  };

  // Kayıt ol / Giriş yap geçişinde kayan seçim göstergesi.
  const slide = useRef(new Animated.Value(creating ? 0 : 1)).current;
  const [segmentWidth, setSegmentWidth] = useState(0);
  useEffect(() => {
    const selected = creating ? 0 : 1;
    if (reduceMotion) { slide.setValue(selected); return; }
    const motion = Animated.spring(slide, { toValue: selected, useNativeDriver: true, speed: 22, bounciness: 6 });
    motion.start();
    return () => motion.stop();
  }, [creating, reduceMotion, slide]);

  return <SafeAreaView style={styles.formScreen} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <AuthBackground />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Geri" disabled={disabled} onPress={onBack} style={styles.back}>
          <TravelMaterial radius={22} floating />
          <Ionicons name="chevron-back" size={22} color={travel.ink} />
        </Pressable>
        <Image source={brandWordmark} style={styles.headerBrand} resizeMode="contain" accessible accessibilityLabel="Veroya" />
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
        <View accessibilityRole="tablist" style={styles.segment} onLayout={(event) => setSegmentWidth((event.nativeEvent.layout.width - 8) / 2)}>
          {segmentWidth ? <Animated.View pointerEvents="none" style={[styles.segmentThumb, { width: segmentWidth,
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, segmentWidth] }) }] }]} /> : null}
          {(['signUp', 'signIn'] as const).map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: mode === item }}
            disabled={disabled} onPress={() => { if (mode !== item) { setTouched({}); onMode(item); } }} style={styles.segmentItem}>
            <Text style={[styles.segmentText, mode === item && styles.segmentTextActive]}>{item === 'signUp' ? 'Kayıt ol' : 'Giriş yap'}</Text>
          </Pressable>)}
        </View>

        <Rise key={mode}>
          <View style={styles.formPanel}>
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
          </View>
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

const legalUrls = {
  terms: process.env.EXPO_PUBLIC_VEYORA_TERMS_URL,
  privacy: process.env.EXPO_PUBLIC_VEYORA_PRIVACY_URL,
};
const legalSummary = {
  terms: ['Kullanım koşulları', 'Veroya gezi planlama ve keşif uygulamasıdır. Harita, rota ve yer bilgileri OpenStreetMap, Wikidata ve '
    + 'açık rota servislerinden gelir; yolda trafik kurallarına ve tabelalara uy. Rota ve hız sınırı bilgileri yol gösterir, '
    + 'kesinlik garanti etmez.'],
  privacy: ['Gizlilik', 'Hesabın, şifrenin özeti ve bütün kayıtların yalnızca bu cihazda saklanır; Veroya sunucusu yoktur. Harita ve '
    + 'rota için konumun yalnızca rota servislerine (OSRM, Valhalla) ve yer aramaya (Photon) gönderilir, hesabınla eşleştirilmez.'],
} as const;

/** Metin içi koşul / gizlilik bağlantısı: adres tanımlıysa açar, değilse kısa özeti gösterir. */
function LegalLink({ kind, label: custom }: { kind: 'terms' | 'privacy'; label?: string }) {
  const label = custom ?? (kind === 'terms' ? 'kullanım koşullarını' : 'gizlilik ilkelerini');
  const open = () => {
    const url = legalUrls[kind];
    if (url) { void Linking.openURL(url).catch(() => undefined); return; }
    Alert.alert(legalSummary[kind][0], legalSummary[kind][1]);
  };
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
  welcomePage: { width: '100%', maxWidth: 532, flex: 1, alignSelf: 'center', paddingHorizontal: 23, paddingBottom: 20 },
  welcomePageCompact: { paddingHorizontal: 19, paddingBottom: 10 },
  welcomeHeader: { alignItems: 'flex-start', zIndex: 1 },
  wordmark: { width: 161, height: 59 },
  wordmarkCompact: { width: 131, height: 48 },
  wordmarkShort: { width: 112, height: 41 },
  blobArea: { flexShrink: 1, marginHorizontal: -10, marginTop: -17, overflow: 'hidden' },
  blobLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, minWidth: 66, gap: 7, marginLeft: 5, marginTop: -6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#DCD5E7' },
  dotActive: { width: 27, backgroundColor: '#E1D4EF', overflow: 'hidden' },
  dotStatic: { backgroundColor: travel.pine },
  dotFill: { ...StyleSheet.absoluteFill, borderRadius: 4, backgroundColor: travel.pine, transformOrigin: 'left center' },
  welcomeTitle: { fontSize: 40, lineHeight: 44, fontWeight: '900', color: travel.ink, letterSpacing: -1.55 },
  welcomeTitleCompact: { fontSize: 35, lineHeight: 39, letterSpacing: -1.1 },
  welcomeTitleShort: { fontSize: 28, lineHeight: 32, letterSpacing: -0.7 },
  welcomeTitleAccent: { color: travel.pine },
  welcomeLead: { color: travel.muted, fontSize: 16, lineHeight: 23, marginTop: 10, maxWidth: 374 },
  welcomeLeadCompact: { fontSize: 15, lineHeight: 20, marginTop: 7 },
  welcomeActions: { gap: 9, marginTop: 24 },
  welcomeActionsCompact: { marginTop: 13, gap: 7 },
  signInButton: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#E0D6ED', padding: 9, boxShadow: '0px 4px 14px #48306A0A' },
  signInText: { color: travel.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  buttonCompact: { minHeight: 46, borderRadius: 23, paddingVertical: 7 },
  welcomeSocial: { paddingHorizontal: 11 },
  welcomeDivider: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 19, marginBottom: 16 },
  welcomeDividerCompact: { marginTop: 11, marginBottom: 8 },
  socialRow: { flexDirection: 'row', gap: 10 },
  socialButton: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#EEE8F2', backgroundColor: '#FFFFFF', boxShadow: '0px 6px 15px #38225308' },
  socialButtonCompact: { minHeight: 46 },
  appleMark: { width: 44, height: 44 },
  socialMark: { width: 24, height: 24 },
  welcomeFooter: { marginTop: 'auto', paddingHorizontal: 8, paddingTop: 24 },
  welcomeFooterCompact: { paddingTop: 12, paddingHorizontal: 3 },
  welcomeLegal: { color: travel.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', alignSelf: 'center', maxWidth: 340 },
  legalLink: { color: travel.pine, fontWeight: '700' },
  // Form eklemeleri
  passwordHint: { color: travel.muted, fontSize: 12.5, lineHeight: 17 },
  consent: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4, marginBottom: spacing.sm },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: travel.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn: { backgroundColor: travel.ink, borderColor: travel.ink },
  checkboxMissing: { borderColor: travel.muted },
  consentText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 20 },
  trust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.md },
  trustText: { color: travel.muted, fontSize: 12.5, flexShrink: 1 },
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
  formPanel: { borderRadius: 29, borderCurve: 'continuous', padding: 18, backgroundColor: '#FFFFFFE6', borderWidth: 1, borderColor: '#E7DDF2' },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 26, borderCurve: 'continuous', marginTop: spacing.xs, backgroundColor: '#EAE0F5' },
  segmentThumb: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 22, backgroundColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segmentItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  segmentText: { color: travel.muted, fontSize: 15, fontWeight: '700' },
  segmentTextActive: { color: travel.ink },
  formTitle: { color: travel.ink, fontWeight: '800', fontSize: 28, lineHeight: 33, letterSpacing: -0.5, marginTop: spacing.sm },
  formLead: { color: travel.muted, fontSize: 15, lineHeight: 21, marginTop: 4 },
  fields: { gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  fieldLabel: { color: travel.ink, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 13, borderRadius: 18, borderCurve: 'continuous',
    borderWidth: 1, borderColor: travel.line, backgroundColor: '#FBF8FD' },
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
  forgot: { alignSelf: 'flex-end', paddingVertical: 4 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: spacing.sm, borderRadius: 14, backgroundColor: travel.subtle, marginBottom: spacing.sm },
  errorText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
});
