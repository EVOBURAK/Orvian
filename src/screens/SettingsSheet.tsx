import { Ionicons } from '@react-native-vector-icons/ionicons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert, Animated, Easing, Image, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Glass } from '../components/Glass';
import { EmptyGlass, GlassButton, GlassCapsule, GlassIconButton, GlassStat, InsetGroup, ListRow } from '../components/glass/GlassKit';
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
import { colors, systemFont } from '../theme';

/*
 * AYARLAR (2 Aralık 2026, Apple Liquid Glass ile sıfırdan): iOS 26 Ayarlar düzeni.
 * - Ana sayfa: hesap kartı (avatar halkası + küçük sayılar), cam arama, Denetim Merkezi gibi dört hızlı anahtar ve
 *   durum özetli gruplu kategoriler (GlassKit InsetGroup/ListRow).
 * - Üst çubuk: cam "‹ Ayarlar" kapsülü ve belirgin cam onay düğmesi; altında büyük başlık.
 * - Kategoriye dokununca alt sayfa sağdan kayarak gelir; sol kenardan sağa kaydırınca ya da "Ayarlar"a dokununca geri döner.
 * - Arama bütün ayarları tarar (Türkçe karakterden bağımsız: "ucretli" → "Ücretli yollardan kaçın").
 * - "Harita ve Google": cihazda Google haritası ve Google yerleri neden açık/kapalı, net olarak; anahtarın nasıl alınacağı adım adım.
 */

type Props = { visible: boolean; onClose: () => void; onEditProfile: () => void };
type PageId = 'account' | 'travel' | 'map' | 'history' | 'data' | 'about';

