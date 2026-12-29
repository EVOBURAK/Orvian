import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Directory, File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Clipboard, I18nManager, Platform, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import type { BadgeCity } from '../data/cityBadges';
import { passportCoverArtwork } from '../data/entryArtwork';
import type { PassportStyle } from '../data/passportStyle';
import type { Place } from '../data/places';
import { t, tn, tx } from '../i18n';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { profileLink } from '../services/shareLinks';
import { liquid } from './liquid';
import { Pressable } from './Pressable';
import { ShareCard } from './profile/ShareCards';
import type { ProvinceStamp, ShareCardData, ShareStyle } from './profile/ShareCards';
import { Sheet } from './Sheet';
import { TravelButton, TravelTabs, travel } from './TravelUI';

type Props = {
  name: string;
  photo?: string;
  bio?: string;
  level: string;
  cover: number;
  design: PassportStyle;
  visited: readonly Place[];
  visits: number;
  cityCount: number;
  provinces: readonly ProvinceStamp[];
  badges: readonly BadgeCity[];
  /** Sunucu hesabının kullanıcı adı: varsa herkese açık profil linki paylaşılabilir. */
  handle?: string;
  onClose: () => void;
};
const kinds: readonly ShareStyle[] = ['map', 'cover', 'passport'];
const kindLabels: Record<ShareStyle, string> = { map: 'Haritam', cover: 'Kapak', passport: 'Pasaport' };
const GAP = 14;
/** Klasör seçici doğrudan Resimler'de açılsın: ana klasör seçilemiyor. */
const PICTURES = 'content://com.android.externalstorage.documents/document/primary%3APictures';
type Extra = 'photo' | 'bio' | 'places' | 'badges';

/**
 * Profilini paylaş (29 Aralık 2026'da yeniden düzenlendi): kart türü ve kartta görünecekler üstte, büyük önizleme ortada;
 * paylaş, link kopyala, kaydet ve metin düğmeleri altta sabit durur.
 */
