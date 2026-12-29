import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Modal } from '../../components/Modal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { Scout } from '../../components/AnimatedArtwork';
import { CountUp, Glow } from '../../components/Flourish';
import { Rise, useReduceMotion } from '../../components/motion';
import { Pressable } from '../../components/Pressable';
import { canFadeGlass, MediaGlass } from '../../components/Glass';
import { TravelIconButton } from '../../components/TravelUI';
import { usePlacePhoto } from '../../components/usePlacePhoto';
import { useDiscovery } from '../../context/DiscoveryContext';
import { places as guidePlaces, type Place } from '../../data/places';
import type { IconName } from '../../icons';
import { currentLocale, t, tn, tx } from '../../i18n';
import { formatDuration } from '../../i18n/routeUnits';
import { useDriveLog } from '../../services/driveLog';
import { haptics } from '../../services/haptics';
import { buildYearRecap, hasRecap, recapYears, roadComparison, type RecapPersona, type RecapSource, type YearRecap } from '../../services/yearRecap';

/*
 * YIL ÖZETİ HİKÂYESİ (27 Aralık 2026): tam ekran, dokununca ilerleyen kareler. Yalnız kaydı olan kareler gösterilir.
 * Hesap services/yearRecap.ts'te; her şey cihazdaki kayıttan gelir, paylaşmadıkça telefondan çıkmaz.
 */
type Colors = readonly [string, string, string];
type Scene = ComponentProps<typeof Scout>['scene'];
const SLIDE_MS = 7_000;
const number = (value: number, digits = 0) => value.toLocaleString(currentLocale(), { maximumFractionDigits: digits });
const month = (index: number, style: 'long' | 'narrow') => new Date(2026, index, 15).toLocaleDateString(currentLocale(), { month: style });
const dayName = (at: number) => new Date(at).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' });

const PERSONAS: Record<RecapPersona, { title: string; text: string; scene: Scene }> = {
  ancient: { title: 'Antik çağ yolcusu', text: 'Sütunların arasında kaybolmayı seviyorsun.', scene: 'lookout' },
  castle: { title: 'Kale kâşifi', text: 'Surların tepesinden bakmadan dönmüyorsun.', scene: 'summit' },
  heritage: { title: 'Tarih avcısı', text: 'Eski taşların hikâyesi seni çağırıyor.', scene: 'journal' },
  faith: { title: 'Kadim yapıların dostu', text: 'Manastırların ve eski kiliselerin sessizliği sana iyi geliyor.', scene: 'lookout' },
  museum: { title: 'Müze kurdu', text: 'Gittiğin şehirde önce müzeye uğruyorsun.', scene: 'compass' },
  nature: { title: 'Doğa insanı', text: 'Şehirden çıkınca nefes alıyorsun.', scene: 'summit' },
  water: { title: 'Su sesinin peşinde', text: 'Şelaleler, göller ve mağaralar senin rotan.', scene: 'camera' },
  coast: { title: 'Deniz insanı', text: 'Yolun hep kıyıya çıkıyor.', scene: 'wave' },
  view: { title: 'Manzara avcısı', text: 'En güzel ışığı beklemeye değer buluyorsun.', scene: 'camera' },
  mixed: { title: 'Her telden gezgin', text: 'Tarih de doğa da deniz de aynı yolun durağı senin için.', scene: 'luggage' },
};

/** Cihazdaki kayıtlar; `loaded` olmadan özet eksik çıkar. */
export function useRecapSource(): { source: RecapSource; loaded: boolean } {
  const { visitedPlaceIds, travelMemory, catalogPlaces, userPlaces, travelPoints, trips, userPosts } = useDiscovery();
  const { drives, loaded } = useDriveLog();
  const source = useMemo<RecapSource>(() => {
    const byId = visitedPlaceIds.length ? new Map([...guidePlaces, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])) : new Map<string, Place>();
    return { visitedPlaceIds, visits: travelMemory.visits, placeById: (id) => byId.get(id), travelPoints, drives, trips, posts: userPosts };
  }, [visitedPlaceIds, travelMemory.visits, catalogPlaces, userPlaces, travelPoints, trips, userPosts, drives]);
  return { source, loaded };
}

