import { cleanDisplayName } from '../../services/social/identity';
import { MotionGlyph } from '../../components/OrvianMotion';
import { IntroTour } from '../IntroTour';
import { TravelOrb } from '../../components/OrvianMotion';
import { ButtonMaterial } from '../../components/Glass';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, BackHandler, Easing, Image, KeyboardAvoidingView, Linking, PanResponder, Platform,
  ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { Pressable } from '../../components/Pressable';
import type { TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rise, Shake, SpringPressable, useReduceMotion } from '../../components/motion';
import { isValidEmail, passwordStrength, useAuth } from '../../context/AuthContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import { downloadGooglePhoto } from '../../services/googleSignIn';
import { haptics } from '../../services/haptics';
import { spacing } from '../../theme';
import { TravelMaterial, travel } from '../../components/TravelUI';
import { Orvian } from '../../components/Orvian';
import { openLegal } from '../../components/LegalSheet';

import { dual } from '../../appearance/darkColors';
import { t, tSplit, tx } from '../../i18n';
import { flow } from '../../i18n/direction';
type Mode = 'signUp' | 'signIn';
type Busy = Mode | 'apple' | 'google' | 'reset';

export function AuthFlow() {
  const [mode, setMode] = useState<Mode | null>(null);
  /** Şifre sıfırlama ekranı açıksa başlangıç e-postası. */
  const [resetEmail, setResetEmail] = useState<string>();
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState('');
  const pending = useRef(false);
  const { signInOpen, continueAsGuest, closeSignIn, appleAvailable, googleAvailable, signInWithApple, signInWithGoogle, signUpWithEmail, signInWithEmail, requestPasswordReset, resetPassword } = useAuth();
  const { updateProfile, profilePhotoUri } = useDiscovery();

  async function run(operation: Busy, task: () => Promise<void>): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setBusy(operation);
    setError('');
    try {
      await task();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t('İşlem tamamlanamadı. Tekrar dene.'));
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
  // Üye olmadan devam: girişi uygulamanın içinden açan misafir kaldığı yere döner (App Store 5.1.1(v)).
  const onGuest = useCallback(() => {
    if (pending.current) return;
    haptics.selection();
    if (signInOpen) closeSignIn(); else void continueAsGuest();
  }, [closeSignIn, continueAsGuest, signInOpen]);
  const atWelcome = !mode && resetEmail === undefined;
  useEffect(() => {
    if (!signInOpen || !atWelcome) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onGuest(); return true; });
    return () => back.remove();
  }, [atWelcome, onGuest, signInOpen]);

  const submit = (current: Mode, fields: { name: string; email: string; password: string }) => run(current, async () => {
    const account = current === 'signUp'
      ? await signUpWithEmail({ name: fields.name.trim(), email: fields.email, password: fields.password })
      : await signInWithEmail(fields.email, fields.password);
    updateProfile({ name: account.name });
    haptics.success();
  });

  if (resetEmail !== undefined) {
    return <ResetScreen initialEmail={resetEmail} busy={busy === 'reset'} error={error}
      onBack={() => { if (!pending.current) { haptics.selection(); setError(''); setResetEmail(undefined); } }}
      onClearError={() => { if (error) setError(''); }}
      onRequest={(email) => run('reset', async () => { await requestPasswordReset(email); haptics.success(); })}
      onReset={(email, code, password) => run('reset', async () => {
        const account = await resetPassword(email, code, password);
        updateProfile({ name: account.name });
        haptics.success();
      })} />;
  }
  if (mode) {
    return <EmailScreen mode={mode} busy={busy} error={error}
      onForgot={(email) => { if (!pending.current) { haptics.selection(); setError(''); setResetEmail(email); } }}
      onMode={(next) => { if (!pending.current) { haptics.selection(); setError(''); setMode(next); } }}
      onBack={() => { if (!pending.current) { haptics.selection(); setError(''); setMode(null); } }}
      onClearError={() => { if (error) setError(''); }}
      onApple={onApple} onGoogle={onGoogle}
      onSubmit={(fields) => { void submit(mode, fields); }} />;
  }
  return <Welcome busy={busy} error={error} onApple={onApple} onGoogle={onGoogle} onGuest={onGuest}
    onEmail={(next) => { if (!pending.current) { haptics.selection(); setError(''); setMode(next); } }} />;
}

