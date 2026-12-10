import { Ionicons } from '@react-native-vector-icons/ionicons';
import Constants from 'expo-constants';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  Alert, Animated, Easing, Image, Keyboard, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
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
import { DEFAULT_NAVIGATION_VOICE_SPEED, NAVIGATION_VOICE_NAME, navigationClips, NAVIGATION_EFFECTS_KEY,
  NAVIGATION_VOICE_SPEED_KEY, navigationEffects, navigationExtraClips } from '../data/navigationAudio';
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
import { driveTotals, monthStart, useDriveLog } from '../services/driveLog';
import { formatDistance, formatDuration } from '../routing';
import { displayFont, systemFont } from '../theme';

type Props = { visible: boolean; onClose: () => void; onEditProfile: () => void };
type PageId = 'account' | 'travel' | 'map' | 'history' | 'data' | 'about';

const pages: Record<PageId, { title: string; icon: IconName }> = {
  account: { title: 'Hesap ve profil', icon: 'person-outline' },
  travel: { title: 'Rota ve navigasyon', icon: 'navigate-outline' },
  map: { title: 'Harita', icon: 'map-outline' },
  history: { title: 'Gezi geçmişi', icon: 'footsteps-outline' },
  data: { title: 'Verilerim ve gizlilik', icon: 'lock-closed-outline' },
  about: { title: 'Hakkında', icon: 'information-circle-outline' },
};

const settingsColors = {
  paper: '#FCF8FE', panel: '#FFFDFE', inset: '#F7F0FC', pressed: '#EEE5F8', line: '#E7DBEF',
  ink: '#211638', muted: '#655C73', icon: '#6B5780', accentWash: '#EEE5F9',
  accent: '#5F3DCB', inactive: '#DCCFE8', danger: '#9A392D', white: '#FFFFFF',
};

