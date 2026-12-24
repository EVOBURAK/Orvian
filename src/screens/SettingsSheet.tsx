import { AdPrivacyOptions } from '../components/DiscoveryAd';
import { appIcon } from '../data/entryArtwork';
import { IntroTour } from './IntroTour';
import { TravelOrb, MotionGlyph, type GlyphName } from '../components/OrvianMotion';
import { Scout } from '../components/WelcomeMotion';
import { Glass } from '../components/Glass';
import { Rise } from '../components/motion';
import { Orvian } from '../components/Orvian';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import Constants from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  Alert, Animated, Easing, Image, Keyboard, Linking, Modal, PanResponder, Platform, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { Pressable } from '../components/Pressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from '../components/motion';
import { profileInitials, useDiscovery } from '../context/DiscoveryContext';
import { useAuth } from '../context/AuthContext';
import type { Account } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { BackupSettings } from '../components/account/BackupSettings';
import { openSystemNotificationSettings } from '../services/pushNotifications';
import { loadNotificationTopics, notificationTopics, onNotificationTopics, setNotificationTopic, topicEnabled, type NotificationTopic } from '../services/smartNotifications';
import { LORDICON_CREDIT } from '../data/lordicons';
import { DEFAULT_NAVIGATION_VOICE_SPEED, NAVIGATION_VOICE_SPEED_KEY } from '../data/navigationAudio';
import { navText } from '../i18n/navigation';
import { currentLocale } from '../i18n';
import type { NavigationVoiceSpeed } from '../data/navigationAudio';
import { offlineDatasetSize } from '../data/turkeyPlaces';
import { clearToolData, useStored } from '../features/storage';
import { useNavigationAudio } from '../services/navigationAudio';
import { places as seedPlaces } from '../data/places';
import { coreEngine } from '../core';
import { LegalSheet } from '../components/LegalSheet';
import type { LegalKind } from '../data/legal';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { openTripMapEnabled } from '../services/openTripMap';
import { clearPlaceCache } from '../services/placeCache';
import { driveTotals, monthStart, useDriveLog, usePersonalPace } from '../services/driveLog';
import { formatDistance, formatDuration } from '../routing';
import { systemFont } from '../theme';
import { pinLimitFor, useMapDensity, useNavPreferences, useVehicle } from '../services/navPreferences';
import { VehicleEditor } from '../components/map/TripPlanCard';
import type { MapDensity } from '../services/navPreferences';

import { languages, t, tx, useLanguage } from '../i18n';
/** Ayarlar ana sayfasında gösterilen kısayol grupları (12 Aralık 2026: Profil'deki Arşiv ve Gezgin araçları buraya taşındı). */
export type SettingsShortcutGroup = { title: string; items: { icon: IconName; title: string; detail?: string; onPress: () => void }[] };
type Props = { visible: boolean; onClose: () => void; onEditProfile: () => void; shortcuts?: SettingsShortcutGroup[] };
type PageId = 'account' | 'travel' | 'map' | 'history' | 'data' | 'language' | 'about';

const pages: Record<PageId, { title: string; icon: IconName }> = {
  account: { title: 'Hesap ve profil', icon: 'person-outline' },
  travel: { title: 'Rota ve navigasyon', icon: 'navigate-outline' },
  map: { title: 'Harita', icon: 'map-outline' },
  history: { title: 'Gezi geçmişi', icon: 'footsteps-outline' },
  data: { title: 'Verilerim ve gizlilik', icon: 'lock-closed-outline' },
  language: { title: 'Dil', icon: 'language-outline' },
  about: { title: 'Hakkında', icon: 'information-circle-outline' },
};

const settingsColors = {
  paper: '#eff5fc', panel: '#ffffff', inset: '#f3f8ff', pressed: '#dcecff', line: '#dfe9f7',
  ink: '#0e1c48', muted: '#536782', icon: '#1955b6', accentWash: '#e6f1ff',
  accent: '#1649bd', inactive: '#DCCFE8', danger: '#9A392D', white: '#FFFFFF',
};

