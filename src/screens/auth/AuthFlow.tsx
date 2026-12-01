import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import {
  ActivityIndicator, Alert, Animated, Easing, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text,
  TextInput, useWindowDimensions, View,
} from 'react-native';
import type { ImageSourcePropType, TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rise, SpringPressable, useReduceMotion } from '../../components/motion';
import { isValidEmail, passwordStrength, useAuth } from '../../context/AuthContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import { brandSymbol, homeEntryArtwork, passportCoverArtwork } from '../../data/entryArtwork';
import { offlineDatasetSize } from '../../data/turkeyPlaces';
import { haptics } from '../../services/haptics';
import { brand, colors, serifBoldFont, spacing } from '../../theme';

/**
 * Kayıt / giriş. İki ekran:
 *  1) Karşılama (1 Aralık 2026 yenilendi): ekranın tamamını kaplayan, birbirine geçen manzaralar; altta başlık, uygulamanın
 *     gerçekten yaptığı üç şey (sayılar canlı veriden), Apple ile devam, e-posta, giriş; misafir girişi sağ üstte.
 *  2) E-posta formu: Kayıt ol / Giriş yap geçişi, anlık doğrulama, şifre gücü (yazmaya başlayınca), koşullara açık onay,
 *     klavyenin üstünde sabit ana düğme.
 * Hesaplar cihazda saklanır (AuthContext); bu ekran yalnızca arayüzdür.
 */
type Mode = 'signUp' | 'signIn';
type Busy = Mode | 'apple' | 'guest';

type Scene = { image: ImageSourcePropType; title: string; caption: string; wide: boolean };
const scenes: Scene[] = [
  { image: homeEntryArtwork, title: 'Ege’nin taş sokakları', caption: 'Rehberlerde olmayan köşeleri bul', wide: false },
  { image: passportCoverArtwork.coast, title: 'Kıyı boyunca', caption: 'Koylar, fenerler, gün batımı noktaları', wide: true },
  { image: passportCoverArtwork.trail, title: 'Patikalarda', caption: 'Yürüyüş rotaları ve saklı manzaralar', wide: true },
  { image: passportCoverArtwork.stone, title: 'Taşın hikâyesi', caption: 'Antik kentler, kaleler, peri bacaları', wide: true },
];
const SCENE_MS = 4800;

export function AuthFlow() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState('');
  const pending = useRef(false);
  const { appleAvailable, signInWithApple, continueAsGuest, signUpWithEmail, signInWithEmail } = useAuth();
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
    onEmail={(next) => { if (!pending.current) { haptics.selection(); setError(''); setMode(next); } }}
    onGuest={() => { void run('guest', continueAsGuest); }} />;
}

/* ───────────────────────── Karşılama ───────────────────────── */

/** Uygulamanın gerçekten yaptıkları (sayılar canlı veriden): güven veren, abartısız değer önerileri. */
function valueProps() {
  const places = offlineDatasetSize();
  const rounded = places >= 1000 ? Math.floor(places / 1000) * 1000 : places;
  return [
    { icon: 'business-outline' as const, title: rounded.toLocaleString('tr-TR') + '+ tarihî yer', detail: 'İnternetsiz, harita açılır açılmaz' },
    { icon: 'navigate-outline' as const, title: 'Sesli navigasyon', detail: 'Şerit önerisi ve radar uyarısı' },
    { icon: 'cloud-download-outline' as const, title: 'Çevrimdışı bölge', detail: 'Çekmeyen yerde de yanında' },
  ];
}

