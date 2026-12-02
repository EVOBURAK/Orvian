import { Ionicons } from '@react-native-vector-icons/ionicons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert, Animated, Easing, Image, Keyboard, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, Group, Row, Stat } from '../components/ProfileUI';
import { TravelBackdrop, TravelButton as Button, TravelIconButton as IconButton, TravelMaterial, TravelPanel, travel } from '../components/TravelUI';
import { SpringPressable, useReduceMotion } from '../components/motion';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { useTimelineImport } from '../context/useTimelineImport';
import { useAuth } from '../context/AuthContext';
import { LORDICON_CREDIT } from '../data/lordicons';
import { DEFAULT_NAVIGATION_VOICE, DEFAULT_NAVIGATION_VOICE_SPEED, NAVIGATION_VOICE_KEY, NAVIGATION_VOICE_NAME, navigationClips, NAVIGATION_EFFECTS_KEY,
  NAVIGATION_VOICE_SPEED_KEY, navigationEffects, navigationExtraClips, navigationVoices, setNavigationVoice } from '../data/navigationAudio';
import type { NavigationVoiceId } from '../data/navigationAudio';
import type { NavigationVoiceSpeed } from '../data/navigationAudio';
import { offlineDatasetSize } from '../data/turkeyPlaces';
import { clearToolData, useStored } from '../features/storage';
import { useNavigationAudio } from '../services/navigationAudio';
import { places as seedPlaces } from '../data/places';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { openTripMapEnabled } from '../services/openTripMap';
import { googlePlacesEnabled } from '../services/googlePlaces';
import { clearPlaceCache } from '../services/placeCache';
import { systemFont } from '../theme';

type Props = { visible: boolean; onClose: () => void; onEditProfile: () => void };
type PageId = 'account' | 'travel' | 'map' | 'history' | 'data' | 'about';

const pages: Record<PageId, { title: string; icon: IconName }> = {
  account: { title: 'Hesap ve profil', icon: 'person' },
  travel: { title: 'Rota ve navigasyon', icon: 'navigate' },
  map: { title: 'Harita ve Google', icon: 'map' },
  history: { title: 'Gezi geçmişi', icon: 'footsteps' },
  data: { title: 'Verilerim ve gizlilik', icon: 'lock-closed' },
  about: { title: 'Hakkında', icon: 'information' },
};

const searchIndex: Array<{ label: string; page: PageId; words: string }> = [
  { label: 'Profili düzenle', page: 'account', words: 'ad isim fotoğraf tanıtım renk biyografi' },
  { label: 'Giriş yap veya çıkış yap', page: 'account', words: 'hesap apple e-posta oturum' },
  { label: 'Hesabı sil', page: 'account', words: 'hesap kaldır' },
  { label: 'Varsayılan ulaşım', page: 'travel', words: 'araç araba bisiklet yaya yürüyüş patika trekking mod' },
  { label: 'Yol üstü durak öner', page: 'travel', words: 'manzara seyir şelale kale müze öneri' },
  { label: 'Ücretli yollardan kaçın', page: 'travel', words: 'otoyol köprü gişe hgs' },
  { label: 'Navigasyon sesi', page: 'travel', words: 'anons hız sesli yönlendirme ' + NAVIGATION_VOICE_NAME },
  { label: 'Ses efektleri', page: 'travel', words: 'çan efekt varış' },
  { label: 'Yol tarifi uygulaması', page: 'map', words: 'apple haritalar google maps navigasyon aç' },
  { label: 'Google Maps API anahtarı', page: 'map', words: 'api key anahtar google cloud places sdk' },
  { label: 'Çevrimdışı Türkiye verisi', page: 'map', words: 'internetsiz offline gömülü wikidata' },
  { label: 'Veri kaynakları ve lisanslar', page: 'map', words: 'openstreetmap wikidata wikipedia photon nominatim kaynak' },
  { label: 'Bölge önbelleğini temizle', page: 'map', words: 'önbellek cache tarama yenile' },
  { label: 'Google Zaman Çizelgesi’ni içe aktar', page: 'history', words: 'timeline konum geçmişi json' },
  { label: 'Otomatik check-in', page: 'history', words: 'gidildi otomatik pasaport il' },
  { label: 'Konum geçmişini sil', page: 'history', words: 'konum noktaları temizle' },
  { label: 'Verilerimi dışa aktar', page: 'data', words: 'yedek yedekle json paylaş export' },
  { label: 'Arama geçmişini temizle', page: 'data', words: 'son aramalar' },
  { label: 'Tüm verileri sil', page: 'data', words: 'sıfırla reset fabrika' },
  { label: 'Sürüm', page: 'about', words: 'versiyon' },
  { label: 'Tanıtımı yeniden göster', page: 'about', words: 'onboarding karşılama' },
  { label: 'Veyora’yı paylaş', page: 'about', words: 'arkadaş öner davet' },
];

