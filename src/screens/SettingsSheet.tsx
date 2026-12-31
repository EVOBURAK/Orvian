import { jellyFor } from '../data/jellyFor';
import { followsPhone, setThemeChoice, useAppearance, type ThemeChoice } from '../appearance/appearance';
import { dual, pin } from '../appearance/darkColors';
import { SponsorForm } from '../components/sponsor/SponsorForm';
import { BusinessAccount } from '../components/business/BusinessAccount';
import { StaffPanel } from '../components/account/StaffPanel';
import { AdPrivacyOptions } from '../components/DiscoveryAd';
import { appIcon } from '../data/entryArtwork';
import { IntroTour } from './IntroTour';
import { TravelOrb, MotionGlyph, type GlyphName } from '../components/OrvianMotion';
import { Scout } from '../components/WelcomeMotion';
import { Rise } from '../components/motion';
import { TravelBackdrop, TravelIconButton, travel } from '../components/TravelUI';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Orvian } from '../components/Orvian';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import Constants from 'expo-constants';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import {Animated, Easing, Image, Keyboard, Linking, PanResponder, Platform, Share, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { Alert } from '../services/appAlert';
import { Modal } from '../components/Modal';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from '../components/motion';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { useAuth } from '../context/AuthContext';
import type { Account } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { BackupSettings } from '../components/account/BackupSettings';
import { SignInPrompt } from '../components/account/SignInPrompt';
import { useAiPermission } from '../components/AiConsent';
import { JellyIcon } from '../components/JellyIcon';
import type { JellyName } from '../data/jelly';
import { useShakeToAsk } from '../components/ShakeToAsk';
import { openSystemNotificationSettings } from '../services/pushNotifications';
import { loadNotificationTopics, notificationTopics, onNotificationTopics, setNotificationTopic, topicEnabled, type NotificationTopic } from '../services/smartNotifications';
import { LORDICON_CREDIT } from '../data/lordicons';
import { DEFAULT_NAVIGATION_VOICE_SPEED, NAVIGATION_VOICE_SPEED_KEY } from '../data/navigationAudio';
import { navText } from '../i18n/navigation';
import { countLabel } from '../i18n/places';
import { currentLocale, tn } from '../i18n';
import type { NavigationVoiceSpeed } from '../data/navigationAudio';
import { clearToolData, useStored } from '../features/storage';
import { useNavigationAudio } from '../services/navigationAudio';
import { canSpeak } from '../services/phoneVoice';
import { prioritizeVoice } from '../services/modelSpeech';
import { LegalSheet } from '../components/LegalSheet';
import { legalContact, type LegalKind } from '../data/legal';
import type { IconName } from '../icons';
import { accountNeeded } from '../services/accountGate';
import { haptics } from '../services/haptics';
import { clearPlaceCache } from '../services/placeCache';
import { driveTotals, useDriveLog, usePersonalPace } from '../services/driveLog';
import { carName } from '../services/garage';
import { formatDistance, formatDuration } from '../i18n/routeUnits';
import { flow, isRTL } from '../i18n/direction';
import { systemFont } from '../theme';
import { PlusCorner } from '../components/PlusBadge';
import { PlusBanner } from '../components/PlusBanner';
import { usePremium } from '../context/PremiumContext';
import { plusLooks } from '../data/plus';
import { plusOnly } from '../services/plusGate';
import { pinLimitFor, routeColors, useMapDensity, useNavPreferences, useNavTheme, useNavThemeShake, useRouteColor, useVehicle } from '../services/navPreferences';
import type { RouteColorId } from '../services/navPreferences';
import { apiBase } from '../services/social/api';
import { useTrafficShare } from '../services/traffic';
import { useReadyUpdate } from '../services/updateUrgency';
import { startSharing, stopSharing, useVisits } from '../services/social/visits';
import { useMyVisits } from '../components/social/VisitSync';
import { WidgetGallery } from '../components/widget/WidgetGallery';
import { widgetsAvailable } from '../services/homeWidget';
import { fuelLabels, GarageView } from '../components/garage/Garage';
import { DriveReport } from '../components/garage/DriveReport';
import { MapLookPicker } from '../components/map/MapLookPicker';
import { mapLooks, useMapLook } from '../components/map/mapLooks';
import type { MapDensity } from '../services/navPreferences';

import { languages, t, tx, useLanguage } from '../i18n';
/** Açık kaynak atfı: lisans ve ürün adları olduğu için çevrilmez (MIT, ISC ve BSD lisansları adın anılmasını ister). */
const OPEN_SOURCE_CREDIT = 'Icons: Lucide (ISC), AnimateIcons (MIT), Made of Jelly (MIT). Map engine: MapLibre GL JS (BSD-3-Clause). Place index: GeoNames (CC BY 4.0).';
/** Ayarlar ana sayfasında gösterilen kısayol grupları (12 Aralık 2026: Profil'deki Arşiv ve Gezgin araçları buraya taşındı). */
export type SettingsShortcutGroup = { title: string; items: { icon: IconName; jelly?: JellyName; title: string; detail?: string; onPress: () => void }[] };
type Props = { visible: boolean; onClose: () => void; onEditProfile: () => void; shortcuts?: SettingsShortcutGroup[];
  /** Doğrudan bu sayfayla açılır (işletme bildirimi, profildeki işletme kartı). */ start?: 'company' };
type PageId = 'account' | 'notifications' | 'look' | 'widget' | 'language' | 'assistant' | 'route' | 'sound' | 'vehicle' | 'drives' | 'map' | 'history' | 'data' | 'help' | 'about' | 'licenses' | 'business' | 'company' | 'staff';

/**
 * 30 Aralık 2026: sayfalar kullanıcının aradığı işe göre ayrıldı (bildirimler hesabın, ses ve araç rotanın içindeydi).
 * "Hesap ve profil", "Verilerim ve gizlilik" ve "Hakkında" adları yasal metinlerde geçer (data/legal.ts): değişirse metinler de değişmeli.
 */
const pages: Record<PageId, { title: string; icon: IconName; jelly?: JellyName; tint?: string; color?: string }> = {
  account: { title: 'Hesap ve profil', icon: 'person-outline', jelly: 'User' },
  notifications: { title: 'Bildirimler', icon: 'notifications-outline', jelly: 'Bell', tint: '#FDE7E3', color: '#B23A2B' },
  look: { title: 'Görünüm', icon: 'contrast-outline', jelly: 'Palette', tint: '#EFE7FF', color: '#6C3BC4' },
  widget: { title: 'Ana ekran widget’ı', icon: 'grid-outline', jelly: 'Smartphone', tint: '#DAF3EF', color: '#0B6A61' },
  language: { title: 'Dil', icon: 'language-outline', jelly: 'Translate', tint: '#E0EEFA', color: '#1F62A8' },
  assistant: { title: 'Orvian’a sor', icon: 'sparkles-outline', jelly: 'Sparkles', tint: '#FBE6EE', color: '#A8316A' },
  route: { title: 'Rota tercihleri', icon: 'navigate-outline', jelly: 'Navigation', tint: '#E0EEFA', color: '#1F62A8' },
  sound: { title: 'Ses ve uyarılar', icon: 'volume-high-outline', jelly: 'Volume', tint: '#FCEBD7', color: '#95510F' },
  vehicle: { title: 'Garajım', icon: 'car-outline', jelly: 'Car', tint: '#E1F4EA', color: '#1C7049' },
  drives: { title: 'Sürüş raporu', icon: 'stats-chart-outline', jelly: 'TokenUsage', tint: '#E3EEFC', color: '#1F55A8' },
  map: { title: 'Harita', icon: 'map-outline', jelly: 'Map', tint: '#DAF3EF', color: '#0B6A61' },
  history: { title: 'Gezi geçmişi', icon: 'footsteps-outline', jelly: 'History', tint: '#EFE7FF', color: '#6C3BC4' },
  data: { title: 'Verilerim ve gizlilik', icon: 'lock-closed-outline', jelly: 'Lock', tint: '#E1F4EA', color: '#1C7049' },
  help: { title: 'Yardım', icon: 'help-buoy-outline', jelly: 'Lightbulb', tint: '#FCEBD7', color: '#95510F' },
  about: { title: 'Hakkında', icon: 'information-circle-outline', jelly: 'Info', tint: '#E0EEFA', color: '#1F62A8' },
  licenses: { title: 'Kaynaklar ve lisanslar', icon: 'ribbon-outline' },
  business: { title: 'Orvian’da reklam ver', icon: 'megaphone-outline', jelly: 'Announce', tint: '#FBE6EE', color: '#A8316A' },
  company: { title: 'İşletme hesabı', icon: 'storefront-outline', jelly: 'ShoppingBag', tint: '#E1F4EA', color: '#1C7049' },
  staff: { title: 'Yönetim', icon: 'shield-checkmark-outline', jelly: 'Approval', tint: '#E0EEFA', color: '#1F62A8' },
};
/** Ana sayfadaki sıra. */
const groups: ReadonlyArray<{ title: string; items: readonly PageId[] }> = [
  { title: 'Uygulama', items: ['notifications', 'look', 'widget', 'language', 'assistant'] },
  { title: 'Yolculuk', items: ['route', 'sound', 'vehicle', 'drives', 'map', 'history'] },
  { title: 'İşletmeler için', items: ['company', 'business'] },
  { title: 'Gizlilik ve destek', items: ['data', 'help', 'about'] },
  // Yalnız yönetim yetkisi olan hesapta (sunucu söyler).
  { title: 'Orvian ekibi', items: ['staff'] },
];

/** Uygulamanın ortak mor paleti (TravelUI). Ayarlar bir ara maviydi, öteki ekranlardan kopuk duruyordu (27 Aralık 2026). */
const settingsColors = {
  paper: travel.background, panel: travel.surface, inset: '#F6F2FD', pressed: travel.mint, line: '#EAE2F6',
  ink: travel.ink, muted: travel.muted, icon: travel.pine, accentWash: '#F0E9FC',
  accent: travel.pine, inactive: '#DCCFE8', danger: '#9A392D', white: '#FFFFFF',
};

/** Seçili sekme: aydınlıkta beyaz, karanlıkta yuvasından açık. */
const raised = dual('#FFFFFF', '#46366B');

const searchIndex: Array<{ label: string; page: PageId; words: string }> = [
  ...(widgetsAvailable ? [{ label: 'Ana ekran widget’ı', page: 'widget' as const, words: 'widget ana ekran kilit ekranı günün yeri kısayol il haritası geri sayım' }] : []),
  { label: 'Profili düzenle', page: 'account', words: 'ad isim fotoğraf tanıtım renk biyografi' },
  { label: 'Çıkış yap', page: 'account', words: 'giriş hesap apple google e-posta oturum' },
  { label: 'Hesabı sil', page: 'account', words: 'hesap kaldır' },
  { label: 'Yedekleme', page: 'account', words: 'yedek bulut geri yükle yeni telefon e-posta doğrula' },
  { label: 'Telefon bildirimleri', page: 'notifications', words: 'bildirim push uyarı arkadaş beğeni yorum varış kilit ekranı' },
  { label: 'Varsayılan ulaşım', page: 'route', words: 'araç araba bisiklet yaya yürüyüş patika trekking mod' },
  { label: 'Ücretli yollardan kaçın', page: 'route', words: 'otoyol köprü gişe hgs' },
  { label: 'Karanlık tema', page: 'look', words: 'tema aydınlık açık koyu gece siyah beyaz mod görünüm dark' },
  { label: 'Navigasyon görünümü', page: 'look', words: 'tema açık koyu salla' },
  { label: 'Rota rengi', page: 'map', words: 'çizgi yol renk mavi mor turkuaz yeşil pembe navigasyon' },
  { label: 'Navigasyon sesi', page: 'sound', words: 'anons hız sesli yönlendirme ' + navText('preview') },
  { label: 'Sürüş günlüğü', page: 'history', words: 'yolculuk kayıt sürüş hareket km mesafe' },
  { label: 'Akaryakıt ve yol üstü hizmet anonsu', page: 'sound', words: 'benzin petrol akaryakıt istasyon şarj mola yakıt sayma' },
  { label: 'Hız kamerası ve hız uyarısı', page: 'sound', words: 'radar kamera hız sınırı limit uyarı ceza' },
  { label: 'Trafik ışığı ve yol bildirimi uyarısı', page: 'sound', words: 'ışık sinyal kaza trafik yol çalışması' },
  { label: 'Toprak yoldan kaçın', page: 'route', words: 'stabilize asfalt tarla yol' },
  { label: 'Akıllı varış', page: 'route', words: 'park bitir hedef' },
  { label: 'Yol üstü hizmetleri kendiliğinden göster', page: 'route', words: 'benzin akaryakıt şarj mola lezzet' },
  { label: 'Varış süresi', page: 'history', words: 'kişisel tempo süre tahmin' },
  { label: 'Tünel modu', page: 'route', words: 'gps tünel kesinti tahmin' },
  { label: 'Daha hızlı yol önerisi', page: 'route', words: 'alternatif hızlı yol yeniden rota' },
  { label: 'Kuzey yukarı', page: 'route', words: 'harita yön pusula kuzey' },
  { label: 'Aracım', page: 'vehicle', words: 'araç garaj marka model yakıt benzin dizel lpg hibrit elektrik tüketim fiyat maliyet litre' },
  { label: 'Yakıt defteri', page: 'vehicle', words: 'dolum depo şarj litre gerçek tüketim' },
  { label: 'Aracın rengi ve gövdesi', page: 'vehicle', words: 'sedan suv hatchback pikap minivan spor karavan motosiklet harita araç simgesi' },
  { label: 'Sürüş raporu', page: 'drives', words: 'günlük yolculuk km kilometre ay istatistik csv excel iş masraf' },
  { label: 'Harita görünümü', page: 'map', words: 'renk tema atlas gün batımı buzul yayla gece lavanta' },
  { label: 'Haritada yer sayısı', page: 'map', words: 'işaret yoğun sade yer sayısı pin çok' },
  { label: 'Kaynaklar ve lisanslar', page: 'licenses', words: 'openstreetmap wikidata wikipedia photon nominatim sketchfab 3d model kaynak' },
  { label: 'Haritayı yenile', page: 'map', words: 'önbellek cache tarama eksik eski yer görünmüyor' },
  { label: 'Otomatik check-in', page: 'history', words: 'gidildi otomatik pasaport il' },
  { label: 'Konum geçmişini sil', page: 'history', words: 'konum noktaları temizle' },
  { label: 'Verilerimi dışa aktar', page: 'data', words: 'yedek yedekle json paylaş export' },
  { label: 'Arama geçmişini temizle', page: 'data', words: 'son aramalar' },
  { label: 'Tüm verileri sil', page: 'data', words: 'sıfırla reset fabrika' },
  { label: 'Trafiğe anonim katkı', page: 'data', words: 'trafik yoğunluk hız konum paylaş izin gizlilik anonim' },
  { label: 'Ziyaretlerimi arkadaşlarım görsün', page: 'data', words: 'arkadaş il kapışması ziyaret paylaş gizlilik izin' },
  { label: 'Yapay zekâ yanıtları', page: 'assistant', words: 'asistan orvian sor izin ai' },
  { label: 'Telefonu sallayınca aç', page: 'assistant', words: 'salla sallama hareket asistan orvian sor kısayol' },
  { label: 'Sürüm', page: 'about', words: 'versiyon' },
  { label: 'Tanıtımı yeniden göster', page: 'help', words: 'onboarding karşılama' },
  { label: 'Bize yaz', page: 'help', words: 'destek yardım iletişim sorun hata öneri şikâyet mail' },
  { label: 'Gizlilik Politikası', page: 'about', words: 'kvkk koşullar sözleşme yasal' },
  { label: 'Orvian’da reklam ver', page: 'business', words: 'işletme sponsor tanıtım banner' },
  { label: 'İşletme hesabı', page: 'company', words: 'işletme dükkân mağaza restoran otel kafe rehber onay rozet' },
  { label: 'Orvian’ı paylaş', page: 'about', words: 'arkadaş öner davet' },
];

const sources: Array<{ name: string; detail: string; url: string }> = [
  { name: 'OpenStreetMap', detail: 'Tarihî yerler, müzeler, seyir noktaları, açılış saatleri', url: 'https://www.openstreetmap.org/copyright' },
  { name: 'Wikidata', detail: 'Müze, ören yeri, kale, şelale; UNESCO bilgisi ve fotoğraflar', url: 'https://www.wikidata.org/wiki/Wikidata:Licensing' },
  { name: 'Wikipedia', detail: 'Yer özetleri ve yakın çevre makaleleri', url: 'https://www.wikipedia.org/' },
  { name: 'OpenFreeMap', detail: 'Orvian haritasının vektör karoları (OpenMapTiles şeması)', url: 'https://openfreemap.org/' },
  { name: 'Mapterhorn', detail: 'Dağlar için yükseklik verisi (3B arazi ve gölge)', url: 'https://mapterhorn.com/' },
  { name: 'Photon · Nominatim', detail: 'Adres, işletme ve konum araması', url: 'https://photon.komoot.io/' },
  { name: 'OSRM · Valhalla', detail: 'Araç, yaya ve patika rotaları', url: 'https://routing.openstreetmap.de/about.html' },
  { name: 'Open-Meteo', detail: 'Hava durumu, haftalık tahmin, gün doğumu ve batımı', url: 'https://open-meteo.com/' },
  { name: 'Wikimedia Commons', detail: 'Fotoğraflar ve dosya lisansları', url: 'https://commons.wikimedia.org/wiki/Commons:Licensing' },
  { name: 'Sketchfab', detail: '3D modeller; her biri kendi yazarının Creative Commons Atıf izniyle', url: 'https://sketchfab.com/' },
  { name: 'Kenney · Interface Sounds', detail: 'Navigasyon ses efektleri · CC0', url: 'https://kenney.nl/assets/interface-sounds' },
];

const modeLabels: Record<string, string> = { Araç: 'Araç', Bisiklet: 'Bisiklet', Yaya: 'Yaya', Trekking: 'Patika' };
const accountMethods = {
  apple: { label: 'Apple', icon: 'logo-apple' },
  email: { label: 'E-posta', icon: 'mail' },
  google: { label: 'Google', icon: 'logo-google' },
} satisfies Record<Account['provider'], { label: string; icon: IconName }>;

/** Aramada Türkçe karakter ve büyük/küçük harf farkını yok say. */
function fold(text: string) {
  return text.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
}


export function SettingsSheet({ visible, onClose, onEditProfile, shortcuts, start }: Props) {
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const discovery = useDiscovery();
  const {
    profileName, profileBio, profilePhotoUri, routePreferences, setRoutePreferences,
    savedPlaceIds, visitedPlaceIds, savedUserRoutes, trips, userPlaces, recentSearches, clearRecentSearches, exportData, resetAllData,
    travelPoints, autoCheckIn, setAutoCheckIn, clearTravel,
  } = discovery;
  const auth = useAuth();
  const language = useLanguage();
  const languageInfo = languages.find((item) => item.code === language.language) ?? languages[0];
  const social = useSocial();
  const accountMethod = auth.account ? accountMethods[auth.account.provider] : undefined;
  const [failedPhotoUri, setFailedPhotoUri] = useState<string>();
  const [navigationVoiceSpeed, setNavigationVoiceSpeed] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  const nav = useNavPreferences();
  const [routeColor, setRouteColor] = useRouteColor();
  const [navTheme, setNavTheme] = useNavTheme();
  const [themeShake, setThemeShake] = useNavThemeShake();
  const [vehicle] = useVehicle();
  const [mapLook, setMapLook] = useMapLook();
  const [navVoice, setNavVoice] = useStored('nav.voice', true);
  const [navAlertsOnly, setNavAlertsOnly] = useStored('nav.voiceAlertsOnly', false);
  const [density, setDensity] = useMapDensity();
  const [aiAllowed, setAiAllowed] = useAiPermission();
  const [shakeAsk, setShakeAsk] = useShakeToAsk();
  const [trafficShare, setTrafficShare] = useTrafficShare();
  const visitShare = useVisits();
  const readyUpdate = useReadyUpdate();
  const myVisits = useMyVisits();
  const [visitBusy, setVisitBusy] = useState(false);
  async function shareVisits(on: boolean) {
    if (visitBusy) return;
    setVisitBusy(true);
    try { await (on ? startSharing(myVisits()) : stopSharing()); }
    catch (problem) { Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')); }
    finally { setVisitBusy(false); }
  }
  const [showTour,setShowTour]=useState(false);
  const modelSupported=language.language==='tr'||language.language==='en'||canSpeak(language.language);
  const [previewing,setPreviewing]=useState(false);
  const { play: playPreview, stop: stopPreview } = useNavigationAudio(navigationVoiceSpeed, { enabled: visible, preview:true, onPlaying:setPreviewing, onVoiceError: () => Alert.alert(t('Navigasyon sesi'), t('Bu dilin ses paketini cihaz ayarlarından yükleyip tekrar dene.')) });
  const [searchFocused,setSearchFocused]=useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<PageId | null>(null);
  useEffect(() => {
    if (visible && page === 'sound') prioritizeVoice([navText('distance', 200), navText('roundabout-2')]);
  }, [visible, page, language.language]);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  // Ayarlar kapandıktan sonra açılacak sayfa (iOS'ta iki sayfa aynı anda açılamaz: kapanma bitince açılır).
  const afterDismiss = useRef<(() => void) | undefined>(undefined);
  const progress = useRef(new Animated.Value(0)).current;
  const parent = useRef<PageId | null>(null);
  const ios = Platform.OS === 'ios';
  const version = Constants.expoConfig?.version ?? '1.0.0';

  // Kapanınca bir sonraki açılış ana sayfadan başlasın.
  useEffect(() => {
    if (visible) return;
    stopPreview();
    setShowTour(false);
    setPage(null);
    setQuery('');
    progress.setValue(0);
  }, [visible, stopPreview, progress]);


  // --- Sayfa geçişi ---
  function animateTo(value: 0 | 1, done?: () => void) {
    Animated.timing(progress, { toValue: value, duration: reduce ? 0 : value ? 340 : 260, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished) done?.(); });
  }
  function openInner(from: PageId, next: PageId) {
    parent.current = from;
    setPage(next);
  }
  function open(next: PageId) {
    parent.current = null;
    Keyboard.dismiss();
    setPage(next);
    progress.setValue(0);
    animateTo(1);
  }
  function back() {
    haptics.light();
    const previous = parent.current;
    parent.current = null;
    // Sayfa içinden açılan sayfa (Hakkında › Lisanslar) ana listeye değil, geldiği yere döner.
    if (previous) { setPage(previous); progress.setValue(1); }
    else animateTo(0, () => setPage(null));
  }
  const backRef = useRef(back);
  backRef.current = back;
  // Baştaki kenardan (Arapçada sağ) içeri kaydırınca geri (iOS hareketi).
  const edgeSwipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (event, gesture) => {
      const from = event.nativeEvent.pageX - gesture.dx, along = gesture.dx * flow;
      return (isRTL ? width - from : from) < 32 && along > 10 && Math.abs(gesture.dy) < along;
    },
    onPanResponderMove: (_, gesture) => progress.setValue(Math.max(0, Math.min(1, 1 - gesture.dx * flow / width))),
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dx * flow > width * 0.33 || gesture.vx * flow > 0.6) backRef.current();
      else Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 0 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 0 }).start(),
  }), [progress, width]);
  const mainX = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.28 * flow] });
  const detailX = progress.interpolate({ inputRange: [0, 1], outputRange: [width * flow, 0] });
  const dim = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.08] });

  // --- Eylemler ---
  async function exportAll() {
    haptics.selection();
    try {
      await Share.share({ title: t('Orvian verilerim'), message: exportData() });
    } catch {
      Alert.alert(t('Dışa aktarılamadı'), t('Biraz sonra tekrar dene.'));
    }
  }
  function confirmReset() {
    Alert.alert(t('Tüm veriler silinsin mi?'), t('Kayıtlı yerler, rotalar, geziler, keşif notların, fotoğrafların ve profilin bu cihazdan kalıcı olarak silinir. Bu işlem geri alınamaz.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Hepsini sil'), style: 'destructive', onPress: () => { haptics.warning(); resetAllData(); void clearToolData(); onClose(); } },
    ]);
  }
  function runAfterClose(action: () => void) {
    afterDismiss.current = ios ? action : undefined;
    onClose();
    if (!ios) setTimeout(action, 0);
  }
  /** Tema değişince arayüz baştan kurulur; pencere açıkken kurulursa iPhone yenisini gösteremiyor, önce kapanır. */
  function chooseTheme(next: ThemeChoice) {
    const same = next !== 'system' && (next === 'dark') === appearance.dark;
    if (same) setThemeChoice(next);
    else runAfterClose(() => setTimeout(() => setThemeChoice(next), 60));
  }
  function editProfile() { runAfterClose(onEditProfile); }
  function finishDismissal() {
    const action = afterDismiss.current;
    afterDismiss.current = undefined;
    action?.();
  }
  function writeToUs() {
    const body = '\n\n—\nOrvian ' + version + ' · ' + Platform.OS + ' ' + Platform.Version;
    Linking.openURL('mailto:' + legalContact + '?subject=' + encodeURIComponent('Orvian · ' + t('Destek')) + '&body=' + encodeURIComponent(body))
      .catch(() => Alert.alert(t('E-posta açılamadı'), legalContact));
  }
  const openUrl = (url: string) => { Linking.openURL(url).catch(() => undefined); };

  useEffect(() => {
    if (!visible || !start) return;
    parent.current = null;
    setPage(start);
    progress.setValue(1);
  }, [visible, start, progress]);

  // --- Ana sayfa özetleri ---
  const guest = auth.status === 'guest';
  const checksIn = autoCheckIn && !guest;
  const appearance = useAppearance();
  const pushOn = social.push.preference === 'on' && social.push.permission === 'granted';
  const summaries: Partial<Record<PageId, string>> = {
    account: accountMethod ? t('{method} ile giriş yapıldı', { method: t(accountMethod.label) }) : t('Üye olmadan kullanıyorsun'),
    notifications: t(pushOn ? 'Açık' : 'Kapalı'),
    look: appearance.choice === 'system' && followsPhone ? t('Telefonla aynı') : t(appearance.dark ? 'Karanlık' : 'Aydınlık'),
    language: languageInfo.name,
    route: t(modeLabels[routePreferences.mode] ?? routePreferences.mode),
    sound: t(!navVoice ? 'Kapalı' : navAlertsOnly ? 'Yalnız uyarılar' : 'Açık'),
    vehicle: carName(vehicle) || t(fuelLabels[vehicle.fuel]),
    map: t(mapLooks[mapLook].label),
    about: readyUpdate ? t('Yeni sürüm hazır') : version,
  };
  const folded = fold(query.trim());
  const queryWords = folded ? folded.split(/\s+/) : [];
  const results = queryWords.length ? searchIndex.filter((item) => {
    const terms = fold(t(item.label) + ' ' + item.label + ' ' + item.words + ' ' + t(pages[item.page].title));
    return queryWords.every((word) => terms.includes(word));
  }) : [];

  const avatar = (size: number) => <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]} accessible={false}>
    {profilePhotoUri && profilePhotoUri !== failedPhotoUri
      ? <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} onError={() => setFailedPhotoUri(profilePhotoUri)} accessible={false} />
      : <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{profileInitials(profileName || t('Gezgin'))}</Text>}
  </View>;

  const toggle = (label: string, value: boolean, onChange: (value: boolean) => void) =>
    <Switch accessibilityLabel={t(label)} value={value} onValueChange={(next) => { haptics.selection(); onChange(next); }}
      trackColor={{ true: settingsColors.accent, false: settingsColors.inactive }} ios_backgroundColor={settingsColors.inactive} thumbColor={Platform.OS === 'android' ? settingsColors.white : undefined} />;

  // --- Bildirimler (push): izin bağlamında istenir; buradan açılıp kapatılır.
  const showPush = social.enabled && social.push.available;
  const pushSubtitle = social.push.permission === 'denied' ? t('Telefon ayarlarında kapalı')
    : guest ? t('Keşif önerileri, gezi hatırlatmaları ve varış')
    : pushOn ? (social.push.registered ? t('Arkadaşlık, beğeni, yorum ve varış') : t('Açık · cihaz kaydı bekleniyor'))
      : t('Uygulama kapalıyken de haber al');
  function setPush(next: boolean) {
    if (!next) { void social.disablePush(); return; }
    void social.enablePush().then((result) => {
      if (result === 'denied') {
        Alert.alert(t('Bildirim izni kapalı'), t('Bildirimleri açmak için telefonun Ayarlar › Orvian › Bildirimler bölümünden izin ver.'), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Ayarlar’ı aç'), onPress: openSystemNotificationSettings },
        ]);
      }
    });
  }
  // Bildirim türleri (kişisel + sunucu): tek tek kapatılabilir.
  const [topicState, setTopicState] = useState<Partial<Record<NotificationTopic, boolean>>>({});
  useEffect(() => {
    void loadNotificationTopics().then(setTopicState);
    return onNotificationTopics(setTopicState);
  }, []);
  // Topluluk bildirimleri hesap ister; misafire yalnız telefonda hazırlananlar gösterilir.
  const shownTopics = guest ? notificationTopics.filter((topic) => !['friend_post', 'milestone', 'trip', 'digest'].includes(topic.id)) : notificationTopics;
  const topicIcons: Record<NotificationTopic, IconName> = {
    friend_post: 'people-outline', milestone: 'heart-outline', digest: 'moon-outline', trip: 'people-circle-outline', group: 'chatbubbles-outline', daily: 'sunny-outline',
    weekend: 'calendar-outline', trips: 'briefcase-outline', planned: 'bookmark-outline', comeback: 'compass-outline',
  };
  const pushRow = (last?: boolean) => <Row icon="notifications-outline" title={t('Telefon bildirimleri')} subtitle={pushSubtitle}
    onPress={social.push.permission === 'denied' ? openSystemNotificationSettings : undefined}
    trailing={social.push.permission === 'denied' ? undefined : toggle('Telefon bildirimleri', pushOn, setPush)} last={last} />;

  // Yapay zekâ izni iki yerde de durur: "Orvian’a sor"da aranır, gizlilik metni "Verilerim ve gizlilik"i gösterir.
  const aiGroup = social.enabled ? <Group title={t('Yapay zekâ')} footer={t('Açıkken “Orvian’a sor” soruların ve sorduğun yerin bilgisi, yanıt için Orvian sunucusundan Cloudflare’in yapay zekâ servisine gönderilir. Adın, e-postan ve konumun gönderilmez. Kapalıyken plan, güzergâh ve konaklama yine çalışır.')}>
    <Row icon="sparkles" title={t('Yapay zekâ yanıtları')} trailing={toggle('Yapay zekâ yanıtları', aiAllowed, setAiAllowed)} last />
  </Group> : null;

  // --- Alt sayfalar ---
  function renderPage(id: PageId): ReactNode {
    switch (id) {
      case 'account': return <>
        {guest ? null : <View style={[styles.panel, styles.identity]}>
          <View style={styles.identityTop}>
            {avatar(58)}
            <View style={styles.flex}>
              <Text style={styles.identityName}>{profileName || t('Gezgin')}</Text>
              {profileBio ? <Text style={styles.identitySub} numberOfLines={3}>{tx(profileBio)}</Text> : null}
            </View>
          </View>
          <Pressable accessibilityRole="button" onPress={editProfile}
            style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}>
            <Ionicons name="create-outline" size={18} color={settingsColors.icon} />
            <Text style={styles.editLabel}>{t('Profili düzenle')}</Text>
          </Pressable>
        </View>}
        {auth.account && accountMethod ? <Group title={t('Hesap')} footer={t('Kayıtlı yerlerini, gezilerini ve pasaportunu bu telefondan silmek için “Verilerim ve gizlilik” bölümünü kullan.')}>
          <Row icon={accountMethod.icon} title={auth.account.name} subtitle={auth.account.email} value={accountMethod.label} />
          <Row icon="log-out" title={t('Çıkış yap')} onPress={() => { haptics.light(); onClose(); void auth.signOut(); }} />
          <Row icon="person-remove" destructive title={t('Hesabı sil')}
            subtitle={social.me ? t('Hesabın, topluluk profilin, paylaşımların ve yorumların kalıcı olarak silinir') : t('Bu cihazdaki hesap ve şifre bilgisi kalıcı olarak silinir')}
            onPress={() => Alert.alert(t('Hesabın silinsin mi?'), social.me
              ? t('Bu işlem geri alınamaz. Hesabın bu cihazdan; topluluk profilin, paylaşımların, yorumların ve arkadaşlıkların sunucudan kalıcı olarak silinir.')
              : t('Bu işlem geri alınamaz. Hesabın ve şifre bilgin bu cihazdan kalıcı olarak silinir.'), [
              { text: t('Vazgeç'), style: 'cancel' },
              { text: t('Hesabı sil'), style: 'destructive', onPress: () => {
                haptics.warning();
                void (async () => {
                  // Apple hesabında önce Apple izni geri alınır (Apple onayı bu sayfanın üstünde açılır).
                  await auth.revokeAppleAccess();
                  onClose();
                  // Sonra sunucudaki profil (anahtar hesaba bağlı; yerel hesap silinince erişim kalmaz).
                  await social.deleteRemote().catch(() => undefined);
                  await auth.deleteAccount();
                })();
              } },
            ])} last />
        </Group> : <SignInPrompt icon="cloud-done-outline" title={t('Gezilerin seninle gelsin')}
          detail={t('Hesap açarsan gezilerin yedeklenir, yeni telefonunda da açılır; arkadaşlarınla mesajlaşıp birlikte plan yapabilirsin.')} />}
        <BackupSettings />
        {showPush ? <Group>
          <Row icon="notifications-outline" title={t(pages.notifications.title)} value={summaries.notifications} onPress={() => openInner('account', 'notifications')} last />
        </Group> : null}
      </>;
      case 'notifications': return <>
        {showPush ? <Group footer={t('Arkadaşlık isteği ve kabulü, gönderine gelen beğeni ve yorumlar telefonuna bildirim olarak gelir; navigasyon arka plandayken varışta da haber verilir. Sunucuya yalnızca bu cihazın bildirim anahtarı gider.')}>
          {pushRow(true)}
        </Group> : null}
        {showPush && pushOn ? <Group title={t('Neler gelsin?')} footer={t('Keşif ve hatırlatmalar senin verinle telefonunda hazırlanır: konumun, gezilerin ve planların hiçbir yere gönderilmez.')}>
          {shownTopics.map((topic, index) => <Row key={topic.id} icon={topicIcons[topic.id]} title={topic.title} subtitle={topic.subtitle}
            trailing={toggle(topic.title, topicEnabled(topicState, topic.id), (next) => setNotificationTopic(topic.id, next))}
            last={index === shownTopics.length - 1} />)}
        </Group> : null}
      </>;
      case 'route': return <>
        <Group title={t('Varsayılan ulaşım')} footer={t('Yeni rotalar bu tercihlerle başlar. Rota ekranında her seferinde değiştirebilirsin.')}>
          <View style={styles.segmentWrap}>
            <SegmentTrack value={routePreferences.mode} onChange={(mode) => setRoutePreferences({ mode })} options={[
              { value: 'Araç', label: 'Araç', icon: 'car' },
              { value: 'Bisiklet', label: 'Bisiklet', icon: 'bicycle' },
              { value: 'Yaya', label: 'Yaya', icon: 'walk' },
              { value: 'Trekking', label: 'Patika', icon: 'trail-sign' },
            ] as const} />
          </View>
          <Row icon="card" title={t('Ücretli yollardan kaçın')} subtitle={t('Otoyol ve köprü gişeleri · yalnızca araç rotalarında')}
            trailing={toggle('Ücretli yollardan kaçın', routePreferences.avoidTolls, (avoidTolls) => setRoutePreferences({ avoidTolls }))} />
          <Row icon="trail-sign" title={t('Toprak yoldan kaçın')} subtitle={t('Stabilize ve tarla yolları yalnız başka yol yoksa kullanılır')}
            trailing={toggle('Toprak yoldan kaçın', nav.avoidUnpaved, nav.setAvoidUnpaved)} last />
        </Group>

        <Group title={t('Yolda')}>
          <Row icon="flash" title={t('Daha hızlı yol önerisi')} subtitle={t('Yolda belirgin şekilde kısa bir yol çıkarsa sorar')}
            trailing={toggle('Daha hızlı yol önerisi', nav.fasterRoutes, nav.setFasterRoutes)} />
          <Row icon="list" title={t('Yol üstü hizmetleri kendiliğinden göster')} subtitle={t('Rota çıkınca akaryakıt, lezzet, mola ve şarjı ara ve listele')}
            trailing={toggle('Yol üstü hizmetleri kendiliğinden göster', nav.routeServices, nav.setRouteServices)} last />
        </Group>

        <Group title={t('Navigasyon sırasında')}>
          <Row icon="git-network" title={t('Tünel modu')} subtitle={t('Tünelde sinyal kesilse de konumun yolda ilerler')}
            trailing={toggle('Tünel modu', nav.tunnelMode, nav.setTunnelMode)} />
          <Row icon="flag" title={t('Akıllı varış')} subtitle={t('Hedefin yakınına park edince yolculuk biter')}
            trailing={toggle('Akıllı varış', nav.autoArrive, nav.setAutoArrive)} />
          <Row icon="compass" title={t('Kuzey yukarı başla')} subtitle={t('Navigasyon harita kuzeye sabit açılır')}
            trailing={toggle('Kuzey yukarı başla', nav.northUpDefault, nav.setNorthUpDefault)} last />
        </Group>
      </>;
      case 'sound': return <>
        <Group>
          <Row icon="volume-high" title={t('Sesli yönlendirme')} subtitle={t('Dönüşler, uyarılar ve varış')}
            trailing={toggle('Sesli yönlendirme', navVoice, setNavVoice)} />
          <Row icon="notifications" title={t('Yalnız uyarıları oku')} subtitle={t('Dönüşler okunmaz; radar, hız, yeniden rota ve varış okunur')}
            trailing={toggle('Yalnız uyarıları oku', navAlertsOnly, setNavAlertsOnly)} />
          <Row icon="car" title={t('Akaryakıt ve hizmet anonsu')} subtitle={t('Yaklaşınca "ileride akaryakıt istasyonu" der')}
            trailing={toggle('Akaryakıt ve hizmet anonsu', nav.serviceAlerts, nav.setServiceAlerts)} last />
        </Group>

        <Group title={t('Konuşma hızı')} footer={t('Türkçe ve İngilizce sesli yönlendirme çevrimdışı çalışır.')}>
          {modelSupported?<><View style={styles.segmentWrap}>
            <SegmentTrack value={navigationVoiceSpeed} onChange={setNavigationVoiceSpeed} options={[
              { value: '1', label: '1×', icon: 'speedometer' },
              { value: '0.85', label: (0.85).toLocaleString(currentLocale())+'×', icon: 'hourglass' },
            ] as const} />
          </View>
          <Row icon={previewing?'stop':'play'} trailing={previewing?<TravelOrb state="listening" size={28}/>:null} title={t('Örnek anons')}
            subtitle={previewing?t('Durdur'):t('Seçili hızda örnek anonsu dinle')} onPress={() => previewing?stopPreview():playPreview([navText('distance',200), navText('roundabout-2')])} last /></>:<Row icon="volume-mute" title={t('Bu dilde yalnızca görsel yönlendirme var.')} last />}
        </Group>

        <Group title={t('Uyarılar')} footer={t('Hız uyarısı, levhadaki sınırı seçtiğin kadar aşınca söylenir.')}>
          <Row icon="camera" title={t('Hız kamerası')} subtitle={t('Yaklaşınca sınırla birlikte söyler')}
            trailing={toggle('Hız kamerası', nav.cameraAlerts, nav.setCameraAlerts)} />
          <Row icon="speedometer" title={t('Hız sınırı aşımı')} subtitle={t('Sınırın üstüne çıkınca sesli uyarı')}
            trailing={toggle('Hız sınırı aşımı', nav.speedWarning, nav.setSpeedWarning)} last={!nav.speedWarning} />
          {nav.speedWarning ? <View style={styles.segmentWrap}>
            <SegmentTrack value={String(nav.speedTolerance) as '0' | '3' | '5' | '10'} onChange={(value) => nav.setSpeedTolerance(Number(value))} options={[
              { value: '0', label: 'Tam sınır', icon: 'alert-circle' },
              { value: '3', label: '+3 km/sa', icon: 'speedometer' },
              { value: '5', label: '+5', icon: 'speedometer' },
              { value: '10', label: '+10', icon: 'speedometer' },
            ] as const} />
          </View> : null}
          <Row icon="ellipse" title={t('Trafik ışığı')} subtitle={t('Hızlı yolda 300 m kala söyler')}
            trailing={toggle('Trafik ışığı', nav.signalAlerts, nav.setSignalAlerts)} />
          <Row icon="warning" title={t('Yol bildirimleri')} subtitle={t('Kaza, hız kontrolü, yol çalışması, buzlanma…')}
            trailing={toggle('Yol bildirimleri', nav.reportAlerts, nav.setReportAlerts)} />
          <Row icon="car-sport" title={t('Trafik yoğunluğu')} subtitle={t('İleride yavaşlayan trafik')}
            trailing={toggle('Trafik yoğunluğu', nav.trafficAlerts, nav.setTrafficAlerts)} last />
        </Group>
      </>;
      case 'vehicle': return <GarageView />;
      case 'drives': return <><DriveReport /><ClearDrives /></>;
      case 'map': return <>
        <Group title={t('Harita görünümü')} footer={t('Karanlık temada ve navigasyonda harita kendi renklerini kullanır.')}>
          <MapLookPicker value={mapLook} onChange={setMapLook} />
        </Group>

        <Group title={t('Haritada yer sayısı')} footer={t('Ekranda en çok {n} yer işareti. Yoğunda işaretler daha sık dizilir; eski telefonlarda harita biraz yavaşlayabilir.', { n: pinLimitFor(density, Platform.OS === 'ios') })}>
          <View style={styles.segmentWrap}>
            <SegmentTrack<MapDensity> value={density} onChange={setDensity} options={[
              { value: 'sade', label: 'Sade', icon: 'remove-circle' },
              { value: 'normal', label: 'Normal', icon: 'apps' },
              { value: 'yogun', label: 'Yoğun', icon: 'grid' },
            ] as const} />
          </View>
        </Group>

        <Group title={t('Rota rengi')} footer={t('Haritada ve navigasyonda rota çizgisi bu renkte çizilir. Turuncu ve kırmızı, trafik yoğunluğunu gösterdiği için listede yok.')}>
          <RouteColorPicker value={routeColor} onChange={setRouteColor} />
        </Group>

        <Group footer={t('Bağlantı kesilince de telefonundaki Türkiye yerleri haritada kalır.')}>
          <Row icon="refresh" title={t('Haritayı yenile')} subtitle={t('Eksik ya da eski görünen yerler yeniden yüklenir')}
            onPress={() => { void clearPlaceCache().then(() => Alert.alert(t('Harita yenilendi'), t('Baktığın bölgeler haritada güncel yerlerle yeniden yüklenecek.'))); }} last />
        </Group>
      </>;
      case 'history': return <>
        <Group title={t('Otomatik')} footer={t('Harita açıkken bir yerin yanında yaklaşık 1,5 dakika kalınca o yer “gidildi” olur, bulunduğun il pasaportuna işlenir.')}>
          <Row icon="location" title={t('Otomatik check-in')} trailing={toggle('Otomatik check-in', checksIn, (next) => { if (!next || !accountNeeded('visited')) setAutoCheckIn(next); })} last={!travelPoints.length} />
          {travelPoints.length ? <Row icon="trash" destructive title={t('Konum geçmişini sil')} subtitle={t('“Gidildi” işaretlerin kalır')}
            onPress={() => Alert.alert(t('Konum geçmişi silinsin mi?'), t('Kaydedilen konum noktaları bu cihazdan silinir. “Gidildi” işaretlediğin yerler kalır.'), [
              { text: t('Vazgeç'), style: 'cancel' },
              { text: t('Sil'), style: 'destructive', onPress: () => { haptics.light(); clearTravel(); } },
            ])} last /> : null}
        </Group>
        <ArrivalPace />
      </>;
      case 'assistant': return <>
        <Group>
          <Row icon="phone-portrait" title={t('Telefonu sallayınca aç')} subtitle={t('Navigasyonda ve yazı yazarken kapalıdır')}
            trailing={toggle('Telefonu sallayınca aç', shakeAsk, setShakeAsk)} last />
        </Group>
        {aiGroup}
      </>;
      case 'data': return <>
        {aiGroup}
        {visitShare.status === 'ready' ? <Group title={t('Arkadaşlar')} footer={t('Açıkken arkadaşların açtığın illeri, gittiğin yerleri ve hangi ay gittiğini görür; sen de onlarınkini görürsün. Gün, saat, konumun ve kendi eklediğin yerler paylaşılmaz. Kapatınca sunucudan silinir.')}>
          <Row icon="people" title={t('Ziyaretlerimi arkadaşlarım görsün')} trailing={toggle('Ziyaretlerimi arkadaşlarım görsün', visitShare.mine, (on) => { void shareVisits(on); })} last />
        </Group> : null}
        {social.enabled ? <Group title={t('Trafik')} footer={t('Açıkken araçla navigasyonda geçtiğin yaklaşık 220 metrelik bölge, gidiş yönün ve ortalama hızın kimliğin olmadan Orvian sunucusuna gider, en geç iki saat içinde silinir. Yavaşlayan yolları herkes böyle görür.')}>
          <Row icon="car-sport" title={t('Trafiğe anonim katkı')} trailing={toggle('Trafiğe anonim katkı', trafficShare === true, setTrafficShare)} last />
        </Group> : null}
        <View style={[styles.panel, styles.statRow]}>
          {([
            [savedPlaceIds.length, 'Kayıt'], [visitedPlaceIds.length, 'Gidilen'],
            [savedUserRoutes.length, countLabel('Rota', 'Rotalar', savedUserRoutes.length)], [trips.length, countLabel('Gezi', 'Geziler', trips.length)],
          ] as const).map(([value, label]) => <View key={label} style={styles.stat}>
            <Text style={styles.statValue}>{value.toLocaleString(currentLocale())}</Text>
            <Text style={styles.statLabel}>{tx(label)}</Text>
          </View>)}
        </View>
        <Group title={t('Bu cihazda')} footer={tn('Bu bölüm cihazdaki kayıtları ({n} keşif notu dahil) dışa aktarır veya temizler.', userPlaces.length)}>
          <Row icon="share" title={t('Verilerimi dışa aktar')} subtitle={t('Bir dosya olarak paylaş ya da sakla')} onPress={exportAll} />
          <Row icon="time" title={t('Arama geçmişini temizle')} value={recentSearches.length ? tn('{n} kayıt', recentSearches.length) : 'Boş'}
            onPress={recentSearches.length ? clearRecentSearches : undefined} last />
        </Group>
        <Group footer={t('Kayıtlı yerler, rotalar, geziler, notlar, fotoğraflar ve profil bu cihazdan kalıcı olarak silinir.')}>
          <Row icon="trash" destructive title={t('Tüm verileri sil')} onPress={confirmReset} last />
        </Group>
      </>;
      case 'look': return <>
        <Group title={t('Tema')} footer={t('Bütün ekranlar ve harita seçtiğin temada açılır. Navigasyonun teması aşağıda ayrıca seçilir.')}>
          <View style={[styles.segmentWrap, styles.segmentLast]}>
            <SegmentTrack value={followsPhone || appearance.choice !== 'system' ? appearance.choice : 'light'} onChange={chooseTheme} options={themeOptions} />
          </View>
        </Group>

        <Group title={t('Navigasyon görünümü')}>
          <View style={styles.segmentWrap}>
            <SegmentTrack value={navTheme} onChange={setNavTheme} options={[
              { value: 'koyu', label: 'Koyu tema', icon: 'moon' },
              { value: 'acik', label: 'Açık tema', icon: 'sunny' },
            ] as const} />
          </View>
          <Row icon="phone-portrait" title={t('Sallayınca değiştir')} subtitle={t('Navigasyonda telefonu iki kez salla: açık ve koyu tema yer değiştirir')}
            trailing={toggle('Sallayınca değiştir', themeShake, setThemeShake)} last />
        </Group>
      </>;
      case 'widget': return <WidgetGallery />;
      case 'language': return <Group footer={t('Uygulama seçtiğin dille yeniden açılır. Yer adları ve kullanıcı paylaşımları olduğu gibi kalır.')}>
        {languages.map((item, index) => <Row key={item.code} icon={item.code === language.language ? 'checkmark-circle' : 'ellipse-outline'}
          title={item.flag + '  ' + item.name} subtitle={item.code === 'tr' ? undefined : item.english} last={index === languages.length - 1}
          trailing={item.code === language.language ? <Text style={styles.rowValue}>✓</Text> : null}
          onPress={() => { if (item.code !== language.language) { haptics.success(); onClose(); setTimeout(() => { void language.setLanguage(item.code); }, 350); } }} />)}
      </Group>;
      case 'about': return <>
        <View style={styles.aboutMark}>
          <Image source={appIcon} style={{width:64,height:64,borderRadius:16}} accessible={false}/>
          <Orvian width={136} />
          <Text style={styles.identitySub}>{t('Sürüm {version}', { version })}</Text>
        </View>
        {readyUpdate ? <Group footer={t('Uygulamayı kapatıp açtığında da kendiliğinden gelir.')}>
          <Row icon="cloud-download-outline" title={t('Yeni sürüm hazır')} value={t('Şimdi aç')} onPress={readyUpdate} last />
        </Group> : null}
        <Group>
          <Row icon="document-text-outline" title={t('Kullanım Koşulları')} onPress={() => setLegal('terms')} />
          <Row icon="shield-checkmark-outline" title={t('Gizlilik Politikası')} onPress={() => setLegal('privacy')} />
          <AdPrivacyOptions />
          <Row icon="reader-outline" title={t('KVKK Aydınlatma Metni')} onPress={() => setLegal('kvkk')} />
          <Row icon={pages.licenses.icon} title={t(pages.licenses.title)} onPress={() => openInner('about', 'licenses')} last />
        </Group>
        <Group>
          <Row icon="share-social" title={t('Orvian’ı paylaş')}
            onPress={() => { Share.share({ message: t('Orvian ile tarihî yerleri, müzeleri ve yol üstü manzaralarını keşfet.') }).catch(() => undefined); }} last />
        </Group>
      </>;
      case 'help': return <>
        <Group footer={t('Yazdığın e-posta doğrudan bize gelir.')}>
          <Row icon="chatbubble-ellipses-outline" title={t('Bize yaz')} subtitle={t('Sorun bildir ya da öneri gönder')} onPress={writeToUs} />
          {apiBase ? <Row icon="help-circle-outline" title={t('Sık sorulan sorular')} onPress={() => openUrl(apiBase + (language.language === 'tr' ? '/destek' : '/support'))} /> : null}
          <Row icon="compass-outline" title={t('Tanıtımı yeniden göster')} onPress={() => setShowTour(true)} last />
        </Group>
      </>;
      case 'business': return <SponsorForm onSent={back} />;
      case 'company': return <BusinessAccount />;
      case 'staff': return social.me?.role ? <StaffPanel /> : null;
      case 'licenses': return <>
        <Group title={t('Kaynaklar')}>
          {sources.map((source, index) => <Row key={source.name} icon="server" title={source.name} subtitle={source.detail}
            onPress={() => openUrl(source.url)} trailing={<Ionicons name="open-outline" size={16} color={settingsColors.icon} />} last={index === sources.length - 1} />)}
        </Group>
        <Text style={styles.legal}>{LORDICON_CREDIT} (lordicon.com). {OPEN_SOURCE_CREDIT} {t('Döviz kurları Avrupa Merkez Bankası (Frankfurter). Harita verisi © OpenStreetMap katkıcıları (ODbL). Wikidata verisi CC0. Wikipedia metinleri CC BY-SA. Hava durumu Open-Meteo (CC BY 4.0). Başlık yazısı Zodiak (Indian Type Foundry).')}</Text>
      </>;
    }
  }

  const tiles = shortcuts?.find((group) => group.items.length === 4);
  const main = <SettingsPage title={t('Ayarlar')} onDone={onClose} bottom={bottom}>
    <View style={styles.search}>
      <MotionGlyph name="Search" color={settingsColors.icon} trigger={searchFocused}/>
      <TextInput onFocus={()=>setSearchFocused(true)} onBlur={()=>setSearchFocused(false)} value={query} onChangeText={setQuery} placeholder={t('Ayarlarda ara')} placeholderTextColor={settingsColors.muted} style={styles.searchInput}
        returnKeyType="search" autoCorrect={false} autoCapitalize="none" accessibilityLabel={t('Ayarlarda ara')} clearButtonMode="never" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')}
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} onPress={() => setQuery('')}>
        <Ionicons name="close-circle" size={19} color={settingsColors.muted} />
      </Pressable> : null}
    </View>

    {folded ? (results.length ? <Group title={t('Arama sonuçları')}>
      {results.map((item, index) => <Row key={item.label} icon={pages[item.page].icon} jelly={pages[item.page].jelly} title={item.label} subtitle={pages[item.page].title}
        onPress={() => open(item.page)} last={index === results.length - 1} />)}
    </Group> : <View accessibilityLiveRegion="polite" style={[styles.panel, styles.empty]}>
      <Ionicons name="search-outline" size={25} color={settingsColors.icon} accessible={false} />
      <Text accessibilityRole="header" style={styles.rowTitle}>{t('Ayar bulunamadı')}</Text>
      <Text style={[styles.rowDetail, styles.centerText]}>{t('“{query}” için sonuç yok.', { query: query.trim() })}</Text>
    </View>) : <>
      <Rise delay={55}><Pressable accessibilityRole="button" accessibilityLabel={[t(pages.account.title), profileName || t('Gezgin'), summaries.account].join(', ')}
        onPress={() => { haptics.selection(); open('account'); }} style={({ pressed }) => [styles.panel, styles.profileCard, pressed && styles.pressed]}>
        {avatar(56)}
        <View style={styles.flex}>
          <Text numberOfLines={guest ? 2 : 1} style={styles.profileName}>{guest ? t('Giriş yap ya da hesap aç') : profileName || t('Gezgin')}</Text>
          <Text style={styles.rowDetail}>{t(guest ? 'Üye olmadan kullanıyorsun' : pages.account.title)}</Text>
        </View>
        <Scout scene="tools" size={64} active={visible}/>
      </Pressable></Rise>
      <PlusBanner />

      {/* Arşiv, ayar değil kişinin kendi kayıtları: ilk sırada ve kutu olarak durur. */}
      {tiles ? <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.groupTitle}>{t(tiles.title)}</Text>
        <View style={styles.tiles}>{tiles.items.map((item) => <Pressable key={item.title} accessibilityRole="button" accessibilityLabel={[t(item.title), item.detail].filter(Boolean).join(', ')}
          onPress={() => { haptics.selection(); runAfterClose(item.onPress); }} style={({ pressed }) => [styles.panel, styles.tile, pressed && styles.pressed]}>
          {item.jelly ? <JellyIcon name={item.jelly} size={27} /> : <Ionicons name={item.icon} size={21} color={settingsColors.icon} accessible={false} />}
          <View style={styles.tileCopy}>
            <Text numberOfLines={2} style={styles.tileTitle}>{t(item.title)}</Text>
            {item.detail ? <Text numberOfLines={1} style={styles.rowDetail}>{item.detail}</Text> : null}
          </View>
        </Pressable>)}</View>
      </View> : null}

      {groups.map((group) => {
        const items = group.items.filter((id) => id === 'notifications' ? showPush : id === 'widget' ? widgetsAvailable : id === 'staff' ? Boolean(social.me?.role) : id !== 'company' || social.enabled);
        return items.length === 0 ? null : <Group key={group.title} title={group.title}>
          {items.map((id, index) => <Row key={id} icon={pages[id].icon} jelly={pages[id].jelly} title={pages[id].title} summary={summaries[id]} tint={pages[id].tint} color={pages[id].color}
            onPress={() => open(id)} last={index === items.length - 1} />)}
        </Group>;
      })}

      {shortcuts?.filter((group) => group !== tiles).map((group) => <Group key={group.title} title={group.title}>
        {group.items.map((item, index) => <Row key={item.title} icon={item.icon} jelly={item.jelly} title={item.title} subtitle={item.detail}
          onPress={() => runAfterClose(item.onPress)} last={index === group.items.length - 1} />)}
      </Group>)}
    </>}
  </SettingsPage>;

  return <Modal visible={visible} animationType="slide" presentationStyle="overFullScreen"
    onDismiss={ios ? finishDismissal : undefined} onRequestClose={() => showTour ? setShowTour(false) : (Platform.OS === 'android' && page ? back() : onClose())}>
    {showTour?<IntroTour replay onDone={()=>setShowTour(false)}/>:<View accessibilityViewIsModal style={styles.root}>
      <Animated.View pointerEvents={page ? 'none' : 'auto'} style={[styles.layer, { transform: [{ translateX: mainX }] }]}
        importantForAccessibility={page ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={Boolean(page)}>
        {main}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: settingsColors.ink, opacity: dim }]} />
      </Animated.View>

      {page ? <Animated.View {...edgeSwipe.panHandlers} style={[styles.layer, styles.detail, { transform: [{ translateX: detailX }] }]}>
        <SettingsPage key={page} title={t(pages[page].title)} onBack={back} onDone={onClose} bottom={bottom}>
          {renderPage(page)}
        </SettingsPage>
      </Animated.View> : null}
    </View>}
    {/* Pencere tam ekrandır: durum çubuğunun simgeleri Profil kapağından kalan beyazda kalmasın. */}
    {visible && !showTour ? <StatusBar style="dark" /> : null}
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </Modal>;
}