/* ───────────────────────── Karşılama ───────────────────────── */

const welcomeScenes = [
  { image: require('../../../assets/experience/entry-cappadocia-hero.webp'), place: 'Kapadokya’da gün doğumu' },
  { image: require('../../../assets/experience/entry-istanbul-hero.webp'), place: 'İstanbul Boğazı’nda akşam' },
  { image: require('../../../assets/experience/entry-bafa-hero.webp'), place: 'Bafa Gölü’nde gün doğumu' },
];
const sceneDuration = 2_800;

function Welcome({ busy, error, onApple, onGoogle, onEmail, onGuest }: {
  busy?: Busy; error: string; onApple?: () => void; onGoogle?: () => void; onEmail: (mode: Mode) => void; onGuest: () => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, right, bottom, left } = useSafeAreaInsets();
  const availableHeight = height - top - bottom;
  const social = Boolean(onApple || onGoogle);
  // Hızlı giriş satırı yaklaşık 100 nokta yer ister; o varken sıkı düzene daha erken geçilir.
  const compact = availableHeight < (social ? 830 : 735) || width - left - right < 365 || fontScale > 1.5;
  const shortScreen = availableHeight < 570 || (availableHeight < 660 && fontScale > 1.25);
  const usable = width - left - right;
  const splitWelcome = usable >= 744 && fontScale <= 1.35;
  const artworkWidth = splitWelcome ? Math.floor(Math.min(usable, 1080) * 0.48) - 28 : Math.min(usable - (compact ? 18 : 26), 500);
  const fullArtwork = Math.round(Math.max(132, Math.min(artworkWidth * 0.66, availableHeight * (compact ? 0.31 : 0.34), 314)));
  const fullTop = shortScreen ? 5 : compact ? 9 : Math.round(Math.max(13, Math.min(height * 0.083, 78) - top));
  // Sözleşme satırı kaydırmadan görünsün: yer yetmezse önce üst boşluk, sonra görsel kısalır.
  // 74 = logo satırı ile görselin altındaki noktalar. Alttaki metin ve düğmelerin boyu dile göre değiştiği için
  // ölçülür; ilk kare tahminle çizilir. Görselin kendisi ölçüme girmez, yoksa ikisi birbirini oynatırdı.
  const [below, setBelow] = useState({ end: 0, footer: 0 });
  const measure = (part: Partial<typeof below>) => setBelow((old) =>
    (part.end ?? old.end) === old.end && (part.footer ?? old.footer) === old.footer ? old : { ...old, ...part });
  const estimate = (compact ? 347 : 415) + (social ? compact ? 83 : 103 : 0);
  const rest = 74 + (below.end && below.footer ? below.end + below.footer + (compact ? 10 : 20) : estimate);
  const leastTop = Math.min(fullTop, 13);
  const artworkHeight = splitWelcome ? fullArtwork : Math.max(132, Math.min(fullArtwork, Math.floor(availableHeight - rest) - leastTop));
  const headerTop = splitWelcome ? fullTop : Math.max(leastTop, Math.min(fullTop, Math.floor(availableHeight - rest) - artworkHeight));
  const disabled = Boolean(busy);
  const [showTour,setShowTour]=useState(false);
  if (showTour) return <IntroTour replay onDone={()=>setShowTour(false)}/>;

  return <SafeAreaView style={styles.welcome} edges={['top', 'left', 'right', 'bottom']}>
    <StatusBar style="dark" />
    <AuthBackground glow />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      alwaysBounceVertical={false} bounces={false} showsVerticalScrollIndicator={false}>
    <View style={splitWelcome ? styles.tabletWelcome : { flexGrow: 1 }}>
    <View style={splitWelcome ? { width: '48%', paddingHorizontal: 24 } : { paddingHorizontal: compact ? 19 : 23, paddingTop: headerTop, width: '100%', maxWidth: 532, alignSelf: 'center' }}>
      <Rise style={styles.welcomeHeader}>
        <Orvian width={shortScreen ? 116 : compact ? 130 : 154} />
        <SpringPressable accessibilityRole="button" accessibilityLabel={t('Tanıtımı yeniden göster')} onPress={()=>setShowTour(true)} disabled={disabled}
          style={{height:46,width:46,alignItems:'center',justifyContent:'center',borderRadius:23,backgroundColor:'#EFE9FF'}}>
          <MotionGlyph name="Compass" size={23} color="#5835AE" />
        </SpringPressable>
      </Rise>

      <WelcomeCarousel width={artworkWidth} height={artworkHeight} busy={disabled} />
    </View>
    <View style={[styles.welcomePage, compact && styles.welcomePageCompact, splitWelcome && styles.tabletSignIn]}>

      <Rise delay={80}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={shortScreen ? 1.3 : compact ? 1.4 : 1.65}
          style={[styles.welcomeTitle, compact && styles.welcomeTitleCompact, shortScreen && styles.welcomeTitleShort]}>
          {t('Keşfet, planla,')}{'\n'}<Text style={styles.welcomeTitleAccent}>{t('yola çık.')}</Text>
        </Text>
        <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={[styles.welcomeLead, compact && styles.welcomeLeadCompact]}>
          {shortScreen ? t('Yeni yerler keşfet ve gezilerini planla.') : t('Yeni şehirler keşfet, rotanı planla, seyahatlerini kaydet ve toplulukla paylaş.')}
        </Text>
      </Rise>

      <Rise delay={150} style={[styles.welcomeActions, compact && styles.welcomeActionsCompact]}>
        <PrimaryButton title={t('Hesap oluştur')} compact={compact} disabled={disabled} onPress={() => onEmail('signUp')} />
        <SpringPressable accessibilityRole="button" accessibilityLabel={t('Giriş yap')} accessibilityState={{ disabled }} disabled={disabled} scaleTo={0.97}
          onPress={() => onEmail('signIn')} style={[styles.signInButton, compact && styles.buttonCompact, disabled && styles.dimmed]}>
          <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.signInText}>{t('Giriş yap')}</Text>
        </SpringPressable>
      </Rise>

      {onApple || onGoogle ? <Rise delay={220} style={styles.welcomeSocial}>
        <View style={[styles.welcomeDivider, compact && styles.welcomeDividerCompact]}>
          <View style={styles.rule} /><Text maxFontSizeMultiplier={1.4} style={styles.dividerText}>{t('veya hızlıca devam et')}</Text><View style={styles.rule} />
        </View>
        <View style={styles.socialRow}>
          {onApple ? <SocialButton provider="Apple" busy={busy === 'apple'} compact={compact} disabled={disabled} onPress={onApple} /> : null}
          {onGoogle ? <SocialButton provider="Google" busy={busy === 'google'} compact={compact} disabled={disabled} onPress={onGoogle} /> : null}
        </View>
      </Rise> : null}
      {error ? <ErrorBanner error={error} /> : null}

      <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onGuest}
        onLayout={({ nativeEvent: { layout } }) => measure({ end: Math.ceil(layout.y + layout.height) })}
        style={({ pressed }) => [styles.guestButton, pressed && { opacity: 0.6 }, disabled && styles.dimmed]}>
        <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.guestText}>{t('Üye olmadan devam et')}</Text>
      </Pressable>

      <View onLayout={({ nativeEvent: { layout } }) => measure({ footer: Math.ceil(layout.height) })}
        style={[styles.welcomeFooter, compact && styles.welcomeFooterCompact]}>
        {shortScreen ? <Text maxFontSizeMultiplier={1.4} style={styles.welcomeLegal}>
          <LegalLink kind="terms" label={t('Kullanım Koşulları')} /> · <LegalLink kind="privacy" label={t('Gizlilik')} /> · <LegalLink kind="kvkk" label={t('KVKK Aydınlatma')} />
        </Text> : <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.welcomeLegal}>
          {t('Devam ederek Kullanım Koşulları’nı kabul edersin.')} {' '}<LegalLink kind="terms" label={t('Kullanım Koşulları')} /> · <LegalLink kind="privacy" label={t('Gizlilik Politikası')} /> · <LegalLink kind="kvkk" label={t('KVKK Aydınlatma Metni')} />
        </Text>}
      </View>
    </View>
    </View>
    </ScrollView>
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
      advance(dx * flow < 0 ? 1 : -1);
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

    layers[scene.index].translation.setValue(scene.direction * 32 * flow);
    const timing = { duration: 320, easing: Easing.inOut(Easing.cubic), useNativeDriver: true, isInteraction: false };
    const transition = Animated.parallel(layers.flatMap(({ opacity, translation }, index) => [
      Animated.timing(opacity, { ...timing, delay: index === outgoing ? 24 : 0, toValue: index === scene.index ? 1 : 0 }),
      Animated.timing(translation, { ...timing, toValue: index === outgoing ? -scene.direction * 22 * flow : 0 }),
    ]));
    transition.start();
    return () => transition.stop();
  }, [layers, motionAllowed, scene]);

  const current = welcomeScenes[scene.index];
  const place = t(current.place);
  return <>
    <View style={[styles.blobArea, { height: height + 7 }]} {...swipe.panHandlers} accessible accessibilityRole="image" accessibilityLabel={place}>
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
    <Pressable style={styles.dots} accessibilityRole="adjustable" accessibilityLabel={t('Karşılama görselleri')}
      accessibilityValue={{ now: scene.index + 1, min: 1, max: welcomeScenes.length, text: place }}
      accessibilityActions={[
        { name: 'increment', label: t('Sonraki görsel') }, { name: 'decrement', label: t('Önceki görsel') },
        ...(motionAllowed ? [{ name: 'togglePlayback', label: playing ? t('Otomatik geçişi duraklat') : t('Otomatik geçişi başlat') }] : []),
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
  provider: 'Apple' | 'Google'; onPress: () => void; busy?: boolean; disabled: boolean; compact: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={t('{provider} ile devam et',{provider})}
    accessibilityState={{ disabled, busy }} disabled={disabled}
    style={({ pressed }) => [styles.socialButton, compact && styles.socialButtonCompact, pressed && styles.dimmed]}
    onPress={onPress}>
    {busy ? <ActivityIndicator color={travel.ink} /> : <Image source={socialIcons[provider]} resizeMode="contain" accessible={false}
      style={provider === 'Apple' ? styles.appleMark : styles.socialMark} />}
  </Pressable>;
}

const socialIcons = {
  Apple: require('../../../assets/experience/auth-apple.png'),
  // Google marka kuralları: standart dört renkli "G" (degradeli ya da yeniden renklendirilmiş logo kullanılmaz).
  Google: require('../../../assets/experience/auth-google-g.png'),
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
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Geri')} disabled={busy} onPress={onBack} style={styles.back}>
          <TravelMaterial radius={22} floating />
          <Ionicons name="chevron-back" size={22} color={travel.ink} />
        </Pressable>
        <Orvian width={106} />
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
        <Rise key={sent ? 'code' : 'email'}>
          <View style={styles.formPanel}>
            <Text accessibilityRole="header" style={styles.formTitle}>{sent ? t('Kodu yaz') : t('Şifreni sıfırla')}</Text>
            <Text style={styles.formLead}>{sent
              ? t('{email} adresine 6 haneli bir kod gönderdik. Gelmediyse istenmeyen klasörüne bak.', { email: email.trim() })
              : t('Hesabının e-postasını yaz, sana bir kod gönderelim.')}</Text>
            <View style={styles.fields}>
              {sent ? <>
                <Field label={t('Kod')} icon="keypad-outline" value={code} editable={!busy}
                  onChangeText={change((value) => setCode(value.replace(/\D/g, '').slice(0, 6)))}
                  keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6}
                  returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
                <Field inputRef={passwordRef} label={t('Yeni şifre')} icon="lock-closed-outline" value={password} editable={!busy}
                  onChangeText={change(setPassword)} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
                  textContentType="newPassword" autoComplete="new-password" returnKeyType="go" onSubmitEditing={send}
                  hint={password && password.length < 8 ? t('En az 8 karakter.') : undefined}
                  trailing={<Pressable accessibilityRole="button" accessibilityLabel={show ? t('Şifreyi gizle') : t('Şifreyi göster')}
                    disabled={busy} onPress={() => setShow((value) => !value)} style={styles.eyeButton}>
                    <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={travel.muted} />
                  </Pressable>} />
                <Pressable accessibilityRole="button" disabled={busy || cooldown > 0} onPress={() => { void request(); }} style={styles.forgot} hitSlop={6}>
                  <Text style={[styles.link, cooldown > 0 && { color: travel.muted }]}>{cooldown > 0 ? t('Kodu tekrar gönder ({n})', { n: cooldown }) : t('Kodu tekrar gönder')}</Text>
                </Pressable>
              </> : <Field label={t('E-posta')} icon="mail-outline" value={email} editable={!busy} onChangeText={change(setEmail)}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress"
                autoComplete="email" returnKeyType="send" onSubmitEditing={send} valid={emailOk} />}
            </View>
          </View>
        </Rise>
      </ScrollView>
      <View style={styles.formFooter}>
        <TravelMaterial radius={29} floating />
        {error ? <ErrorBanner error={error} /> : null}
        <PrimaryButton title={sent ? t('Şifreyi değiştir ve giriş yap') : t('Kod gönder')} busy={busy} disabled={busy} dim={!ready} onPress={send} />
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function EmailScreen({ mode, busy, error, onMode, onBack, onClearError, onApple, onGoogle, onSubmit, onForgot }: {
  mode: Mode; busy?: Busy; error: string; onForgot: (email: string) => void;
  onMode: (mode: Mode) => void; onBack: () => void; onClearError: () => void; onApple?: () => void; onGoogle?: () => void;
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
  const consent = tSplit('{link}’nı okudum ve kabul ediyorum.', 'link');

  const rules = useMemo(() => [
    { label: 'En az 8 karakter', ok: password.length >= 8 },
    { label: 'Büyük ve küçük harf', ok: /[A-ZÇĞİÖŞÜ]/.test(password) && /[a-zçğıöşü]/.test(password) },
    { label: 'Rakam ya da sembol', ok: /\d|[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/.test(password) },
  ], [password]);
  const emailOk = isValidEmail(email);
  const displayName=cleanDisplayName(name);
  const nameOk = displayName.length >= 2 && displayName.length<=40;
  const submitLock=useRef(false);
  useEffect(()=>{ if(!busy)submitLock.current=false; },[busy,mode]);
  useEffect(()=>{setShow(false);setTouched({});setAgreed(false);},[mode]);
  const ready = creating ? nameOk && emailOk && password.length >= 8 && password.length<=200 && agreed : emailOk && password.length > 0;
  const strength = passwordStrength(password);
  const strengthLabel = ['Çok kısa', 'Zayıf', 'İyi', 'Güçlü'][strength] ?? 'Çok kısa';
  const strengthColor = [travel.muted, travel.muted, '#6A4F9E', travel.pine][strength] ?? travel.muted;

  const change = (setter: (value: string) => void) => (value: string) => { setter(value); onClearError(); };
  const send = () => {
    setTouched({ name: true, email: true, password: true });
    if (!ready || disabled) { haptics.error(); return; }
    if(submitLock.current)return;
    submitLock.current=true;
    try {onSubmit({ name:displayName, email:email.trim(), password });}
    finally {setTimeout(()=>{submitLock.current=false;},700);}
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
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Geri')} disabled={disabled} onPress={onBack} style={styles.back}>
          <TravelMaterial radius={22} floating />
          <Ionicons name="chevron-back" size={22} color={travel.ink} />
        </Pressable>
        <Orvian width={106} />
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
        <View accessibilityRole="tablist" style={styles.segment} onLayout={(event) => setSegmentWidth((event.nativeEvent.layout.width - 8) / 2)}>
          {segmentWidth ? <Animated.View pointerEvents="none" style={[styles.segmentThumb, { width: segmentWidth,
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, segmentWidth * flow] }) }] }]} /> : null}
          {(['signUp', 'signIn'] as const).map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: mode === item }}
            disabled={disabled} onPress={() => { if (mode !== item) { setTouched({}); onMode(item); } }} style={styles.segmentItem}>
            <Text style={[styles.segmentText, mode === item && styles.segmentTextActive]}>{item === 'signUp' ? t('Kayıt ol') : t('Giriş yap')}</Text>
          </Pressable>)}
        </View>

        <Rise key={mode}>
          <View style={styles.formPanel}>
            <Text accessibilityRole="header" style={styles.formTitle}>{creating ? t('Yolculuğun burada başlıyor') : t('Tekrar hoş geldin')}</Text>
            <Text style={styles.formLead}>{creating ? t('Kaydettiğin yerler, rotaların ve pasaportun hep seninle.') : t('Kayıtlı yerlerine ve rotalarına kaldığın yerden dön.')}</Text>

            <View style={styles.fields}>
              {creating ? <Field label={t('Adın')} icon="person-outline" value={name} editable={!disabled} onChangeText={change(setName)}
                onBlur={() => setTouched((value) => ({ ...value, name: true }))}
                hint={touched.name && !nameOk ? t('Adın 2–40 karakter olmalı.') : undefined} valid={nameOk}
                autoCapitalize="words" textContentType="name" autoComplete="name" returnKeyType="next" submitBehavior="submit"
                onSubmitEditing={() => emailRef.current?.focus()} /> : null}
              <Field inputRef={emailRef} label={t('E-posta')} icon="mail-outline" value={email} editable={!disabled} onChangeText={change(setEmail)}
                onBlur={() => setTouched((value) => ({ ...value, email: true }))}
                hint={touched.email && !emailOk ? t('E-posta adresi eksik ya da hatalı görünüyor.') : undefined} valid={emailOk}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType={creating ? 'username' : 'emailAddress'}
                autoComplete="email" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
              <Field inputRef={passwordRef} label={t('Şifre')} icon="lock-closed-outline" value={password} editable={!disabled} onChangeText={change(setPassword)}
                onBlur={() => setTouched((value) => ({ ...value, password: true }))}
                secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
                textContentType={creating ? 'newPassword' : 'password'} autoComplete={creating ? 'new-password' : 'current-password'}
                returnKeyType="go" onSubmitEditing={send}
                trailing={<Pressable accessibilityRole="button" accessibilityLabel={show ? t('Şifreyi gizle') : t('Şifreyi göster')}
                  disabled={disabled} onPress={() => setShow((value) => !value)} style={styles.eyeButton}>
                  <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={travel.muted} />
                </Pressable>} />

              {creating && touched.password && (password.length<8 || password.length>200 || !agreed) ? <Text accessibilityLiveRegion="polite" style={[styles.passwordHint,{color:'#A42542'}]}>{t(password.length<8 || password.length>200?'Şifren 8–200 karakter olmalı.':'Devam etmek için koşulları kabul et.')}</Text> : null}
              {creating && !password && !touched.password ? <Text style={styles.passwordHint}>{t('En az 8 karakter. Büyük ve küçük harflerle rakam kullanabilirsin.')}</Text> : null}
              {creating && password ? <View style={styles.strength}>
                <View style={styles.strengthBars}>{[1, 2, 3].map((level) => <View key={level}
                  style={[styles.strengthBar, { backgroundColor: password && strength >= level ? strengthColor : travel.line }]} />)}</View>
                {password ? <Text style={[styles.strengthLabel, { color: strengthColor }]}>{tx(strengthLabel)}</Text> : null}
                <View style={styles.rules}>{rules.map((rule) => <View key={rule.label} style={styles.rule2}>
                  <Ionicons name={rule.ok ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={rule.ok ? travel.ink : travel.muted} />
                  <Text style={[styles.ruleText, rule.ok && styles.ruleOk]}>{tx(rule.label)}</Text>
                </View>)}</View>
              </View> : creating ? null : <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onForgot(email.trim())}
                style={styles.forgot} hitSlop={6}>
                <Text style={styles.link}>{t('Şifremi unuttum')}</Text>
              </Pressable>}
            </View>

            {creating ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} disabled={disabled}
              accessibilityLabel={t('Kullanım Koşulları’nı okudum ve kabul ediyorum')}
              onPress={() => { haptics.selection(); setAgreed((value) => !value); onClearError(); }} style={styles.consent}>
              <View style={[styles.checkbox, agreed && styles.checkboxOn, touched.name && !agreed && styles.checkboxMissing]}>
                {agreed ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
              </View>
              {/* Bağlantının cümledeki yeri dile göre değişir: "{link}" sözlükte uygun yere konur. */}
              <Text style={styles.consentText}>{consent[0]}<LegalLink kind="terms" label={t('Kullanım Koşulları')} />{consent[1]}</Text>
            </Pressable> : null}
            {/* KVKK: aydınlatma bilgilendirmedir, onay kutusuna bağlanmaz (açık rızayla karıştırılmamalı). */}
            {creating ? <View style={styles.notice} accessibilityRole="text">
              <Ionicons name="shield-checkmark-outline" size={16} color={travel.muted} style={styles.noticeIcon} />
              <Text style={styles.noticeText}>{t('Kişisel verilerin, hesabını açmak ve Orvian’ı sunmak için 6698 sayılı KVKK kapsamında işlenir.')}{' '}
                <LegalLink kind="kvkk" label={t('KVKK Aydınlatma Metni')} /> · <LegalLink kind="privacy" label={t('Gizlilik Politikası')} /></Text>
            </View> : null}

            {onApple || onGoogle ? <>
              <View style={styles.divider}><View style={styles.rule} /><Text style={styles.dividerText}>{t('ya da')}</Text><View style={styles.rule} /></View>
              {onApple ? <AppleButton disabled={disabled} busy={busy === 'apple'} onPress={onApple} /> : null}
              {onGoogle ? <GoogleButton disabled={disabled} busy={busy === 'google'} onPress={onGoogle} /> : null}
            </> : null}

            <View style={styles.trust}>
              <Ionicons name="shield-checkmark-outline" size={15} color={travel.muted} />
              <Text style={styles.trustText}>{t('Şifren şifrelenmiş olarak saklanır. Gezi kayıtların hesabına yedeklenir, yeni telefonda geri gelir.')}</Text>
            </View>
          </View>
        </Rise>
      </ScrollView>
      {/* Ana düğme klavyenin üstünde sabit: uzun formda kaydırmadan gönderilebilir. */}
      <View style={styles.formFooter}>
        <TravelMaterial radius={29} floating />
        {error ? <ErrorBanner error={error} /> : null}
        <PrimaryButton title={creating ? t('Hesabımı oluştur') : t('Giriş yap')} busy={busy === mode}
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
    <Text style={styles.fieldLabel}>{tx(label)}</Text>
    <View style={[styles.field, focused && styles.fieldFocused, invalid && styles.fieldInvalid]}>
      <Ionicons name={icon} size={19} color={invalid ? travel.muted : focused ? travel.ink : travel.muted} />
      <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor={travel.faint} style={styles.input}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }} {...props} />
      {trailing ?? (valid && props.value ? <Ionicons name="checkmark-circle" size={19} color="#4F2C8D" /> : null)}
    </View>
    {hint ? <Text accessibilityLiveRegion="polite" style={styles.hint}>{tx(hint)}</Text> : null}
  </View>;
}