const sources: Array<{ name: string; detail: string; url: string }> = [
  { name: 'OpenStreetMap', detail: 'Tarihî yerler, müzeler, seyir noktaları, açılış saatleri', url: 'https://www.openstreetmap.org/copyright' },
  { name: 'Wikidata', detail: 'Müze, ören yeri, kale, şelale; UNESCO bilgisi ve fotoğraflar', url: 'https://www.wikidata.org/wiki/Wikidata:Licensing' },
  { name: 'Wikipedia', detail: 'Yer özetleri ve yakın çevre makaleleri', url: 'https://www.wikipedia.org/' },
  { name: 'Photon · Nominatim', detail: 'Adres, işletme ve konum araması', url: 'https://photon.komoot.io/' },
  { name: 'OSRM · Valhalla', detail: 'Araç, yaya ve patika rotaları', url: 'https://routing.openstreetmap.de/about.html' },
  { name: 'Open-Meteo', detail: 'Hava durumu, haftalık tahmin, gün doğumu ve batımı', url: 'https://open-meteo.com/' },
  { name: 'Wikimedia Commons', detail: 'Fotoğraflar ve dosya lisansları', url: 'https://commons.wikimedia.org/wiki/Commons:Licensing' },
  { name: 'Freesound · hollandm', detail: 'Başlangıç ve rota yenileme için ahşap blok kaydı · CC0', url: 'https://freesound.org/people/hollandm/sounds/692828/' },
  { name: 'Freesound · Sadiquecat', detail: 'Varış için çan kaydı · CC0', url: 'https://freesound.org/people/Sadiquecat/sounds/791487/' },
];

const GOOGLE_CONSOLE = 'https://console.cloud.google.com/google/maps-apis/credentials';
const BUNDLE_ID = 'com.roamly.discovery';
const modeLabels: Record<string, string> = { Araç: 'Araç', Bisiklet: 'Bisiklet', Yaya: 'Yaya', Trekking: 'Patika' };