const pages: Record<PageId, { title: string; icon: IconName; tint: string }> = {
  account: { title: 'Hesap ve profil', icon: 'person', tint: colors.greenDark },
  travel: { title: 'Rota ve navigasyon', icon: 'navigate', tint: colors.green },
  map: { title: 'Harita ve Google', icon: 'map', tint: colors.blue },
  history: { title: 'Gezi geçmişi', icon: 'footsteps', tint: colors.amber },
  data: { title: 'Verilerim ve gizlilik', icon: 'lock-closed', tint: colors.pineSoft },
  about: { title: 'Hakkında', icon: 'information', tint: colors.muted },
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
    profileName, profileBio, profilePhotoUri, profileAccent, routePreferences, setRoutePreferences, mapProvider, setMapProvider,
    savedPlaceIds, visitedPlaceIds, savedUserRoutes, trips, userPlaces, recentSearches, clearRecentSearches, restartOnboarding, exportData, resetAllData,
    coordsVersion, travelPoints, autoCheckIn, setAutoCheckIn, clearTravel,
  } = discovery;
  const timeline = useTimelineImport();
  const auth = useAuth();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [navigationSoundEffects, setNavigationSoundEffects] = useStored(NAVIGATION_EFFECTS_KEY, true);
  const [navigationVoiceSpeed, setNavigationVoiceSpeed] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  const [navigationVoice, setNavigationVoiceStored] = useStored<NavigationVoiceId>(NAVIGATION_VOICE_KEY, DEFAULT_NAVIGATION_VOICE);
  setNavigationVoice(navigationVoice);
  const { play: playPreview, stop: stopPreview } = useNavigationAudio(navigationVoiceSpeed);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<PageId | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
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
    onClose();
    setTimeout(onEditProfile, Platform.OS === 'ios' ? 450 : 0);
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

  const avatar = (size: number) => profilePhotoUri && !photoFailed
    ? <Image source={{ uri: profilePhotoUri }} style={{ width: size, height: size, borderRadius: size / 2 }} onError={() => setPhotoFailed(true)} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: profileAccent, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{profileInitials(profileName) || '?'}</Text>
    </View>;

  const toggle = (label: string, value: boolean, onChange: (value: boolean) => void) =>
    <Switch accessibilityLabel={label} value={value} onValueChange={(next) => { haptics.selection(); onChange(next); }}
      trackColor={{ true: colors.green, false: '#78788029' }} ios_backgroundColor="#78788029" thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} />;
  const check = (checked: boolean) => checked ? <Ionicons name="checkmark" size={20} color={colors.green} /> : <View />;

  // --- Alt sayfalar ---
  function renderPage(id: PageId): ReactNode {
    switch (id) {
      case 'account': return <>
        <View style={styles.identity}>
          <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
          <LinearGradient pointerEvents="none" colors={[profileAccent + '38', profileAccent + '00']} style={StyleSheet.absoluteFill} />
          <View style={[styles.ring, { borderColor: profileAccent }]}>{avatar(84)}</View>
          <Text style={styles.identityName} numberOfLines={1}>{profileName || 'Gezgin'}</Text>
          <Text style={styles.identitySub} numberOfLines={2}>{profileBio || 'Ad, fotoğraf, tanıtım ve profil rengi'}</Text>
          <GlassCapsule icon="create-outline" text="Profili düzenle" onPress={editProfile} />
        </View>
        <InsetGroup title="Hesap" footer={auth.account ? 'Hesabın yalnızca bu cihazda tutulur. Hesabı silmek kayıtlı yerlerini, gezilerini ve pasaportunu silmez; onlar için “Verilerim ve gizlilik” bölümünü kullan.' : 'Hesap oluşturup Apple ile ya da e-postayla giriş yapabilirsin. Hesap yalnızca bu cihazda tutulur.'}>
          {auth.account ? <>
            <ListRow icon={auth.account.provider === 'apple' ? 'logo-apple' : 'mail'} color="#1C1C1E" title={auth.account.name} subtitle={auth.account.email}
              value={auth.account.provider === 'apple' ? 'Apple' : 'E-posta'} />
            <ListRow icon="log-out" color={colors.green} title="Çıkış yap" onPress={() => { haptics.light(); onClose(); void auth.signOut(); }} />
            <ListRow icon="person-remove" destructive title="Hesabı sil" subtitle="Bu cihazdaki hesap ve şifre bilgisi kalıcı olarak silinir"
              onPress={() => Alert.alert('Hesabın silinsin mi?', 'Bu işlem geri alınamaz. Hesabın ve şifre bilgin bu cihazdan kalıcı olarak silinir.', [
                { text: 'Vazgeç', style: 'cancel' },
                { text: 'Hesabı sil', style: 'destructive', onPress: () => { haptics.warning(); onClose(); void auth.deleteAccount(); } },
              ])} last />
          </> : <ListRow icon="person-add" color={colors.green} title="Giriş yap veya hesap oluştur" subtitle="Şu an misafir olarak kullanıyorsun"
            onPress={() => { onClose(); void auth.signOut(); }} last />}
        </InsetGroup>
      </>;
      case 'travel': return <>
        <InsetGroup title="Varsayılan ulaşım" footer="Yeni rotalar bu tercihlerle başlar. Rota ekranında her seferinde değiştirebilirsin.">
          <View style={styles.segmentWrap}>
            <SegmentTrack value={routePreferences.mode} onChange={(mode) => setRoutePreferences({ mode })} options={[
              { value: 'Araç', label: 'Araç', icon: 'car' },
              { value: 'Bisiklet', label: 'Bisiklet', icon: 'bicycle' },
              { value: 'Yaya', label: 'Yaya', icon: 'walk' },
              { value: 'Trekking', label: 'Patika', icon: 'trail-sign' },
            ] as const} />
          </View>
          <ListRow icon="eye" color={colors.coral} title="Yol üstü durak öner" subtitle="Seyir noktası, şelale, kale ve müze"
            trailing={toggle('Yol üstü durak öner', routePreferences.scenic, (scenic) => setRoutePreferences({ scenic }))} />
          <ListRow icon="card" color={colors.amber} title="Ücretli yollardan kaçın" subtitle="Otoyol ve köprü gişeleri · yalnızca araç rotalarında"
            trailing={toggle('Ücretli yollardan kaçın', routePreferences.avoidTolls, (avoidTolls) => setRoutePreferences({ avoidTolls }))} last />
        </InsetGroup>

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
              <Glass pointerEvents="none" prominent={active} tint={active ? colors.green : undefined} style={StyleSheet.absoluteFill} />
              <View style={[styles.voiceIcon, { backgroundColor: active ? '#FFFFFF2E' : (voice.id === 'orcun' ? colors.coral : colors.green) + '1F' }]}>
                <Ionicons name={voice.id === 'orcun' ? 'sparkles' : 'mic'} size={20} color={active ? colors.onDark : voice.id === 'orcun' ? colors.coral : colors.green} />
              </View>
              <Text style={[styles.voiceName, active && styles.onDark]}>{voice.name}</Text>
              <Text style={[styles.voiceDetail, active && styles.onDarkMuted]} numberOfLines={2}>{voice.detail}</Text>
              {active ? <View style={styles.voiceCheck}><Ionicons name="checkmark" size={13} color={colors.green} /></View> : null}
            </SpringPressable>;
          })}
        </View>
        <InsetGroup footer="Esin gerçek bir seslendirme; Orçun yapay zekâ ile (ElevenLabs) üretildi ve radar, trafik ışığı, hız uyarılarını da kendi sesiyle okur.">
          <View style={styles.segmentWrap}>
            <SegmentTrack value={navigationVoiceSpeed} onChange={setNavigationVoiceSpeed} options={[
              { value: '0.8', label: 'Sakin · 0,8×', icon: 'speedometer' },
              { value: '0.7', label: 'Daha yavaş · 0,7×', icon: 'hourglass' },
            ] as const} />
          </View>
          <ListRow icon="play" color={colors.green} title={(navigationVoices.find((voice) => voice.id === navigationVoice)?.name ?? NAVIGATION_VOICE_NAME) + ' · Türkçe'}
            subtitle="Seçili hızda örnek anonsu dinle" onPress={() => playPreview([navigationClips.start, navigationClips['roundabout-2']])} />
          <ListRow icon="musical-notes" color={colors.blue} title="Ses efektleri" subtitle="Başlangıç, rota yenileme ve varış"
            trailing={toggle('Ses efektleri', navigationSoundEffects, (next) => { setNavigationSoundEffects(next); if (next) playPreview([navigationEffects.start]); else stopPreview(); })} last />
        </InsetGroup>
      </>;
      case 'map': return <>
        <InsetGroup title="Yol tarifi uygulaması" footer={Platform.OS === 'ios' ? 'Navigasyonu dışarıda başlatınca bu uygulama açılır. Google Maps seçiliyken (ve kendi derlemende anahtar varken) uygulama içi harita da Google ile çizilir.' : 'Android’de yol tarifleri Google Maps’te açılır.'}>
          {Platform.OS === 'ios' ? <>
            <ListRow icon="map" color={colors.blue} title="Apple Haritalar" onPress={() => setMapProvider('apple')} trailing={check(mapProvider === 'apple')} />
            <ListRow icon="logo-google" color={colors.green} title="Google Maps" onPress={() => setMapProvider('google')} trailing={check(mapProvider === 'google')} last />
          </> : <ListRow icon="logo-google" color={colors.green} title="Google Maps" value="Varsayılan" last />}
        </InsetGroup>

        <InsetGroup title="Google bu cihazda">
          <ListRow icon="map" color={mapStatus.state === 'on' ? colors.green : '#AEAEB2'} title="Uygulama içi Google haritası" subtitle={mapStatus.detail} trailing={<StatusPill status={mapStatus} />} />
          <ListRow icon="star" color={placesStatus.state === 'on' ? colors.green : '#AEAEB2'} title="Google yerleri · puan, fotoğraf" subtitle={placesStatus.detail} trailing={<StatusPill status={placesStatus} />} />
          <ListRow icon="key" color={colors.amber} title="Google API anahtarı nasıl alınır?" subtitle="5 adım · yaklaşık 10 dakika"
            onPress={() => setGuideOpen((value) => !value)} trailing={<Ionicons name={guideOpen ? 'chevron-up' : 'chevron-down'} size={16} color="#C4C4C7" />} last={!guideOpen} />
          {guideOpen ? <View style={styles.guide}>
            <GuideStep n={1} title="Projeyi aç" text="console.cloud.google.com’da Google hesabınla gir, yeni bir proje oluştur ve faturalandırmayı (kart) bağla. Harita SDK’sı ücretsiz; Places her ay belli bir sayıya kadar ücretsiz." />
            <GuideStep n={2} title="API’leri etkinleştir" text={'“Maps SDK for iOS” (Android için “Maps SDK for Android”). Puan ve fotoğraf istiyorsan ayrıca “Places API (New)”.'} />
            <GuideStep n={3} title="Anahtarı oluştur" text="Keys & Credentials → Create credentials → API key." />
            <GuideStep n={4} title="Kısıtla" text={'Harita anahtarı: Application restrictions → iOS apps → ' + BUNDLE_ID + '. Places anahtarı: API restrictions → yalnızca Places API (New), Quotas’tan günlük sınır koy.'} />
            <GuideStep n={5} title="Projeye yaz" text={'Proje klasöründeki .env dosyasına GOOGLE_MAPS_IOS_API_KEY= ve EXPO_PUBLIC_GOOGLE_PLACES_KEY= satırlarını ekle. Harita anahtarı uygulamanın içine derlenir: iPhone’da Expo Go ile değil, kendi derlemenle çalışır.'} last />
            <GlassButton icon="open-outline" title="Google Cloud’u aç" onPress={() => openUrl(GOOGLE_CONSOLE)} />
          </View> : null}
        </InsetGroup>

        <InsetGroup title="Harita verisi" footer={'Google olmadan da harita dolu: yerler OpenStreetMap, Wikidata ve Wikipedia’dan canlı gelir; sunucular yanıt vermezse gömülü Türkiye verisi devreye girer. Seçki yerlerinden ' + verified + '/' + curated.length + ' tanesinin konumu Wikidata ile doğrulandı.'}>
          <ListRow icon="cloud-offline" color={colors.greenDark} title="Çevrimdışı Türkiye verisi" subtitle="İnternetsiz · Wikidata (CC0) · ören yeri, kale, müze, cami, şelale…"
            value={offlineCount ? offlineCount.toLocaleString('tr-TR') + ' yer' : '—'} />
          <ListRow icon="key" color={openTripMapEnabled ? colors.green : '#AEAEB2'} title="OpenTripMap" subtitle="İsteğe bağlı · popülerlik puanı" value={openTripMapEnabled ? 'Etkin' : 'Anahtar yok'} />
          <ListRow icon="earth" color={colors.blue} title="Google Earth · Street View" subtitle="Yer kartından 3B ve sokak görünümü · anahtar gerekmez" value="Her yerde" />
          <ListRow icon="refresh" color={colors.green} title="Bölge önbelleğini temizle" subtitle="Taranmış bölgeler bir sonraki açılışta yeniden taranır"
            onPress={() => { void clearPlaceCache().then(() => Alert.alert('Önbellek temizlendi', 'Bölgeler bir sonraki açılışta güncel veriyle yeniden taranacak.')); }} last />
        </InsetGroup>

        <InsetGroup title="Kaynaklar">
          {sources.map((source, index) => <ListRow key={source.name} icon="server" color={colors.pineSoft} title={source.name} subtitle={source.detail}
            onPress={() => openUrl(source.url)} trailing={<Ionicons name="open-outline" size={15} color="#C4C4C7" />} last={index === sources.length - 1} />)}
        </InsetGroup>
      </>;
      case 'history': return <>
        <View style={styles.historyHero}>
          <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
          <Text style={styles.heroValue}>{travelPoints.length.toLocaleString('tr-TR')}</Text>
          <Text style={styles.heroLabel}>konum noktası · {visitedPlaceIds.length} gidilen yer</Text>
        </View>
        <InsetGroup title="İçe aktar" footer="Apple Haritalar ziyaret geçmişini başka uygulamalara açmıyor. Google Haritalar Zaman Çizelgesi ise telefonunda tutuluyor ve dosya olarak dışa aktarılabiliyor: o dosyayı seçince gittiğin iller ve yerler otomatik eklenir. Konumların hiçbir sunucuya gönderilmez.">
          <ListRow icon="logo-google" color={colors.blue} title={timeline.busy ? 'Aktarılıyor…' : 'Google Zaman Çizelgesi’ni içe aktar'}
            subtitle={travelPoints.length ? 'Tekrar aktarınca birleşir' : 'Google Haritalar’dan dışa aktardığın JSON dosyası'}
            onPress={timeline.busy ? undefined : timeline.start} last />
        </InsetGroup>
        <InsetGroup title="Otomatik" footer="Harita açıkken bir yerin yanında yaklaşık 1,5 dakika kalınca o yer “gidildi” olur, bulunduğun il pasaportuna işlenir.">
          <ListRow icon="location" color={colors.green} title="Otomatik check-in" trailing={toggle('Otomatik check-in', autoCheckIn, setAutoCheckIn)} last={!travelPoints.length} />
          {travelPoints.length ? <ListRow icon="trash" destructive title="Konum geçmişini sil" subtitle="“Gidildi” işaretlerin kalır"
            onPress={() => Alert.alert('Konum geçmişi silinsin mi?', 'Aktarılan ve kaydedilen konum noktaları bu cihazdan silinir. “Gidildi” işaretlediğin yerler kalır.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: () => { haptics.light(); clearTravel(); } },
            ])} last /> : null}
        </InsetGroup>
      </>;
      case 'data': return <>
        <View style={styles.statRow}>
          <GlassStat value={savedPlaceIds.length} label="Kayıt" />
          <GlassStat value={visitedPlaceIds.length} label="Gidilen" />
          <GlassStat value={savedUserRoutes.length} label="Rota" />
          <GlassStat value={trips.length} label="Gezi" />
        </View>
        <InsetGroup title="Bu cihazda" footer={'Bütün kayıtların (' + userPlaces.length + ' keşif notu dahil) yalnızca bu cihazda tutulur; hiçbir sunucuya gönderilmez.'}>
          <ListRow icon="share" color={colors.blue} title="Verilerimi dışa aktar" subtitle="JSON olarak paylaş veya Dosyalar’a kaydet" onPress={exportAll} />
          <ListRow icon="time" color={colors.amber} title="Arama geçmişini temizle" value={recentSearches.length ? recentSearches.length + ' kayıt' : 'Boş'}
            onPress={recentSearches.length ? clearRecentSearches : undefined} last />
        </InsetGroup>
        <InsetGroup footer="Kayıtlı yerler, rotalar, geziler, notlar, fotoğraflar ve profil bu cihazdan kalıcı olarak silinir.">
          <ListRow icon="trash" destructive title="Tüm verileri sil" onPress={confirmReset} last />
        </InsetGroup>
      </>;
      case 'about': return <>
        <View style={styles.aboutMark}>
          <LinearGradient colors={[colors.green, colors.greenDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.aboutIcon}>
            <Ionicons name="compass" size={44} color={colors.onDark} />
          </LinearGradient>
          <Text style={styles.aboutName}>Veyora</Text>
          <Text style={styles.identitySub}>Sürüm {version} · Türkiye’nin saklı köşeleri</Text>
        </View>
        <InsetGroup>
          <ListRow icon="share-social" color={colors.green} title="Veyora’yı paylaş"
            onPress={() => { Share.share({ message: 'Veyora ile tarihî yerleri, müzeleri ve yol üstü manzaralarını keşfet.' }).catch(() => undefined); }} />
          <ListRow icon="sparkles" color={colors.coral} title="Tanıtımı yeniden göster" onPress={() => { onClose(); restartOnboarding(); }} last />
        </InsetGroup>
        <Text style={styles.legal}>{LORDICON_CREDIT} (lordicon.com). Döviz kurları Avrupa Merkez Bankası (Frankfurter). Harita verisi © OpenStreetMap katkıcıları (ODbL). Wikidata verisi CC0. Wikipedia metinleri CC BY-SA. Hava durumu Open-Meteo (CC BY 4.0). Başlık yazısı Zodiak (Indian Type Foundry).</Text>
      </>;
    }
  }

  const main = <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 32 }]}>
    {/* Profil: hesabın kartı (Apple Hesabı satırı gibi), altında küçük sayılar */}
    <SpringPressable accessibilityRole="button" accessibilityLabel={'Hesap ve profil: ' + (profileName || 'Gezgin')} onPress={() => open('account')} scaleTo={0.98} style={styles.profileCard}>
      <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={[profileAccent + '33', profileAccent + '00']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.profileTop}>
        <View style={[styles.ring, { borderColor: profileAccent }]}>{avatar(62)}</View>
        <View style={styles.flex}>
          <Text style={styles.profileName} numberOfLines={1}>{profileName || 'Gezgin'}</Text>
          <Text style={styles.identitySub} numberOfLines={1}>{auth.account ? (auth.account.email || summaries.account) : 'Misafir · giriş yap, profili düzenle'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#C4C4C7" />
      </View>
      <View style={styles.profileStats}>
        <MiniStat value={savedPlaceIds.length} label="kayıt" />
        <MiniStat value={visitedPlaceIds.length} label="gidilen" />
        <MiniStat value={savedUserRoutes.length} label="rota" />
        <MiniStat value={trips.length} label="gezi" />
      </View>
    </SpringPressable>

    <View style={styles.search}>
      <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
      <Ionicons name="search" size={17} color={colors.muted} />
      <TextInput value={query} onChangeText={setQuery} placeholder="Ayarlarda ara" placeholderTextColor={colors.muted} style={styles.searchInput}
        returnKeyType="search" autoCorrect={false} accessibilityLabel="Ayarlarda ara" clearButtonMode="never" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" hitSlop={10} onPress={() => setQuery('')}>
        <Ionicons name="close-circle" size={18} color={colors.muted} />
      </Pressable> : null}
    </View>

    {folded ? (results.length ? <InsetGroup title={results.length + ' sonuç'}>
      {results.map((item, index) => <ListRow key={item.label} icon={pages[item.page].icon} color={pages[item.page].tint} title={item.label}
        subtitle={pages[item.page].title} onPress={() => open(item.page)} last={index === results.length - 1} />)}
    </InsetGroup> : <EmptyGlass icon="search-outline" title="Ayar bulunamadı" body={'“' + query.trim() + '” için bir sonuç yok. “ses”, “ücretli” ya da “google” gibi dene.'} />) : <>
      {/* Denetim Merkezi gibi dört hızlı anahtar: açıkken renkli belirgin cam */}
      <View style={styles.quickGrid}>
        <QuickToggle icon="location" label="Otomatik check-in" tint={colors.green} value={autoCheckIn} onChange={setAutoCheckIn} />
        <QuickToggle icon="musical-notes" label="Ses efektleri" tint={colors.blue} value={navigationSoundEffects}
          onChange={(next) => { setNavigationSoundEffects(next); if (!next) stopPreview(); }} />
        <QuickToggle icon="eye" label="Yol üstü duraklar" tint={colors.coral} value={routePreferences.scenic} onChange={(scenic) => setRoutePreferences({ scenic })} />
        <QuickToggle icon="card" label="Ücretli yol yok" tint={colors.amber} value={routePreferences.avoidTolls} onChange={(avoidTolls) => setRoutePreferences({ avoidTolls })} />
      </View>

      <InsetGroup title="Yolculuk">
        {(['travel', 'map', 'history'] as const).map((id, index) => <ListRow key={id} icon={pages[id].icon} color={pages[id].tint} title={pages[id].title}
          subtitle={summaries[id]} onPress={() => open(id)} last={index === 2} />)}
      </InsetGroup>
      <InsetGroup title="Uygulama">
        {(['data', 'about'] as const).map((id, index) => <ListRow key={id} icon={pages[id].icon} color={pages[id].tint} title={pages[id].title}
          subtitle={summaries[id]} onPress={() => open(id)} last={index === 1} />)}
      </InsetGroup>
      <Text style={styles.signature}>Veyora {version} · kayıtların yalnızca bu cihazda</Text>
    </>}
  </ScrollView>;

  return <Modal visible={visible} animationType="slide" presentationStyle={pageSheet ? 'pageSheet' : 'fullScreen'} onRequestClose={() => (Platform.OS === 'android' && page ? back() : onClose())}>
    <View style={styles.root}>
      <Animated.View style={[styles.layer, { transform: [{ translateX: mainX }] }]}
        importantForAccessibility={page ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={Boolean(page)}>
        <Header title="Ayarlar" onDone={onClose} />
        {main}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: dim }]} />
      </Animated.View>

      {page ? <Animated.View {...edgeSwipe.panHandlers} style={[styles.layer, styles.detail, { transform: [{ translateX: detailX }] }]}>
        <Header title={pages[page].title} icon={pages[page].icon} tint={pages[page].tint} onBack={back} onDone={onClose} />
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 32 }]}>{renderPage(page)}</ScrollView>
      </Animated.View> : null}
    </View>
  </Modal>;
}