function ErrorBanner({ error }: { error: string }) {
  return <Rise><Shake trigger={error}><View accessibilityRole="alert" style={styles.error}>
    <Ionicons name="alert-circle" size={18} color={travel.muted} />
    <Text style={styles.errorText}>{tx(error)}</Text>
  </View></Shake></Rise>;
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
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Google ile devam et')} accessibilityState={{ disabled, busy }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.googleButton, pressed && styles.googlePressed, disabled && !busy && styles.dimmed]}>
    {busy ? <ActivityIndicator color="#1F1F1F" /> : <>
      <Image source={socialIcons.Google} resizeMode="contain" accessible={false} style={styles.googleMark} />
      <Text maxFontSizeMultiplier={1.6} style={styles.googleText}>{t('Google ile devam et')}</Text>
    </>}
  </Pressable>;
}

/** Metin içi koşul / gizlilik bağlantısı: uygulama içindeki tam metni açar. */
function LegalLink({ kind, label: custom }: { kind: 'terms' | 'privacy' | 'kvkk'; label?: string }) {
  const label = custom ?? (kind === 'terms' ? 'Kullanım Koşulları' : 'Gizlilik Politikası');
  // Tam metin uygulama içinde (src/data/legal.ts, LegalSheet).
  const open = () => openLegal(kind);
  return <Text accessibilityRole="link" onPress={open} style={styles.legalLink}>{tx(label)}</Text>;
}