/** Aramada Türkçe karakter ve büyük/küçük harf farkını yok say. */
function fold(text: string) {
  return text.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

type Status = 'on' | 'ready' | 'missing' | 'blocked';

export function SettingsSheet({ visible, onClose, onEditProfile }: Props) {
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const discovery = useDiscovery();
  const {
    profileName, profileBio, profilePhotoUri, routePreferences, setRoutePreferences, mapProvider, setMapProvider,
    savedPlaceIds, visitedPlaceIds, savedUserRoutes, trips, userPlaces, recentSearches, clearRecentSearches, restartOnboarding, exportData, resetAllData,
    coordsVersion, travelPoints, autoCheckIn, setAutoCheckIn, clearTravel,
  } = discovery;
  const timeline = useTimelineImport();
  const auth = useAuth();
  const [failedPhotoUri, setFailedPhotoUri] = useState<string>();
  const [navigationSoundEffects, setNavigationSoundEffects] = useStored(NAVIGATION_EFFECTS_KEY, true);
  const [navigationVoiceSpeed, setNavigationVoiceSpeed] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  const [navigationVoice, setNavigationVoiceStored] = useStored<NavigationVoiceId>(NAVIGATION_VOICE_KEY, DEFAULT_NAVIGATION_VOICE);
  setNavigationVoice(navigationVoice);
  const { play: playPreview, stop: stopPreview } = useNavigationAudio(navigationVoiceSpeed);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<PageId | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const editAfterDismiss = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const pageSheet = Platform.OS === 'ios';
  const version = Constants.expoConfig?.version ?? '1.0.0';
  void coordsVersion; // Doğrulama ilerledikçe sayılar güncellensin.

  // Kapanınca bir sonraki açılış ana sayfadan başlasın.
  useEffect(() => {
    if (visible) return;
    stopPreview();
    setPage(null);
    setQuery('');
    setGuideOpen(false);
    progress.setValue(0);
  }, [visible, stopPreview, progress]);

  // --- Google durumu: bu cihazda gerçekte ne çalışıyor? ---
  const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const mapsKeys = Constants.expoConfig?.extra?.googleMaps as { iosEnabled?: boolean; androidEnabled?: boolean } | undefined;
  const sdkKey = Platform.OS === 'ios' ? Boolean(mapsKeys?.iosEnabled) : Boolean(mapsKeys?.androidEnabled);
  const googleMapActive = Platform.OS === 'android' || (mapProvider === 'google' && sdkKey && !expoGo);
  const mapStatus: { state: Status; value: string; detail: string } = Platform.OS === 'android'
    ? { state: 'on', value: 'Varsayılan', detail: 'Android’de uygulama içi harita Google Maps.' }
    : expoGo ? { state: 'blocked', value: 'Expo Go’da yok', detail: 'Expo Go senin anahtarını taşımaz. Google haritası için uygulamanın kendi derlemesi gerekir; şimdilik Apple Haritalar kullanılıyor.' }
      : !sdkKey ? { state: 'missing', value: 'Anahtar yok', detail: '.env → GOOGLE_MAPS_IOS_API_KEY (Maps SDK for iOS), sonra yeniden derle.' }
        : mapProvider === 'google' ? { state: 'on', value: 'Etkin', detail: 'Harita Google Maps ile çiziliyor.' }
          : { state: 'ready', value: 'Hazır', detail: 'Yukarıdan Google Maps’i seçersen harita Google ile çizilir.' };
  const placesStatus: { state: Status; value: string; detail: string } = !googlePlacesEnabled
    ? { state: 'missing', value: 'Anahtar yok', detail: '.env → EXPO_PUBLIC_GOOGLE_PLACES_KEY (Places API (New)). Puan, yorum sayısı, fotoğraf ve açılış saatleri ekler.' }
    : googleMapActive ? { state: 'on', value: 'Etkin', detail: 'Google puanları ve fotoğrafları haritaya ekleniyor.' }
      : { state: 'ready', value: 'Bekliyor', detail: 'Google şartları gereği Google yerleri yalnızca Google haritasının üstünde gösterilebilir.' };
  const offlineCount = useMemo(() => (page === 'map' ? offlineDatasetSize() : 0), [page]);
  const curated = seedPlaces;
  const verified = curated.filter((place) => /doğrulandı/.test(place.verificationLabel)).length;

  // --- Sayfa geçişi ---
  function animateTo(value: 0 | 1, done?: () => void) {
    Animated.timing(progress, { toValue: value, duration: reduce ? 0 : value ? 340 : 260, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished) done?.(); });
  }
  function open(next: PageId) {
    Keyboard.dismiss();
    haptics.selection();
    setPage(next);
    progress.setValue(0);
    animateTo(1);
  }
  function back() {
    haptics.light();
    animateTo(0, () => { setPage(null); setGuideOpen(false); });
  }
  const backRef = useRef(back);
  backRef.current = back;
  // Sol kenardan sağa kaydırınca geri (iOS hareketi).
  const edgeSwipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (event, gesture) => event.nativeEvent.pageX - gesture.dx < 32 && gesture.dx > 10 && Math.abs(gesture.dy) < gesture.dx,
    onPanResponderMove: (_, gesture) => progress.setValue(Math.max(0, Math.min(1, 1 - gesture.dx / width))),
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dx > width * 0.33 || gesture.vx > 0.6) backRef.current();
      else Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 0 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 0 }).start(),
  }), [progress, width]);
  const mainX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.28] });
  const detailX = progress.interpolate({ inputRange: [0, 1], outputRange: [width, 0] });
  const dim = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.08] });

  // --- Eylemler ---
  async function exportAll() {
    haptics.selection();
    try {
      await Share.share({ title: 'Veyora verilerim', message: exportData() });
    } catch {
      Alert.alert('Dışa aktarılamadı', 'Biraz sonra tekrar dene.');
    }
  }
  function confirmReset() {
    Alert.alert('Tüm veriler silinsin mi?', 'Kayıtlı yerler, rotalar, geziler, keşif notların, fotoğrafların ve profilin bu cihazdan kalıcı olarak silinir. Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Hepsini sil', style: 'destructive', onPress: () => { haptics.warning(); resetAllData(); void clearToolData(); onClose(); } },
    ]);
  }
  function editProfile() {
    editAfterDismiss.current = pageSheet;
    onClose();
    if (!pageSheet) setTimeout(onEditProfile, 0);
  }
  function finishDismissal() {
    if (!editAfterDismiss.current) return;
    editAfterDismiss.current = false;
    onEditProfile();
  }
  const openUrl = (url: string) => { Linking.openURL(url).catch(() => undefined); };

  // --- Ana sayfa özetleri ---
  const summaries: Record<PageId, string> = {
    account: auth.account ? (auth.account.provider === 'apple' ? 'Apple ile giriş' : 'E-posta ile giriş') : 'Misafir',
    travel: (modeLabels[routePreferences.mode] ?? routePreferences.mode) + ' · ses ' + navigationVoiceSpeed.replace('.', ',') + '× · '
      + (routePreferences.avoidTolls ? 'ücretli yollar kapalı' : 'ücretli yollar açık'),
    map: (Platform.OS === 'android' || mapProvider === 'google' ? 'Google Maps' : 'Apple Haritalar') + ' · '
      + (googlePlacesEnabled || sdkKey ? 'Google anahtarı var' : 'Google anahtarı yok'),
    history: (autoCheckIn ? 'Otomatik check-in açık' : 'Otomatik check-in kapalı')
      + (travelPoints.length ? ' · ' + travelPoints.length.toLocaleString('tr-TR') + ' nokta' : ''),
    data: savedPlaceIds.length + ' yer · ' + savedUserRoutes.length + ' rota · ' + trips.length + ' gezi · yalnızca bu cihazda',
    about: 'Sürüm ' + version,
  };
  const folded = fold(query.trim());
  const results = folded ? searchIndex.filter((item) => fold(item.label + ' ' + item.words + ' ' + pages[item.page].title).includes(folded)) : [];

  const avatar = (size: number) => <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]} accessible={false}>
    {profilePhotoUri && profilePhotoUri !== failedPhotoUri
      ? <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} onError={() => setFailedPhotoUri(profilePhotoUri)} accessible={false} />
      : <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{profileInitials(profileName) || '?'}</Text>}
  </View>;

  const toggle = (label: string, value: boolean, onChange: (value: boolean) => void) =>
    <Switch accessibilityLabel={label} value={value} onValueChange={(next) => { haptics.selection(); onChange(next); }}
      trackColor={{ true: travel.pine, false: travel.mint }} ios_backgroundColor={travel.mint} thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} />;
  const check = (checked: boolean) => checked ? <Ionicons name="checkmark" size={20} color={travel.ink} /> : <View />;

  // --- Alt sayfalar ---
  function renderPage(id: PageId): ReactNode {
    switch (id) {
      case 'account': return <>
        <TravelPanel style={styles.identity}>
          {avatar(66)}
          <Text style={styles.identityName} numberOfLines={1}>{profileName || 'Gezgin'}</Text>
          <Text style={styles.identitySub} numberOfLines={2}>{profileBio || 'Ad, fotoğraf, tanıtım ve profil rengi'}</Text>
          <Button secondary icon="create-outline" title="Profili düzenle" onPress={editProfile} />
        </TravelPanel>
        <Group title="Hesap" footer={auth.account ? 'Hesabın yalnızca bu cihazda tutulur. Hesabı silmek kayıtlı yerlerini, gezilerini ve pasaportunu silmez; onlar için “Verilerim ve gizlilik” bölümünü kullan.' : 'Hesap oluşturup Apple ile ya da e-postayla giriş yapabilirsin. Hesap yalnızca bu cihazda tutulur.'}>
          {auth.account ? <>
            <Row icon={auth.account.provider === 'apple' ? 'logo-apple' : 'mail'} title={auth.account.name} subtitle={auth.account.email}
              value={auth.account.provider === 'apple' ? 'Apple' : 'E-posta'} />
            <Row icon="log-out" title="Çıkış yap" onPress={() => { haptics.light(); onClose(); void auth.signOut(); }} />
            <Row icon="person-remove" destructive title="Hesabı sil" subtitle="Bu cihazdaki hesap ve şifre bilgisi kalıcı olarak silinir"
              onPress={() => Alert.alert('Hesabın silinsin mi?', 'Bu işlem geri alınamaz. Hesabın ve şifre bilgin bu cihazdan kalıcı olarak silinir.', [
                { text: 'Vazgeç', style: 'cancel' },
                { text: 'Hesabı sil', style: 'destructive', onPress: () => { haptics.warning(); onClose(); void auth.deleteAccount(); } },
              ])} last />
          </> : <Row icon="person-add" title="Giriş yap veya hesap oluştur" subtitle="Şu an misafir olarak kullanıyorsun"
            onPress={() => { onClose(); void auth.signOut(); }} last />}
        </Group>
      </>;
      case 'travel': return <>
        <Group title="Varsayılan ulaşım" footer="Yeni rotalar bu tercihlerle başlar. Rota ekranında her seferinde değiştirebilirsin.">
          <View style={styles.segmentWrap}>
            <SegmentTrack value={routePreferences.mode} onChange={(mode) => setRoutePreferences({ mode })} options={[
              { value: 'Araç', label: 'Araç', icon: 'car' },
              { value: 'Bisiklet', label: 'Bisiklet', icon: 'bicycle' },
              { value: 'Yaya', label: 'Yaya', icon: 'walk' },
              { value: 'Trekking', label: 'Patika', icon: 'trail-sign' },
            ] as const} />
          </View>
          <Row icon="eye" title="Yol üstü durak öner" subtitle="Seyir noktası, şelale, kale ve müze"
            trailing={toggle('Yol üstü durak öner', routePreferences.scenic, (scenic) => setRoutePreferences({ scenic }))} />
          <Row icon="card" title="Ücretli yollardan kaçın" subtitle="Otoyol ve köprü gişeleri · yalnızca araç rotalarında"
            trailing={toggle('Ücretli yollardan kaçın', routePreferences.avoidTolls, (avoidTolls) => setRoutePreferences({ avoidTolls }))} last />
        </Group>

        <Text style={styles.sectionTitle}>Navigasyon sesi</Text>
        <View style={styles.voiceRow}>
          {navigationVoices.map((voice) => {
            const active = navigationVoice === voice.id;
            return <SpringPressable key={voice.id} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={voice.name + ', ' + voice.detail}
              scaleTo={0.96} onPress={() => {
                haptics.selection();
                setNavigationVoiceStored(voice.id);
                setNavigationVoice(voice.id);
                playPreview(voice.id === 'orcun' && navigationExtraClips.camera ? [navigationClips.start, navigationExtraClips.camera] : [navigationClips.start]);
              }} style={[styles.voiceCard, active && styles.voiceCardOn]}>
              <TravelMaterial radius={22} />
              <View style={[styles.voiceIcon, active && styles.voiceIconOn]}>
                <Ionicons name={voice.id === 'orcun' ? 'sparkles' : 'mic'} size={20} color={travel.ink} />
              </View>
              <Text style={styles.voiceName}>{voice.name}</Text>
              <Text style={styles.voiceDetail}>{voice.detail}</Text>
              {active ? <View style={styles.voiceCheck}><Ionicons name="checkmark" size={13} color={travel.inverse} /></View> : null}
            </SpringPressable>;
          })}
        </View>
        <Group footer="Esin gerçek bir seslendirme; Orçun yapay zekâ ile (ElevenLabs) üretildi ve radar, trafik ışığı, hız uyarılarını da kendi sesiyle okur.">
          <View style={styles.segmentWrap}>
            <SegmentTrack value={navigationVoiceSpeed} onChange={setNavigationVoiceSpeed} options={[
              { value: '0.8', label: 'Sakin · 0,8×', icon: 'speedometer' },
              { value: '0.7', label: 'Daha yavaş · 0,7×', icon: 'hourglass' },
            ] as const} />
          </View>
          <Row icon="play" title={(navigationVoices.find((voice) => voice.id === navigationVoice)?.name ?? NAVIGATION_VOICE_NAME) + ' · Türkçe'}
            subtitle="Seçili hızda örnek anonsu dinle" onPress={() => playPreview([navigationClips.start, navigationClips['roundabout-2']])} />
          <Row icon="musical-notes" title="Ses efektleri" subtitle="Başlangıç, rota yenileme ve varış"
            trailing={toggle('Ses efektleri', navigationSoundEffects, (next) => { setNavigationSoundEffects(next); if (next) playPreview([navigationEffects.start]); else stopPreview(); })} last />
        </Group>
      </>;
      case 'map': return <>
        <Group title="Yol tarifi uygulaması" footer={Platform.OS === 'ios' ? 'Navigasyonu dışarıda başlatınca bu uygulama açılır. Google Maps seçiliyken (ve kendi derlemende anahtar varken) uygulama içi harita da Google ile çizilir.' : 'Android’de yol tarifleri Google Maps’te açılır.'}>
          {Platform.OS === 'ios' ? <>
            <Row icon="map" title="Apple Haritalar" checked={mapProvider === 'apple'} onPress={() => setMapProvider('apple')} trailing={check(mapProvider === 'apple')} />
            <Row icon="logo-google" title="Google Maps" checked={mapProvider === 'google'} onPress={() => setMapProvider('google')} trailing={check(mapProvider === 'google')} last />
          </> : <Row icon="logo-google" title="Google Maps" value="Varsayılan" last />}
        </Group>

        <Group title="Google bu cihazda">
          <Row icon="map" title="Uygulama içi Google haritası" subtitle={mapStatus.detail} trailing={<StatusPill status={mapStatus} />} />
          <Row icon="star" title="Google yerleri · puan, fotoğraf" subtitle={placesStatus.detail} trailing={<StatusPill status={placesStatus} />} />
          <Row icon="key" title="Google API anahtarı nasıl alınır?" subtitle="5 adım · yaklaşık 10 dakika"
            onPress={() => setGuideOpen((value) => !value)} trailing={<Ionicons name={guideOpen ? 'chevron-up' : 'chevron-down'} size={16} color={travel.faint} />} last={!guideOpen} />
          {guideOpen ? <View style={styles.guide}>
            <GuideStep n={1} title="Projeyi aç" text="console.cloud.google.com’da Google hesabınla gir, yeni bir proje oluştur ve faturalandırmayı (kart) bağla. Harita SDK’sı ücretsiz; Places her ay belli bir sayıya kadar ücretsiz." />
            <GuideStep n={2} title="API’leri etkinleştir" text={'“Maps SDK for iOS” (Android için “Maps SDK for Android”). Puan ve fotoğraf istiyorsan ayrıca “Places API (New)”.'} />
            <GuideStep n={3} title="Anahtarı oluştur" text="Keys & Credentials → Create credentials → API key." />
            <GuideStep n={4} title="Kısıtla" text={'Harita anahtarı: Application restrictions → iOS apps → ' + BUNDLE_ID + '. Places anahtarı: API restrictions → yalnızca Places API (New), Quotas’tan günlük sınır koy.'} />
            <GuideStep n={5} title="Projeye yaz" text={'Proje klasöründeki .env dosyasına GOOGLE_MAPS_IOS_API_KEY= ve EXPO_PUBLIC_GOOGLE_PLACES_KEY= satırlarını ekle. Harita anahtarı uygulamanın içine derlenir: iPhone’da Expo Go ile değil, kendi derlemenle çalışır.'} last />
            <Button icon="open-outline" title="Google Cloud’u aç" onPress={() => openUrl(GOOGLE_CONSOLE)} />
          </View> : null}
        </Group>

        <Group title="Harita verisi" footer={'Google olmadan da harita dolu: yerler OpenStreetMap, Wikidata ve Wikipedia’dan canlı gelir; sunucular yanıt vermezse gömülü Türkiye verisi devreye girer. Seçki yerlerinden ' + verified + '/' + curated.length + ' tanesinin konumu Wikidata ile doğrulandı.'}>
          <Row icon="cloud-offline" title="Çevrimdışı Türkiye verisi" subtitle="İnternetsiz · Wikidata (CC0) · ören yeri, kale, müze, cami, şelale…"
            value={offlineCount ? offlineCount.toLocaleString('tr-TR') + ' yer' : '—'} />
          <Row icon="key" title="OpenTripMap" subtitle="İsteğe bağlı · popülerlik puanı" value={openTripMapEnabled ? 'Etkin' : 'Anahtar yok'} />
          <Row icon="earth" title="Google Earth · Street View" subtitle="Yer kartından 3B ve sokak görünümü · anahtar gerekmez" value="Her yerde" />
          <Row icon="refresh" title="Bölge önbelleğini temizle" subtitle="Taranmış bölgeler bir sonraki açılışta yeniden taranır"
            onPress={() => { void clearPlaceCache().then(() => Alert.alert('Önbellek temizlendi', 'Bölgeler bir sonraki açılışta güncel veriyle yeniden taranacak.')); }} last />
        </Group>

        <Group title="Kaynaklar">
          {sources.map((source, index) => <Row key={source.name} icon="server" title={source.name} subtitle={source.detail}
            onPress={() => openUrl(source.url)} trailing={<Ionicons name="open-outline" size={15} color={travel.faint} />} last={index === sources.length - 1} />)}
        </Group>
      </>;
      case 'history': return <>
        <TravelPanel style={styles.historyHero}>
          <Text style={styles.heroValue}>{travelPoints.length.toLocaleString('tr-TR')}</Text>
          <Text style={styles.heroLabel}>konum noktası · {visitedPlaceIds.length} gidilen yer</Text>
        </TravelPanel>
        <Group title="İçe aktar" footer="Apple Haritalar ziyaret geçmişini başka uygulamalara açmıyor. Google Haritalar Zaman Çizelgesi ise telefonunda tutuluyor ve dosya olarak dışa aktarılabiliyor: o dosyayı seçince gittiğin iller ve yerler otomatik eklenir. Konumların hiçbir sunucuya gönderilmez.">
          <Row icon="logo-google" title={timeline.busy ? 'Aktarılıyor…' : 'Google Zaman Çizelgesi’ni içe aktar'}
            subtitle={travelPoints.length ? 'Tekrar aktarınca birleşir' : 'Google Haritalar’dan dışa aktardığın JSON dosyası'}
            onPress={timeline.busy ? undefined : timeline.start} last />
        </Group>
        <Group title="Otomatik" footer="Harita açıkken bir yerin yanında yaklaşık 1,5 dakika kalınca o yer “gidildi” olur, bulunduğun il pasaportuna işlenir.">
          <Row icon="location" title="Otomatik check-in" trailing={toggle('Otomatik check-in', autoCheckIn, setAutoCheckIn)} last={!travelPoints.length} />
          {travelPoints.length ? <Row icon="trash" destructive title="Konum geçmişini sil" subtitle="“Gidildi” işaretlerin kalır"
            onPress={() => Alert.alert('Konum geçmişi silinsin mi?', 'Aktarılan ve kaydedilen konum noktaları bu cihazdan silinir. “Gidildi” işaretlediğin yerler kalır.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: () => { haptics.light(); clearTravel(); } },
            ])} last /> : null}
        </Group>
      </>;
      case 'data': return <>
        <TravelPanel style={styles.statRow}>
          <Stat value={savedPlaceIds.length} label="Kayıt" />
          <Stat value={visitedPlaceIds.length} label="Gidilen" />
          <Stat value={savedUserRoutes.length} label="Rota" />
          <Stat value={trips.length} label="Gezi" />
        </TravelPanel>
        <Group title="Bu cihazda" footer={'Bütün kayıtların (' + userPlaces.length + ' keşif notu dahil) yalnızca bu cihazda tutulur; hiçbir sunucuya gönderilmez.'}>
          <Row icon="share" title="Verilerimi dışa aktar" subtitle="JSON olarak paylaş veya Dosyalar’a kaydet" onPress={exportAll} />
          <Row icon="time" title="Arama geçmişini temizle" value={recentSearches.length ? recentSearches.length + ' kayıt' : 'Boş'}
            onPress={recentSearches.length ? clearRecentSearches : undefined} last />
        </Group>
        <Group footer="Kayıtlı yerler, rotalar, geziler, notlar, fotoğraflar ve profil bu cihazdan kalıcı olarak silinir.">
          <Row icon="trash" destructive title="Tüm verileri sil" onPress={confirmReset} last />
        </Group>
      </>;
      case 'about': return <>
        <View style={styles.aboutMark}>
          <View style={styles.aboutIcon}>
            <Ionicons name="compass" size={44} color={travel.inverse} />
          </View>
          <Text style={styles.aboutName}>Veyora</Text>
          <Text style={styles.identitySub}>Sürüm {version}</Text>
        </View>
        <Group>
          <Row icon="share-social" title="Veyora’yı paylaş"
            onPress={() => { Share.share({ message: 'Veyora ile tarihî yerleri, müzeleri ve yol üstü manzaralarını keşfet.' }).catch(() => undefined); }} />
          <Row icon="sparkles" title="Tanıtımı yeniden göster" onPress={() => { onClose(); restartOnboarding(); }} last />
        </Group>
        <Text style={styles.legal}>{LORDICON_CREDIT} (lordicon.com). Döviz kurları Avrupa Merkez Bankası (Frankfurter). Harita verisi © OpenStreetMap katkıcıları (ODbL). Wikidata verisi CC0. Wikipedia metinleri CC BY-SA. Hava durumu Open-Meteo (CC BY 4.0). Başlık yazısı Zodiak (Indian Type Foundry).</Text>
      </>;
    }
  }

  const main = <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 26 }]}>
    <View style={styles.search}>
      <TravelMaterial radius={24} />
      <Ionicons name="search-outline" size={19} color={travel.muted} />
      <TextInput value={query} onChangeText={setQuery} placeholder="Ayarlarda ara" placeholderTextColor={travel.muted} style={styles.searchInput}
        returnKeyType="search" autoCorrect={false} accessibilityLabel="Ayarlarda ara" clearButtonMode="never" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" style={styles.clearSearch} onPress={() => setQuery('')}>
        <Ionicons name="close-circle-outline" size={19} color={travel.muted} />
      </Pressable> : null}
    </View>

    {folded ? (results.length ? <Group title={results.length + ' sonuç'}>
      {results.map((item, index) => <Row key={item.label} icon={pages[item.page].icon} title={item.label}
        subtitle={pages[item.page].title} onPress={() => open(item.page)} last={index === results.length - 1} />)}
    </Group> : <EmptyState icon="search-outline" title="Ayar bulunamadı" body={'“' + query.trim() + '” için sonuç yok.'} />) : <>
      <SpringPressable accessibilityRole="button" accessibilityLabel={'Hesap ve profil, ' + (profileName || 'Gezgin')}
        onPress={() => open('account')} hitSlop={0} scaleTo={0.98} style={styles.profileCard}>
        <LinearGradient pointerEvents="none" colors={['#EFF5FA', '#E5E0EE']} start={{ x: 0.1, y: 0 }} end={{ x: 0.94, y: 1 }}
          style={StyleSheet.absoluteFill} />
        {avatar(55)}
        <View style={styles.flex}>
          <Text style={styles.profileName}>{profileName || 'Gezgin'}</Text>
          <Text style={styles.profileMeta}>{auth.account ? (auth.account.email || summaries.account) : 'Misafir hesabı'}</Text>
        </View>
        <View style={styles.accountArrow}>
          <TravelMaterial radius={19} />
          <Ionicons name="chevron-forward" size={17} color={travel.ink} />
        </View>
      </SpringPressable>

      <Group title="Hızlı ayarlar">
        <Row icon="location-outline" title="Otomatik check-in" trailing={toggle('Otomatik check-in', autoCheckIn, setAutoCheckIn)} />
        <Row icon="musical-notes-outline" title="Ses efektleri" trailing={toggle('Ses efektleri', navigationSoundEffects, (next) => {
          setNavigationSoundEffects(next);
          if (!next) stopPreview();
        })} />
        <Row icon="eye-outline" title="Yol üstü durak öner" trailing={toggle('Yol üstü durak öner', routePreferences.scenic,
          (scenic) => setRoutePreferences({ scenic }))} />
        <Row icon="card-outline" title="Ücretli yollardan kaçın" trailing={toggle('Ücretli yollardan kaçın', routePreferences.avoidTolls,
          (avoidTolls) => setRoutePreferences({ avoidTolls }))} last />
      </Group>

      <Group title="Yolculuk">
        {(['travel', 'map', 'history'] as const).map((id, index) => <Row key={id} icon={pages[id].icon} title={pages[id].title}
          subtitle={summaries[id]} onPress={() => open(id)} last={index === 2} />)}
      </Group>
      <Group title="Uygulama">
        {(['data', 'about'] as const).map((id, index) => <Row key={id} icon={pages[id].icon} title={pages[id].title}
          subtitle={summaries[id]} onPress={() => open(id)} last={index === 1} />)}
      </Group>
    </>}
  </ScrollView>;

  return <Modal visible={visible} animationType="slide" presentationStyle={pageSheet ? 'pageSheet' : 'fullScreen'}
    onDismiss={pageSheet ? finishDismissal : undefined} onRequestClose={() => (Platform.OS === 'android' && page ? back() : onClose())}>
    <View style={styles.root}>
      <Animated.View style={[styles.layer, { transform: [{ translateX: mainX }] }]}
        importantForAccessibility={page ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={Boolean(page)}>
        <TravelBackdrop />
        <Header title="Ayarlar" onDone={onClose} />
        {main}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: dim }]} />
      </Animated.View>

      {page ? <Animated.View {...edgeSwipe.panHandlers} style={[styles.layer, styles.detail, { transform: [{ translateX: detailX }] }]}>
        <TravelBackdrop />
        <Header title={pages[page].title} onBack={back} onDone={onClose} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 26 }]}>
          {renderPage(page)}
        </ScrollView>
      </Animated.View> : null}
    </View>
  </Modal>;
}

