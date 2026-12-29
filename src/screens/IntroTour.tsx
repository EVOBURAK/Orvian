import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Easing, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AskScene, DriveScene, ExploreScene, FriendsScene, HeroScene, NearbyScene, PassportScene, PlanScene, ToolsScene, introBackground, introNight,
  type SceneProps } from '../components/intro/scenes';
import { Orvian } from '../components/Orvian';
import { Pressable } from '../components/Pressable';
import { useReduceMotion } from '../components/motion';
import { TravelButton, travel } from '../components/TravelUI';
import { languages, t, useLanguage, type Language } from '../i18n';
import { flow, isRTL, railX } from '../i18n/direction';
import { useAppForeground } from '../services/appForeground';
import { haptics } from '../services/haptics';

/*
 * TANITIM (28 Aralık 2026, kullanıcı: "daha güzel, daha profesyonelce yap, uzat, uygulamayı tanıtsın"): sekiz sahnelik kısa film
 * ve konum sayfası. Hikâye gibi kendiliğinden ilerler; basılı tutunca durur, sağa ya da sola dokununca, kaydırınca ve düğmeyle geçilir.
 * Hareketi azalt, ekran okuyucu ya da büyük yazı açıkken kendiliğinden ilerlemez; son sayfada ve konum sayfasında da bekler.
 * Konum sayfasının tek düğmesi doğrudan sistemin izin penceresini açar, "Şimdi değil" yoktur (App Store 5.1.1(iv));
 * izin daha önce sorulduysa (`askLocation` false) bu sayfa hiç gösterilmez. Diğer izinler özelliği kullanınca sorulur.
 */
type Props = {
  initialPage?: number; onPage?: (index: number) => void; onDone: () => void; onLanguage?: () => void;
  /** Telefonun kendi dili ekrandakinden farklıysa: tek dokunuşla ona geçilir. */
  otherLanguage?: Language; onOtherLanguage?: () => void;
  signedIn?: boolean; askLocation?: boolean;
  /** Ayarlar'dan ya da giriş ekranından yeniden izleniyor. */
  replay?: boolean;
};
type Page = { key: string; title: string; detail: string; /** Ekranda kalma süresi (saniye). */ seconds: number; /** Koyu sayfanın zemini. */ night?: string;
  Scene: (props: SceneProps) => React.JSX.Element };

const pagesFor = (location: boolean): Page[] => [
  { key: 'hero', seconds: 9, night: introNight.hero, Scene: HeroScene, title: t('Türkiye, cebinde'),
    detail: t('Haritadaki her ışık gerçek bir yer. Orvian 16 binden fazla tarihî ve doğal yeri tanıyor.') },
  { key: 'explore', seconds: 7.5, Scene: ExploreScene, title: t('Merak ettiğine dokun'),
    detail: t('Kale, müze, koy, şelale… Birine dokun; hikâyesini, fotoğraflarını ve yolunu gör.') },
  { key: 'ask', seconds: 9, Scene: AskScene, title: t('Aklına takılanı Orvian’a sor'),
    detail: t('Nereye gidilir, ne yenir, kaç gün yeter? Yaz, cevaplasın. Telefonu sallaman da yeter.') },
  { key: 'plan', seconds: 8, Scene: PlanScene, title: t('Günün planı hazır'),
    detail: t('Nereye gitmek istediğini yaz. Orvian durakları seçer, yola göre sıraya koyar.') },
  { key: 'drive', seconds: 8, night: introNight.drive, Scene: DriveScene, title: t('Yolu Orvian anlatsın'),
    detail: t('Dönüşleri sesli söyler. Hız sınırını, hız kontrolünü ve trafik ışığını yaklaşırken gösterir.') },
  { key: 'passport', seconds: 8, Scene: PassportScene, title: t('Her gezi bir damga'),
    detail: t('Gittiğin yerleri işaretle. Pasaportun şehir rozetleriyle dolsun, 81 ilde izin kalsın.') },
  { key: 'friends', seconds: 8, Scene: FriendsScene, title: t('Geziyi arkadaşlarınla paylaş'),
    detail: t('Gördüklerini akışta göster. Arkadaşına yer gönder, sesli mesaj bırak.') },
  { key: 'tools', seconds: 8, Scene: ToolsScene, title: t('Yolda lazım olan her şey'),
    detail: t('Lezzetler, buluşma noktası, sesli sözlük, acil durum. Hepsi tek uygulamada, 12 dilde.') },
  ...(location ? [{ key: 'nearby', seconds: 0, Scene: NearbyScene, title: t('Yakınında neler var?'),
    detail: t('Konumun yakındaki yerleri göstermek ve yol tarifini bulunduğun yerden başlatmak için kullanılır.') }] : []),
];