const searchIndex: Array<{ label: string; page: PageId; words: string }> = [
  { label: 'Profili düzenle', page: 'account', words: 'ad isim fotoğraf tanıtım renk biyografi' },
  { label: 'Çıkış yap', page: 'account', words: 'giriş hesap apple google e-posta oturum' },
  { label: 'Hesabı sil', page: 'account', words: 'hesap kaldır' },
  { label: 'Yedekleme', page: 'account', words: 'yedek bulut geri yükle yeni telefon e-posta doğrula' },
  { label: 'Telefon bildirimleri', page: 'account', words: 'bildirim push uyarı arkadaş beğeni yorum varış kilit ekranı' },
  { label: 'Varsayılan ulaşım', page: 'travel', words: 'araç araba bisiklet yaya yürüyüş patika trekking mod' },
  { label: 'Ücretli yollardan kaçın', page: 'travel', words: 'otoyol köprü gişe hgs' },
  { label: 'Navigasyon sesi', page: 'travel', words: 'anons hız sesli yönlendirme ' + navText('preview') },
  { label: 'Ses efektleri', page: 'travel', words: 'çan efekt varış' },
  { label: 'Sürüş günlüğü', page: 'travel', words: 'yolculuk kayıt sürüş hareket km mesafe' },
  { label: 'Akaryakıt ve yol üstü hizmet anonsu', page: 'travel', words: 'benzin petrol akaryakıt istasyon şarj mola yakıt sayma' },
  { label: 'Hız kamerası ve hız uyarısı', page: 'travel', words: 'radar kamera hız sınırı limit uyarı ceza' },
  { label: 'Trafik ışığı ve yol bildirimi uyarısı', page: 'travel', words: 'ışık sinyal kaza trafik yol çalışması' },
  { label: 'Tünel modu', page: 'travel', words: 'gps tünel kesinti tahmin' },
  { label: 'Daha hızlı yol önerisi', page: 'travel', words: 'alternatif hızlı yol yeniden rota' },
  { label: 'Kuzey yukarı', page: 'travel', words: 'harita yön pusula kuzey' },
  { label: 'Aracım', page: 'travel', words: 'araç yakıt benzin dizel lpg elektrik tüketim fiyat maliyet litre' },
  { label: 'Haritada yer sayısı', page: 'map', words: 'işaret yoğun sade yer sayısı pin çok' },
  { label: 'Google Earth · Street View', page: 'map', words: 'google haritalar maps navigasyon yol tarifi sokak 3b' },
  { label: 'Çevrimdışı Türkiye verisi', page: 'map', words: 'internetsiz offline gömülü wikidata' },
  { label: 'Veri kaynakları ve lisanslar', page: 'map', words: 'openstreetmap wikidata wikipedia photon nominatim kaynak' },
  { label: 'Bölge önbelleğini temizle', page: 'map', words: 'önbellek cache tarama yenile' },
  { label: 'Otomatik check-in', page: 'history', words: 'gidildi otomatik pasaport il' },
  { label: 'Konum geçmişini sil', page: 'history', words: 'konum noktaları temizle' },
  { label: 'Verilerimi dışa aktar', page: 'data', words: 'yedek yedekle json paylaş export' },
  { label: 'Arama geçmişini temizle', page: 'data', words: 'son aramalar' },
  { label: 'Tüm verileri sil', page: 'data', words: 'sıfırla reset fabrika' },
  { label: 'Sürüm', page: 'about', words: 'versiyon' },
  { label: 'Hesap çekirdeği', page: 'about', words: 'rust motor hız performans' },
  { label: 'Tanıtımı yeniden göster', page: 'about', words: 'onboarding karşılama' },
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


function SponsorInquiry(){
  const [expanded,toggle]=useState(false);
  const offers=['Keşfet bannerı','Rota sponsorluğu','Banner ve sesli anons'];
  const [offer,select]=useState(0);
  const [region,setRegion]=useState('');
  const [brand,setBrand]=useState('');
  const draft=()=>{
    const subject='Orvian · '+offers[offer];
    const body=['Merhaba, Orvian reklam alanları için teklif almak istiyorum.','',
      'İşletme · '+brand.trim(),'Paket · '+offers[offer],'Bölge · '+(region.trim()||'Türkiye geneli'),
      'Yayın tarihleri · ','Web sitesi · '].join('\n');
    const mail='mailto:iletisim@evocorp.dev?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
    Alert.alert(t('E-posta uygulaması açılsın mı?'),t('Teklif isteğini göndermeden önce düzenleyebilirsin.'),[
      {text:t('Vazgeç'),style:'cancel'},
      {text:t('Taslağı aç'),onPress:()=>void Linking.openURL(mail).catch(()=>Alert.alert(t('E-posta açılamadı'),'iletisim@evocorp.dev'))}
    ]);
  };
  return <Group title={t('İşletmeler için')}>
    <Row icon="megaphone-outline" title={t('Orvian’da reklam ver')} subtitle={t('Bölgesel tanıtım ve rota sponsorluğu')} onPress={()=>toggle(v=>!v)} last={!expanded}/>
    {expanded?<View style={{padding:16,gap:12}}>
      {offers.map((item,i)=><Pressable key={item} accessibilityRole="radio" accessibilityState={{checked:offer===i}} onPress={()=>select(i)}
        style={{flexDirection:'row',gap:10,minHeight:44,alignItems:'center'}}>
        <Ionicons name={offer===i?'radio-button-on':'radio-button-off'} color="#162545" size={21}/>
        <Text style={styles.profileName}>{t(item)}</Text>
      </Pressable>)}
      <Text style={styles.rowDetail}>{t('Sesli anonslar bir banner görseliyle birlikte yayınlanır. Fiyat ve tarihler teklif aşamasında belirlenir.')}</Text>
      {[{label:t('İşletme adı'),value:brand,change:setBrand},{label:t('İl veya Türkiye geneli'),value:region,change:setRegion}].map(field=>
        <TextInput key={field.label} value={field.value} onChangeText={field.change} maxLength={60} placeholder={field.label}
          accessibilityLabel={field.label} placeholderTextColor="#657189" style={{backgroundColor:'#eff2f8',borderRadius:16,padding:15,color:'#162545'}}/>)}
      <Pressable accessibilityRole="button" onPress={draft} disabled={!brand.trim()}
        style={{backgroundColor:'#141921',alignItems:'center',padding:16,borderRadius:25,opacity:brand.trim()?1:.45}}>
        <Text style={{color:'#fff',fontWeight:'700'}}>{t('Teklif iste')}</Text>
      </Pressable>
    </View>:null}
  </Group>;
}

export function SettingsSheet({ visible, onClose, onEditProfile, shortcuts }: Props) {
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const discovery = useDiscovery();
  const {
    profileName, profileBio, profilePhotoUri, routePreferences, setRoutePreferences,
    savedPlaceIds, visitedPlaceIds, savedUserRoutes, trips, userPlaces, recentSearches, clearRecentSearches, exportData, resetAllData,
    coordsVersion, travelPoints, autoCheckIn, setAutoCheckIn, clearTravel,
  } = discovery;
  const auth = useAuth();
  const language = useLanguage();
  const languageInfo = languages.find((item) => item.code === language.language) ?? languages[0];
  const social = useSocial();
  const driveLog = useDriveLog();
  const accountMethod = auth.account ? accountMethods[auth.account.provider] : undefined;
  const [failedPhotoUri, setFailedPhotoUri] = useState<string>();
  const [navigationVoiceSpeed, setNavigationVoiceSpeed] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  const nav = useNavPreferences();
  const [vehicle, setVehicle] = useVehicle();
  const [navVoice, setNavVoice] = useStored('nav.voice', true);
  const [navAlertsOnly, setNavAlertsOnly] = useStored('nav.voiceAlertsOnly', false);
  const [density, setDensity] = useMapDensity();
  const [showTour,setShowTour]=useState(false);
  const modelSupported=language.language==='tr'||language.language==='en';
  const [previewing,setPreviewing]=useState(false);
  const { play: playPreview, stop: stopPreview } = useNavigationAudio(navigationVoiceSpeed, { enabled: visible, preview:true, onPlaying:setPreviewing });
  const [searchFocused,setSearchFocused]=useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<PageId | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
  // Ayarlar kapandıktan sonra açılacak sayfa (iOS'ta iki sayfa aynı anda açılamaz: kapanma bitince açılır).
  const afterDismiss = useRef<(() => void) | undefined>(undefined);
  const progress = useRef(new Animated.Value(0)).current;
  const pageSheet = Platform.OS === 'ios';
  const version = Constants.expoConfig?.version ?? '1.0.0';
  void coordsVersion; // Doğrulama ilerledikçe sayılar güncellensin.

  // Kapanınca bir sonraki açılış ana sayfadan başlasın.
  useEffect(() => {
    if (visible) return;
    stopPreview();
    setShowTour(false);
    setPage(null);
    setQuery('');
    progress.setValue(0);
  }, [visible, stopPreview, progress]);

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
    setPage(next);
    progress.setValue(0);
    animateTo(1);
  }
  function back() {
    haptics.light();
    animateTo(0, () => setPage(null));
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
      await Share.share({ title: 'Orvian verilerim', message: exportData() });
    } catch {
      Alert.alert(t('Dışa aktarılamadı'), t('Biraz sonra tekrar dene.'));
    }
  }
  function confirmReset() {
    Alert.alert(t('Tüm veriler silinsin mi?'), t('Kayıtlı yerler, rotalar, geziler, keşif notların, fotoğrafların ve profilin bu cihazdan kalıcı olarak silinir. Bu işlem geri alınamaz.'), [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Hepsini sil', style: 'destructive', onPress: () => { haptics.warning(); resetAllData(); void clearToolData(); onClose(); } },
    ]);
  }
  function runAfterClose(action: () => void) {
    afterDismiss.current = pageSheet ? action : undefined;
    onClose();
    if (!pageSheet) setTimeout(action, 0);
  }
  function editProfile() { runAfterClose(onEditProfile); }
  function finishDismissal() {
    const action = afterDismiss.current;
    afterDismiss.current = undefined;
    action?.();
  }
  const openUrl = (url: string) => { Linking.openURL(url).catch(() => undefined); };

  // --- Ana sayfa özetleri ---
  const summaries: Record<PageId, string> = {
    account: accountMethod ? t('{method} ile giriş yapıldı', { method: accountMethod.label }) : t('Oturum kapalı'),
    travel: t(modeLabels[routePreferences.mode] ?? routePreferences.mode) + ' · ' + navigationVoiceSpeed + '× · ' + t(routePreferences.avoidTolls?'Ücretli yollar kapalı':'Ücretli yollar açık'),
    map: t('Orvian haritası · 3B arazi'),
    history:t('Otomatik check-in')+' · '+(autoCheckIn?t('Açık'):t('Kapalı')),
    data:t('{places} yer · {routes} rota · {trips} gezi',{places:savedPlaceIds.length,routes:savedUserRoutes.length,trips:trips.length}),
    language: languageInfo.flag + ' ' + languageInfo.name,
    about: t('Sürüm {version}', { version }),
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
      : <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{profileInitials(profileName) || '?'}</Text>}
  </View>;

  const toggle = (label: string, value: boolean, onChange: (value: boolean) => void) =>
    <Switch accessibilityLabel={label} value={value} onValueChange={(next) => { haptics.selection(); onChange(next); }}
      trackColor={{ true: settingsColors.accent, false: settingsColors.inactive }} ios_backgroundColor={settingsColors.inactive} thumbColor={Platform.OS === 'android' ? settingsColors.white : undefined} />;

  // --- Bildirimler (push): izin bağlamında istenir; buradan açılıp kapatılır.
  const pushOn = social.push.preference === 'on' && social.push.permission === 'granted';
  const showPush = social.enabled && social.push.available;
  const pushSubtitle = social.push.permission === 'denied' ? 'Telefon ayarlarında kapalı'
    : pushOn ? (social.push.registered ? 'Arkadaşlık, beğeni, yorum ve varış' : 'Açık · cihaz kaydı bekleniyor')
      : 'Uygulama kapalıyken de haber al';
  function setPush(next: boolean) {
    if (!next) { void social.disablePush(); return; }
    void social.enablePush().then((result) => {
      if (result === 'denied') {
        Alert.alert(t('Bildirim izni kapalı'), t('Bildirimleri açmak için telefonun Ayarlar › Orvian › Bildirimler bölümünden izin ver.'), [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Ayarlar’ı aç', onPress: openSystemNotificationSettings },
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
  const topicIcons: Record<NotificationTopic, IconName> = {
    friend_post: 'people-outline', milestone: 'heart-outline', digest: 'moon-outline', trip: 'people-circle-outline', daily: 'sunny-outline',
    weekend: 'calendar-outline', trips: 'briefcase-outline', planned: 'bookmark-outline', comeback: 'compass-outline',
  };
  const pushRow = (last?: boolean) => <Row icon="notifications-outline" title={t('Telefon bildirimleri')} subtitle={pushSubtitle}
    onPress={social.push.permission === 'denied' ? openSystemNotificationSettings : undefined}
    trailing={social.push.permission === 'denied' ? undefined : toggle('Telefon bildirimleri', pushOn, setPush)} last={last} />;

  // --- Alt sayfalar ---
  function renderPage(id: PageId): ReactNode {
    switch (id) {
      case 'account': return <>
        <View style={[styles.panel, styles.identity]}>
          <View style={styles.identityTop}>
            {avatar(58)}
            <View style={styles.flex}>
              <Text style={styles.identityName}>{profileName || 'Gezgin'}</Text>
              {profileBio ? <Text style={styles.identitySub} numberOfLines={3}>{tx(profileBio)}</Text> : null}
            </View>
          </View>
          <Pressable accessibilityRole="button" onPress={editProfile}
            style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}>
            <Ionicons name="create-outline" size={18} color={settingsColors.icon} />
            <Text style={styles.editLabel}>{t('Profili düzenle')}</Text>
          </Pressable>
        </View>
        {auth.account && accountMethod ? <Group title={t('Hesap')} footer={t('Kayıtlı yerlerini, gezilerini ve pasaportunu bu telefondan silmek için “Verilerim ve gizlilik” bölümünü kullan.')}>
          <Row icon={accountMethod.icon} title={auth.account.name} subtitle={auth.account.email} value={accountMethod.label} />
          <Row icon="log-out" title={t('Çıkış yap')} onPress={() => { haptics.light(); onClose(); void auth.signOut(); }} />
          <Row icon="person-remove" destructive title={t('Hesabı sil')}
            subtitle={social.me ? 'Hesabın, topluluk profilin, paylaşımların ve yorumların kalıcı olarak silinir' : 'Bu cihazdaki hesap ve şifre bilgisi kalıcı olarak silinir'}
            onPress={() => Alert.alert(t('Hesabın silinsin mi?'), social.me
              ? 'Bu işlem geri alınamaz. Hesabın bu cihazdan; topluluk profilin, paylaşımların, yorumların ve arkadaşlıkların sunucudan kalıcı olarak silinir.'
              : 'Bu işlem geri alınamaz. Hesabın ve şifre bilgin bu cihazdan kalıcı olarak silinir.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Hesabı sil', style: 'destructive', onPress: () => {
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
        </Group> : null}
        <BackupSettings />
        {showPush ? <Group title={t('Bildirimler')} footer={t('Arkadaşlık isteği ve kabulü, gönderine gelen beğeni ve yorumlar telefonuna bildirim olarak gelir; navigasyon arka plandayken varışta da haber verilir. Sunucuya yalnızca bu cihazın bildirim anahtarı gider.')}>
          {pushRow(!pushOn)}
          {pushOn ? <Row icon="paper-plane-outline" title={t('Deneme bildirimi gönder')} subtitle={t('Birkaç saniye içinde bu cihaza gelir')}
            onPress={() => { haptics.light(); void social.testPush().then((message) => Alert.alert(t('Bildirimler'), message)); }} last /> : null}
        </Group> : null}
        {showPush && pushOn ? <Group title={t('Neler gelsin?')} footer={t('Keşif ve hatırlatmalar senin verinle telefonunda hazırlanır: konumun, gezilerin ve planların hiçbir yere gönderilmez.')}>
          {notificationTopics.map((topic, index) => <Row key={topic.id} icon={topicIcons[topic.id]} title={topic.title} subtitle={topic.subtitle}
            trailing={toggle(topic.title, topicEnabled(topicState, topic.id), (next) => setNotificationTopic(topic.id, next))}
            last={index === notificationTopics.length - 1} />)}
        </Group> : null}
      </>;
      case 'travel': return <>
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

        <Group title={navText('preview')} footer={t('Türkçe ve İngilizce sesli yönlendirme çevrimdışı çalışır.')}>
          {modelSupported?<><View style={styles.segmentWrap}>
            <SegmentTrack value={navigationVoiceSpeed} onChange={setNavigationVoiceSpeed} options={[
              { value: '1', label: '1×', icon: 'speedometer' },
              { value: '0.85', label: (0.85).toLocaleString(currentLocale())+'×', icon: 'hourglass' },
            ] as const} />
          </View>
          <Row icon={previewing?'stop':'play'} trailing={previewing?<TravelOrb state="listening" size={28}/>:null} title={currentLocale().startsWith('tr')?'EMA Lightning':currentLocale().startsWith('en')?'Kokoro · Emma':navText('preview') + ' · ' + currentLocale()}
            subtitle={previewing?t('Durdur'):t('Seçili hızda örnek anonsu dinle')} onPress={() => previewing?stopPreview():playPreview([navText('distance',200), navText('roundabout-2')])} last /></>:<Row icon="volume-mute" title={t('Bu dilde yalnızca görsel yönlendirme var.')} last />}
        </Group>

        <Group title={t('Navigasyon')} footer={t('Akaryakıt, şarj ve mola noktaları artık kendiliğinden aranmaz ve okunmaz; rota panelinde "Göster" ile ya da buradan açılır.')}>
          <Row icon="volume-high" title={t('Sesli yönlendirme')} subtitle={t('Dönüşler, uyarılar ve varış')}
            trailing={toggle('Sesli yönlendirme', navVoice, setNavVoice)} />
          <Row icon="notifications" title={t('Yalnız uyarıları oku')} subtitle={t('Dönüşler okunmaz; radar, hız, yeniden rota ve varış okunur')}
            trailing={toggle('Yalnız uyarıları oku', navAlertsOnly, setNavAlertsOnly)} />
          <Row icon="car" title={t('Akaryakıt ve hizmet anonsu')} subtitle={t('Yaklaşınca "ileride akaryakıt istasyonu" der · varsayılan kapalı')}
            trailing={toggle('Akaryakıt ve hizmet anonsu', nav.serviceAlerts, nav.setServiceAlerts)} />
          <Row icon="list" title={t('Yol üstü hizmetleri kendiliğinden göster')} subtitle={t('Rota çıkınca akaryakıt, lezzet, mola ve şarjı ara ve listele')}
            trailing={toggle('Yol üstü hizmetleri kendiliğinden göster', nav.routeServices, nav.setRouteServices)} last />
        </Group>

        <Group title={t('Uyarılar')} footer={t('Hız uyarısı, levhadaki sınırı seçtiğin kadar aşınca 2 sn sonra söylenir (en sık 25 sn\'de bir).')}>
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
          <Row icon="warning" title={t('Yol bildirimleri')} subtitle={t('Kaza, çevirme, yol çalışması, buzlanma…')}
            trailing={toggle('Yol bildirimleri', nav.reportAlerts, nav.setReportAlerts)} />
          <Row icon="car-sport" title={t('Trafik yoğunluğu')} subtitle={t('İleride yavaşlayan trafik')}
            trailing={toggle('Trafik yoğunluğu', nav.trafficAlerts, nav.setTrafficAlerts)} last />
        </Group>

        <Group title={t('Sürüş')}>
          <Row icon="flash" title={t('Daha hızlı yol önerisi')} subtitle={t('Yolda belirgin şekilde kısa bir yol çıkarsa sorar')}
            trailing={toggle('Daha hızlı yol önerisi', nav.fasterRoutes, nav.setFasterRoutes)} />
          <Row icon="git-network" title={t('Tünel modu')} subtitle={t('GPS kesilince konumu son hızla rota boyunca tahmin eder')}
            trailing={toggle('Tünel modu', nav.tunnelMode, nav.setTunnelMode)} />
          <Row icon="flag" title={t('Akıllı varış')} subtitle={t('Hedefe 120 m kala park edince yolculuğu bitirir')}
            trailing={toggle('Akıllı varış', nav.autoArrive, nav.setAutoArrive)} />
          <Row icon="compass" title={t('Kuzey yukarı başla')} subtitle={t('Navigasyon harita kuzeye sabit açılır')}
            trailing={toggle('Kuzey yukarı başla', nav.northUpDefault, nav.setNorthUpDefault)} last />
        </Group>

        <Group title={t('Aracım')} footer={t('Rota panelindeki yakıt/enerji tahmini için. Tahmin rotadaki hızlara ve yokuşlara göre değişir; fiyat girersen tutarı da gösterir.')}>
          <View style={styles.segmentWrap}><VehicleEditor vehicle={vehicle} onChange={setVehicle} tone={settingsColors.accent} /></View>
        </Group>

        <DriveHistory log={driveLog} />
      </>;
      case 'map': return <>
        <Group title={t('Haritada yer sayısı')} footer={t('Ekranda en çok {n} yer işareti. Yoğunda işaretler daha sık dizilir; eski telefonlarda harita biraz yavaşlayabilir.', { n: pinLimitFor(density, Platform.OS === 'ios') })}>
          <View style={styles.segmentWrap}>
            <SegmentTrack<MapDensity> value={density} onChange={setDensity} options={[
              { value: 'sade', label: 'Sade', icon: 'remove-circle' },
              { value: 'normal', label: 'Normal', icon: 'apps' },
              { value: 'yogun', label: 'Yoğun', icon: 'grid' },
            ] as const} />
          </View>
        </Group>

        <Group title={t('Görünüm')} footer={t('Orvian haritası OpenStreetMap verisini kullanır. 3B arazi ve gölge, Mapterhorn yükseklik verisiyle çizilir.')}>
          <Row icon="map" title={t('Orvian haritası')} subtitle={t('OpenFreeMap · OpenStreetMap · 3B arazi')} value="Etkin" last />
        </Group>

        <Group title={t('Harita verisi')} footer={'Bağlantı kesilirse gömülü Türkiye verisi kullanılır. Seçkideki ' + curated.length + ' yerin ' + verified + ' tanesinin konumu Wikidata ile doğrulandı.'}>
          <Row icon="cloud-offline" title={t('Çevrimdışı Türkiye verisi')} subtitle={t('İnternetsiz · Wikidata (CC0) · ören yeri, kale, müze, cami, şelale…')}
            value={offlineCount ? offlineCount.toLocaleString('tr-TR') + ' yer' : '—'} />
          <Row icon="key" title={t('OpenTripMap')} subtitle={t('İsteğe bağlı · popülerlik puanı')} value={openTripMapEnabled ? 'Etkin' : 'Anahtar yok'} />
          <Row icon="earth" title={t('Google Earth · Street View')} subtitle={t('Yer kartından 3B ve sokak görünümü · anahtar gerekmez')} value="Her yerde" />
          <Row icon="refresh" title={t('Bölge önbelleğini temizle')} subtitle={t('Taranmış bölgeler bir sonraki açılışta yeniden taranır')}
            onPress={() => { void clearPlaceCache().then(() => Alert.alert(t('Önbellek temizlendi'), t('Bölgeler bir sonraki açılışta güncel veriyle yeniden taranacak.'))); }} last />
        </Group>

        <Group title={t('Kaynaklar')}>
          {sources.map((source, index) => <Row key={source.name} icon="server" title={source.name} subtitle={source.detail}
            onPress={() => openUrl(source.url)} trailing={<Ionicons name="open-outline" size={16} color={settingsColors.icon} />} last={index === sources.length - 1} />)}
        </Group>
      </>;
      case 'history': return <>
        <View style={[styles.panel, styles.historyHero]}>
          <Text style={styles.heroValue}>{travelPoints.length.toLocaleString('tr-TR')}</Text>
          <Text style={styles.heroLabel}>konum noktası · {visitedPlaceIds.length} gidilen yer</Text>
        </View>
        <Group title={t('Otomatik')} footer={t('Harita açıkken bir yerin yanında yaklaşık 1,5 dakika kalınca o yer “gidildi” olur, bulunduğun il pasaportuna işlenir.')}>
          <Row icon="location" title={t('Otomatik check-in')} trailing={toggle('Otomatik check-in', autoCheckIn, setAutoCheckIn)} last={!travelPoints.length} />
          {travelPoints.length ? <Row icon="trash" destructive title={t('Konum geçmişini sil')} subtitle={t('“Gidildi” işaretlerin kalır')}
            onPress={() => Alert.alert(t('Konum geçmişi silinsin mi?'), t('Kaydedilen konum noktaları bu cihazdan silinir. “Gidildi” işaretlediğin yerler kalır.'), [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Sil', style: 'destructive', onPress: () => { haptics.light(); clearTravel(); } },
            ])} last /> : null}
        </Group>
      </>;
      case 'data': return <>
        <View style={[styles.panel, styles.statRow]}>
          {([
            [savedPlaceIds.length, 'Kayıt'], [visitedPlaceIds.length, 'Gidilen'],
            [savedUserRoutes.length, 'Rota'], [trips.length, 'Gezi'],
          ] as const).map(([value, label]) => <View key={label} style={styles.stat}>
            <Text style={styles.statValue}>{value.toLocaleString('tr-TR')}</Text>
            <Text style={styles.statLabel}>{tx(label)}</Text>
          </View>)}
        </View>
        <Group title={t('Bu cihazda')} footer={'Bu bölüm cihazdaki kayıtları (' + userPlaces.length + ' keşif notu dahil) dışa aktarır veya temizler.'}>
          <Row icon="share" title={t('Verilerimi dışa aktar')} subtitle={t('JSON olarak paylaş veya Dosyalar’a kaydet')} onPress={exportAll} />
          <Row icon="time" title={t('Arama geçmişini temizle')} value={recentSearches.length ? recentSearches.length + ' kayıt' : 'Boş'}
            onPress={recentSearches.length ? clearRecentSearches : undefined} last />
        </Group>
        <Group footer={t('Kayıtlı yerler, rotalar, geziler, notlar, fotoğraflar ve profil bu cihazdan kalıcı olarak silinir.')}>
          <Row icon="trash" destructive title={t('Tüm verileri sil')} onPress={confirmReset} last />
        </Group>
      </>;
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
          <Text style={styles.identitySub}>Sürüm {version}</Text>
        </View>
        <Group>
          {/* Hesaplar yalnız Rust çekirdeğinde (9 Aralık 2026'dan beri JS yedeği yok). */}
          <Row icon="hardware-chip-outline" title={t('Hesap çekirdeği')}
            subtitle={t('Rust · harita, rota, navigasyon ve işaret hesapları')}
            value={coreEngine === 'rust' ? 'Rust' : 'Yok'} />
          <Row icon="document-text-outline" title={t('Kullanım Koşulları')} onPress={() => setLegal('terms')} />
          <Row icon="shield-checkmark-outline" title={t('Gizlilik Politikası')} onPress={() => setLegal('privacy')} />
          <AdPrivacyOptions />
          <Row icon="reader-outline" title={t('KVKK Aydınlatma Metni')} onPress={() => setLegal('kvkk')} />
          <Row icon="share-social" title={t('Orvian’ı paylaş')}
            onPress={() => { Share.share({ message: 'Orvian ile tarihî yerleri, müzeleri ve yol üstü manzaralarını keşfet.' }).catch(() => undefined); }} />
          <Row icon="sparkles" title={t('Tanıtımı yeniden göster')} onPress={() => setShowTour(true)} last />
        </Group>
        <Text style={styles.legal}>{LORDICON_CREDIT} (lordicon.com). Döviz kurları Avrupa Merkez Bankası (Frankfurter). Harita verisi © OpenStreetMap katkıcıları (ODbL). Wikidata verisi CC0. Wikipedia metinleri CC BY-SA. Hava durumu Open-Meteo (CC BY 4.0). Başlık yazısı Zodiak (Indian Type Foundry).</Text>
      </>;
    }
  }

  const main = <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={pageSheet ? 'interactive' : 'on-drag'}
    automaticallyAdjustKeyboardInsets={pageSheet} contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 26 }]}>
    <View style={styles.search}>
      <MotionGlyph name="Search" trigger={searchFocused}/>
      <TextInput onFocus={()=>setSearchFocused(true)} onBlur={()=>setSearchFocused(false)} value={query} onChangeText={setQuery} placeholder={t('Ayarlarda ara')} placeholderTextColor={settingsColors.muted} style={styles.searchInput}
        returnKeyType="search" autoCorrect={false} autoCapitalize="none" accessibilityLabel={t('Ayarlarda ara')} clearButtonMode="never" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')}
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} onPress={() => setQuery('')}>
        <Ionicons name="close-circle" size={19} color={settingsColors.muted} />
      </Pressable> : null}
    </View>

    {folded ? (results.length ? <Group title={t('Arama sonuçları')}>
      {results.map((item, index) => <Row key={item.label} icon={pages[item.page].icon} title={item.label} subtitle={pages[item.page].title}
        onPress={() => open(item.page)} last={index === results.length - 1} />)}
    </Group> : <View accessibilityLiveRegion="polite" style={[styles.panel, styles.empty]}>
      <Ionicons name="search-outline" size={25} color={settingsColors.icon} accessible={false} />
      <Text accessibilityRole="header" style={styles.rowTitle}>{t('Ayar bulunamadı')}</Text>
      <Text style={[styles.rowDetail, styles.centerText]}>“{query.trim()}” için sonuç yok.</Text>
    </View>) : <>
      <Rise delay={55}><Pressable accessibilityRole="button" accessibilityLabel={[pages.account.title, profileName || 'Gezgin', summaries.account].join(', ')}
        onPress={() => { haptics.selection(); open('account'); }} style={({ pressed }) => [styles.panel, styles.profileCard, pressed && styles.pressed]}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} radius={29} tint="#ddedff99"/>
        {avatar(56)}
        <View style={styles.flex}>
          <Text numberOfLines={1} style={styles.profileName}>{profileName || t('Gezgin')}</Text>
          <Text style={styles.rowDetail}>{t(pages.account.title)}</Text>
        </View>
        <Scout scene="tools" size={64} active={visible}/>
      </Pressable></Rise>

      {shortcuts?.map((group) => <Group key={group.title} title={group.title}>
        {group.items.map((item, index) => <Row key={item.title} icon={item.icon} title={item.title} subtitle={item.detail}
          onPress={() => runAfterClose(item.onPress)} last={index === group.items.length - 1} />)}
      </Group>)}

      <Group title={t('Yolculuk')}>
        {(['travel', 'map', 'history'] as const).map((id, index) => <Row key={id} icon={pages[id].icon} title={pages[id].title}
          subtitle={summaries[id]} onPress={() => open(id)} last={index === 2} />)}
      </Group>

      <SponsorInquiry/>
      <Group title={t('Uygulama')}>
        <Row icon="compass-outline" title={t('Tanıtımı yeniden göster')} onPress={()=>setShowTour(true)}/>
        {(['language', 'data', 'about'] as const).map((id, index) => <Row key={id} icon={pages[id].icon} title={pages[id].title}
          subtitle={summaries[id]} onPress={() => open(id)} last={index === 2} />)}
      </Group>
    </>}
  </ScrollView>;

  return <Modal visible={visible} animationType="slide" presentationStyle={pageSheet ? 'pageSheet' : 'fullScreen'}
    onDismiss={pageSheet ? finishDismissal : undefined} onRequestClose={() => showTour ? setShowTour(false) : (Platform.OS === 'android' && page ? back() : onClose())}>
    {showTour?<IntroTour replay onDone={()=>setShowTour(false)}/>:<View accessibilityViewIsModal style={styles.root}>
      <Animated.View pointerEvents={page ? 'none' : 'auto'} style={[styles.layer, { transform: [{ translateX: mainX }] }]}
        importantForAccessibility={page ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={Boolean(page)}>
        <Header title={t('Ayarlar')} onDone={onClose} />
        {main}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: settingsColors.ink, opacity: dim }]} />
      </Animated.View>

      {page ? <Animated.View {...edgeSwipe.panHandlers} style={[styles.layer, styles.detail, { transform: [{ translateX: detailX }] }]}>
        <Header title={pages[page].title} onBack={back} onDone={onClose} />
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 26 }]}>
          {renderPage(page)}
        </ScrollView>
      </Animated.View> : null}
    </View>}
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
function Row({ icon, title: rawTitle, subtitle: rawSubtitle, value: rawValue, onPress, last, trailing, destructive }: {
  icon: IconName; title: string; subtitle?: string; value?: string; onPress?: () => void; last?: boolean; trailing?: ReactNode; destructive?: boolean;
}) {
  // Sabit Türkçe başlıklar burada çevrilir (dinamik metinler zaten çevrilmiş gelir; çeviri olmayan metin aynen kalır).
  const glyph=animatedRows[icon];
  const [tap,setTap]=useState(1);
  const title = t(rawTitle);
  const subtitle = rawSubtitle === undefined ? undefined : t(rawSubtitle);
  const value = rawValue === undefined ? undefined : t(rawValue);
  const content = <>
    <View style={{width:36,height:36,borderRadius:13,backgroundColor:destructive?'#ffeded':settingsColors.accentWash,alignItems:'center',justifyContent:'center'}}>
      {glyph&&!destructive?<MotionGlyph name={glyph} trigger={tap}/>:<Ionicons name={icon} size={20} color={destructive ? settingsColors.danger : settingsColors.icon} accessible={false} />}
    </View>
    <View style={styles.rowCopy}>
      <Text style={[styles.rowTitle, destructive && styles.dangerText]}>{tx(title)}</Text>
      {subtitle ? <Text style={styles.rowDetail}>{tx(subtitle)}</Text> : null}
    </View>
    {value ? <Text style={styles.rowValue}>{tx(value)}</Text> : null}
    {trailing === undefined && onPress ? <Ionicons name="chevron-forward" size={16} color={settingsColors.icon} accessible={false} /> : trailing}
  </>;
  const rowStyle = [styles.row, !last && styles.divider];
  return onPress ? <Pressable onPressIn={glyph?()=>setTap(n=>n+1):undefined} accessibilityRole="button" accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={rowStyle}>{content}</View>;
}