function Welcome({ busy, error, appleAvailable, onApple, onEmail, onGuest }: {
  busy?: Busy; error: string; appleAvailable: boolean; onApple: () => void; onEmail: (mode: Mode) => void; onGuest: () => void;
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [index, setIndex] = useState(0);
  const scene = scenes[index];
  const facts = useMemo(valueProps, []);
  // Küçük ekranda (iPhone SE) kart kısalır, özellik kapsülleri gizlenir.
  const compact = height < 720;
  const cardHeight = Math.round(height * (compact ? 0.28 : 0.34));

  // Manzaralar kendiliğinden geçer; karta dokununca ileri.
  useEffect(() => {
    if (reduce) return undefined;
    const timer = setTimeout(() => setIndex((value) => (value + 1) % scenes.length), SCENE_MS);
    return () => clearTimeout(timer);
  }, [index, reduce]);
  // Kartın köşelerindeki rozetler hafifçe süzülür (waypath'teki uçan balon / iğne gibi).
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(float, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [float, reduce]);
  const bobUp = { transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -9] }) }] };
  const bobDown = { transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [-5, 5] }) }, { rotate: '-8deg' }] };

  return <View style={[styles.welcome, { paddingTop: insets.top + spacing.xs, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
    <StatusBar style="dark" />
    {/* Üst: ortada logo, sağda misafir girişi */}
    <View style={styles.wTop}>
      <View style={styles.wSide} />
      <Image source={brandSymbol} style={styles.wLogo} accessibilityLabel="Veyora" />
      <View style={[styles.wSide, styles.wSideRight]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Hesap açmadan göz at" disabled={Boolean(busy)} onPress={onGuest} hitSlop={10}>
          {busy === 'guest' ? <ActivityIndicator color={colors.ink} size="small" /> : <Text style={styles.wSkip}>Göz at</Text>}
        </Pressable>
      </View>
    </View>

    {/* Başlık: "Hoş geldin" + yeşil vurgulu marka */}
    <Rise style={styles.wTitleBlock}>
      <Text accessibilityRole="header" style={styles.wTitle}>Hoş geldin</Text>
      <View style={styles.wMark}><Text style={styles.wMarkText}>Veyora</Text></View>
    </Rise>

    {/* Manzara kartı + süzülen rozetler */}
    <View style={styles.wCardWrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Sonraki manzara. ' + scene.title + ', ' + scene.caption}
        onPress={() => setIndex((value) => (value + 1) % scenes.length)} style={[styles.wCard, { height: cardHeight }]}>
        {scenes.map((item, sceneIndex) => <SceneImage key={sceneIndex} scene={item} active={sceneIndex === index} height={cardHeight} still={reduce} />)}
        <LinearGradient pointerEvents="none" colors={['#161A1700', '#161A1700', '#161A17B3']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={styles.wCaption}>
          <Rise key={index}>
            <Text style={styles.wCaptionTitle} numberOfLines={1}>{scene.title}</Text>
            <Text style={styles.wCaptionText} numberOfLines={1}>{scene.caption}</Text>
          </Rise>
          <View style={styles.dots}>{scenes.map((_, dot) => <View key={dot} style={[styles.dot, dot === index && styles.dotActive]} />)}</View>
        </View>
      </Pressable>
      <Animated.View pointerEvents="none" style={[styles.wBadge, styles.wBadgeYellow, styles.wBadgeTopRight, bobUp]}>
        <Ionicons name="location" size={26} color={colors.onYellow} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.wBadge, styles.wBadgeGreen, styles.wBadgeLeft, bobDown]}>
        <Ionicons name="airplane" size={22} color={colors.onDark} />
      </Animated.View>
    </View>

    <Text style={styles.wLead}>Saklı köşeleri keşfet, rotanı çiz ve yolculuğunun her adımını kolayca takip et.</Text>
    {compact ? null : <View style={styles.wFacts}>
      {facts.map((item) => <View key={item.title} style={styles.wFact}>
        <View style={styles.wFactIcon}><Ionicons name={item.icon} size={13} color={colors.onYellow} /></View>
        <Text style={styles.wFactText} numberOfLines={1}>{item.title}</Text>
      </View>)}
    </View>}

    {/* Alt: çağrılar */}
    <View style={styles.wActions}>
      {appleAvailable ? <AppleButton disabled={Boolean(busy)} busy={busy === 'apple'} onPress={onApple} /> : null}
      <PrimaryButton title="Kayıt ol" icon="arrow-forward" disabled={Boolean(busy)} onPress={() => onEmail('signUp')} />
      <SpringPressable accessibilityRole="button" disabled={Boolean(busy)} onPress={() => onEmail('signIn')} style={[styles.wSecondary, busy && styles.dimmed]}>
        <Text style={styles.wSecondaryText}>Giriş yap</Text>
      </SpringPressable>
      {error ? <ErrorBanner error={error} /> : null}
      <Text style={styles.wLegal}>
        Devam ederek <LegalLink kind="terms" /> ve <LegalLink kind="privacy" /> kabul edersin. Hesabın ve kayıtların yalnızca bu cihazda saklanır.
      </Text>
    </View>
  </View>;
}

/** Bir sahne: geçişte yumuşak belirme + yavaş yakınlaşma (Ken Burns). Yatay kapaklarda resmin sağ yarısı gösterilir. */
function SceneImage({ scene, active, height, still }: { scene: Scene; active: boolean; height: number; still: boolean }) {
  const { width } = useWindowDimensions();
  const opacity = useRef(new Animated.Value(active ? 1 : 0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: active ? 1 : 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    if (active && !still) {
      scale.setValue(1);
      Animated.timing(scale, { toValue: 1.09, duration: SCENE_MS + 900, easing: Easing.linear, useNativeDriver: true }).start();
    }
  }, [active, opacity, scale, still]);
  const imageWidth = scene.wide ? Math.max(width, height * 1.5) : width;
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale }] }]}>
    <Image source={scene.image} resizeMode="cover" accessible={false}
      style={scene.wide ? { position: 'absolute', top: 0, right: 0, height, width: imageWidth } : StyleSheet.absoluteFill} />
  </Animated.View>;
}