/* ---------- Parçalar ---------- */

/** Üst çubuk: solda cam "‹ Ayarlar", sağda belirgin cam onay (iOS 26); altında büyük başlık. */
function Header({ title, icon, tint, onBack, onDone }: { title: string; icon?: IconName; tint?: string; onBack?: () => void; onDone: () => void }) {
  const { top } = useSafeAreaInsets();
  const pageSheet = Platform.OS === 'ios';
  return <View style={[styles.header, { paddingTop: pageSheet ? 12 : top + 8 }]}>
    <View style={styles.headerBar}>
      {onBack ? <GlassCapsule icon="chevron-back" text="Ayarlar" label="Ayarlar’a dön" onPress={onBack} /> : <View />}
      <GlassIconButton icon="checkmark" label="Ayarları kapat" prominent onPress={onDone} />
    </View>
    <View style={styles.titleRow}>
      {icon && tint ? <View style={[styles.titleIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={19} color={colors.onDark} /></View> : null}
      <Text accessibilityRole="header" style={[styles.title, onBack && styles.titleSmall]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
    </View>
  </View>;
}

/** Denetim Merkezi kutusu: açıkken ton renginde belirgin cam, kapalıyken düz cam. */
function QuickToggle({ icon, label, tint, value, onChange }: { icon: IconName; label: string; tint: string; value: boolean; onChange: (value: boolean) => void }) {
  return <SpringPressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} scaleTo={0.95}
    onPress={() => { haptics.selection(); onChange(!value); }} style={styles.quick}>
    <Glass pointerEvents="none" prominent={value} tint={value ? tint : undefined} style={StyleSheet.absoluteFill} />
    <View style={[styles.quickIcon, { backgroundColor: value ? '#FFFFFF' : tint + '1F' }]}>
      <Ionicons name={icon} size={19} color={tint} />
    </View>
    <View>
      <Text style={[styles.quickLabel, value && styles.onDark]} numberOfLines={2}>{label}</Text>
      <Text style={[styles.quickState, value && styles.onDarkMuted]}>{value ? 'Açık' : 'Kapalı'}</Text>
    </View>
  </SpringPressable>;
}

/** Cam yiv içinde eşit bölmeli seçici; seçili bölme beyaz kabarık (iOS bölümlü denetim). */
function SegmentTrack<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; icon: IconName }> }) {
  return <View style={styles.segment} accessibilityRole="radiogroup">
    {options.map((option) => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={option.label}
        onPress={() => { if (active) return; haptics.selection(); onChange(option.value); }} style={[styles.segmentItem, active && styles.segmentItemOn]}>
        <Ionicons name={option.icon} size={17} color={active ? colors.green : colors.muted} />
        <Text style={[styles.segmentText, active && styles.segmentTextOn]} numberOfLines={1}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const statusLook: Record<Status, { icon: IconName; color: string }> = {
  on: { icon: 'checkmark-circle', color: colors.green },
  ready: { icon: 'ellipse-outline', color: colors.amber },
  missing: { icon: 'remove-circle', color: '#8E8E93' },
  blocked: { icon: 'alert-circle', color: colors.coral },
};

function StatusPill({ status }: { status: { state: Status; value: string } }) {
  const look = statusLook[status.state];
  return <View style={[styles.statusPill, { backgroundColor: look.color + '1A' }]}>
    <Ionicons name={look.icon} size={13} color={look.color} />
    <Text style={[styles.statusText, { color: look.color }]} numberOfLines={1}>{status.value}</Text>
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

function MiniStat({ value, label }: { value: number; label: string }) {
  return <View style={styles.miniStat}>
    <Text style={styles.miniStatValue}>{value.toLocaleString('tr-TR')}</Text>
    <Text style={styles.miniStatLabel}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  onDark: { color: colors.onDark },
  onDarkMuted: { color: '#FFFFFFCC' },
  root: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
  layer: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  detail: { shadowColor: '#0A1426', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: -6, height: 0 }, elevation: 12 },

  header: { paddingHorizontal: 20, paddingBottom: 4, gap: 10 },
  headerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 1, fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.9, color: colors.ink },
  titleSmall: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  content: { paddingHorizontal: 20, paddingTop: 8, width: '100%', maxWidth: 690, alignSelf: 'center' },

  profileCard: { borderRadius: 26, overflow: 'hidden', padding: 16, gap: 14 },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ring: { padding: 3, borderRadius: 999, borderWidth: 2.5 },
  profileName: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4, color: colors.ink },
  initials: { fontWeight: '800', color: '#FFFFFF' },
  profileStats: { flexDirection: 'row', borderRadius: 16, backgroundColor: '#FFFFFFB3', paddingVertical: 10 },
  miniStat: { flex: 1, alignItems: 'center' },
  miniStatValue: { fontSize: 19, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  miniStatLabel: { fontSize: 11, fontWeight: '600', color: colors.muted },

  search: { marginTop: 16, minHeight: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, overflow: 'hidden' },
  searchInput: { flex: 1, minHeight: 46, fontSize: 17, color: colors.ink, fontFamily: systemFont },

  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  quick: { flexGrow: 1, flexBasis: '45%', minHeight: 112, padding: 14, borderRadius: 26, overflow: 'hidden', justifyContent: 'space-between' },
  quickIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  quickState: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },

  identity: { alignItems: 'center', gap: 8, paddingVertical: 22, paddingHorizontal: 16, borderRadius: 26, overflow: 'hidden' },
  identityName: { fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.5, color: colors.ink, marginTop: 4 },
  identitySub: { fontSize: 14, lineHeight: 19, color: colors.muted, textAlign: 'center' },

  sectionTitle: { fontSize: 13, fontWeight: '500', color: colors.muted, marginLeft: 16, marginTop: 22, marginBottom: 7, letterSpacing: 0.3 },
  voiceRow: { flexDirection: 'row', gap: 10 },
  voiceCard: { flex: 1, minHeight: 132, padding: 14, gap: 4, borderRadius: 22, overflow: 'hidden' },
  voiceCardOn: {},
  voiceIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  voiceName: { fontSize: 18, fontWeight: '800', color: colors.ink },
  voiceDetail: { fontSize: 12, lineHeight: 16, color: colors.muted },
  voiceCheck: { position: 'absolute', top: 12, right: 12, width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },

  segmentWrap: { padding: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#3C3C431F' },
  segment: { flexDirection: 'row', padding: 3, gap: 3, borderRadius: 14, backgroundColor: '#7878801F' },
  segmentItem: { flex: 1, minHeight: 50, borderRadius: 11, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 4 },
  segmentItemOn: { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segmentText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  segmentTextOn: { color: colors.ink, fontWeight: '700' },

  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, maxWidth: 124 },
  statusText: { fontSize: 12, fontWeight: '700' },
  guide: { padding: 16, gap: 4, backgroundColor: colors.paleAmber },
  step: { flexDirection: 'row', gap: 12 },
  stepRail: { alignItems: 'center', width: 26 },
  stepDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumber: { color: colors.onDark, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stepLine: { flex: 1, width: 2, backgroundColor: colors.green + '40', marginVertical: 3 },
  stepBody: { paddingBottom: 12 },
  stepTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  stepText: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 2 },

  historyHero: { alignItems: 'center', paddingVertical: 22, borderRadius: 26, overflow: 'hidden' },
  heroValue: { fontSize: 44, lineHeight: 50, fontWeight: '800', letterSpacing: -1.4, color: colors.ink, fontVariant: ['tabular-nums'] },
  heroLabel: { fontSize: 14, color: colors.muted },
  statRow: { flexDirection: 'row', gap: 8 },

  aboutMark: { alignItems: 'center', gap: 6, paddingVertical: 10 },
  aboutIcon: { width: 96, height: 96, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 6,
    shadowColor: '#0F2A5C', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  aboutName: { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, color: colors.ink },
  legal: { fontSize: 11, lineHeight: 16, color: colors.muted, textAlign: 'center', marginHorizontal: 16, marginTop: 22 },
  signature: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 22 },
});