function Header({ title, onBack, onDone }: { title: string; onBack?: () => void; onDone: () => void }) {
  const { top } = useSafeAreaInsets();
  return <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 16 : top + 12 }]}>
    <View style={styles.titleRow}>
      {onBack ? <Pressable accessibilityRole="button" accessibilityLabel={t('Ayarlara geri dön')} onPress={onBack}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
        <Ionicons name="chevron-back" size={18} color={settingsColors.icon} />
        <Text style={styles.backText}>{t('Ayarlar')}</Text>
      </Pressable> : <Text accessibilityRole="header" style={styles.title}>{t(title)}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Ayarları kapat')} onPress={onDone}
        style={({ pressed }) => [styles.iconButton, styles.closeButton, pressed && styles.pressed]}>
        <Ionicons name="close" size={22} color={settingsColors.ink} />
      </Pressable>
    </View>
    {onBack ? <Text accessibilityRole="header" style={styles.detailTitle}>{t(title)}</Text> : null}
  </View>;
}

function SegmentTrack<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; icon: IconName }> }) {
  return <View style={styles.segment} accessibilityRole="radiogroup">
    {options.map((option) => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={option.label}
        onPress={() => { if (active) return; haptics.selection(); onChange(option.value); }} style={[styles.segmentItem, active && styles.segmentItemOn]}>
        <Ionicons name={option.icon} size={18} color={active ? settingsColors.accent : settingsColors.muted} accessible={false} />
        <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{tx(option.label)}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, backgroundColor: settingsColors.paper, overflow: 'hidden' },
  layer: { ...StyleSheet.absoluteFill, backgroundColor: settingsColors.paper },
  detail: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: settingsColors.line },
  header: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: 17, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flex: 1, fontWeight: '800', fontSize: 35, letterSpacing: -0.85, color: settingsColors.ink },
  detailTitle: { fontWeight: '800', fontSize: 31, letterSpacing: -0.55, color: settingsColors.ink },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingRight: 12, borderRadius: 12 },
  backText: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: settingsColors.icon },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  closeButton: { backgroundColor: settingsColors.inset, borderWidth: StyleSheet.hairlineWidth, borderColor: settingsColors.line },
  content: { paddingHorizontal: 22, paddingTop: 2, gap: 22, width: '100%', maxWidth: 680, alignSelf: 'center' },
  panel: { backgroundColor: settingsColors.panel, borderWidth: 1, borderColor: settingsColors.line, borderRadius: 26, borderCurve: 'continuous' },
  profileCard: { borderRadius:29,overflow:'hidden', flexDirection: 'row', alignItems: 'center', minHeight: 102, padding: 16, gap: 13 },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: settingsColors.accentWash },
  avatarImage: { width: '100%', height: '100%' },
  profileName: { color: settingsColors.ink, fontSize: 21, fontWeight: '700', marginBottom: 2 },
  initials: { fontWeight: '700', color: settingsColors.icon },
  search: { minHeight: 52, borderRadius: 26, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingLeft: 14, backgroundColor: settingsColors.inset, borderWidth: 1, borderColor: settingsColors.line },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, color: settingsColors.ink, fontFamily: systemFont },
  group: { gap: 8 },
  groupTitle: { paddingHorizontal: 2, color: settingsColors.icon, fontSize: 15, fontWeight: '700' },
  rows: { overflow: 'hidden' },
  row: { minHeight: 66, paddingHorizontal: 14, paddingVertical: 12, gap: 12, flexDirection: 'row', alignItems: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: settingsColors.line },
  pressed: { backgroundColor: settingsColors.pressed },
  rowTitle: { color: settingsColors.ink, fontSize: 16, fontWeight: '600' },
  rowDetail: { color: settingsColors.muted, fontSize: 13,lineHeight:18 },
  rowValue: { maxWidth: '36%', textAlign: 'center', color: settingsColors.icon, fontSize: 13, fontWeight: '600', backgroundColor:settingsColors.accentWash, borderRadius:10, paddingHorizontal:9,paddingVertical:5,overflow:'hidden' },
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
  segmentWrap: { padding: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: settingsColors.line },
  segment: { flexDirection: 'row', flexWrap: 'wrap', padding: 3, gap: 4, borderRadius: 13, backgroundColor: settingsColors.inset },
  segmentItem: { flexGrow: 1, flexBasis: 56, minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingHorizontal: 5, paddingVertical: 6, borderWidth: 1, borderColor: 'transparent' },
  segmentItemOn: { backgroundColor: settingsColors.panel, borderColor: settingsColors.line },
  segmentText: { fontSize: 13, fontWeight: '600', textAlign: 'center', color: settingsColors.muted },
  segmentTextOn: { color: settingsColors.ink, fontWeight: '700' },
  historyHero: { alignItems: 'flex-start', padding: 17, gap: 4 },
  heroValue: { fontWeight: '800', fontSize: 35, letterSpacing: -0.8, color: settingsColors.ink },
  heroLabel: { fontSize: 14, color: settingsColors.muted },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 12 },
  stat: { flexGrow: 1, flexBasis: '22%', alignItems: 'center', gap: 3, paddingVertical: 4 },
  statValue: { color: settingsColors.ink, fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: settingsColors.muted, fontSize: 13, textAlign: 'center' },
  aboutMark: { alignItems: 'center', gap: 4, paddingVertical: 10 },
  aboutIcon: { width: 60, height: 60, borderRadius: 19, backgroundColor: settingsColors.accentWash, alignItems: 'center', justifyContent: 'center', marginBottom: 3 },
  aboutName: { fontWeight: '800', fontSize: 28, letterSpacing: -0.55, color: settingsColors.ink },
  legal: { fontSize: 12, lineHeight: 18, color: settingsColors.muted },
});