/* ---------- Parçalar ---------- */

function Group({ title, footer, children }: PropsWithChildren<{ title?: string; footer?: string }>) {
  return <View style={styles.group}>
    {title ? <Text accessibilityRole="header" style={styles.groupTitle}>{t(title)}</Text> : null}
    <View style={[styles.panel, styles.rows]}>{children}</View>
    {footer ? <Text style={styles.footer}>{t(footer)}</Text> : null}
  </View>;
}

const animatedRows:Partial<Record<IconName,GlyphName>>={
  'calendar':'Calendar','cloud-outline':'Cloud','mail':'Mail','sparkles':'Sparkles',
  'compass-outline':'Compass','navigate-outline':'Navigation','map-outline':'Map','footsteps-outline':'History','language-outline':'Languages',
  'person-outline':'User','lock-closed-outline':'LockKeyhole','information-circle-outline':'Info',
};
function Row({ icon, jelly: asked, title: rawTitle, subtitle: rawSubtitle, value: rawValue, onPress, last, trailing, destructive, summary, tint, color }: {
  icon: IconName; /** Ana sayfadaki renkli, dokununca zıplayan simge (components/JellyIcon). */ jelly?: JellyName;
  title: string; subtitle?: string; value?: string; onPress?: () => void; last?: boolean; trailing?: ReactNode; destructive?: boolean;
  /** Sağda, okun solunda duran kısa durum (ana sayfa). */
  summary?: string; tint?: string; color?: string;
}) {
  // Sabit Türkçe başlıklar burada çevrilir (dinamik metinler zaten çevrilmiş gelir; çeviri olmayan metin aynen kalır).
  const glyph=animatedRows[icon];
  const own = jellyFor(icon);
  // Kırmızı satırda yalnız kendisi kırmızı olan ikon renkli durur (sil, hesabı sil).
  const jelly = asked ?? (!destructive || own === 'Trash' || own === 'RemoveUser' ? own : undefined);
  const [tap,setTap]=useState(1);
  const title = t(rawTitle);
  const subtitle = rawSubtitle === undefined ? undefined : t(rawSubtitle);
  const value = rawValue === undefined ? undefined : t(rawValue);
  const content = <>
    {jelly ? <View style={styles.rowJelly}><JellyIcon name={jelly} size={29} play={tap} /></View> : <View style={{width:36,height:36,borderRadius:13,backgroundColor:destructive?'#FDECEC':tint??settingsColors.accentWash,alignItems:'center',justifyContent:'center'}}>
      {glyph&&!destructive?<MotionGlyph name={glyph} color={color??settingsColors.icon} trigger={tap}/>:<Ionicons name={icon} size={20} color={destructive ? settingsColors.danger : color ?? settingsColors.icon} accessible={false} />}
    </View>}
    <View style={styles.rowCopy}>
      <Text style={[styles.rowTitle, destructive && styles.dangerText]}>{tx(title)}</Text>
      {subtitle ? <Text style={styles.rowDetail}>{tx(subtitle)}</Text> : null}
    </View>
    {summary ? <Text numberOfLines={1} style={styles.rowSummary}>{summary}</Text> : null}
    {value ? <Text style={styles.rowValue}>{tx(value)}</Text> : null}
    {trailing === undefined && onPress ? <Ionicons name="chevron-forward" size={16} color={settingsColors.icon} accessible={false} /> : trailing}
  </>;
  const rowStyle = [styles.row, !last && styles.divider];
  return onPress ? <Pressable onPressIn={glyph||jelly?()=>setTap(n=>n+1):undefined} accessibilityRole="button" accessibilityLabel={[title, subtitle, summary, value].filter(Boolean).join(', ')}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={rowStyle}>{content}</View>;
}