export function YearRecapStory({ year, onClose }: { year?: number; onClose: () => void }) {
  const { profileName } = useDiscovery();
  const { source, loaded } = useRecapSource();
  // Özet açılışta bir kez hesaplanır: hikâye sürerken arkadaki eşitleme kareleri değiştirmesin.
  const [recap, setRecap] = useState<YearRecap>();
  useEffect(() => { if (loaded && !recap) setRecap(buildYearRecap(year ?? recapYears(source)[0], source)); }, [loaded, recap, source, year]);
  return <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <StatusBar style="light" />
    {recap ? <Story recap={recap} name={profileName} onClose={onClose} /> : <View style={s.screen} />}
  </Modal>;
}

/** "Yılın özeti" sayfası: yıl seçimi, kısa döküm ve hikâyeye giriş. */
export function RecapPage() {
  const { source, loaded } = useRecapSource();
  const years = useMemo(() => recapYears(source), [source]);
  const [chosen, setChosen] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const year = chosen ?? years[0];
  const recap = useMemo(() => buildYearRecap(year, source), [source, year]);
  const ready = hasRecap(recap);
  const persona = recap.persona && PERSONAS[recap.persona.kind];
  const facts = [
    recap.placeCount ? tn('{n} yer', recap.placeCount) : '', recap.provinces.length ? tn('{n} ilde izin var', recap.provinces.length) : '',
    recap.road ? tn('{n} yolculuk, {time} direksiyon', recap.road.drives, { time: formatDuration(recap.road.seconds) }) : '', recap.trips ? tn('{n} gezi planı', recap.trips) : '',
  ].filter(Boolean);
  return <View style={s.gap}>
    {years.length > 1 ? <View style={s.years}>{years.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: item === year }}
      onPress={() => { haptics.selection(); setChosen(item); }} style={[s.yearChip, item === year && s.yearChipOn]}><Text style={[s.yearText, item === year && s.yearTextOn]}>{item}</Text></Pressable>)}</View> : null}
    <View style={s.card}>
      <LinearGradient colors={['#2B1463', '#6439C6', '#B0567E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={s.cardTop}>
        <View style={s.flex}>
          <Text style={s.cardBrand}>Orvian</Text>
          <Text style={s.cardYear} allowFontScaling={false}>{year}</Text>
        </View>
        <Scout scene="journal" size={112} />
      </View>
      {recap.road ? <Text style={s.display}>{number(recap.road.meters / 1000) + ' ' + t('km')}</Text> : null}
      {facts.map((item) => <Text key={item} style={s.lead}>{item}</Text>)}
      {persona ? <Text style={s.cardPersona}>{t(persona.title)}</Text> : null}
      {loaded && !ready ? <Text style={s.text}>{t('Gittiğin yerleri “Gittim” diye işaretle ya da Orvian ile yola çık; özetin kendiliğinden dolar.')}</Text> : null}
      {ready ? <Action icon="play" title={t('Hikâyeyi izle')} onPress={() => { haptics.medium(); setPlaying(true); }} /> : null}
    </View>
    <Text style={s.privacy}>{t('Özet yalnız bu cihazdaki kayıtlardan çıkar; paylaşmadıkça telefonundan çıkmaz.')}</Text>
    {playing ? <YearRecapStory year={year} onClose={() => setPlaying(false)} /> : null}
  </View>;
}

type Slide = { id: string; colors: Colors; body: ReactNode; interactive?: boolean };

function slidesFor(recap: YearRecap, name: string, onClose: () => void): Slide[] {
  if (!hasRecap(recap)) return [{ id: 'empty', colors: ['#2A1557', '#5A35B5', '#9A4B3A'], interactive: true, body: <EmptySlide year={recap.year} onClose={onClose} /> }];
  const persona = recap.persona && PERSONAS[recap.persona.kind];
  const list: Array<Slide | false | undefined> = [
    { id: 'cover', colors: ['#2A1557', '#6238C4', '#B14E3A'], body: <CoverSlide year={recap.year} name={name} /> },
    (recap.placeCount > 0 || recap.provinces.length > 0) && { id: 'places', colors: ['#0F3440', '#17635F', '#2C8763'], body: <PlacesSlide recap={recap} /> },
    recap.road && { id: 'road', colors: ['#17184A', '#2F49B0', '#2B7DB6'], body: <RoadSlide road={recap.road} trips={recap.trips} /> },
    recap.busiest !== undefined && { id: 'months', colors: ['#43163D', '#A02F69', '#B15A1C'], body: <MonthsSlide months={recap.months} busiest={recap.busiest} /> },
    persona && { id: 'persona', colors: ['#0F372B', '#256B4C', '#45803A'], body: <PersonaSlide {...persona} count={recap.persona!.kind === 'mixed' ? undefined : recap.persona!.count} /> },
    (recap.photos.length > 1 || recap.last) && { id: 'moments', colors: ['#291B4C', '#5535B8', '#7B55D3'], body: <MomentsSlide recap={recap} /> },
    { id: 'card', colors: ['#1E0E43', '#4A2A9C', '#8B3F68'], interactive: true, body: <CardSlide recap={recap} name={name} persona={persona?.title} /> },
  ];
  return list.filter((item): item is Slide => Boolean(item));
}

function Story({ recap, name, onClose }: { recap: YearRecap; name: string; onClose: () => void }) {
  const slides = useMemo(() => slidesFor(recap, name, onClose), [recap, name, onClose]);
  const reduceMotion = useReduceMotion();
  const [screenReader, setScreenReader] = useState(false);
  const [cursor, setCursor] = useState({ index: 0, revision: 0 });
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const remaining = useRef(SLIDE_MS);
  const { index } = cursor;
  const slide = slides[Math.min(index, slides.length - 1)];
  const last = index >= slides.length - 1;
  // Son kare paylaşım kartıdır: kendiliğinden kapanmaz.
  const manual = reduceMotion || screenReader || last;

  useEffect(() => {
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader, () => undefined);
    return () => subscription.remove();
  }, []);

  const select = useCallback((next: number) => {
    setHolding(false);
    setCursor((previous) => ({ index: Math.max(0, Math.min(slides.length - 1, next)), revision: previous.revision + 1 }));
  }, [slides.length]);

  useEffect(() => { remaining.current = SLIDE_MS; progress.setValue(0); }, [cursor, progress]);
  useEffect(() => {
    if (holding || manual) return undefined;
    const startedAt = Date.now();
    const animation = Animated.timing(progress, { toValue: 1, duration: Math.max(1, remaining.current), easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    animation.start(({ finished }) => { if (finished) select(index + 1); });
    return () => { animation.stop(); remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt)); };
  }, [cursor, holding, index, manual, progress, select]);

  return <View style={s.screen}>
    <Backdrop colors={slide.colors} />
    <Glow color="#FFFFFF" size={430} breathe style={s.glowTop} />
    <Glow color="#FFFFFF" size={330} style={s.glowBottom} />
    <SafeAreaView style={s.flex}>
      <View style={s.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {slides.map((item, at) => <View key={item.id} style={s.bar}>
          {at < index || (at === index && manual) ? <View style={s.barFill} />
            : at === index ? <Animated.View style={[s.barFill, { transformOrigin: 'left', transform: [{ scaleX: progress }] }]} /> : null}
        </View>)}
      </View>
      <View style={s.header}>
        <Text style={s.brand}>Orvian · {recap.year}</Text>
        <TravelIconButton icon="close" label={t('Kapat')} dark color="#FFFFFF" onPress={onClose} />
      </View>
      <View style={s.flex}>
        <View style={s.zones} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Pressable motion="none" style={s.zoneBack} accessible={false} delayLongPress={180} onPress={() => select(index - 1)} onLongPress={() => setHolding(true)} onPressOut={() => setHolding(false)} />
          <Pressable motion="none" style={s.zoneNext} accessible={false} delayLongPress={180} onPress={() => { if (!last) select(index + 1); }} onLongPress={() => setHolding(true)} onPressOut={() => setHolding(false)} />
        </View>
        <View key={slide.id + cursor.revision} style={s.body} pointerEvents={slide.interactive ? 'box-none' : 'none'}>{slide.body}</View>
      </View>
      {screenReader || reduceMotion ? <View style={s.manual}>
        <TravelIconButton icon="chevron-back" label={t('Önceki')} dark color="#FFFFFF" onPress={() => select(index - 1)} />
        <TravelIconButton icon="chevron-forward" label={t('Sonraki')} dark color="#FFFFFF" onPress={() => select(index + 1)} />
      </View> : null}
    </SafeAreaView>
  </View>;
}

/** Karelerin zemini yumuşakça birbirine geçer. */
function Backdrop({ colors }: { colors: Colors }) {
  const [below, setBelow] = useState(colors);
  const fade = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => {
    if (below === colors) return undefined;
    fade.setValue(0);
    const animation = Animated.timing(fade, { toValue: 1, duration: 340, useNativeDriver: true, isInteraction: false });
    animation.start(({ finished }) => { if (finished) setBelow(colors); });
    return () => animation.stop();
  }, [below, colors, fade]);
  return <>
    <LinearGradient colors={below} start={{ x: .1, y: 0 }} end={{ x: .9, y: 1 }} style={StyleSheet.absoluteFill} />
    {below === colors ? null : <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      <LinearGradient colors={colors} start={{ x: .1, y: 0 }} end={{ x: .9, y: 1 }} style={StyleSheet.absoluteFill} />
    </Animated.View>}
  </>;
}