/** Sürüş günlüğü: bu ay ve toplam özet, son 8 yolculuk; tek tek ya da toptan silinebilir (yalnız cihazda). */
function DriveHistory({ log }: { log: ReturnType<typeof useDriveLog> }) {
  const { drives, remove, clear } = log;
  const month = driveTotals(drives, monthStart());
  const all = driveTotals(drives);
  const date = (time: number) => new Date(time).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) + ' '
    + new Date(time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const shown = drives.slice(0, 8);
  // Kişisel tempo (routing/eta): varış süresi sürüşlerinden öğrenilir.
  const { paces, reset: resetPace } = usePersonalPace();
  const learned = (['Araç', 'Bisiklet', 'Yaya', 'Trekking'] as const).filter((mode) => typeof paces[mode] === 'number');
  const paceText = (value: number) => {
    const percent = Math.round((value - 1) * 100);
    return Math.abs(percent) < 3 ? t('Tahminle aynı') : percent > 0 ? '%' + percent + ' daha uzun' : '%' + -percent + ' daha kısa';
  };
  return <>
    <Group title={t('Varış süresi')} footer={t('Orvian yolculuk sırasında gerçek ilerleyişini ölçer ve kalan süreyi ona göre düzeltir. Tamamlanan yolculuklardan kişisel temponu öğrenir; veriler bu cihazda kalır.')}>
      {learned.length ? learned.map((mode) => <Row key={mode} icon={mode === 'Araç' ? 'car' : mode === 'Bisiklet' ? 'bicycle' : 'walk'}
        title={t(mode)} value={paceText(paces[mode])} trailing={null} />)
        : <Row icon="speedometer" title={t('Kişisel tempo')} value={t('Henüz öğrenilmedi')} trailing={null} last />}
      {learned.length ? <Row icon="refresh" title={t('Öğrenilen tempoyu sıfırla')} destructive last
        onPress={() => Alert.alert(t('Kişisel tempo sıfırlansın mı?'), t('Varış süreleri yeniden rota servisinin tahminiyle başlar.'), [
          { text: 'Vazgeç', style: 'cancel' }, { text: 'Sıfırla', style: 'destructive', onPress: resetPace }])} /> : null}
    </Group>
    <Group title={t('Sürüş günlüğü')} footer={t('Tamamlanan yolculuklar bu cihazda kalır. Bir kayda dokunarak silebilirsin.')}>
      <Row icon="calendar" title={t('Bu ay')} value={month.count ? month.count + ' yolculuk · ' + formatDistance(month.meters) : 'Henüz yok'} last={!all.count} />
      {all.count ? <Row icon="stats-chart" title={t('Toplam')} value={formatDistance(all.meters) + ' · ' + formatDuration(all.seconds)} last={!shown.length} /> : null}
      {shown.map((drive) => <Row key={drive.id} icon={drive.mode === 'Yaya' || drive.mode === 'Trekking' ? 'walk' : drive.mode === 'Bisiklet' ? 'bicycle' : 'car'}
        title={drive.to} subtitle={date(drive.startedAt) + ' · ' + formatDuration((drive.endedAt - drive.startedAt) / 1000)} value={formatDistance(drive.meters)}
        trailing={null} onPress={() => Alert.alert(drive.to, 'Bu yolculuk günlükten silinsin mi?', [
          { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: () => remove(drive.id) }])} />)}
      {all.count ? <Row icon="trash" title={t('Günlüğü temizle')} destructive onPress={() => Alert.alert(t('Sürüş günlüğü silinsin mi?'), all.count + ' yolculuk kaydı silinir. Geri alınamaz.', [
        { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: clear }])} last /> : null}
    </Group>
  </>;
}