/**
 * Bir ayar sayfası. İçerik, sabit duran cam düğmelerin (geri, kapat) altından kayar; büyük başlık geçilince küçük
 * başlık aralarında belirir (iOS 26 gezinme çubuğu). Solan yalnız yazı ve üst kenar: cam solmaz.
 */
const routeColorIds = Object.keys(routeColors) as RouteColorId[];
/** Her kutu, çizginin navigasyondaki koyu haritada nasıl göründüğünü gösterir. */
const RouteColorPicker = memo(function RouteColorPicker({ value, onChange }: { value: RouteColorId; onChange: (next: RouteColorId) => void }) {
  const { limited } = usePremium();
  return <View accessibilityRole="radiogroup" style={styles.routeColors}>
    {routeColorIds.map((id) => {
      const selected = id === value;
      const { label, night } = routeColors[id];
      return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(label)} accessibilityState={{ checked: selected }}
        onPress={() => { if (!selected && plusOnly(plusLooks.routeColor(id))) return; haptics.selection(); onChange(id); }} style={styles.routeColor}>
        <View style={[styles.routeColorRing, selected && styles.routeColorRingOn]}>
          <View style={styles.routeColorTile}>
            <View style={styles.routeColorRoad} />
            <View style={[styles.routeColorLine, { backgroundColor: pin(night), boxShadow: '0px 0px 10px ' + night + 'A6' }]} />
          </View>
          {selected ? <View style={styles.routeColorCheck}><Ionicons name="checkmark" size={12} color={settingsColors.white} /></View> : limited && plusLooks.routeColor(id) ? <PlusCorner /> : null}
        </View>
        <Text style={[styles.routeColorLabel, selected && styles.routeColorLabelOn]} numberOfLines={1} adjustsFontSizeToFit>{t(label)}</Text>
      </Pressable>;
    })}
  </View>;
});