/* ---------- Parçalar ---------- */

function Header({ title, onBack, onDone }: { title: string; onBack?: () => void; onDone: () => void }) {
  const { top } = useSafeAreaInsets();
  return <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 14 : top + 10 }]}>
    {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Ayarlar’a dön" onPress={onBack} style={styles.back}>
      <TravelMaterial radius={22} />
      <Ionicons name="chevron-back" size={17} color={travel.ink} />
      <Text style={styles.backText}>Ayarlar</Text>
    </Pressable> : null}
    <View style={styles.titleRow}>
      <Text accessibilityRole="header" style={[styles.title, onBack && styles.titleSmall]}>{title}</Text>
      <IconButton icon="close" label="Ayarları kapat" onPress={onDone} />
    </View>
  </View>;
}

function SegmentTrack<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; icon: IconName }> }) {
  return <View style={styles.segment} accessibilityRole="radiogroup">
    {options.map((option) => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={option.label}
        onPress={() => { if (active) return; haptics.selection(); onChange(option.value); }} style={[styles.segmentItem, active && styles.segmentItemOn]}>
        {active ? <TravelMaterial radius={14} /> : null}
        <Ionicons name={option.icon} size={17} color={active ? travel.ink : travel.muted} />
        <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const statusIcons: Record<Status, IconName> = {
  on: 'checkmark-circle-outline', ready: 'ellipse-outline', missing: 'remove-circle-outline', blocked: 'alert-circle-outline',
};

function StatusPill({ status }: { status: { state: Status; value: string } }) {
  return <View style={styles.statusPill}>
    <Ionicons name={statusIcons[status.state]} size={14} color={travel.muted} />
    <Text style={styles.statusText}>{status.value}</Text>
  </View>;
}

function GuideStep({ n, title, text, last }: { n: number; title: string; text: string; last?: boolean }) {
  return <View style={styles.step}>
    <View style={styles.stepRail}>
      <View style={styles.stepDot}><Text style={styles.stepNumber}>{n}</Text></View>
      {last ? null : <View style={styles.stepLine} />}
    </View>
    <View style={[styles.flex, styles.stepBody]}>
      <Text style={styles.stepTitle}>{title}</Text>
      <Text selectable style={styles.stepText}>{text}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, backgroundColor: travel.background, overflow: 'hidden' },
  layer: { ...StyleSheet.absoluteFill, backgroundColor: travel.background },
  detail: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: '#D2CCDC' },
  header: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 10, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontSize: 35, lineHeight: 42, fontWeight: '800', letterSpacing: -1.1, color: travel.ink },
  titleSmall: { fontSize: 27, lineHeight: 33, letterSpacing: -0.5 },
  back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 4, paddingHorizontal: 11,
    borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFFFFD9', backgroundColor: '#FFFFFF80' },
  backText: { fontSize: 14, fontWeight: '700', color: travel.ink },
  content: { paddingHorizontal: 20, paddingTop: 5, gap: 13, width: '100%', maxWidth: 740, alignSelf: 'center' },
  profileCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 27, borderWidth: 1, overflow: 'hidden',
    borderColor: '#FFFFFFEE', backgroundColor: '#E8F1EA', padding: 13, gap: 11 },
  accountArrow: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden', borderWidth: 1,
    borderColor: '#FFFFFFD9', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF80' },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2,
    borderColor: '#FFFFFFD9', backgroundColor: '#E5E0EE' },
  avatarImage: { width: '100%', height: '100%' },
  profileName: { fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.35, color: travel.ink },
  profileMeta: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  initials: { fontWeight: '800', color: travel.ink },
  search: { minHeight: 50, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14,
    overflow: 'hidden', backgroundColor: '#FFFFFF80', borderWidth: 1, borderColor: '#FFFFFFD9' },
  searchInput: { flex: 1, minHeight: 46, fontSize: 16, color: travel.ink, fontFamily: systemFont },
  clearSearch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  identity: { alignItems: 'center', gap: 9, padding: 16, borderRadius: 27 },
  identityName: { fontSize: 23, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4, color: travel.ink },
  identitySub: { fontSize: 14, lineHeight: 19, color: travel.muted, textAlign: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: travel.ink },
  voiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  voiceCard: { flexGrow: 1, flexBasis: '46%', minHeight: 103, padding: 11, gap: 4, borderRadius: 22, overflow: 'hidden',
    backgroundColor: '#FFFFFF80', borderWidth: 1, borderColor: '#FFFFFFD9' },
  voiceCardOn: { backgroundColor: '#E4DEEE', borderColor: '#A697BF' },
  voiceIcon: { alignSelf: 'flex-start', marginBottom: 2, width: 32, height: 32, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#E7F1ED' },
  voiceIconOn: { backgroundColor: '#D6CDE4' },
  voiceName: { fontSize: 17, fontWeight: '800', color: travel.ink },
  voiceDetail: { fontSize: 12, lineHeight: 17, color: travel.muted },
  voiceCheck: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12,
    backgroundColor: travel.ink, alignItems: 'center', justifyContent: 'center' },
  segmentWrap: { padding: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  segment: { flexDirection: 'row', flexWrap: 'wrap', padding: 4, gap: 4, borderRadius: 17, backgroundColor: '#E6F0EC' },
  segmentItem: { flexGrow: 1, flexBasis: 57, minHeight: 46, overflow: 'hidden', borderRadius: 14, alignItems: 'center',
    justifyContent: 'center', gap: 2, paddingHorizontal: 3, paddingVertical: 5 },
  segmentItemOn: { backgroundColor: '#FFFFFFB2', borderWidth: 1, borderColor: '#FFFFFFE0' },
  segmentText: { fontSize: 12, fontWeight: '600', textAlign: 'center', color: travel.muted },
  segmentTextOn: { color: travel.ink, fontWeight: '800' },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 12,
    maxWidth: 112, backgroundColor: '#E5F1EB' },
  statusText: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: travel.ink },
  guide: { padding: 13, gap: 4, backgroundColor: travel.subtle },
  step: { flexDirection: 'row', gap: 10 },
  stepRail: { alignItems: 'center', width: 26 },
  stepDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: travel.ink, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { color: travel.inverse, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stepLine: { flex: 1, width: 1, backgroundColor: travel.line, marginVertical: 3 },
  stepBody: { paddingBottom: 10 },
  stepTitle: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  stepText: { color: travel.muted, fontSize: 13, lineHeight: 19, marginTop: 2 },
  historyHero: { alignItems: 'center', padding: 16, borderRadius: 24 },
  heroValue: { fontSize: 35, lineHeight: 42, fontWeight: '800', letterSpacing: -0.8, color: travel.ink, fontVariant: ['tabular-nums'] },
  heroLabel: { fontSize: 14, color: travel.muted, textAlign: 'center' },
  statRow: { flexDirection: 'row', borderRadius: 22 },
  aboutMark: { alignItems: 'center', gap: 5, paddingVertical: 10 },
  aboutIcon: { width: 62, height: 62, borderRadius: 22, backgroundColor: travel.ink, alignItems: 'center', justifyContent: 'center', marginBottom: 3 },
  aboutName: { fontSize: 27, lineHeight: 32, fontWeight: '800', letterSpacing: -0.55, color: travel.ink },
  legal: { fontSize: 11, lineHeight: 16, color: travel.muted },
});