const searchIndex: Array<{ label: string; page: PageId; words: string }> = [
  { label: 'Profili düzenle', page: 'account', words: 'ad isim fotoğraf tanıtım renk biyografi' },
  { label: 'Çıkış yap', page: 'account', words: 'giriş hesap apple google e-posta oturum' },
  { label: 'Hesabı sil', page: 'account', words: 'hesap kaldır' },
  { label: 'Yedekleme', page: 'account', words: 'yedek bulut geri yükle yeni telefon e-posta doğrula' },
  { label: 'Telefon bildirimleri', page: 'account', words: 'bildirim push uyarı arkadaş beğeni yorum varış kilit ekranı' },
  { label: 'Varsayılan ulaşım', page: 'travel', words: 'araç araba bisiklet yaya yürüyüş patika trekking mod' },
  { label: 'Ücretli yollardan kaçın', page: 'travel', words: 'otoyol köprü gişe hgs' },
  { label: 'Navigasyon sesi', page: 'travel', words: 'anons hız sesli yönlendirme ' + NAVIGATION_VOICE_NAME },
  { label: 'Ses efektleri', page: 'travel', words: 'çan efekt varış' },
  { label: 'Sürüş günlüğü', page: 'travel', words: 'yolculuk kayıt sürüş hareket km mesafe' },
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


export function SettingsSheet({ visible, onClose, onEditProfile }: Props) {
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const discovery = useDiscovery();
  const {
    profileName, profileBio, profilePhotoUri, routePreferences, setRoutePreferences,
    savedPlaceIds, visitedPlaceIds, savedUserRoutes, trips, userPlaces, recentSearches, clearRecentSearches, restartOnboarding, exportData, resetAllData,
    coordsVersion, travelPoints, autoCheckIn, setAutoCheckIn, clearTravel,
  } = discovery;
  const auth = useAuth();
  const social = useSocial();
  const driveLog = useDriveLog();
  const accountMethod = auth.account ? accountMethods[auth.account.provider] : undefined;
  const [failedPhotoUri, setFailedPhotoUri] = useState<string>();
  const [navigationSoundEffects, setNavigationSoundEffects] = useStored(NAVIGATION_EFFECTS_KEY, true);
  const [navigationVoiceSpeed, setNavigationVoiceSpeed] = useStored<NavigationVoiceSpeed>(NAVIGATION_VOICE_SPEED_KEY, DEFAULT_NAVIGATION_VOICE_SPEED);
  const { play: playPreview, stop: stopPreview } = useNavigationAudio(navigationVoiceSpeed, { enabled: visible });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<PageId | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);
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
    account: accountMethod ? accountMethod.label + ' ile giriş yapıldı' : 'Oturum kapalı',
    travel: (modeLabels[routePreferences.mode] ?? routePreferences.mode) + ' · ses ' + navigationVoiceSpeed.replace('.', ',') + '× · '
      + (routePreferences.avoidTolls ? 'ücretli yollar kapalı' : 'ücretli yollar açık'),
    // Uygulama içi harita 1 Aralık'tan beri Orvian; eskiden burada "Google Maps / Apple Haritalar" yazıyordu.
    map: 'Orvian haritası · 3B arazi',
    history: (autoCheckIn ? 'Otomatik check-in açık' : 'Otomatik check-in kapalı')
      + (travelPoints.length ? ' · ' + travelPoints.length.toLocaleString('tr-TR') + ' nokta' : ''),
    data: savedPlaceIds.length + ' yer · ' + savedUserRoutes.length + ' rota · ' + trips.length + ' gezi · yalnızca bu cihazda',
    about: 'Sürüm ' + version,
  };
  const folded = fold(query.trim());
  const queryWords = folded ? folded.split(/\s+/) : [];
  const results = queryWords.length ? searchIndex.filter((item) => {
    const terms = fold(item.label + ' ' + item.words + ' ' + pages[item.page].title);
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
        Alert.alert('Bildirim izni kapalı', 'Bildirimleri açmak için telefonun Ayarlar › Orvian › Bildirimler bölümünden izin ver.', [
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
    friend_post: 'people-outline', milestone: 'heart-outline', digest: 'moon-outline', daily: 'sunny-outline',
    weekend: 'calendar-outline', trips: 'briefcase-outline', planned: 'bookmark-outline', comeback: 'compass-outline',
  };
  const pushRow = (last?: boolean) => <Row icon="notifications-outline" title="Telefon bildirimleri" subtitle={pushSubtitle}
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
              {profileBio ? <Text style={styles.identitySub} numberOfLines={3}>{profileBio}</Text> : null}
            </View>
          </View>
          <Pressable accessibilityRole="button" onPress={editProfile}
            style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}>
            <Ionicons name="create-outline" size={18} color={settingsColors.icon} />
            <Text style={styles.editLabel}>Profili düzenle</Text>
          </Pressable>
        </View>
        {auth.account && accountMethod ? <Group title="Hesap" footer="Kayıtlı yerlerini, gezilerini ve pasaportunu bu telefondan silmek için “Verilerim ve gizlilik” bölümünü kullan.">
          <Row icon={accountMethod.icon} title={auth.account.name} subtitle={auth.account.email} value={accountMethod.label} />
          <Row icon="log-out" title="Çıkış yap" onPress={() => { haptics.light(); onClose(); void auth.signOut(); }} />
          <Row icon="person-remove" destructive title="Hesabı sil"
            subtitle={social.me ? 'Hesabın, topluluk profilin, paylaşımların ve yorumların kalıcı olarak silinir' : 'Bu cihazdaki hesap ve şifre bilgisi kalıcı olarak silinir'}
            onPress={() => Alert.alert('Hesabın silinsin mi?', social.me
              ? 'Bu işlem geri alınamaz. Hesabın bu cihazdan; topluluk profilin, paylaşımların, yorumların ve arkadaşlıkların sunucudan kalıcı olarak silinir.'
              : 'Bu işlem geri alınamaz. Hesabın ve şifre bilgin bu cihazdan kalıcı olarak silinir.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Hesabı sil', style: 'destructive', onPress: () => {
                haptics.warning();
                onClose();
                // Önce sunucudaki profil (anahtar hesaba bağlı; yerel hesap silinince erişim kalmaz).
                void social.deleteRemote().finally(() => { void auth.deleteAccount(); });
              } },
            ])} last />
        </Group> : null}
        <BackupSettings />
        {showPush ? <Group title="Bildirimler" footer="Arkadaşlık isteği ve kabulü, gönderine gelen beğeni ve yorumlar telefonuna bildirim olarak gelir; navigasyon arka plandayken varışta da haber verilir. Sunucuya yalnızca bu cihazın bildirim anahtarı gider.">
          {pushRow(!pushOn)}
          {pushOn ? <Row icon="paper-plane-outline" title="Deneme bildirimi gönder" subtitle="Birkaç saniye içinde bu cihaza gelir"
            onPress={() => { haptics.light(); void social.testPush().then((message) => Alert.alert('Bildirimler', message)); }} last /> : null}
        </Group> : null}
        {showPush && pushOn ? <Group title="Neler gelsin?" footer="Keşif ve hatırlatmalar senin verinle telefonunda hazırlanır: konumun, gezilerin ve planların hiçbir yere gönderilmez.">
          {notificationTopics.map((topic, index) => <Row key={topic.id} icon={topicIcons[topic.id]} title={topic.title} subtitle={topic.subtitle}
            trailing={toggle(topic.title, topicEnabled(topicState, topic.id), (next) => setNotificationTopic(topic.id, next))}
            last={index === notificationTopics.length - 1} />)}
        </Group> : null}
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
          <Row icon="card" title="Ücretli yollardan kaçın" subtitle="Otoyol ve köprü gişeleri · yalnızca araç rotalarında"
            trailing={toggle('Ücretli yollardan kaçın', routePreferences.avoidTolls, (avoidTolls) => setRoutePreferences({ avoidTolls }))} last />
        </Group>

        <Group title="Navigasyon sesi" footer="Orçun yapay zekâ ile (ElevenLabs) üretildi. Manevraları, radar, trafik ışığı ve hız uyarılarını okur.">
          <View style={styles.segmentWrap}>
            <SegmentTrack value={navigationVoiceSpeed} onChange={setNavigationVoiceSpeed} options={[
              { value: '0.8', label: 'Sakin · 0,8×', icon: 'speedometer' },
              { value: '0.7', label: 'Daha yavaş · 0,7×', icon: 'hourglass' },
            ] as const} />
          </View>
          <Row icon="play" title={NAVIGATION_VOICE_NAME + ' · Türkçe'}
            subtitle="Seçili hızda örnek anonsu dinle" onPress={() => playPreview([navigationClips.start, navigationClips['roundabout-2'], ...(navigationExtraClips.camera ? [navigationExtraClips.camera] : [])])} />
          <Row icon="musical-notes" title="Ses efektleri" subtitle="Başlangıç, rota yenileme ve varış"
            trailing={toggle('Ses efektleri', navigationSoundEffects, (next) => { setNavigationSoundEffects(next); if (next) playPreview([navigationEffects.start]); else stopPreview(); })} last />
        </Group>

        <DriveHistory log={driveLog} />
      </>;
      case 'map': return <>
        <Group title="Görünüm" footer="Orvian haritası OpenStreetMap verisini kullanır. 3B arazi ve gölge, Mapterhorn yükseklik verisiyle çizilir.">
          <Row icon="map" title="Orvian haritası" subtitle="OpenFreeMap · OpenStreetMap · 3B arazi" value="Etkin" last />
        </Group>

        <Group title="Harita verisi" footer={'Bağlantı kesilirse gömülü Türkiye verisi kullanılır. Seçkideki ' + curated.length + ' yerin ' + verified + ' tanesinin konumu Wikidata ile doğrulandı.'}>
          <Row icon="cloud-offline" title="Çevrimdışı Türkiye verisi" subtitle="İnternetsiz · Wikidata (CC0) · ören yeri, kale, müze, cami, şelale…"
            value={offlineCount ? offlineCount.toLocaleString('tr-TR') + ' yer' : '—'} />
          <Row icon="key" title="OpenTripMap" subtitle="İsteğe bağlı · popülerlik puanı" value={openTripMapEnabled ? 'Etkin' : 'Anahtar yok'} />
          <Row icon="earth" title="Google Earth · Street View" subtitle="Yer kartından 3B ve sokak görünümü · anahtar gerekmez" value="Her yerde" />
          <Row icon="refresh" title="Bölge önbelleğini temizle" subtitle="Taranmış bölgeler bir sonraki açılışta yeniden taranır"
            onPress={() => { void clearPlaceCache().then(() => Alert.alert('Önbellek temizlendi', 'Bölgeler bir sonraki açılışta güncel veriyle yeniden taranacak.')); }} last />
        </Group>

        <Group title="Kaynaklar">
          {sources.map((source, index) => <Row key={source.name} icon="server" title={source.name} subtitle={source.detail}
            onPress={() => openUrl(source.url)} trailing={<Ionicons name="open-outline" size={16} color={settingsColors.icon} />} last={index === sources.length - 1} />)}
        </Group>
      </>;
      case 'history': return <>
        <View style={[styles.panel, styles.historyHero]}>
          <Text style={styles.heroValue}>{travelPoints.length.toLocaleString('tr-TR')}</Text>
          <Text style={styles.heroLabel}>konum noktası · {visitedPlaceIds.length} gidilen yer</Text>
        </View>
        <Group title="Otomatik" footer="Harita açıkken bir yerin yanında yaklaşık 1,5 dakika kalınca o yer “gidildi” olur, bulunduğun il pasaportuna işlenir.">
          <Row icon="location" title="Otomatik check-in" trailing={toggle('Otomatik check-in', autoCheckIn, setAutoCheckIn)} last={!travelPoints.length} />
          {travelPoints.length ? <Row icon="trash" destructive title="Konum geçmişini sil" subtitle="“Gidildi” işaretlerin kalır"
            onPress={() => Alert.alert('Konum geçmişi silinsin mi?', 'Kaydedilen konum noktaları bu cihazdan silinir. “Gidildi” işaretlediğin yerler kalır.', [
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
            <Text style={styles.statLabel}>{label}</Text>
          </View>)}
        </View>
        <Group title="Bu cihazda" footer={'Bu bölüm cihazdaki kayıtları (' + userPlaces.length + ' keşif notu dahil) dışa aktarır veya temizler.'}>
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
            <Ionicons name="compass-outline" size={34} color={settingsColors.icon} />
          </View>
          <Text style={styles.aboutName}>Orvian</Text>
          <Text style={styles.identitySub}>Sürüm {version}</Text>
        </View>
        <Group>
          {/* Hesaplar yalnız Rust çekirdeğinde (9 Aralık 2026'dan beri JS yedeği yok). */}
          <Row icon="hardware-chip-outline" title="Hesap çekirdeği"
            subtitle="Rust · harita, rota, navigasyon ve işaret hesapları"
            value={coreEngine === 'rust' ? 'Rust' : 'Yok'} />
          <Row icon="document-text-outline" title="Kullanım Koşulları" onPress={() => setLegal('terms')} />
          <Row icon="shield-checkmark-outline" title="Gizlilik Politikası" onPress={() => setLegal('privacy')} />
          <Row icon="share-social" title="Orvian’ı paylaş"
            onPress={() => { Share.share({ message: 'Orvian ile tarihî yerleri, müzeleri ve yol üstü manzaralarını keşfet.' }).catch(() => undefined); }} />
          <Row icon="sparkles" title="Tanıtımı yeniden göster" onPress={() => { onClose(); restartOnboarding(); }} last />
        </Group>
        <Text style={styles.legal}>{LORDICON_CREDIT} (lordicon.com). Döviz kurları Avrupa Merkez Bankası (Frankfurter). Harita verisi © OpenStreetMap katkıcıları (ODbL). Wikidata verisi CC0. Wikipedia metinleri CC BY-SA. Hava durumu Open-Meteo (CC BY 4.0). Başlık yazısı Zodiak (Indian Type Foundry).</Text>
      </>;
    }
  }

  const main = <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={pageSheet ? 'interactive' : 'on-drag'}
    automaticallyAdjustKeyboardInsets={pageSheet} contentContainerStyle={[styles.content, { paddingBottom: Math.max(bottom, 16) + 26 }]}>
    <View style={styles.search}>
      <Ionicons name="search-outline" size={20} color={settingsColors.icon} accessible={false} />
      <TextInput value={query} onChangeText={setQuery} placeholder="Ayarlarda ara" placeholderTextColor={settingsColors.muted} style={styles.searchInput}
        returnKeyType="search" autoCorrect={false} autoCapitalize="none" accessibilityLabel="Ayarlarda ara" clearButtonMode="never" />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle"
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} onPress={() => setQuery('')}>
        <Ionicons name="close-circle" size={19} color={settingsColors.muted} />
      </Pressable> : null}
    </View>

    {folded ? (results.length ? <Group title="Arama sonuçları">
      {results.map((item, index) => <Row key={item.label} icon={pages[item.page].icon} title={item.label} subtitle={pages[item.page].title}
        onPress={() => open(item.page)} last={index === results.length - 1} />)}
    </Group> : <View accessibilityLiveRegion="polite" style={[styles.panel, styles.empty]}>
      <Ionicons name="search-outline" size={25} color={settingsColors.icon} accessible={false} />
      <Text accessibilityRole="header" style={styles.rowTitle}>Ayar bulunamadı</Text>
      <Text style={[styles.rowDetail, styles.centerText]}>“{query.trim()}” için sonuç yok.</Text>
    </View>) : <>
      <Pressable accessibilityRole="button" accessibilityLabel={[pages.account.title, profileName || 'Gezgin', summaries.account].join(', ')}
        onPress={() => { haptics.selection(); open('account'); }} style={({ pressed }) => [styles.panel, styles.profileCard, pressed && styles.pressed]}>
        {avatar(52)}
        <View style={styles.flex}>
          <Text style={styles.profileName}>{pages.account.title}</Text>
          <Text style={styles.rowDetail}>{profileName || 'Gezgin'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={settingsColors.icon} accessible={false} />
      </Pressable>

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
    <View accessibilityViewIsModal style={styles.root}>
      <Animated.View pointerEvents={page ? 'none' : 'auto'} style={[styles.layer, { transform: [{ translateX: mainX }] }]}
        importantForAccessibility={page ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={Boolean(page)}>
        <Header title="Ayarlar" onDone={onClose} />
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
    </View>
    <LegalSheet kind={legal} onClose={() => setLegal(null)} />
  </Modal>;
}

/* ---------- Parçalar ---------- */

function Group({ title, footer, children }: PropsWithChildren<{ title?: string; footer?: string }>) {
  return <View style={styles.group}>
    {title ? <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text> : null}
    <View style={[styles.panel, styles.rows]}>{children}</View>
    {footer ? <Text style={styles.footer}>{footer}</Text> : null}
  </View>;
}

function Row({ icon, title, subtitle, value, onPress, last, trailing, destructive }: {
  icon: IconName; title: string; subtitle?: string; value?: string; onPress?: () => void; last?: boolean; trailing?: ReactNode; destructive?: boolean;
}) {
  const content = <>
    <Ionicons name={icon} size={21} color={destructive ? settingsColors.danger : settingsColors.icon} accessible={false} />
    <View style={styles.rowCopy}>
      <Text style={[styles.rowTitle, destructive && styles.dangerText]}>{title}</Text>
      {subtitle ? <Text style={styles.rowDetail}>{subtitle}</Text> : null}
    </View>
    {value ? <Text style={styles.rowValue}>{value}</Text> : null}
    {trailing === undefined && onPress ? <Ionicons name="chevron-forward" size={16} color={settingsColors.icon} accessible={false} /> : trailing}
  </>;
  const rowStyle = [styles.row, !last && styles.divider];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={rowStyle}>{content}</View>;
}

function Header({ title, onBack, onDone }: { title: string; onBack?: () => void; onDone: () => void }) {
  const { top } = useSafeAreaInsets();
  return <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 16 : top + 12 }]}>
    <View style={styles.titleRow}>
      {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Ayarlara geri dön" onPress={onBack}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
        <Ionicons name="chevron-back" size={18} color={settingsColors.icon} />
        <Text style={styles.backText}>Ayarlar</Text>
      </Pressable> : <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Ayarları kapat" onPress={onDone}
        style={({ pressed }) => [styles.iconButton, styles.closeButton, pressed && styles.pressed]}>
        <Ionicons name="close" size={22} color={settingsColors.ink} />
      </Pressable>
    </View>
    {onBack ? <Text accessibilityRole="header" style={styles.detailTitle}>{title}</Text> : null}
  </View>;
}

