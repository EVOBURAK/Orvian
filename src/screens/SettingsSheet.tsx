import { Ionicons } from '@react-native-vector-icons/ionicons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert, Animated, Easing, Image, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../components/Glass';
import { SpringPressable, useReduceMotion } from '../components/motion';
import { Segmented, ui } from '../components/ScreenKit';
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
import { colors, radius, serifBoldFont, spacing, systemFont, type } from '../theme';

/*
 * AYARLAR (sıfırdan): iOS Ayarlar düzeni.
 * - Ana sayfa: arama, profil kartı, dört hızlı anahtar (dokun-aç/kapa) ve her biri o anki durumunu özetleyen kategoriler.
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

  // --- Alt sayfalar ---
  function renderPage(id: PageId): ReactNode {
    switch (id) {
      case 'account': return <>
        <Group>
          <Pressable accessibilityRole="button" accessibilityLabel="Profili düzenle" onPress={editProfile} style={({ pressed }) => [styles.profileRow, pressed && ui.pressed]}>
            {avatar(56)}
            <View style={ui.flex}>
              <Text style={styles.profileRowName} numberOfLines={1}>{profileName || 'Gezgin'}</Text>
              <Text style={styles.rowDetail} numberOfLines={2}>{profileBio || 'Ad, fotoğraf, tanıtım ve profil rengi'}</Text>
            </View>
            <Text style={styles.linkText}>Düzenle</Text>
          </Pressable>
        </Group>
        <Group title="Hesap" footer={auth.account ? 'Hesabın yalnızca bu cihazda tutulur. Hesabı silmek kayıtlı yerlerini, gezilerini ve pasaportunu silmez; onlar için “Verilerim ve gizlilik” bölümünü kullan.' : 'Hesap oluşturup Apple ile ya da e-postayla giriş yapabilirsin. Hesap yalnızca bu cihazda tutulur.'}>
          {auth.account ? <>
            <InfoRow icon={auth.account.provider === 'apple' ? 'logo-apple' : 'mail'} tint={colors.greenDark} label={auth.account.name}
              value={auth.account.provider === 'apple' ? 'Apple' : 'E-posta'} detail={auth.account.email} />
            <LinkRow icon="log-out" tint={colors.green} label="Çıkış yap" onPress={() => { haptics.light(); onClose(); void auth.signOut(); }} />
            <LinkRow icon="person-remove" tint={colors.coral} label="Hesabı sil" destructive detail="Bu cihazdaki hesap ve şifre bilgisi kalıcı olarak silinir"
              onPress={() => Alert.alert('Hesabın silinsin mi?', 'Bu işlem geri alınamaz. Hesabın ve şifre bilgin bu cihazdan kalıcı olarak silinir.', [
                { text: 'Vazgeç', style: 'cancel' },
                { text: 'Hesabı sil', style: 'destructive', onPress: () => { haptics.warning(); onClose(); void auth.deleteAccount(); } },
              ])} last />
          </> : <LinkRow icon="person-add" tint={colors.green} label="Giriş yap veya hesap oluştur" detail="Şu an misafir olarak kullanıyorsun"
            onPress={() => { onClose(); void auth.signOut(); }} last />}
        </Group>
      </>;
      case 'travel': return <>
        <Group title="Varsayılan ulaşım" footer="Yeni rotalar bu tercihlerle başlar. Rota ekranında her seferinde değiştirebilirsin.">
          <View style={styles.segmentRow}>
            <Segmented value={routePreferences.mode} onChange={(mode) => setRoutePreferences({ mode })} options={[
              { value: 'Araç', label: 'Araç', icon: 'car-outline' },
              { value: 'Bisiklet', label: 'Bisiklet', icon: 'bicycle-outline' },
              { value: 'Yaya', label: 'Yaya', icon: 'walk-outline' },
              { value: 'Trekking', label: 'Patika', icon: 'trail-sign-outline' },
            ] as const} />
          </View>
          <ToggleRow icon="eye" tint={colors.coral} label="Yol üstü durak öner" detail="Seyir noktası, şelale, kale ve müze" value={routePreferences.scenic}
            onChange={(scenic) => setRoutePreferences({ scenic })} />
          <ToggleRow icon="card" tint={colors.amber} label="Ücretli yollardan kaçın" detail="Otoyol ve köprü gişeleri · yalnızca araç rotalarında" value={routePreferences.avoidTolls}
            onChange={(avoidTolls) => setRoutePreferences({ avoidTolls })} last />
        </Group>
        <Group title="Navigasyon sesi" footer="Esin gerçek bir seslendirme; Orçun yapay zekâ ile (ElevenLabs) üretildi ve radar, trafik ışığı, hız uyarılarını da kendi sesiyle okur.">
          {navigationVoices.map((voice, index) => <CheckRow key={voice.id} icon={voice.id === 'orcun' ? 'sparkles' : 'person'} tint={voice.id === 'orcun' ? colors.coral : colors.green}
            label={voice.name + ' · ' + voice.detail} checked={navigationVoice === voice.id}
            onPress={() => {
              haptics.selection();
              setNavigationVoiceStored(voice.id);
              setNavigationVoice(voice.id);
              playPreview(voice.id === 'orcun' && navigationExtraClips.camera ? [navigationClips.start, navigationExtraClips.camera] : [navigationClips.start]);
            }} last={index === navigationVoices.length - 1} />)}
          <View style={styles.segmentRow}>
            <Segmented value={navigationVoiceSpeed} onChange={setNavigationVoiceSpeed} options={[
              { value: '0.8', label: 'Sakin · 0,8×' },
              { value: '0.7', label: 'Daha yavaş · 0,7×' },
            ] as const} />
          </View>
          <LinkRow icon="play" tint={colors.green} label={(navigationVoices.find((voice) => voice.id === navigationVoice)?.name ?? NAVIGATION_VOICE_NAME) + ' · Türkçe'} detail="Seçili hızda örnek anonsu dinle"
            onPress={() => { haptics.selection(); playPreview([navigationClips.start, navigationClips['roundabout-2']]); }} />
          <ToggleRow icon="musical-notes" tint={colors.blue} label="Ses efektleri" detail="Başlangıç, rota yenileme ve varış"
            value={navigationSoundEffects} onChange={(next) => { setNavigationSoundEffects(next); if (next) playPreview([navigationEffects.start]); else stopPreview(); }} last />
        </Group>
      </>;
      case 'map': return <>
        <Group title="Yol tarifi uygulaması" footer={Platform.OS === 'ios' ? 'Navigasyonu dışarıda başlatınca bu uygulama açılır. Google Maps seçiliyken (ve kendi derlemende anahtar varken) uygulama içi harita da Google ile çizilir.' : 'Android’de yol tarifleri Google Maps’te açılır.'}>
          {Platform.OS === 'ios' ? <>
            <CheckRow icon="map" tint={colors.blue} label="Apple Haritalar" checked={mapProvider === 'apple'} onPress={() => { haptics.selection(); setMapProvider('apple'); }} />
            <CheckRow icon="logo-google" tint={colors.green} label="Google Maps" checked={mapProvider === 'google'} onPress={() => { haptics.selection(); setMapProvider('google'); }} last />
          </> : <InfoRow icon="logo-google" tint={colors.green} label="Google Maps" value="Varsayılan" last />}
        </Group>

        <Group title="Google bu cihazda">
          <StatusRow icon="map" label="Uygulama içi Google haritası" status={mapStatus} />
          <StatusRow icon="star" label="Google yerleri · puan, fotoğraf" status={placesStatus} />
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: guideOpen }} onPress={() => { haptics.selection(); setGuideOpen((value) => !value); }}
            style={({ pressed }) => [styles.row, pressed && ui.pressed]}>
            <RowIcon icon="key" tint={colors.amber} />
            <View style={styles.rowBody}>
              <View style={ui.flex}><Text style={styles.rowLabel}>Google API anahtarı nasıl alınır?</Text>
                <Text style={styles.rowDetail}>5 adım · yaklaşık 10 dakika</Text></View>
              <Ionicons name={guideOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </View>
          </Pressable>
          {guideOpen ? <View style={styles.guide}>
            <GuideStep n={1} title="Projeyi aç" text="console.cloud.google.com’da Google hesabınla gir, yeni bir proje oluştur ve faturalandırmayı (kart) bağla. Harita SDK’sı ücretsiz; Places her ay belli bir sayıya kadar ücretsiz." />
            <GuideStep n={2} title="API’leri etkinleştir" text={'“Maps SDK for iOS” (Android için “Maps SDK for Android”). Puan ve fotoğraf istiyorsan ayrıca “Places API (New)”.'} />
            <GuideStep n={3} title="Anahtarı oluştur" text="Keys & Credentials → Create credentials → API key." />
            <GuideStep n={4} title="Kısıtla" text={'Harita anahtarı: Application restrictions → iOS apps → ' + BUNDLE_ID + '. Places anahtarı: API restrictions → yalnızca Places API (New), Quotas’tan günlük sınır koy.'} />
            <GuideStep n={5} title="Projeye yaz" text={'Proje klasöründeki .env dosyasına GOOGLE_MAPS_IOS_API_KEY= ve EXPO_PUBLIC_GOOGLE_PLACES_KEY= satırlarını ekle. Harita anahtarı uygulamanın içine derlenir: iPhone’da Expo Go ile değil, kendi derlemenle çalışır.'} last />
            <SpringPressable accessibilityRole="link" accessibilityLabel="Google Cloud konsolunu aç" onPress={() => { haptics.selection(); openUrl(GOOGLE_CONSOLE); }} style={styles.guideButton}>
              <Ionicons name="open-outline" size={16} color={colors.onDark} />
              <Text style={styles.guideButtonText}>Google Cloud’u aç</Text>
            </SpringPressable>
          </View> : null}
        </Group>

        <Group title="Harita verisi" footer={'Google olmadan da harita dolu: yerler OpenStreetMap, Wikidata ve Wikipedia’dan canlı gelir; sunucular yanıt vermezse gömülü Türkiye verisi devreye girer. Seçki yerlerinden ' + verified + '/' + curated.length + ' tanesinin konumu Wikidata ile doğrulandı.'}>
          <InfoRow icon="cloud-offline" tint={colors.greenDark} label="Çevrimdışı Türkiye verisi" value={offlineCount ? offlineCount.toLocaleString('tr-TR') + ' yer' : '—'}
            detail="İnternetsiz · Wikidata (CC0) · ören yeri, kale, müze, cami, şelale…" />
          <InfoRow icon="key" tint={openTripMapEnabled ? colors.green : colors.muted} label="OpenTripMap" value={openTripMapEnabled ? 'Etkin' : 'Anahtar yok'} detail="İsteğe bağlı · popülerlik puanı" />
          <InfoRow icon="earth" tint={colors.blue} label="Google Earth · Street View" value="Her yerde" detail="Yer kartından 3B ve sokak görünümü · anahtar gerekmez" />
          <LinkRow icon="refresh" tint={colors.green} label="Bölge önbelleğini temizle" detail="Taranmış bölgeler bir sonraki açılışta yeniden taranır"
            onPress={() => { haptics.light(); void clearPlaceCache().then(() => Alert.alert('Önbellek temizlendi', 'Bölgeler bir sonraki açılışta güncel veriyle yeniden taranacak.')); }} last />
        </Group>

        <Group title="Kaynaklar">
          {sources.map((source, index) => <LinkRow key={source.name} icon="server" tint={colors.pineSoft} label={source.name} detail={source.detail} external
            onPress={() => openUrl(source.url)} last={index === sources.length - 1} />)}
        </Group>
      </>;
      case 'history': return <>
        <Group title="İçe aktar" footer="Apple Haritalar ziyaret geçmişini başka uygulamalara açmıyor. Google Haritalar Zaman Çizelgesi ise telefonunda tutuluyor ve dosya olarak dışa aktarılabiliyor: o dosyayı seçince gittiğin iller ve yerler otomatik eklenir. Konumların hiçbir sunucuya gönderilmez.">
          <LinkRow icon="logo-google" tint={colors.blue} label={timeline.busy ? 'Aktarılıyor…' : 'Google Zaman Çizelgesi’ni içe aktar'}
            detail={travelPoints.length ? travelPoints.length.toLocaleString('tr-TR') + ' konum noktası · tekrar aktarınca birleşir' : 'Google Haritalar’dan dışa aktardığın JSON dosyası'} onPress={timeline.start} last />
        </Group>
        <Group title="Otomatik" footer="Harita açıkken bir yerin yanında yaklaşık 1,5 dakika kalınca o yer “gidildi” olur, bulunduğun il pasaportuna işlenir.">
          <ToggleRow icon="location" tint={colors.green} label="Otomatik check-in" value={autoCheckIn} onChange={setAutoCheckIn} last={!travelPoints.length} />
          {travelPoints.length ? <LinkRow icon="trash" tint={colors.coral} label="Konum geçmişini sil" detail="“Gidildi” işaretlerin kalır" destructive
            onPress={() => Alert.alert('Konum geçmişi silinsin mi?', 'Aktarılan ve kaydedilen konum noktaları bu cihazdan silinir. “Gidildi” işaretlediğin yerler kalır.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: () => { haptics.light(); clearTravel(); } },
            ])} last /> : null}
        </Group>
      </>;
      case 'data': return <>
        <Group title="Bu cihazda" footer="Bütün kayıtların yalnızca bu cihazda tutulur; hiçbir sunucuya gönderilmez.">
          <View style={styles.stats}>
            <Stat value={savedPlaceIds.length} label="kayıtlı" />
            <Stat value={visitedPlaceIds.length} label="gidilen" />
            <Stat value={savedUserRoutes.length} label="rota" />
            <Stat value={trips.length} label="gezi" />
            <Stat value={userPlaces.length} label="not" />
          </View>
          <LinkRow icon="share" tint={colors.blue} label="Verilerimi dışa aktar" detail="JSON olarak paylaş veya Dosyalar’a kaydet" onPress={exportAll} />
          <LinkRow icon="time" tint={colors.amber} label="Arama geçmişini temizle" detail={recentSearches.length ? recentSearches.length + ' kayıt' : 'Boş'}
            onPress={() => { if (recentSearches.length) { haptics.light(); clearRecentSearches(); } }} last />
        </Group>
        <Group footer="Kayıtlı yerler, rotalar, geziler, notlar, fotoğraflar ve profil bu cihazdan kalıcı olarak silinir.">
          <Pressable accessibilityRole="button" onPress={confirmReset} style={({ pressed }) => [styles.danger, pressed && ui.pressed]}>
            <Ionicons name="trash-outline" size={18} color={colors.coral} />
            <Text style={styles.dangerText}>Tüm verileri sil</Text>
          </Pressable>
        </Group>
      </>;
      case 'about': return <>
        <View style={styles.aboutMark}>
          <View style={styles.aboutIcon}><Ionicons name="compass" size={34} color={colors.onDark} /></View>
          <Text style={styles.aboutName}>Veyora</Text>
          <Text style={styles.rowDetail}>Sürüm {version} · Türkiye’nin saklı köşeleri</Text>
        </View>
        <Group>
          <LinkRow icon="share-social" tint={colors.green} label="Veyora’yı paylaş"
            onPress={() => { Share.share({ message: 'Veyora ile tarihî yerleri, müzeleri ve yol üstü manzaralarını keşfet.' }).catch(() => undefined); }} />
          <LinkRow icon="sparkles" tint={colors.coral} label="Tanıtımı yeniden göster" onPress={() => { onClose(); restartOnboarding(); }} last />
        </Group>
        <Text style={styles.legal}>{LORDICON_CREDIT} (lordicon.com). Döviz kurları Avrupa Merkez Bankası (Frankfurter). Harita verisi © OpenStreetMap katkıcıları (ODbL). Wikidata verisi CC0. Wikipedia metinleri CC BY-SA. Hava durumu Open-Meteo (CC BY 4.0). Başlık yazısı Zodiak (Indian Type Foundry).</Text>
      </>;
    }
  }

  const main = <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 32 }]}>
    <View style={styles.search}>
      <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
      <Ionicons name="search" size={17} color={colors.muted} />
      <TextInput value={query} onChangeText={setQuery} placeholder="Ayarlarda ara" placeholderTextColor={colors.muted} style={styles.searchInput}
        returnKeyType="search" autoCorrect={false} accessibilityLabel="Ayarlarda ara" clearButtonMode="never" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" hitSlop={10} onPress={() => setQuery('')}>
        <Ionicons name="close-circle" size={18} color={colors.muted} />
      </Pressable> : null}
    </View>

    {folded ? <Group title={results.length ? results.length + ' sonuç' : undefined}>
      {results.length ? results.map((item, index) => <LinkRow key={item.label} icon={pages[item.page].icon} tint={pages[item.page].tint} label={item.label}
        detail={pages[item.page].title} onPress={() => open(item.page)} last={index === results.length - 1} />)
        : <View style={styles.empty}><Ionicons name="search-outline" size={26} color={colors.muted} />
          <Text style={styles.emptyText}>“{query.trim()}” için ayar bulunamadı</Text></View>}
    </Group> : <>
      <SpringPressable accessibilityRole="button" accessibilityLabel={'Hesap ve profil: ' + (profileName || 'Gezgin')} onPress={() => open('account')} scaleTo={0.98} style={styles.profileCard}>
        <View style={[styles.profileWash, { backgroundColor: profileAccent + '14' }]} />
        {avatar(64)}
        <View style={ui.flex}>
          <Text style={styles.profileName} numberOfLines={1}>{profileName || 'Gezgin'}</Text>
          <Text style={styles.rowDetail} numberOfLines={1}>{auth.account ? (auth.account.email || summaries.account) : 'Misafir · giriş yap, profili düzenle'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </SpringPressable>

      <View style={styles.quickGrid}>
        <QuickToggle icon="location" label="Otomatik check-in" tint={colors.green} value={autoCheckIn} onChange={setAutoCheckIn} />
        <QuickToggle icon="musical-notes" label="Ses efektleri" tint={colors.blue} value={navigationSoundEffects}
          onChange={(next) => { setNavigationSoundEffects(next); if (!next) stopPreview(); }} />
        <QuickToggle icon="eye" label="Yol üstü duraklar" tint={colors.coral} value={routePreferences.scenic} onChange={(scenic) => setRoutePreferences({ scenic })} />
        <QuickToggle icon="card" label="Ücretli yol yok" tint={colors.amber} value={routePreferences.avoidTolls} onChange={(avoidTolls) => setRoutePreferences({ avoidTolls })} />
      </View>

      <Group>
        {(['travel', 'map', 'history'] as const).map((id, index) => <NavRow key={id} icon={pages[id].icon} tint={pages[id].tint} label={pages[id].title}
          detail={summaries[id]} onPress={() => open(id)} last={index === 2} />)}
      </Group>
      <Group>
        {(['data', 'about'] as const).map((id, index) => <NavRow key={id} icon={pages[id].icon} tint={pages[id].tint} label={pages[id].title}
          detail={summaries[id]} onPress={() => open(id)} last={index === 1} />)}
      </Group>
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

function Header({ title, icon, tint, onBack, onDone }: { title: string; icon?: IconName; tint?: string; onBack?: () => void; onDone: () => void }) {
  const { top } = useSafeAreaInsets();
  const pageSheet = Platform.OS === 'ios';
  return <View style={[styles.header, { paddingTop: pageSheet ? spacing.sm : top + spacing.xs }]}>
    <View style={styles.headerBar}>
      {onBack ? <SpringPressable accessibilityRole="button" accessibilityLabel="Ayarlar’a dön" onPress={onBack} style={styles.backButton}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
        <Ionicons name="chevron-back" size={18} color={colors.ink} />
        <Text style={styles.backText}>Ayarlar</Text>
      </SpringPressable> : <View />}
      <SpringPressable accessibilityRole="button" accessibilityLabel="Ayarları kapat" onPress={onDone} style={styles.doneButton}>
        <Glass pointerEvents="none" tint={colors.greenDark} prominent style={StyleSheet.absoluteFill} />
        <Text style={styles.doneText}>Bitti</Text>
      </SpringPressable>
    </View>
    <View style={styles.titleRow}>
      {icon && tint ? <View style={[styles.titleIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={18} color={colors.onDark} /></View> : null}
      <Text accessibilityRole="header" style={[styles.title, onBack && styles.titleSmall]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
    </View>
  </View>;
}

function Group({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return <View style={styles.group}>
    {title ? <Text style={styles.groupTitle}>{title.toLocaleUpperCase('tr-TR')}</Text> : null}
    <View style={styles.card}>{children}</View>
    {footer ? <Text style={styles.footer}>{footer}</Text> : null}
  </View>;
}

function RowIcon({ icon, tint }: { icon: IconName; tint: string }) {
  return <View style={[styles.rowIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={16} color={colors.onDark} /></View>;
}

function QuickToggle({ icon, label, tint, value, onChange }: { icon: IconName; label: string; tint: string; value: boolean; onChange: (value: boolean) => void }) {
  return <SpringPressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} scaleTo={0.95}
    onPress={() => { haptics.selection(); onChange(!value); }} style={[styles.quick, value && { backgroundColor: tint, borderColor: tint }]}>
    <View style={[styles.quickIcon, { backgroundColor: value ? '#FFFFFF2E' : tint + '1A' }]}>
      <Ionicons name={icon} size={18} color={value ? colors.onDark : tint} />
    </View>
    <Text style={[styles.quickLabel, value && styles.quickLabelOn]} numberOfLines={2}>{label}</Text>
    <Text style={[styles.quickState, value && styles.quickStateOn]}>{value ? 'Açık' : 'Kapalı'}</Text>
  </SpringPressable>;
}

function NavRow({ icon, tint, label, detail, onPress, last }: { icon: IconName; tint: string; label: string; detail: string; onPress: () => void; last?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + detail} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    <View style={[styles.navIcon, { backgroundColor: tint }]}><Ionicons name={icon} size={18} color={colors.onDark} /></View>
    <View style={[styles.rowBody, styles.navBody, !last && styles.divider]}>
      <View style={ui.flex}>
        <Text style={styles.navLabel}>{label}</Text>
        <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </View>
  </Pressable>;
}

function ToggleRow({ icon, tint, label, detail, value, onChange, last }: { icon: IconName; tint: string; label: string; detail?: string; value: boolean; onChange: (value: boolean) => void; last?: boolean }) {
  return <View style={styles.row}>
    <RowIcon icon={icon} tint={tint} />
    <View style={[styles.rowBody, !last && styles.divider]}>
      <View style={ui.flex}><Text style={styles.rowLabel}>{label}</Text>{detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}</View>
      <Switch accessibilityLabel={label} value={value} onValueChange={(next) => { haptics.selection(); onChange(next); }}
        trackColor={{ true: colors.green, false: colors.line }} thumbColor={Platform.OS === 'android' ? colors.surface : undefined} />
    </View>
  </View>;
}

function CheckRow({ icon, tint, label, checked, onPress, last }: { icon: IconName; tint: string; label: string; checked: boolean; onPress: () => void; last?: boolean }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked }} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    <RowIcon icon={icon} tint={tint} />
    <View style={[styles.rowBody, !last && styles.divider]}>
      <Text style={[styles.rowLabel, ui.flex]}>{label}</Text>
      {checked ? <Ionicons name="checkmark" size={20} color={colors.green} /> : null}
    </View>
  </Pressable>;
}

function LinkRow({ icon, tint, label, detail, onPress, last, destructive, external }: {
  icon: IconName; tint: string; label: string; detail?: string; onPress: () => void; last?: boolean; destructive?: boolean; external?: boolean;
}) {
  return <Pressable accessibilityRole={external ? 'link' : 'button'} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    <RowIcon icon={icon} tint={tint} />
    <View style={[styles.rowBody, !last && styles.divider]}>
      <View style={ui.flex}><Text style={[styles.rowLabel, destructive && styles.destructive]}>{label}</Text>{detail ? <Text style={styles.rowDetail} numberOfLines={2}>{detail}</Text> : null}</View>
      <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={16} color={colors.muted} />
    </View>
  </Pressable>;
}

function InfoRow({ icon, tint, label, value, detail, last }: { icon: IconName; tint: string; label: string; value: string; detail?: string; last?: boolean }) {
  return <View style={styles.row} accessible accessibilityLabel={label + ': ' + value + (detail ? '. ' + detail : '')}>
    <RowIcon icon={icon} tint={tint} />
    <View style={[styles.rowBody, !last && styles.divider]}>
      <View style={ui.flex}><Text style={styles.rowLabel}>{label}</Text>{detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}</View>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  </View>;
}

const statusLook: Record<Status, { icon: IconName; color: string }> = {
  on: { icon: 'checkmark-circle', color: colors.green },
  ready: { icon: 'ellipse-outline', color: colors.amber },
  missing: { icon: 'remove-circle', color: colors.muted },
  blocked: { icon: 'alert-circle', color: colors.coral },
};

function StatusRow({ icon, label, status }: { icon: IconName; label: string; status: { state: Status; value: string; detail: string } }) {
  const look = statusLook[status.state];
  return <View style={styles.row} accessible accessibilityLabel={label + ': ' + status.value + '. ' + status.detail}>
    <RowIcon icon={icon} tint={status.state === 'on' ? colors.green : colors.sand} />
    <View style={[styles.rowBody, styles.divider]}>
      <View style={ui.flex}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowDetail}>{status.detail}</Text></View>
      <View style={[styles.statusPill, { backgroundColor: look.color + '1A' }]}>
        <Ionicons name={look.icon} size={13} color={look.color} />
        <Text style={[styles.statusText, { color: look.color }]}>{status.value}</Text>
      </View>
    </View>
  </View>;
}

function GuideStep({ n, title, text, last }: { n: number; title: string; text: string; last?: boolean }) {
  return <View style={styles.step}>
    <View style={styles.stepRail}>
      <View style={styles.stepDot}><Text style={styles.stepNumber}>{n}</Text></View>
      {last ? null : <View style={styles.stepLine} />}
    </View>
    <View style={[ui.flex, styles.stepBody]}>
      <Text style={styles.stepTitle}>{title}</Text>
      <Text selectable style={styles.stepText}>{text}</Text>
    </View>
  </View>;
}

function Stat({ value, label }: { value: number; label: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
  layer: { ...StyleSheet.absoluteFill, backgroundColor: colors.background },
  detail: { shadowColor: '#0A1426', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: -6, height: 0 }, elevation: 12 },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs, gap: spacing.xs },
  headerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 },
  backButton: { minHeight: 38, paddingLeft: 8, paddingRight: 14, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 2, overflow: 'hidden' },
  backText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  doneButton: { minHeight: 38, paddingHorizontal: 18, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: Platform.OS === 'ios' ? 'transparent' : colors.greenDark },
  doneText: { color: colors.onDark, fontSize: 15, fontWeight: '700' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: 4 },
  titleIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.display, flexShrink: 1, color: colors.ink },
  titleSmall: { fontSize: 28, lineHeight: 34 },
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, gap: spacing.lg, width: '100%', maxWidth: 690, alignSelf: 'center' },

  search: { minHeight: 44, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: 14, overflow: 'hidden' },
  searchInput: { flex: 1, minHeight: 44, fontSize: 16, color: colors.ink, fontFamily: systemFont },
  empty: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg, paddingHorizontal: spacing.md },
  emptyText: { ...type.caption, color: colors.muted, textAlign: 'center' },

  profileCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm + 2, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  profileWash: { ...StyleSheet.absoluteFill },
  profileName: { fontFamily: serifBoldFont, fontSize: 23, lineHeight: 28, color: colors.ink },
  initials: { fontFamily: serifBoldFont, color: '#FFFFFF' },

  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  quick: { flexGrow: 1, flexBasis: '45%', minHeight: 104, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, justifyContent: 'space-between' },
  quickIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { color: colors.ink, fontSize: 15, fontWeight: '600', marginTop: spacing.xs },
  quickLabelOn: { color: colors.onDark },
  quickState: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  quickStateOn: { color: colors.onDarkMuted },

  group: { gap: 6 },
  groupTitle: { ...type.eyebrow, color: colors.muted, marginLeft: spacing.sm },
  card: { borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  footer: { ...type.caption, fontSize: 12, color: colors.muted, marginHorizontal: spacing.sm },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  profileRowName: { fontFamily: serifBoldFont, fontSize: 20, lineHeight: 25, color: colors.ink },
  linkText: { color: colors.green, fontSize: 15, fontWeight: '600' },
  segmentRow: { padding: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.sm },
  rowPressed: { backgroundColor: colors.paperDeep },
  rowIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  navIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingRight: spacing.sm, paddingVertical: 8 },
  navBody: { minHeight: 64 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowLabel: { color: colors.ink, fontSize: 16 },
  navLabel: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  rowDetail: { color: colors.muted, fontSize: 12, lineHeight: 16, marginTop: 1 },
  rowValue: { color: colors.muted, fontSize: 15, fontVariant: ['tabular-nums'] },
  destructive: { color: colors.coral },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill, maxWidth: 130 },
  statusText: { fontSize: 12, fontWeight: '700' },

  guide: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.md, backgroundColor: colors.paleAmber, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  step: { flexDirection: 'row', gap: spacing.sm },
  stepRail: { alignItems: 'center', width: 24 },
  stepDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.greenDark, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  stepNumber: { color: colors.onDark, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stepLine: { flex: 1, width: 2, backgroundColor: colors.sand, marginVertical: 3 },
  stepBody: { paddingBottom: spacing.sm },
  stepTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  stepText: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 2 },
  guideButton: { alignSelf: 'flex-start', marginLeft: 24 + spacing.sm, minHeight: 42, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.greenDark, flexDirection: 'row', alignItems: 'center', gap: 6 },
  guideButtonText: { color: colors.onDark, fontSize: 15, fontWeight: '700' },

  stats: { flexDirection: 'row', paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: serifBoldFont, fontSize: 24, lineHeight: 29, color: colors.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 11, color: colors.muted },
  danger: { minHeight: 52, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: colors.coral, fontSize: 16, fontWeight: '700' },

  aboutMark: { alignItems: 'center', gap: 4, paddingVertical: spacing.sm },
  aboutIcon: { width: 72, height: 72, borderRadius: 20, backgroundColor: colors.greenDark, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs, transform: [{ rotate: '-6deg' }] },
  aboutName: { fontFamily: serifBoldFont, fontSize: 28, lineHeight: 34, color: colors.ink },
  legal: { ...type.caption, fontSize: 11, color: colors.muted, textAlign: 'center', marginHorizontal: spacing.md },
  signature: { ...type.caption, fontSize: 12, color: colors.muted, textAlign: 'center' },
});