export function ProfileShareSheet({ name, photo, bio, level, cover, design, visited, visits, cityCount, provinces, badges, handle, onClose }: Props) {
  const window = useWindowDimensions();
  const page = Math.min(window.width, 690);
  // Sayfanın başlığı, sekmeler, çipler ve alt çubuk düşülünce kalan yüksekliğe sığan en büyük kart.
  const cardWidth = Math.round(Math.max(232, Math.min(page - 84, 330, (window.height * 0.87 - 384) / 1.26)));
  const step = cardWidth + GAP;
  const [kind, setKind] = useState<ShareStyle>('map');
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const cards = useRef<Partial<Record<ShareStyle, ComponentRef<typeof View> | null>>>({});
  const [ready, setReady] = useState<Partial<Record<ShareStyle, boolean>>>({ passport: !passportCoverArtwork[design.cover] });
  const [loadedPhoto, setLoadedPhoto] = useState<Partial<Record<ShareStyle, boolean>>>({});
  const [extras, setExtras] = useState<Partial<Record<Extra, boolean>>>({ photo: Boolean(photo) });
  const [busy, setBusy] = useState<'image' | 'text' | 'save'>();
  const [done, setDone] = useState<'link' | 'save'>();
  const [error, setError] = useState('');
  const link = profileLink(handle);
  const recent = useMemo(() => visited.slice(-3).reverse().map((place) => place.name), [visited]);
  const imageReady = Boolean(ready[kind] && (!extras.photo || !photo || loadedPhoto[kind]));
  const data: ShareCardData = {
    name, handle, level, visits, cityCount, provinces, visited, cover, design,
    photo: extras.photo ? photo : undefined, bio: extras.bio ? bio : undefined,
    badges: extras.badges ? badges.slice(0, 3) : [], places: extras.places ? recent : [],
  };
  const chips = ([
    { id: 'photo', label: 'Fotoğraf', shown: Boolean(photo && Platform.OS !== 'web') },
    { id: 'bio', label: 'Hakkımda', shown: Boolean(bio) },
    { id: 'places', label: 'Son gittiklerim', shown: recent.length > 0 },
    { id: 'badges', label: 'Rozetlerim', shown: badges.length > 0 },
  ] satisfies { id: Extra; label: string; shown: boolean }[]).filter((chip) => chip.shown);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(undefined), 2_200);
    return () => clearTimeout(timer);
  }, [done]);

  // Kaydırma konumu iki yönde de soldan ölçülür; sağdan sola dillerde ilk kart en sağdadır.
  const at = (index: number) => I18nManager.isRTL ? kinds.length - 1 - index : index;
  function choose(next: ShareStyle) {
    setKind(next);
    pager.current?.scrollTo({ x: at(kinds.indexOf(next)) * step, animated: true });
  }
  async function run(action: 'image' | 'text' | 'save', failure: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(action);
    setError('');
    try { await work(); } catch { setError(failure); } finally { setBusy(undefined); }
  }
  const capture = () => {
    const card = cards.current[kind];
    if (!card) throw new Error('kart yok');
    return captureRef(card, { format: 'png', result: 'tmpfile' });
  };
  const shareImage = () => run('image', t('Paylaşım görseli hazırlanamadı. Tekrar dene veya metin olarak paylaş.'), async () => {
    if (!await Sharing.isAvailableAsync()) {
      setError(t('Bu cihazda görsel paylaşımı kullanılamıyor. Metin olarak paylaşabilirsin.'));
      return;
    }
    await Sharing.shareAsync(await capture(), { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Profilini paylaş') });
  });
  /** Android'de galeriye yazma izni istemeden: klasörü kullanıcı seçer. iPhone'da "Görüntüyü Kaydet" paylaşma sayfasındadır. */
  const saveImage = () => run('save', t('Görsel kaydedilemedi. Tekrar deneyebilirsin.'), async () => {
    const file = new File(await capture());
    const folder = await Directory.pickDirectoryAsync(PICTURES).catch(() => undefined);
    if (!folder) return;
    folder.createFile('orvian-profil-' + Date.now() + '.png', 'image/png').write(await file.bytes());
    haptics.success();
    setDone('save');
  });
  const shareText = () => run('text', t('Paylaşım açılamadı. Tekrar deneyebilirsin.'), async () => {
    const lines = [name + ' · Orvian', tn('{n} ziyaret', visits) + ' · ' + tn('{n} şehir', cityCount)];
    if (data.bio) lines.push(data.bio);
    if (data.places.length) lines.push(data.places.map((place) => tx(place)).join(' · '));
    if (link) lines.push(link);
    await Share.share({ message: lines.join('\n') }, { dialogTitle: t('Orvian profilini paylaş') });
  });
  function copyLink() {
    if (!link) return;
    Clipboard.setString(link);
    haptics.success();
    setDone('link');
  }

  return <Sheet appearance="minimal" title={t('Profilini paylaş')} visible onClose={onClose}
    footer={Platform.OS !== 'web' ? <View style={styles.footer}>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <TravelButton icon="share-outline" title={!imageReady ? t('Önizleme hazırlanıyor') : t(Platform.OS === 'ios' ? 'Paylaş veya kaydet' : 'Görseli paylaş')}
        busy={busy === 'image' || !imageReady} onPress={() => { void shareImage(); }} />
      <View style={styles.quicks}>
        {link ? <Quick icon={done === 'link' ? 'checkmark' : 'link-outline'} label={done === 'link' ? t('Kopyalandı') : t('Linki kopyala')} onPress={copyLink} /> : null}
        {Platform.OS === 'android' ? <Quick icon={done === 'save' ? 'checkmark' : 'download-outline'} label={done === 'save' ? t('Kaydedildi') : t('Kaydet')}
          disabled={!imageReady || Boolean(busy)} onPress={() => { void saveImage(); }} /> : null}
        <Quick icon="chatbubble-ellipses-outline" label={t('Metin')} hint={t('Metin olarak paylaş')} onPress={() => { void shareText(); }} />
      </View>
    </View> : undefined}>
    <View style={styles.content}>
      <TravelTabs values={kinds} value={kind} onChange={choose} labels={kindLabels} />
      {chips.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipStrip} contentContainerStyle={styles.chips} accessibilityLabel={t('Kartta görünsün')}>
        {chips.map(({ id, label }) => {
          const on = Boolean(extras[id]);
          return <Pressable key={id} accessibilityRole="checkbox" accessibilityLabel={t(label)} accessibilityState={{ checked: on }} disabled={Boolean(busy)}
            onPress={() => { haptics.selection(); if (id === 'photo') setLoadedPhoto({}); setExtras((current) => ({ ...current, [id]: !on })); }}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
            <Ionicons name={on ? 'checkmark-circle' : 'add-circle-outline'} size={18} color={on ? travel.pine : travel.muted} />
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(label)}</Text>
          </Pressable>;
        })}
      </ScrollView> : null}
      <ScrollView ref={pager} horizontal decelerationRate="fast" snapToInterval={step} disableIntervalMomentum showsHorizontalScrollIndicator={false}
        style={styles.pager} contentContainerStyle={[styles.pages, { paddingHorizontal: (page - cardWidth) / 2 }]}
        onMomentumScrollEnd={(event) => {
          const next = kinds[at(Math.round(event.nativeEvent.contentOffset.x / step))];
          if (next && next !== kind) { haptics.selection(); setKind(next); }
        }}>
        {kinds.map((item) => <View key={item} style={styles.frame}>
          {/* Köşeleri çerçeve yuvarlar; görsel tam dikdörtgen çıkar. Saydam köşe, JPEG'e çeviren uygulamalarda siyah görünüyordu. */}
          <View style={styles.clip}>
            <View ref={(view) => { cards.current[item] = view; }} collapsable={false}>
              <ShareCard kind={item} width={cardWidth} {...data}
                onReady={() => setReady((current) => current[item] ? current : { ...current, [item]: true })}
                onPhotoReady={() => setLoadedPhoto((current) => current[item] ? current : { ...current, [item]: true })} />
            </View>
          </View>
        </View>)}
      </ScrollView>
    </View>
  </Sheet>;
}

function Quick({ icon, label, hint, disabled, onPress }: { icon: IconName; label: string; hint?: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={hint ?? label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
    <Ionicons name={icon} size={18} color={travel.pine} />
    <Text style={styles.quickText} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  content: { gap: 12, width: '100%' },
  pressed: { opacity: 0.7 },
  pager: { marginHorizontal: -20 },
  pages: { gap: GAP, paddingTop: 4, paddingBottom: 24, alignItems: 'flex-start' },
  frame: { borderRadius: 26, borderCurve: 'continuous', boxShadow: '0px 10px 22px rgba(34, 18, 74, 0.24)' },
  clip: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden' },
  chipStrip: { marginHorizontal: -20 },
  chips: { flexGrow: 1, justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  chip: { ...liquid.quiet, boxShadow: undefined, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingStart: 11, paddingEnd: 15, borderRadius: 22 },
  chipOn: { ...liquid.selected, boxShadow: undefined },
  chipText: { color: travel.muted, fontSize: 14, fontWeight: '700' },
  chipTextOn: { color: travel.ink },
  footer: { gap: 6 },
  quicks: { flexDirection: 'row', justifyContent: 'center' },
  quick: { flexGrow: 1, flexShrink: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  quickText: { flexShrink: 1, color: travel.pine, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  error: { color: '#8B2F3B', fontSize: 14, lineHeight: 19, textAlign: 'center' },
});