export function IntroTour({ onDone, replay = false, onLanguage, otherLanguage, onOtherLanguage, signedIn = false, askLocation = false, initialPage = 0, onPage }: Props) {
  const screen = useWindowDimensions();
  // Ayarlar'da sayfa olarak açılınca ekrandan kısadır; ölçüsünü yerleşimden alır.
  const [{ width, height }, setBounds] = useState({ width: screen.width, height: screen.height });
  const { top, bottom } = useSafeAreaInsets();
  const { language } = useLanguage();
  const reduce = useReduceMotion();
  const foreground = useAppForeground();
  const pages = useMemo(() => pagesFor(askLocation && !replay), [askLocation, replay, language]);
  const last = pages.length - 1;
  const [index, setIndex] = useState(Math.min(initialPage, last));
  /** Uzağa atlarken (Geç) gidilen sayfa önceden kurulur. */
  const [target, setTarget] = useState(index);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState(false);
  const [reader, setReader] = useState(true);
  const current = useRef(index);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [scrollX] = useState(() => new Animated.Value(railX(index * width, pages.length * width, width)));

  const wide = width >= 640 && width > height * 0.95;
  const textScale = Math.min(1.7, Math.max(1, screen.fontScale));
  const bar = top + 66;
  const footer = 72 + Math.max(bottom, 14);
  const words = (height < 720 ? 150 : 178) * (0.55 + 0.45 * textScale);
  const sceneW = wide ? Math.round(width * 0.5) : width;
  const sceneH = wide ? height : Math.round(Math.max(height * 0.42, height - footer - words));

  useEffect(() => { onPage?.(index); }, [index, onPage]);
  useEffect(() => { pager.current?.scrollTo({ x: railX(current.current * width, pages.length * width, width), animated: false }); }, [pages.length, width]);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((value) => { if (alive) setReader(value); }).catch(() => { if (alive) setReader(false); });
    const change = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => { alive = false; change.remove(); };
  }, []);
  const show = (next: number) => {
    if (next === current.current) return;
    current.current = next;
    setIndex(next);
    setTarget(next);
  };
  const move = (next: number, quiet = false) => {
    const page = Math.max(0, Math.min(last, next));
    if (page === current.current) return;
    if (!quiet) haptics.selection();
    const slide = !reduce && Math.abs(page - current.current) === 1;
    setTarget(page);
    pager.current?.scrollTo({ x: railX(page * width, pages.length * width, width), animated: slide });
    if (!slide) show(page);
  };
  useEffect(() => {
    if (replay || index === 0) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { move(current.current - 1); return true; });
    return () => back.remove();
  }, [replay, index]);

  // Kendiliğinden ilerleme: çubuk dolunca sonraki sayfa. Durunca kaldığı yerden sürer.
  const auto = !reduce && !reader && textScale < 1.3;
  const waits = index === last || pages[index].seconds === 0;
  const running = auto && !waits && !held && !busy && foreground;
  const [fill] = useState(() => new Animated.Value(0));
  const filled = useRef({ page: index, part: 0 });
  const advance = useRef(move);
  useEffect(() => { advance.current = move; });
  useEffect(() => {
    if (filled.current.page !== index) filled.current = { page: index, part: 0 };
    const { part } = filled.current;
    if (!auto || waits) { fill.setValue(1); return; }
    fill.setValue(part);
    if (!running) return;
    const started = Date.now(), whole = pages[index].seconds * 1_000;
    const run = Animated.timing(fill, { toValue: 1, duration: whole * (1 - part), easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    run.start(({ finished }) => { if (finished) advance.current(index + 1, true); });
    return () => {
      run.stop();
      if (filled.current.page === index) filled.current.part = Math.min(0.98, part + (Date.now() - started) / whole);
    };
  }, [auto, waits, running, index, fill, pages]);

  // Hikâye dokunuşu: kısa dokunma geçirir (soldaki üçte bir geri), basılı tutma durdurur.
  const press = useRef({ at: 0, x: 0, y: 0 });
  const release = (x: number, y: number) => {
    setHeld(false);
    const { at, x: fromX, y: fromY } = press.current;
    if (!auto || Date.now() - at > 260 || Math.hypot(x - fromX, y - fromY) > 10) return;
    move(current.current + ((isRTL ? width - x : x) < width * 0.3 ? -1 : 1));
  };

  const page = pages[index];
  const night = Boolean(page.night);
  const asksHere = page.key === 'nearby';
  const next = () => {
    if (index < last) { move(index + 1); return; }
    if (!asksHere) { haptics.selection(); onDone(); return; }
    if (busy) return;
    setBusy(true);
    const { requestForegroundPermissionsAsync } = require('expo-location') as typeof import('expo-location');
    // Cevap ne olursa olsun devam edilir: konum olmadan da her şey açık.
    requestForegroundPermissionsAsync().catch(() => undefined).finally(onDone);
  };

  // Üst çubuk koyu sayfada beyaz, açık sayfada koyu: iki kopyası kaydırmayla birlikte yer değiştirir.
  const stopsAt = pages.map((_, at) => at * width), along = isRTL ? [...pages].reverse() : pages;
  const dark = scrollX.interpolate({ inputRange: stopsAt, outputRange: along.map((item) => item.night ? 1 : 0), extrapolate: 'clamp' });
  const light = scrollX.interpolate({ inputRange: stopsAt, outputRange: along.map((item) => item.night ? 0 : 1), extrapolate: 'clamp' });
  const part = (width - 32 - (pages.length - 1) * 5) / pages.length;
  const other = languages.find((item) => item.code === otherLanguage);

  return <View style={styles.root} onLayout={({ nativeEvent: { layout } }) => {
    if (layout.width > 0 && layout.height > 0 && (width !== layout.width || height !== layout.height)) setBounds({ width: layout.width, height: layout.height });
  }}>
    <StatusBar style={night ? 'light' : 'dark'} />
    <Animated.ScrollView ref={pager} horizontal pagingEnabled bounces={false} showsHorizontalScrollIndicator={false} scrollEventThrottle={16}
      onTouchStart={({ nativeEvent: { pageX, pageY } }) => { press.current = { at: Date.now(), x: pageX, y: pageY }; setHeld(true); }}
      onTouchEnd={({ nativeEvent: { pageX, pageY } }) => release(pageX, pageY)} onTouchCancel={() => setHeld(false)}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true,
        listener: (event: { nativeEvent: { contentOffset: { x: number } } }) => show(Math.max(0, Math.min(last, Math.round(railX(event.nativeEvent.contentOffset.x, pages.length * width, width) / width)))) })}>
      {pages.map(({ key, title, detail, Scene, night: ground }, at) => <View key={key} style={[{ width, height }, wide && styles.row, ground ? { backgroundColor: ground } : null]}
        accessibilityElementsHidden={at !== index} importantForAccessibility={at === index ? 'auto' : 'no-hide-descendants'}>
        {/* Yalnız komşu sahneler kurulu kalır: dokuz sayfanın görselleri aynı anda bellekte durmaz. */}
        {Math.abs(at - index) <= 1 || at === target ? <Scene width={sceneW} height={sceneH} top={bar} live={at === index} index={isRTL ? last - at : at} scrollX={scrollX} />
          : <View style={{ width: sceneW, height: sceneH }} />}
        <ScrollView style={styles.flex} bounces={false} showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.words, { paddingBottom: footer + 6 }, wide && styles.wordsWide]}>
          <Text accessibilityRole="header" style={[styles.title, height < 720 && styles.titleSmall, ground ? styles.titleNight : null]}>{title}</Text>
          <Text style={[styles.detail, height < 720 && styles.detailSmall, ground ? styles.detailNight : null]}>{detail}</Text>
        </ScrollView>
        {/* Uzun metin kaydırılınca düğmenin altından görünmesin. */}
        <View pointerEvents="none" style={[styles.plate, { height: footer, backgroundColor: ground ?? introBackground }, wide && { left: sceneW }]} />
      </View>)}
    </Animated.ScrollView>

    <View pointerEvents="box-none" style={[styles.top, { top: top + 6 }]}>
      <View style={styles.parts} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: pages.length, now: index + 1 }}>
        {pages.map(({ key }, at) => <View key={key} style={[styles.part, { width: part }]}>
          <Animated.View style={[styles.partFill, styles.partDark, { opacity: light }]} />
          <Animated.View style={[styles.partFill, styles.partLight, { opacity: dark }]} />
          {/* Anahtar değişince çubuk yeniden kurulur: yerel sürücü eski konumu bırakmıyor, atlanan sayfanın çubuğu yarım kalıyordu. */}
          {at <= index ? <Animated.View key={at < index ? 'past' : 'now'} style={[StyleSheet.absoluteFill, { transform: [{ translateX: at < index ? 0 : fill.interpolate({ inputRange: [0, 1], outputRange: [-part * flow, 0] }) }] }]}>
            <Animated.View style={[styles.partFill, { backgroundColor: travel.pine, opacity: light }]} />
            <Animated.View style={[styles.partFill, { backgroundColor: '#FFFFFF', opacity: dark }]} />
          </Animated.View> : null}
        </View>)}
      </View>
      <View pointerEvents="box-none" style={styles.bar}>
        <View accessible accessibilityLabel="Orvian">
          <Animated.View style={{ opacity: light }}><Orvian width={112} /></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: dark }]}><Orvian width={112} light /></Animated.View>
        </View>
        <View style={styles.actions}>
          {other && onOtherLanguage && !replay ? <Pressable accessibilityRole="button" accessibilityLabel={other.name} onPress={onOtherLanguage} style={styles.pill}>
            <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>{other.name}</Text>
          </Pressable> : null}
          {onLanguage && !replay ? <Pressable accessibilityRole="button" accessibilityLabel={t('Dil')} onPress={onLanguage} style={styles.pill}>
            <Ionicons name="globe-outline" size={18} color={travel.ink} />
            <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>{language.toUpperCase()}</Text>
          </Pressable> : null}
          {replay ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onDone} style={[styles.pill, styles.round]}>
            <Ionicons name="close" size={21} color={travel.ink} />
          </Pressable> : index < last ? <Pressable accessibilityRole="button" onPress={() => asksLast(pages) ? move(last) : onDone()} style={styles.pill}>
            <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>{t('Geç')}</Text>
          </Pressable> : null}
        </View>
      </View>
    </View>

    <View pointerEvents="box-none" style={[styles.footer, { paddingBottom: Math.max(bottom, 14) }, wide && { left: sceneW }]}>
      <TravelButton title={index < last || asksHere ? t('Devam et') : replay ? t('Kapat') : signedIn ? t('Keşfetmeye başla') : t('Başlayalım')}
        busy={busy} onPress={next} style={styles.next} />
    </View>
  </View>;
}
const asksLast = (pages: Page[]) => pages[pages.length - 1].key === 'nearby';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: introBackground },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  words: { paddingHorizontal: 24, paddingTop: 10, width: '100%', maxWidth: 600, alignSelf: 'center' },
  wordsWide: { flexGrow: 1, justifyContent: 'center' },
  title: { color: travel.ink, fontSize: 34, lineHeight: 39, fontWeight: '800', letterSpacing: -1 },
  titleSmall: { fontSize: 27, lineHeight: 32 },
  titleNight: { color: '#FFFFFF' },
  detail: { color: travel.muted, fontSize: 17, lineHeight: 24, marginTop: 9 },
  detailSmall: { fontSize: 16, lineHeight: 22, marginTop: 7 },
  detailNight: { color: '#D3CAEE' },
  plate: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  top: { position: 'absolute', left: 0, right: 0, gap: 9 },
  parts: { flexDirection: 'row', gap: 5, paddingHorizontal: 16 },
  part: { height: 4, borderRadius: 2, overflow: 'hidden' },
  partFill: { ...StyleSheet.absoluteFill, borderRadius: 2 },
  partDark: { backgroundColor: '#1C10352B' },
  partLight: { backgroundColor: '#FFFFFF4D' },
  bar: { minHeight: 44, paddingLeft: 20, paddingRight: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: 8 },
  pill: { minWidth: 44, minHeight: 42, borderRadius: 21, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#FFFFFFEB', boxShadow: '0px 4px 14px rgba(28, 16, 53, 0.12)' },
  round: { paddingHorizontal: 0, width: 44 },
  pillText: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 10 },
  next: { minHeight: 56, borderRadius: 28, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