function SettingsPage({ title, onBack, onDone, bottom, children }: PropsWithChildren<{
  title: string; onBack?: () => void; onDone: () => void; bottom: number;
}>) {
  const insets = useSafeAreaInsets();
  const top = insets.top + 10;
  const scroll = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true }), [scroll]);
  const edge = scroll.interpolate({ inputRange: [0, 14], outputRange: [0, 1], extrapolate: 'clamp' });
  const small = scroll.interpolate({ inputRange: onBack ? [30, 52] : [26, 44], outputRange: [0, 1], extrapolate: 'clamp' });
  return <View style={styles.flex}>
    <TravelBackdrop />
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      contentContainerStyle={[styles.content, { paddingTop: onBack ? top + 54 : top, paddingBottom: Math.max(bottom, 16) + 26 }]}>
      <Text accessibilityRole="header" style={onBack ? styles.detailTitle : styles.title}>{title}</Text>
      {children}
    </Animated.ScrollView>
    <Animated.View pointerEvents="none" style={[styles.edge, { height: top + 72, opacity: edge }]}>
      <LinearGradient colors={[travel.mint, travel.mint + 'FA', travel.mint + '00']} locations={[0, 0.7, 1]} style={StyleSheet.absoluteFill} />
    </Animated.View>
    <View pointerEvents="box-none" style={[styles.bar, { top }]}>
      <View pointerEvents="box-none" style={styles.barRow}>
        {onBack ? <TravelIconButton icon="chevron-back" label={t('Ayarlara geri dön')} floating color={settingsColors.icon} onPress={onBack} /> : <View style={styles.barSpace} />}
        <Animated.Text numberOfLines={1} accessible={false} importantForAccessibility="no" style={[styles.smallTitle, { opacity: small }]}>{title}</Animated.Text>
        <TravelIconButton icon="close" label={t('Ayarları kapat')} floating onPress={onDone} />
      </View>
    </View>
  </View>;
}