function CoverSlide({ year, name }: { year: number; name: string }) {
  return <View style={s.centered}>
    <Rise><Scout scene="journal" size={186} /></Rise>
    <Rise delay={120}><Text style={s.year} allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1}>{year}</Text></Rise>
    <Rise delay={240}><Text accessibilityRole="header" style={s.title}>{name.trim() ? t('{name}, bu yıl böyle gezdin', { name: name.trim().split(/\s+/)[0] }) : t('Bu yıl böyle gezdin')}</Text></Rise>
    <Rise delay={380}><Text style={s.text}>{t('Dokunarak ilerle, basılı tutarak durdur.')}</Text></Rise>
  </View>;
}

function PlacesSlide({ recap }: { recap: YearRecap }) {
  const best = recap.places[0];
  const shown = recap.provinces.slice(0, 10);
  const rest = recap.provinces.length - shown.length;
  return <View style={s.stack}>
    {best ? <Rise><HeroPhoto place={best} /></Rise> : null}
    {recap.placeCount ? <Rise delay={90}>
      <CountUp value={recap.placeCount} format={(n) => number(n)} style={s.big} />
      <Text accessibilityRole="header" style={s.title}>{tn('yer haritana eklendi', recap.placeCount)}</Text>
    </Rise> : null}
    {recap.provinces.length ? <Rise delay={230} style={s.gap}>
      <Text style={recap.placeCount ? s.lead : s.title}>{tn('{n} ilde izin var', recap.provinces.length)}</Text>
      <View style={s.pills}>
        {shown.map((item) => <Text key={item} style={s.pill}>{item}</Text>)}
        {rest > 0 ? <Text style={s.pill}>+{rest}</Text> : null}
      </View>
    </Rise> : null}
    {recap.unesco ? <Rise delay={340}><Fact icon="ribbon-outline">{tn('{n} UNESCO Dünya Mirası alanı gördün', recap.unesco)}</Fact></Rise> : null}
  </View>;
}