function PrimaryButton({ title, onPress, busy, disabled, dim, compact }: {
  title: string; onPress: () => void; busy?: boolean; disabled?: boolean; dim?: boolean; compact?: boolean;
}) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled, busy }} disabled={disabled}
    onPress={onPress} scaleTo={0.98} style={[styles.primary, compact && styles.buttonCompact, (disabled || dim) && !busy && styles.dimmed]}>
    <ButtonMaterial radius={compact ? 23 : 26} live={!disabled && !dim} />
    {busy ? <TravelOrb color="#FFFFFF" /> : <>
      <Text maxFontSizeMultiplier={compact ? 1.4 : 1.65} style={styles.primaryText}>{tx(title)}</Text>
      <View style={styles.primaryArrow}><MotionGlyph name="ArrowRight" size={20} color="#FFFFFF" repeatMs={4600} /></View>
    </>}
  </SpringPressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  welcome: { flex: 1, backgroundColor: travel.background },
  tabletWelcome: { width: '100%', maxWidth: 1080, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingVertical: 36, paddingRight: 20 },
  tabletSignIn: { flex: 1, padding: 26, borderRadius: 34, borderCurve: 'continuous', backgroundColor: '#FFFFFFDA', borderWidth: 1, borderColor: '#FFF' },
  welcomePage: { width: '100%', maxWidth: 532, flexGrow: 1, alignSelf: 'center', paddingHorizontal: 23, paddingBottom: 20 },
  welcomePageCompact: { paddingHorizontal: 19, paddingBottom: 10 },
  welcomeHeader: { alignItems: 'center', zIndex: 1,flexDirection:'row',justifyContent:'space-between',gap:8 },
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
  welcomeTitle: { fontSize: 40, lineHeight: 44, fontWeight: '800', color: travel.ink, letterSpacing: -0.95 },
  welcomeTitleCompact: { fontSize: 35, lineHeight: 39, letterSpacing: -1.1 },
  welcomeTitleShort: { fontSize: 28, lineHeight: 32, letterSpacing: -0.7 },
  welcomeTitleAccent: { color: travel.accent },
  welcomeLead: { color: travel.muted, fontSize: 16, lineHeight: 23, marginTop: 10, maxWidth: 374 },
  welcomeLeadCompact: { fontSize: 15, lineHeight: 20, marginTop: 7 },
  welcomeActions: { gap: 9, marginTop: 24 },
  welcomeActionsCompact: { marginTop: 13, gap: 7 },
  signInButton: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#E0D6ED', padding: 9, boxShadow: '0px 4px 14px #48306A0A' },
  guestButton: { alignSelf: 'center', minHeight: 46, paddingHorizontal: 18, marginTop: 6, justifyContent: 'center' },
  guestText: { color: travel.pine, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  signInText: { color: travel.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  buttonCompact: { minHeight: 46, borderRadius: 23, paddingVertical: 7 },
  welcomeSocial: { paddingHorizontal: 11 },
  welcomeDivider: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 19, marginBottom: 16 },
  welcomeDividerCompact: { marginTop: 11, marginBottom: 8 },
  socialRow: { flexDirection: 'row', gap: 10 },
  socialButton: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#EEE8F2', backgroundColor: '#FFFFFF', boxShadow: '0px 6px 15px #38225308' },
  socialButtonCompact: { minHeight: 46 },
  // Apple marka kuralı: logo yalnız siyah ya da beyaz.
  appleMark: { width: 44, height: 44, tintColor: dual('#000000', '#FFFFFF') },
  socialMark: { width: 24, height: 24 },
  googleButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 50, borderRadius: 25,
    borderCurve: 'continuous', paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#747775', marginTop: 10 },
  googlePressed: { backgroundColor: '#F2F2F2' },
  googleMark: { width: 20, height: 20 },
  googleText: { color: '#1F1F1F', fontSize: 16, fontWeight: '500', letterSpacing: 0.25, flexShrink: 1 },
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
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: -spacing.xs, marginBottom: spacing.sm, paddingLeft: 2 },
  noticeIcon: { marginTop: 2 },
  noticeText: { flex: 1, color: travel.muted, fontSize: 12.5, lineHeight: 18 },
  trust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.md },
  trustText: { color: travel.muted, fontSize: 12.5, flexShrink: 1 },
  formFooter: { width: '100%', maxWidth: 498, alignSelf: 'center', padding: 7, gap: spacing.xs },
  link: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 15, marginBottom: 11 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: travel.line },
  dividerText: { color: travel.muted, fontSize: 14, fontWeight: '500' },
  // Butonlar
  primary: { minHeight: 52, paddingHorizontal: 43, paddingVertical: 10, borderRadius: 26, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center' },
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