function SegmentTrack<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; icon: IconName }> }) {
  return <View style={styles.segment} accessibilityRole="radiogroup">
    {options.map((option) => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={t(option.label)}
        onPress={() => { if (active) return; haptics.selection(); onChange(option.value); }} style={[styles.segmentItem, active && styles.segmentItemOn]}>
        <Ionicons name={option.icon} size={18} color={active ? settingsColors.accent : settingsColors.muted} accessible={false} />
        <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{tx(option.label)}</Text>
      </Pressable>;
    })}
  </View>;
}

const themeOptions: ReadonlyArray<{ value: ThemeChoice; label: string; icon: IconName }> = [
  { value: 'light', label: 'Aydınlık', icon: 'sunny' },
  { value: 'dark', label: 'Karanlık', icon: 'moon' },
  ...(followsPhone ? [{ value: 'system', label: 'Telefonla aynı', icon: 'phone-portrait' } as const] : []),
];

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, backgroundColor: settingsColors.paper, overflow: 'hidden' },
  layer: { ...StyleSheet.absoluteFill, backgroundColor: settingsColors.paper },
  detail: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: settingsColors.line },
  edge: { position: 'absolute', top: 0, left: 0, right: 0 },
  bar: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  barRow: { width: '100%', maxWidth: 680, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', gap: 10 },
  barSpace: { width: 44 },
  smallTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: settingsColors.ink },
  title: { minHeight: 44, paddingRight: 56, fontWeight: '800', fontSize: 34, lineHeight: 44, letterSpacing: -0.85, color: settingsColors.ink },
  detailTitle: { fontWeight: '800', fontSize: 31, letterSpacing: -0.55, color: settingsColors.ink },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 22, gap: 22, width: '100%', maxWidth: 680, alignSelf: 'center' },
  panel: { backgroundColor: settingsColors.panel, borderWidth: 1, borderColor: settingsColors.line, borderRadius: 26, borderCurve: 'continuous' },
  profileCard: { borderRadius:29,overflow:'hidden', flexDirection: 'row', alignItems: 'center', minHeight: 102, padding: 16, gap: 13 },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: settingsColors.accentWash },
  avatarImage: { width: '100%', height: '100%' },
  profileName: { color: settingsColors.ink, fontSize: 21, fontWeight: '700', marginBottom: 2 },
  initials: { fontWeight: '700', color: settingsColors.icon },
  search: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingLeft: 14, backgroundColor: settingsColors.panel, borderWidth: 1, borderColor: settingsColors.line },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, color: settingsColors.ink, fontFamily: systemFont },
  group: { gap: 8 },
  groupTitle: { paddingHorizontal: 2, color: settingsColors.icon, fontSize: 15, fontWeight: '700' },
  rows: { overflow: 'hidden' },
  row: { minHeight: 66, paddingHorizontal: 14, paddingVertical: 12, gap: 12, flexDirection: 'row', alignItems: 'center' },
  rowJelly: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: settingsColors.line },
  pressed: { backgroundColor: settingsColors.pressed },
  rowTitle: { color: settingsColors.ink, fontSize: 16, fontWeight: '600' },
  rowDetail: { color: settingsColors.muted, fontSize: 13,lineHeight:18 },
  rowValue: { maxWidth: '36%', textAlign: 'center', color: settingsColors.icon, fontSize: 13, fontWeight: '600', backgroundColor:settingsColors.accentWash, borderRadius:10, paddingHorizontal:9,paddingVertical:5,overflow:'hidden' },
  rowSummary: { maxWidth: '42%', color: settingsColors.muted, fontSize: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '46%', minHeight: 72, padding: 14, gap: 11, borderRadius: 22, flexDirection: 'row', alignItems: 'center' },
  tileCopy: { flex: 1, minWidth: 0, gap: 2 },
  tileTitle: { color: settingsColors.ink, fontSize: 15, fontWeight: '600' },
  dangerText: { color: settingsColors.danger },
  footer: { color: settingsColors.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 2 },
  empty: { alignItems: 'center', gap: 8, padding: 22 },
  centerText: { textAlign: 'center' },
  identity: { padding: 14, gap: 14 },
  identityTop: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  identityName: { fontWeight: '800', fontSize: 24, color: settingsColors.ink },
  identitySub: { marginTop: 3, fontSize: 14, color: settingsColors.muted },
  editButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', minHeight: 44,
    paddingHorizontal: 12, paddingVertical: 8, gap: 8, borderRadius: 11, borderWidth: 1, borderColor: settingsColors.line },
  editLabel: { flexShrink: 1, color: settingsColors.icon, fontSize: 15, fontWeight: '700' },
  routeColors: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, paddingHorizontal: 12, paddingTop: 13, paddingBottom: 11 },
  routeColor: { flex: 1, maxWidth: 82, alignItems: 'center', gap: 6 },
  routeColorRing: { width: '100%', aspectRatio: 0.92, padding: 3, borderRadius: 19, borderCurve: 'continuous', borderWidth: 2, borderColor: 'transparent' },
  routeColorRingOn: { borderColor: settingsColors.accent },
  routeColorTile: { flex: 1, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#1D1930', alignItems: 'center', justifyContent: 'center' },
  routeColorRoad: { position: 'absolute', width: '170%', height: 4, backgroundColor: '#464060', transform: [{ rotate: '-24deg' }] },
  routeColorLine: { width: 11, height: '150%', borderRadius: 6, borderWidth: 2, borderColor: settingsColors.white, transform: [{ rotate: '22deg' }] },
  routeColorCheck: { position: 'absolute', right: -3, top: -3, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: settingsColors.accent, borderWidth: 2, borderColor: settingsColors.white },
  routeColorLabel: { color: settingsColors.muted, fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  routeColorLabelOn: { color: settingsColors.ink, fontWeight: '800' },
  segmentWrap: { padding: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: settingsColors.line },
  segmentLast: { borderBottomWidth: 0 },
  segment: { flexDirection: 'row', flexWrap: 'wrap', padding: 3, gap: 4, borderRadius: 13, backgroundColor: settingsColors.inset },
  segmentItem: { flexGrow: 1, flexBasis: 56, minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingHorizontal: 5, paddingVertical: 6, borderWidth: 1, borderColor: 'transparent' },
  segmentItemOn: { backgroundColor: raised, borderColor: settingsColors.line },
  segmentText: { fontSize: 13, fontWeight: '600', textAlign: 'center', color: settingsColors.muted },
  segmentTextOn: { color: settingsColors.ink, fontWeight: '700' },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 12 },
  stat: { flexGrow: 1, flexBasis: '22%', alignItems: 'center', gap: 3, paddingVertical: 4 },
  statValue: { color: settingsColors.ink, fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: settingsColors.muted, fontSize: 13, textAlign: 'center' },
  aboutMark: { alignItems: 'center', gap: 4, paddingVertical: 10 },
  legal: { fontSize: 12, lineHeight: 18, color: settingsColors.muted },
});