function HeroPhoto({ place }: { place: Place }) {
  const { source } = usePlacePhoto(place);
  const { height } = useWindowDimensions();
  const [broken, setBroken] = useState(false);
  if (!source || broken) return null;
  return <View style={[s.hero, { height: Math.min(230, height * .27) }]}>
    <Image source={source} style={[StyleSheet.absoluteFill, { width: 'auto', height: 'auto' }]} resizeMode="cover" onError={() => setBroken(true)} accessible={false} />
    <LinearGradient colors={['#00000000', '#000000A8']} style={s.heroShade} />
    <Text style={s.heroName} numberOfLines={1}>{tx(place.name)}</Text>
  </View>;
}

function RoadSlide({ road, trips }: { road: NonNullable<YearRecap['road']>; trips: number }) {
  const like = roadComparison(road.meters);
  return <View style={s.stack}>
    <Rise><Scout scene="compass" size={136} /></Rise>
    <Rise delay={90}>
      <CountUp value={Math.round(road.meters / 1000)} format={(n) => number(n) + ' ' + t('km')} style={s.big} />
      <Text accessibilityRole="header" style={s.title}>{t('Orvian ile yol yaptın')}</Text>
    </Rise>
    {like ? <Rise delay={210}><Text style={s.lead}>{like.kind === 'marathon' ? t('Yaklaşık {n} maraton uzunluğunda.', { n: number(like.times) })
      : t('İstanbul–Ankara yolunun yaklaşık {n} katı.', { n: number(like.times, 1) })}</Text></Rise> : null}
    <Rise delay={320} style={s.gap}>
      <Fact icon="time-outline">{tn('{n} yolculuk, {time} direksiyon', road.drives, { time: formatDuration(road.seconds) })}</Fact>
      <Fact icon="flag-outline">{t('En uzunu: {place}, {km} km', { place: tx(road.longest.to), km: number(road.longest.meters / 1000) })}</Fact>
      {trips ? <Fact icon="calendar-outline">{tn('{n} gezi planı', trips)}</Fact> : null}
    </Rise>
  </View>;
}