/* ───────────────────────── E-posta formu ───────────────────────── */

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
  const strengthColor = [colors.coral, colors.coral, colors.amber, '#2E8B57'][strength] ?? colors.coral;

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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.formHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="Geri" disabled={disabled} onPress={onBack} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={brand.navy} />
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
          {segmentWidth ? <Animated.View style={[styles.segmentThumb, { width: segmentWidth,
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, segmentWidth] }) }] }]} /> : null}
          {(['signUp', 'signIn'] as const).map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: mode === item }}
            disabled={disabled} onPress={() => { if (mode !== item) { setTouched({}); onMode(item); } }} style={styles.segmentItem}>
            <Text style={[styles.segmentText, mode === item && styles.segmentTextActive]}>{item === 'signUp' ? 'Kayıt ol' : 'Giriş yap'}</Text>
          </Pressable>)}
        </View>

        <Rise key={mode}>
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
                <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
              </Pressable>} />

            {creating && !password ? <Text style={styles.passwordHint}>En az 8 karakter; büyük-küçük harf ve rakam kullanırsan daha güvenli.</Text> : null}
            {creating && password ? <View style={styles.strength}>
              <View style={styles.strengthBars}>{[1, 2, 3].map((level) => <View key={level}
                style={[styles.strengthBar, { backgroundColor: password && strength >= level ? strengthColor : colors.line }]} />)}</View>
              {password ? <Text style={[styles.strengthLabel, { color: strengthColor }]}>{strengthLabel}</Text> : null}
              <View style={styles.rules}>{rules.map((rule) => <View key={rule.label} style={styles.rule2}>
                <Ionicons name={rule.ok ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={rule.ok ? '#2E8B57' : colors.muted} />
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
            <Ionicons name="shield-checkmark-outline" size={15} color={colors.muted} />
            <Text style={styles.trustText}>Bilgilerin yalnızca bu cihazda tutulur, hiçbir sunucuya gönderilmez.</Text>
          </View>
        </Rise>
      </ScrollView>
      {/* Ana düğme klavyenin üstünde sabit: uzun formda kaydırmadan gönderilebilir. */}
      <View style={styles.formFooter}>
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
      <Ionicons name={icon} size={19} color={invalid ? colors.coral : focused ? brand.navy : colors.muted} />
      <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor="#9AA0AA" style={styles.input}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }} {...props} />
      {trailing ?? (valid && props.value ? <Ionicons name="checkmark-circle" size={19} color="#2E8B57" /> : null)}
    </View>
    {hint ? <Text accessibilityLiveRegion="polite" style={styles.hint}>{hint}</Text> : null}
  </View>;
}

function ErrorBanner({ error }: { error: string }) {
  return <Rise><View accessibilityRole="alert" style={styles.error}>
    <Ionicons name="alert-circle" size={18} color={colors.coral} />
    <Text style={styles.errorText}>{error}</Text>
  </View></Rise>;
}

function AppleButton({ disabled, busy, onPress, light }: { disabled: boolean; busy: boolean; onPress: () => void; light?: boolean }) {
  if (busy) return <View style={[styles.appleBusy, light && styles.appleBusyLight]}><ActivityIndicator color={light ? '#000000' : '#FFFFFF'} /></View>;
  return <View pointerEvents={disabled ? 'none' : 'auto'} style={disabled && styles.dimmed}>
    <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={light ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={27} style={styles.apple} onPress={onPress} />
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
function LegalLink({ kind, light }: { kind: 'terms' | 'privacy'; light?: boolean }) {
  const label = kind === 'terms' ? 'kullanım koşullarını' : 'gizlilik ilkelerini';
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
  const ink = gold ? brand.navy : '#FFFFFF';
  return <SpringPressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled || dim), busy: Boolean(busy) }} disabled={disabled}
    onPress={onPress} style={[styles.primary, gold && styles.primaryGold, (disabled || dim) && !busy && styles.dimmed]}>
    {busy ? <ActivityIndicator color={ink} /> : <>
      <Text style={[styles.primaryText, { color: ink }]}>{title}</Text>
      <Ionicons name={icon} size={18} color={ink} />
    </>}
  </SpringPressable>;
}