/** Kişisel tempo: varış süresi tamamlanan yolculuklardan öğrenilir (yalnız cihazda). */
function ArrivalPace() {
  // Kişisel tempo (routing/eta): varış süresi sürüşlerinden öğrenilir.
  const { paces, reset: resetPace } = usePersonalPace();
  const learned = (['Araç', 'Bisiklet', 'Yaya', 'Trekking'] as const).filter((mode) => typeof paces[mode] === 'number');
  const paceText = (value: number) => {
    const percent = Math.round((value - 1) * 100);
    return Math.abs(percent) < 3 ? t('Tahminle aynı') : percent > 0 ? t('%{n} daha uzun', { n: percent }) : t('%{n} daha kısa', { n: -percent });
  };
  return <Group title={t('Varış süresi')} footer={t('Orvian yolculuk sırasında gerçek ilerleyişini ölçer ve kalan süreyi ona göre düzeltir. Tamamlanan yolculuklardan kişisel temponu öğrenir; veriler bu cihazda kalır.')}>
      {learned.length ? learned.map((mode) => <Row key={mode} icon={mode === 'Araç' ? 'car' : mode === 'Bisiklet' ? 'bicycle' : 'walk'}
        title={t(mode)} value={paceText(paces[mode])} trailing={null} />)
        : <Row icon="speedometer" title={t('Kişisel tempo')} value={t('Henüz öğrenilmedi')} trailing={null} last />}
      {learned.length ? <Row icon="refresh" title={t('Öğrenilen tempoyu sıfırla')} destructive last
        onPress={() => Alert.alert(t('Kişisel tempo sıfırlansın mı?'), t('Varış süreleri yeniden rota servisinin tahminiyle başlar.'), [
          { text: t('Vazgeç'), style: 'cancel' }, { text: t('Sıfırla'), style: 'destructive', onPress: resetPace }])} /> : null}
  </Group>;
}

/** Sürüş raporunun altındaki temizleme satırı. */
function ClearDrives() {
  const { drives, clear } = useDriveLog();
  if (!drives.length) return null;
  return <Group>
    <Row icon="stats-chart" title={t('Toplam')} value={formatDistance(driveTotals(drives).meters) + ' · ' + formatDuration(driveTotals(drives).seconds)} trailing={null} />
    <Row icon="trash" title={t('Günlüğü temizle')} destructive onPress={() => Alert.alert(t('Sürüş günlüğü silinsin mi?'), tn('{n} yolculuk kaydı silinir. Geri alınamaz.', drives.length), [
      { text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: clear }])} last />
  </Group>;
}