function SegmentTrack<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; icon: IconName }> }) {
  return <View style={styles.segment} accessibilityRole="radiogroup">
    {options.map((option) => {
      const active = option.value === value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={option.label}
        onPress={() => { if (active) return; haptics.selection(); onChange(option.value); }} style={[styles.segmentItem, active && styles.segmentItemOn]}>
        <Ionicons name={option.icon} size={18} color={active ? settingsColors.accent : settingsColors.muted} accessible={false} />
        <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{option.label}</Text>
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
  title: { flex: 1, fontFamily: displayFont, fontSize: 39, letterSpacing: -1.15, color: settingsColors.ink },
  detailTitle: { fontFamily: displayFont, fontSize: 31, letterSpacing: -0.55, color: settingsColors.ink },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingRight: 12, borderRadius: 12 },
  backText: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: settingsColors.icon },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  closeButton: { backgroundColor: settingsColors.inset, borderWidth: StyleSheet.hairlineWidth, borderColor: settingsColors.line },
  content: { paddingHorizontal: 22, paddingTop: 2, gap: 22, width: '100%', maxWidth: 680, alignSelf: 'center' },
  panel: { backgroundColor: settingsColors.panel, borderWidth: 1, borderColor: settingsColors.line, borderRadius: 18, borderCurve: 'continuous' },
  profileCard: { flexDirection: 'row', alignItems: 'center', minHeight: 83, padding: 14, gap: 13 },
  avatar: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: settingsColors.accentWash },
  avatarImage: { width: '100%', height: '100%' },
  profileName: { color: settingsColors.ink, fontSize: 17, fontWeight: '700', marginBottom: 2 },
  initials: { fontWeight: '700', color: settingsColors.icon },
  search: { minHeight: 52, borderRadius: 15, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingLeft: 14, backgroundColor: settingsColors.inset, borderWidth: 1, borderColor: settingsColors.line },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, color: settingsColors.ink, fontFamily: systemFont },
  group: { gap: 8 },
  groupTitle: { paddingHorizontal: 2, color: settingsColors.icon, fontSize: 15, fontWeight: '700' },
  rows: { overflow: 'hidden' },
  row: { minHeight: 55, paddingHorizontal: 14, paddingVertical: 12, gap: 12, flexDirection: 'row', alignItems: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 3 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: settingsColors.line },
  pressed: { backgroundColor: settingsColors.pressed },
  rowTitle: { color: settingsColors.ink, fontSize: 16, fontWeight: '600' },
  rowDetail: { color: settingsColors.muted, fontSize: 13 },
  rowValue: { maxWidth: '36%', textAlign: 'right', color: settingsColors.icon, fontSize: 13, fontWeight: '600' },
  dangerText: { color: settingsColors.danger },
  footer: { color: settingsColors.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 2 },
  empty: { alignItems: 'center', gap: 8, padding: 22 },
  centerText: { textAlign: 'center' },
  identity: { padding: 14, gap: 14 },
  identityTop: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  identityName: { fontFamily: displayFont, fontSize: 24, color: settingsColors.ink },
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
  heroValue: { fontFamily: displayFont, fontSize: 35, letterSpacing: -0.8, color: settingsColors.ink },
  heroLabel: { fontSize: 14, color: settingsColors.muted },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 12 },
  stat: { flexGrow: 1, flexBasis: '22%', alignItems: 'center', gap: 3, paddingVertical: 4 },
  statValue: { color: settingsColors.ink, fontSize: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: settingsColors.muted, fontSize: 13, textAlign: 'center' },
  aboutMark: { alignItems: 'center', gap: 4, paddingVertical: 10 },
  aboutIcon: { width: 60, height: 60, borderRadius: 19, backgroundColor: settingsColors.accentWash, alignItems: 'center', justifyContent: 'center', marginBottom: 3 },
  aboutName: { fontFamily: displayFont, fontSize: 28, letterSpacing: -0.55, color: settingsColors.ink },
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
  return <>
    <Group title="Sürüş günlüğü" footer="Tamamlanan yolculuklar bu cihazda kalır. Bir kayda dokunarak silebilirsin.">
      <Row icon="calendar" title="Bu ay" value={month.count ? month.count + ' yolculuk · ' + formatDistance(month.meters) : 'Henüz yok'} last={!all.count} />
      {all.count ? <Row icon="stats-chart" title="Toplam" value={formatDistance(all.meters) + ' · ' + formatDuration(all.seconds)} last={!shown.length} /> : null}
      {shown.map((drive) => <Row key={drive.id} icon={drive.mode === 'Yaya' || drive.mode === 'Trekking' ? 'walk' : drive.mode === 'Bisiklet' ? 'bicycle' : 'car'}
        title={drive.to} subtitle={date(drive.startedAt) + ' · ' + formatDuration((drive.endedAt - drive.startedAt) / 1000)} value={formatDistance(drive.meters)}
        trailing={null} onPress={() => Alert.alert(drive.to, 'Bu yolculuk günlükten silinsin mi?', [
          { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: () => remove(drive.id) }])} />)}
      {all.count ? <Row icon="trash" title="Günlüğü temizle" destructive onPress={() => Alert.alert('Sürüş günlüğü silinsin mi?', all.count + ' yolculuk kaydı silinir. Geri alınamaz.', [
        { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: clear }])} last /> : null}
    </Group>
  </>;
}