const green = '#2E8B57';
const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  // Karşılama (tam ekran)
  // Karşılama (waypath düzeni): açık gri zemin, ortada logo, yeşil vurgulu başlık, yuvarlak manzara kartı, yeşil + beyaz düğmeler.
  welcome: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.lg, gap: spacing.md },
  wTop: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  wSide: { flex: 1 },
  wSideRight: { alignItems: 'flex-end' },
  wLogo: { width: 44, height: 44, borderRadius: 12 },
  wSkip: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  wTitleBlock: { alignItems: 'center', gap: 4 },
  wTitle: { color: colors.ink, fontSize: 36, lineHeight: 40, fontWeight: '800', letterSpacing: -1 },
  wMark: { paddingHorizontal: 14, paddingVertical: 2, backgroundColor: colors.green, transform: [{ rotate: '-2deg' }] },
  wMarkText: { color: colors.onDark, fontSize: 36, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  wCardWrap: { marginTop: spacing.xs },
  wCard: { borderRadius: 32, overflow: 'hidden', backgroundColor: colors.paperDeep },
  wCaption: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, gap: 8 },
  wCaptionTitle: { color: colors.onDark, fontSize: 19, fontWeight: '800' },
  wCaptionText: { color: '#FFFFFFD9', fontSize: 13.5, fontWeight: '600' },
  wBadge: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.background,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 5 },
  wBadgeYellow: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.yellow },
  wBadgeGreen: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.green },
  wBadgeTopRight: { top: -18, right: 14 },
  wBadgeLeft: { bottom: 36, left: -12 },
  wLead: { color: colors.muted, fontSize: 16, lineHeight: 23, textAlign: 'center', paddingHorizontal: spacing.sm },
  wFacts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  wFact: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: colors.surface },
  wFactIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.yellow },
  wFactText: { color: colors.ink, fontSize: 12.5, fontWeight: '700' },
  wActions: { marginTop: 'auto', gap: spacing.sm },
  wSecondary: { minHeight: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  wSecondaryText: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  wLegal: { color: colors.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  welcomeTop: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  skip: { minHeight: 36, minWidth: 64, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26' },
  skipText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  welcomeBody: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.lg, gap: spacing.sm },
  sceneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF66' },
  dotActive: { width: 18, backgroundColor: colors.yellow },
  sceneLabel: { color: '#FFFFFFCC', fontSize: 13, fontWeight: '600' },
  welcomeTitle: { color: '#FFFFFF', fontFamily: serifBoldFont, fontSize: 34, lineHeight: 39, letterSpacing: -0.6 },
  welcomeLead: { color: brand.mutedOnNavy, fontSize: 16, lineHeight: 22 },
  props: { gap: 10, marginTop: spacing.xs, marginBottom: spacing.xs },
  propsCompact: { flexDirection: 'row', gap: 6 },
  prop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  propCompact: { flex: 1, gap: 6 },
  propIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF1A' },
  propTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  propDetail: { color: brand.mutedOnNavy, fontSize: 13 },
  signInMuted: { color: brand.mutedOnNavy, fontSize: 15 },
  signInLink: { color: brand.gold, fontSize: 15, fontWeight: '800' },
  welcomeLegal: { color: '#9DAABB', fontSize: 12, lineHeight: 17, textAlign: 'center' },
  legalLink: { color: colors.green, fontWeight: '700', textDecorationLine: 'underline' },
  legalLinkLight: { color: '#FFFFFF' },
  primaryGold: { backgroundColor: brand.gold, shadowColor: '#000000' },
  appleBusyLight: { backgroundColor: '#FFFFFF' },
  // Form eklemeleri
  passwordHint: { color: colors.muted, fontSize: 12.5, lineHeight: 17 },
  consent: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4, marginBottom: spacing.sm },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: colors.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn: { backgroundColor: colors.green, borderColor: colors.green },
  checkboxMissing: { borderColor: colors.coral },
  consentText: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 20 },
  trust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.md },
  trustText: { color: colors.muted, fontSize: 12.5, flexShrink: 1 },
  formFooter: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.sm, gap: spacing.xs, backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  screen: { flex: 1, backgroundColor: brand.cream },
  // Karşılama
  hero: { overflow: 'hidden', backgroundColor: brand.navy },
  heroTop: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: spacing.md, gap: spacing.sm },
  stories: { flexDirection: 'row', gap: 4 },
  story: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#FFFFFF55', overflow: 'hidden' },
  storyFill: { height: 3, backgroundColor: '#FFFFFF' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandIcon: { width: 30, height: 30, borderRadius: 8 },
  brandWord: { color: '#FFFFFF', fontFamily: serifBoldFont, fontSize: 22, letterSpacing: -0.3 },
  heroCaption: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: 46 },
  sceneTitle: { color: '#FFFFFF', fontFamily: serifBoldFont, fontSize: 30, lineHeight: 34, letterSpacing: -0.5,
    textShadowColor: '#00000055', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
  sceneCaption: { color: '#FFFFFFE6', fontSize: 15, marginTop: 4, fontWeight: '600' },
  sheet: { flex: 1, marginTop: -26, backgroundColor: brand.cream, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  sheetBody: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.sm },
  headline: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 26, lineHeight: 31, letterSpacing: -0.5 },
  lead: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
  signInRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, minHeight: 36 },
  muted: { color: colors.muted, fontSize: 15 },
  link: { color: colors.green, fontSize: 15, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: 2 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  dividerText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  guest: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 16,
    borderWidth: 1, borderColor: colors.line, backgroundColor: '#FFFFFF' },
  guestText: { color: brand.navy, fontSize: 16, fontWeight: '700' },
  legal: { color: '#8A909A', fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 2 },
  // Butonlar
  primary: { minHeight: 54, borderRadius: 27, backgroundColor: colors.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    shadowColor: colors.greenDark, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  primaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  apple: { width: '100%', height: 54 },
  appleBusy: { height: 54, borderRadius: 27, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
  // Form
  formScreen: { flex: 1, backgroundColor: colors.background },
  formHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sm, paddingVertical: 4 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerBrand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerIcon: { width: 22, height: 22, borderRadius: 6 },
  headerWord: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 17 },
  formScroll: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 22, backgroundColor: colors.paperDeep, marginTop: spacing.xs },
  segmentThumb: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 18, backgroundColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segmentItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  segmentText: { color: colors.muted, fontSize: 15, fontWeight: '700' },
  segmentTextActive: { color: brand.navy },
  formTitle: { color: brand.navy, fontFamily: serifBoldFont, fontSize: 28, lineHeight: 33, letterSpacing: -0.5, marginTop: spacing.sm },
  formLead: { color: colors.muted, fontSize: 15, lineHeight: 21, marginTop: 4 },
  fields: { gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  fieldLabel: { color: brand.navy, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: 16, borderRadius: 27,
    borderWidth: 1.5, borderColor: colors.line, backgroundColor: '#FFFFFF' },
  fieldFocused: { borderColor: colors.green },
  fieldInvalid: { borderColor: colors.coral },
  input: { flex: 1, color: colors.ink, fontSize: 16, paddingVertical: 12 },
  hint: { color: colors.coral, fontSize: 12.5, marginTop: 5, fontWeight: '600' },
  strength: { gap: 8, marginTop: 2 },
  strengthBars: { flexDirection: 'row', gap: 6 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 12.5, fontWeight: '700' },
  rules: { gap: 5 },
  rule2: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  ruleText: { color: colors.muted, fontSize: 13 },
  ruleOk: { color: green, fontWeight: '600' },
  forgot: { alignSelf: 'flex-end', paddingVertical: 4 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: spacing.sm, borderRadius: 14, backgroundColor: colors.paleCoral, marginBottom: spacing.sm },
  errorText: { flex: 1, color: '#8A3A12', fontSize: 14, lineHeight: 19, fontWeight: '600' },
});