function MonthsSlide({ months, busiest }: { months: number[]; busiest: number }) {
  const top = Math.max(...months, 1);
  return <View style={s.stack}>
    <Rise>
      <Text style={s.lead}>{t('En hareketli ayın')}</Text>
      <Text accessibilityRole="header" style={s.display}>{month(busiest, 'long')}</Text>
    </Rise>
    <Rise delay={120}><View style={s.chart} accessible accessibilityLabel={months.map((value, at) => value ? month(at, 'long') + ' ' + number(Math.ceil(value)) : '').filter(Boolean).join(', ')}>
      {months.map((value, at) => <Bar key={at} at={at} share={value / top} on={at === busiest} />)}
    </View></Rise>
    <Rise delay={300}><Text style={s.text}>{t('Ziyaretlerin, yolculukların, gezilerin ve fotoğrafların.')}</Text></Rise>
  </View>;
}

function Bar({ at, share, on }: { at: number; share: number; on: boolean }) {
  const reduce = useReduceMotion();
  const grow = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { grow.setValue(1); return undefined; }
    const animation = Animated.spring(grow, { toValue: 1, delay: 160 + at * 45, speed: 9, bounciness: 5, useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [at, grow, reduce]);
  const height = share > 0 ? 12 + share * 148 : 5;
  return <View style={s.column}>
    <Animated.View style={[s.columnFill, { height, opacity: on ? 1 : share ? .5 : .24, transformOrigin: 'bottom', transform: [{ scaleY: grow }] }]} />
    <Text style={[s.columnLabel, on && s.columnOn]}>{month(at, 'narrow')}</Text>
  </View>;
}

function PersonaSlide({ title, text, scene, count }: { title: string; text: string; scene: Scene; count?: number }) {
  return <View style={s.centered}>
    <Rise><Scout scene={scene} size={196} /></Rise>
    <Rise delay={110}><Text style={[s.lead, s.center]}>{t('Bu yılki gezgin karakterin')}</Text></Rise>
    <Rise delay={200}><Text accessibilityRole="header" style={[s.display, s.center]}>{t(title)}</Text></Rise>
    <Rise delay={310}><Text style={[s.text, s.center]}>{t(text)}{count ? ' ' + t('Bu türden {n} yere gittin.', { n: count }) : ''}</Text></Rise>
  </View>;
}

function MomentsSlide({ recap }: { recap: YearRecap }) {
  // Silinmiş ya da taşınmış dosya boş çerçeve bırakmasın: sıradaki fotoğraf yerine geçer.
  const [broken, setBroken] = useState<readonly string[]>([]);
  const usable = recap.photos.filter((uri) => !broken.includes(uri));
  const photos = usable.slice(0, usable.length >= 4 ? 4 : 2);
  return <View style={s.stack}>
    {photos.length > 1 ? <Rise><View style={s.photos}>
      {photos.map((uri, at) => <Image key={uri} source={{ uri }} accessible={false} onError={() => setBroken((list) => [...list, uri])} style={[s.photo, { transform: [{ rotate: at % 2 ? '1.6deg' : '-1.6deg' }] }]} />)}
    </View></Rise> : <Rise><Scout scene="camera" size={156} /></Rise>}
    <Rise delay={130}><Text accessibilityRole="header" style={s.title}>{recap.photos.length > 1 ? t('{n} fotoğraf notu bıraktın', { n: number(recap.photos.length) }) : t('Haritandaki izler')}</Text></Rise>
    <Rise delay={240} style={s.gap}>
      {recap.first ? <Fact icon="footsteps-outline">{t('İlk işaretin: {place}, {date}', { place: tx(recap.first.place.name), date: dayName(recap.first.at) })}</Fact> : null}
      {recap.last ? <Fact icon="location-outline">{t('Son durağın: {place}, {date}', { place: tx(recap.last.place.name), date: dayName(recap.last.at) })}</Fact> : null}
    </Rise>
  </View>;
}

function Fact({ icon, children }: { icon: IconName; children: string }) {
  return <View style={s.fact}><Ionicons name={icon} size={19} color="#FFFFFF" /><Text style={s.factText}>{children}</Text></View>;
}

function CardSlide({ recap, name, persona }: { recap: YearRecap; name: string; persona?: string }) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stats = ([
    [recap.placeCount, tn('yer', recap.placeCount)], [recap.provinces.length, tn('il', recap.provinces.length)], [recap.road ? Math.round(recap.road.meters / 1000) : 0, t('km')],
    [recap.trips, tn('gezi', recap.trips)], [recap.photos.length, tn('fotoğraf', recap.photos.length)],
  ] as Array<[number, string]>).filter(([value]) => value > 0).slice(0, 4);
  const best = recap.places.slice(0, 3);

  async function shareImage() {
    if (busy || !card.current) return;
    setBusy(true);
    setError('');
    haptics.light();
    try {
      if (!await Sharing.isAvailableAsync()) throw Error('kapalı');
      const file = await captureRef(card.current, { format: 'png', result: 'tmpfile' });
      await Sharing.shareAsync(file, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Yıl özetini paylaş') });
    } catch { setError(t('Görsel paylaşılamadı. Metin olarak paylaşabilirsin.')); } finally { setBusy(false); }
  }
  async function shareText() {
    haptics.light();
    const lines = ['Orvian · ' + recap.year, stats.map(([value, label]) => number(value) + ' ' + label).join(' · '), persona ? t(persona) : '', best.map((place) => tx(place.name)).join(' · ')];
    try { await Share.share({ message: lines.filter(Boolean).join('\n') }, { dialogTitle: t('Yıl özetini paylaş') }); } catch { /* vazgeçildi */ }
  }

  return <View style={s.last} pointerEvents="box-none">
    <Rise><View ref={card} collapsable={false} style={s.card}>
      <LinearGradient colors={['#2B1463', '#6439C6', '#C05F7F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={s.cardTop}>
        <View style={s.flex}>
          <Text style={s.cardBrand}>Orvian</Text>
          <Text style={s.cardYear} allowFontScaling={false}>{recap.year}</Text>
          {name.trim() ? <Text style={s.cardName} numberOfLines={1}>{name.trim()}</Text> : null}
        </View>
        <Scout scene="journal" size={104} active={false} />
      </View>
      <View style={s.stats}>
        {stats.map(([value, label]) => <View key={label} style={s.stat}>
          <Text style={s.statValue} adjustsFontSizeToFit numberOfLines={1}>{number(value)}</Text>
          <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
        </View>)}
      </View>
      {persona ? <Text style={s.cardPersona}>{t(persona)}</Text> : null}
      {best.length ? <Text style={s.cardPlaces} numberOfLines={2}>{best.map((place) => tx(place.name)).join('  ·  ')}</Text> : null}
    </View></Rise>
    <View style={s.actions} pointerEvents="box-none">
      {Platform.OS !== 'web' ? <Action icon="image-outline" title={busy ? t('Hazırlanıyor…') : t('Görseli paylaş')} disabled={busy} onPress={() => { void shareImage(); }} /> : null}
      <Action icon="document-text-outline" title={t('Metin olarak paylaş')} quiet onPress={() => { void shareText(); }} />
      {error ? <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text> : null}
    </View>
  </View>;
}

function EmptySlide({ year, onClose }: { year: number; onClose: () => void }) {
  return <View style={s.centered} pointerEvents="box-none">
    <Rise><Scout scene="luggage" size={176} /></Rise>
    <Rise delay={90}><Text accessibilityRole="header" style={[s.title, s.center]}>{t('{year} için henüz kayıt yok', { year })}</Text></Rise>
    <Rise delay={170}><Text style={[s.text, s.center]}>{t('Gittiğin yerleri “Gittim” diye işaretle ya da Orvian ile yola çık; özetin kendiliğinden dolar.')}</Text></Rise>
    <Action icon="compass-outline" title={t('Keşfe devam et')} onPress={onClose} />
  </View>;
}

function Action({ icon, title, quiet, disabled, onPress }: { icon: IconName; title: string; quiet?: boolean; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.action, quiet && s.actionQuiet, (pressed || disabled) && (canFadeGlass || !quiet) && s.pressed]}>
    {quiet ? <MediaGlass radius={26} fill="#FFFFFF2B" /> : null}
    <Ionicons name={icon} size={19} color={quiet ? '#FFFFFF' : '#2B1463'} />
    <Text style={[s.actionText, quiet && s.actionTextQuiet]}>{title}</Text>
  </Pressable>;
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  screen: { flex: 1, backgroundColor: '#1E0E43', overflow: 'hidden' },
  glowTop: { top: -170, right: -190, opacity: .55 },
  glowBottom: { bottom: -150, left: -160, opacity: .5 },
  bars: { flexDirection: 'row', gap: 4, paddingTop: 8, paddingHorizontal: 14 },
  bar: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: '#FFFFFF4D' },
  barFill: { flex: 1, borderRadius: 2, backgroundColor: '#FFFFFF' },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 18, paddingRight: 12, paddingTop: 4 },
  brand: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: .2 },
  zones: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  zoneBack: { flex: 1 },
  zoneNext: { flex: 2 },
  body: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 22, justifyContent: 'center' },
  manual: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 8 },
  centered: { alignItems: 'center', gap: 13 },
  center: { textAlign: 'center' },
  stack: { gap: 21 },
  gap: { gap: 10 },
  year: { color: '#FFFFFF', fontSize: 104, lineHeight: 112, fontWeight: '900', letterSpacing: -5, fontVariant: ['tabular-nums'] },
  big: { color: '#FFFFFF', fontSize: 74, lineHeight: 82, fontWeight: '900', letterSpacing: -3, fontVariant: ['tabular-nums'] },
  display: { color: '#FFFFFF', fontSize: 42, lineHeight: 48, fontWeight: '900', letterSpacing: -1.2 },
  title: { color: '#FFFFFF', fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -.5 },
  lead: { color: '#FFFFFF', fontSize: 19, lineHeight: 26, fontWeight: '700' },
  text: { color: '#FFFFFFE0', fontSize: 16, lineHeight: 23, fontWeight: '500' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: { color: '#FFFFFF', fontSize: 14, lineHeight: 19, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, overflow: 'hidden', backgroundColor: '#FFFFFF2E' },
  hero: { borderRadius: 28, overflow: 'hidden', backgroundColor: '#FFFFFF22' },
  heroShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 84 },
  heroName: { position: 'absolute', left: 16, right: 16, bottom: 12, color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 46, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: '#FFFFFF24' },
  factText: { flex: 1, color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '700' },
  chart: { height: 190, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  column: { flex: 1, alignItems: 'center', gap: 7 },
  columnFill: { width: '100%', maxWidth: 24, borderRadius: 7, backgroundColor: '#FFFFFF' },
  columnLabel: { color: '#FFFFFFB8', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  columnOn: { color: '#FFFFFF', fontWeight: '900' },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photo: { flexGrow: 1, flexBasis: '44%', height: 148, borderRadius: 20, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#FFFFFF22' },
  last: { gap: 18 },
  card: { borderRadius: 30, overflow: 'hidden', padding: 21, gap: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  cardBrand: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  cardYear: { color: '#FFFFFF', fontSize: 54, lineHeight: 60, fontWeight: '900', letterSpacing: -2 },
  cardName: { color: '#FFFFFFE6', fontSize: 15, lineHeight: 20, fontWeight: '700' },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, minWidth: 0, paddingVertical: 11, paddingHorizontal: 6, borderRadius: 18, alignItems: 'center', backgroundColor: '#FFFFFF26' },
  statValue: { color: '#FFFFFF', fontSize: 23, lineHeight: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { color: '#FFFFFFE6', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  cardPersona: { color: '#FFFFFF', fontSize: 20, lineHeight: 25, fontWeight: '800' },
  cardPlaces: { color: '#FFFFFFE6', fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  actions: { gap: 9 },
  action: { minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 20, backgroundColor: '#FFFFFF' },
  actionQuiet: { backgroundColor: 'transparent' },
  actionText: { color: '#2B1463', fontSize: 16, fontWeight: '800' },
  actionTextQuiet: { color: '#FFFFFF' },
  pressed: { opacity: .66 },
  error: { color: '#FFFFFF', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  yearChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 17, borderRadius: 22, backgroundColor: '#F0EAFB' },
  yearChipOn: { backgroundColor: '#4A2A9C' },
  yearText: { color: '#3A2A60', fontSize: 15, fontWeight: '800' },
  yearTextOn: { color: '#FFFFFF' },
  privacy: { color: '#685E79', fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});
