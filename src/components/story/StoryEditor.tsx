import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Animated, Image, Keyboard, Linking, PanResponder, PixelRatio, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import type { ColorValue, GestureResponderEvent, TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { t } from '../../i18n';
import type { IconName } from '../../icons';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import type { NewPoll } from '../../services/social/stories';
import { fonts, monoFont, springs } from '../../theme';
import { Modal } from '../Modal';
import { Pressable } from '../Pressable';
import { useKeyboardLift } from '../social/FriendChatSheet';
import { StoryPlacePicker } from './StoryPlacePicker';
import type { StoryPlace } from './StoryPlacePicker';
import { StoryPollCard } from './StoryPollCard';

/*
 * HİKÂYE DÜZENLEYİCİ (30 Aralık 2026). Fotoğraf, yazı ve çıkartmalar parmakla taşınır, iki parmakla büyütülüp döndürülür.
 * Paylaşırken hepsi tek fotoğraf olur (1080×1920). Konum ve anket fotoğrafa işlenmez: izleyicide dokunulabilir kalırlar.
 */
export type NewStory = { photoUri: string; aspect: number; place?: StoryPlace; poll?: NewPoll; friendsOnly: boolean; /** Fotoğrafa yazılanlar; yalnız uygunsuz ifade denetimi için. */ words: string };
export type StoryPhoto = { uri: string; width: number; height: number };
type Look = 'plain' | 'serif' | 'mono';
type Item = { id: number; kind: 'text' | 'emoji'; text: string; look: Look; color: string; filled: boolean };
/** Bir parçanın yeri: tuvalin ortasından uzaklık, büyüklük, açı. Hem ekrandaki değerler hem sayı karşılıkları. */
type Body = { x: Animated.Value; y: Animated.Value; s: Animated.Value; r: Animated.Value; at: { x: number; y: number; s: number; r: number }; w: number; h: number };
type Panel = 'text' | 'emoji' | 'place' | 'poll';

const RATIO = 9 / 16;
const backgrounds: readonly (readonly [ColorValue, ColorValue])[] = [['#0B3C8C', '#1D9BE0'], ['#12324F', '#0E7C66'], ['#FF9A3D', '#E4476A'], ['#1B1F3B', '#4468C9'], ['#0F7C8C', '#8FD6C2'], ['#22252E', '#5A6072'], ['#F2E4C9', '#E9B872'], ['#7A1F3D', '#F0705A']]
  .map(([a, b]) => [pin(a), pin(b)] as const);
const inks = ['#FFFFFF', '#0E1626', '#1D7FE0', '#38B6F2', '#1FA97A', '#FFC83D', '#FF7A3D', '#F0405E', '#F29BC1'];
const looks: { id: Look; style: TextStyle }[] = [{ id: 'plain', style: { fontWeight: '800', letterSpacing: -0.4 } }, { id: 'serif', style: { fontFamily: fonts.serifBold } }, { id: 'mono', style: { fontFamily: monoFont, fontWeight: '700' } }];
const stickers = ['📍', '🧭', '🗺️', '🏛️', '🕌', '🏰', '⛪', '🗿', '🌅', '🌄', '🏖️', '🏔️', '⛰️', '🌋', '🏕️', '🌊', '🌲', '🌸', '☀️', '🌙', '⭐', '❄️', '🌧️', '🌈', '✈️', '🚗', '🚙', '🏍️', '🚲', '🚆', '⛵', '🥾', '🎒', '📷', '☕', '🍽️', '🥐', '🍕', '🍦', '🍉', '😍', '😂', '🥳', '😎', '🤩', '😮', '🥹', '👏', '🙌', '💪', '👀', '❤️', '💙', '🔥', '✨', '🎉', '💯', '🇹🇷'];
const lookOf = (id: Look) => looks.find((look) => look.id === id)!.style;
/** Dolgulu yazıda zemin seçilen renktir, yazı ona göre açık ya da koyu. */
const onFill = (color: string) => ['#FFFFFF', '#FFC83D', '#F29BC1', '#38B6F2'].includes(color) ? '#0E1626' : '#FFFFFF';
const body = (at: Partial<Body['at']> = {}): Body => {
  const full = { x: 0, y: 0, s: 1, r: 0, ...at };
  return { x: new Animated.Value(full.x), y: new Animated.Value(full.y), s: new Animated.Value(full.s), r: new Animated.Value(full.r), at: full, w: 0, h: 0 };
};
const PHOTO = 0;

export function StoryEditor({ initial, audience = true, onClose, onShare }: {
  /** Hazır fotoğrafla açılır (paylaşılan gönderi); `credit` başkasının gönderisinde sahibinin adı, fotoğrafın altına yazılır. */
  initial?: StoryPhoto & { place?: StoryPlace; credit?: string }; /** Topluluk açıksa kitle seçilir. */ audience?: boolean; onClose: () => void; onShare: (story: NewStory) => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [photo, setPhoto] = useState<StoryPhoto | undefined>(initial);
  const [paint, setPaint] = useState(0);
  const [items, setItems] = useState<Item[]>(() => initial?.credit ? [{ id: 1, kind: 'text', text: initial.credit, look: 'plain', color: '#FFFFFF', filled: false }] : []);
  const [place, setPlace] = useState<StoryPlace | undefined>(initial?.place);
  const [poll, setPoll] = useState<NewPoll>();
  const [friendsOnly, setFriendsOnly] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [editing, setEditing] = useState<Item>();
  const [busy, setBusy] = useState<'pick' | 'share'>();
  const [moving, setMoving] = useState(false);
  const [guide, setGuide] = useState(false);
  const [overBin, setOverBin] = useState(false);
  const canvas = useRef<ComponentRef<typeof View>>(null);
  const stage = useRef<ComponentRef<typeof View>>(null);
  const [firstBodies] = useState(() => new Map<number, Body>(initial?.credit ? [[1, body({ y: height * 0.27, s: 0.62 })]] : []));
  const bodies = useRef(firstBodies);
  const count = useRef(initial?.credit ? 1 : 0);

  const footer = 70;
  const room = height - insets.top - 8 - footer - Math.max(insets.bottom, 12);
  const wide = Math.min(width, room * RATIO), tall = wide / RATIO;
  const board = { width: wide, height: tall };
  /** Fotoğrafın tuvale bütünüyle sığan ölçüsü; dikey fotoğraf baştan kareyi doldurur. */
  const fit = useMemo(() => {
    if (!photo) return undefined;
    const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : RATIO;
    const w = Math.min(wide, tall * ratio);
    return { width: w, height: w / ratio, cover: Math.max(wide / w, tall / (w / ratio)), tallPhoto: ratio < 0.86 };
  }, [photo, tall, wide]);
  const photoBody = useMemo(() => {
    const made = body({ s: fit?.tallPhoto ? fit.cover : 1 });
    bodies.current.set(PHOTO, made);
    return made;
  }, [fit]);
  const bodyOf = (id: number) => {
    const known = bodies.current.get(id);
    if (known) return known;
    // İlk parça ortada, sonrakiler altına ve üstüne gelir ki üst üste binmesin.
    const made = body({ y: ((id * 2) % 5 - 2) * 78 });
    bodies.current.set(id, made);
    return made;
  };

  async function pick(camera: boolean) {
    if (busy) return;
    setBusy('pick');
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          if (!permission.canAskAgain) Alert.alert(t('Kamera kapalı'), t('Fotoğraf çekmek için telefonun ayarlarından Orvian’a kamera izni ver.'), [
            { text: t('Vazgeç'), style: 'cancel' }, { text: t('Ayarları aç'), onPress: () => { void Linking.openSettings(); } }]);
          return;
        }
      }
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.92 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.92 });
      const asset = result.canceled ? undefined : result.assets[0];
      if (asset) { setPhoto({ uri: asset.uri, width: asset.width, height: asset.height }); haptics.light(); }
    } catch {
      Alert.alert(t('Fotoğraf seçilemedi. Tekrar dene.'));
    } finally { setBusy(undefined); }
  }

  const add = (item: Omit<Item, 'id'>) => { count.current += 1; setItems((list) => [...list, { ...item, id: count.current }]); haptics.light(); };
  const drop = useCallback((id: number) => { bodies.current.delete(id); setItems((list) => list.filter((item) => item.id !== id)); }, []);
  function saveText(next: Item | undefined) {
    setPanel(undefined);
    setEditing(undefined);
    if (!next) return;
    const text = next.text.trim();
    if (!next.id) { if (text) add({ ...next, text }); return; }
    if (!text) drop(next.id); else setItems((list) => list.map((item) => item.id === next.id ? { ...next, text } : item));
  }
  const openText = (item?: Item) => { setEditing(item ?? { id: 0, kind: 'text', text: '', look: 'plain', color: '#FFFFFF', filled: false }); setPanel('text'); };

  // --- parmakla taşıma, büyütme, döndürme
  const live = useRef({ items, photo: Boolean(photo), openText, drop, height: tall, busy });
  live.current = { items, photo: Boolean(photo), openText, drop, height: tall, busy };
  const [pan] = useState(() => {
    let origin = { x: 0, y: 0, w: 1, h: 1 };
    let active: number | undefined;
    let fingers = 0;
    let base = { x: 0, y: 0, distance: 1, angle: 0, body: { x: 0, y: 0, s: 1, r: 0 } };
    let moved = false, snapped = false, binned = false;
    const middle = (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      const a = touches[0] ?? event.nativeEvent, b = touches[1];
      return b ? { n: 2, x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2, distance: Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY), angle: Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) }
        : { n: 1, x: a.pageX, y: a.pageY, distance: 1, angle: 0 };
    };
    const hit = (pageX: number, pageY: number) => {
      const px = pageX - origin.x - origin.w / 2, py = pageY - origin.y - origin.h / 2;
      for (const { id } of [...live.current.items].reverse()) {
        const target = bodies.current.get(id);
        if (!target) continue;
        const { x, y, s, r } = target.at;
        const cos = Math.cos(-r), sin = Math.sin(-r);
        const lx = (px - x) * cos - (py - y) * sin, ly = (px - x) * sin + (py - y) * cos;
        if (Math.abs(lx) <= target.w * s / 2 + 14 && Math.abs(ly) <= target.h * s / 2 + 14) return id;
      }
      return live.current.photo ? PHOTO : undefined;
    };
    const rebase = (event: GestureResponderEvent) => {
      const now = middle(event);
      fingers = now.n;
      const target = active === undefined ? undefined : bodies.current.get(active);
      base = { ...now, body: target ? { ...target.at } : base.body };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.busy,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        stage.current?.measureInWindow((x, y, w, h) => { origin = { x, y, w, h }; active = hit(event.nativeEvent.pageX, event.nativeEvent.pageY); moved = false; snapped = false; binned = false; rebase(event); });
      },
      onPanResponderMove: (event, { dx, dy }) => {
        if (active === undefined) { if (Math.hypot(dx, dy) > 8) moved = true; return; }
        const target = bodies.current.get(active);
        if (!target) return;
        const now = middle(event);
        if (now.n !== fingers) { rebase(event); return; }
        if (!moved) { if (Math.hypot(dx, dy) < 6 && now.n === 1) return; moved = true; if (active !== PHOTO) setMoving(true); }
        let x = base.body.x + now.x - base.x, s = base.body.s, r = base.body.r;
        const y = base.body.y + now.y - base.y;
        if (now.n === 2) {
          s = Math.min(8, Math.max(active === PHOTO ? 0.4 : 0.35, base.body.s * now.distance / Math.max(20, base.distance)));
          r = base.body.r + now.angle - base.angle;
          // Neredeyse düz duran parça düz oturur.
          if (Math.abs(Math.sin(r)) < 0.07) r = Math.round(r / Math.PI) * Math.PI;
        }
        const near = Math.abs(x) < 7;
        if (near) x = 0;
        if (near !== snapped) { snapped = near; setGuide(near && active !== PHOTO); if (near && active !== PHOTO) haptics.selection(); }
        target.at = { x, y, s, r };
        target.x.setValue(x); target.y.setValue(y); target.s.setValue(s); target.r.setValue(r);
        if (active === PHOTO) return;
        const over = now.y - origin.y > origin.h - 96 && Math.abs(now.x - origin.x - origin.w / 2) < 60;
        if (over !== binned) { binned = over; setOverBin(over); if (over) haptics.medium(); }
      },
      onPanResponderRelease: () => {
        setMoving(false); setGuide(false); setOverBin(false);
        const item = live.current.items.find(({ id }) => id === active);
        if (binned && item) { live.current.drop(item.id); return; }
        if (moved) return;
        if (item?.kind === 'text') live.current.openText(item);
        else if (!item) live.current.openText();
      },
      onPanResponderTerminate: () => { setMoving(false); setGuide(false); setOverBin(false); },
    });
  });

  const empty = !photo && !items.length;
  const leave = () => {
    if (panel) { Keyboard.dismiss(); setPanel(undefined); setEditing(undefined); return; }
    if (empty && !poll && !place) { onClose(); return; }
    Alert.alert(t('Hikâyeden vazgeçilsin mi?'), t('Hazırladığın hikâye silinir.'), [{ text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: onClose }]);
  };
  async function share() {
    if (busy) return;
    if (empty && !poll) { haptics.warning(); Alert.alert(t('Hikâyen henüz boş'), t('Bir fotoğraf ekle ya da ekrana dokunup yaz.')); return; }
    setBusy('share');
    try {
      const scale = Platform.OS === 'ios' ? PixelRatio.get() : 1;
      const uri = await captureRef(canvas, { format: 'jpg', quality: 0.92, width: 1080 / scale, height: 1920 / scale, result: 'tmpfile' });
      onShare({ photoUri: uri.startsWith('file://') ? uri : 'file://' + uri, aspect: RATIO, place, poll, friendsOnly, words: items.filter((item) => item.kind === 'text').map((item) => item.text).join('\n').slice(0, 1_000) });
    } catch {
      Alert.alert(t('Hikâye hazırlanamadı'), t('Tekrar dene.'));
      setBusy(undefined);
    }
  }

  return <Modal visible statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={leave}>
    <StatusBar style="light" />
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View ref={stage} collapsable={false} style={[styles.board, board]} {...pan.panHandlers}>
        {/* Fotoğrafa işlenen kısım: köşeleri düz kalsın diye yuvarlama dıştaki kutuda. */}
        <View ref={canvas} collapsable={false} style={[styles.canvas, board]}>
          {photo ? <Image source={{ uri: photo.uri }} blurRadius={28} resizeMode="cover" fadeDuration={0} style={[styles.cover, styles.soft]} /> : <LinearGradient colors={[...backgrounds[paint]]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />}
          {photo && fit ? <Moved body={photoBody} board={board} size={fit}><Image source={{ uri: photo.uri }} resizeMode="cover" fadeDuration={0} style={{ width: fit.width, height: fit.height }} /></Moved> : null}
          {items.map((item) => <Moved key={item.id} body={bodyOf(item.id)} board={board}>
            {item.kind === 'emoji' ? <Text allowFontScaling={false} style={styles.sticker}>{item.text}</Text> : <Words item={item} max={wide - 36} />}
          </Moved>)}
        </View>
        {guide ? <View pointerEvents="none" style={styles.guide} /> : null}
        {empty && !poll && !panel ? <View pointerEvents="none" style={styles.hint}><Text style={styles.hintText}>{t('Dokun ve yaz')}</Text><Text style={styles.hintNote}>{t('ya da aşağıdan bir fotoğraf ekle')}</Text></View> : null}
        {place ? <View pointerEvents="none" style={[styles.place, { maxWidth: wide * 0.82 }]}><Ionicons name="location" size={15} color="#FFFFFF" /><Text numberOfLines={1} style={styles.placeText}>{place.name}</Text></View> : null}
        {poll ? <View pointerEvents="none" style={styles.poll}><StoryPollCard poll={{ ...poll, choice: null }} width={Math.min(330, wide - 48)} /></View> : null}
        {moving ? <View pointerEvents="none" style={[styles.bin, overBin && styles.binOn]}><Ionicons name="trash-outline" size={overBin ? 30 : 24} color="#FFFFFF" /></View> : null}
      </View>
      {moving || panel === 'text' ? null : <View pointerEvents="box-none" style={[styles.tools, { top: insets.top + 16, width: wide }]}>
        <Tool icon="close" label={t('Kapat')} onPress={leave} />
        <View style={styles.flex} />
        <View style={styles.toolColumn}>
          <Tool icon="text" label={t('Yazı ekle')} onPress={() => openText()} />
          <Tool icon="happy-outline" label={t('Çıkartma ekle')} onPress={() => setPanel('emoji')} />
          <Tool icon="location-outline" label={t('Konum ekle')} on={Boolean(place)} onPress={() => setPanel('place')} />
          {audience ? <Tool icon="stats-chart-outline" label={t('Anket ekle')} on={Boolean(poll)} onPress={() => setPanel('poll')} /> : null}
          {photo ? <Tool icon="image-outline" label={t('Fotoğrafı kaldır')} onPress={() => setPhoto(undefined)} slash /> : null}
        </View>
      </View>}
      {!photo && !moving && !panel ? <View pointerEvents="box-none" style={[styles.paints, { top: insets.top + 8 + tall - 58 }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.paintRow}>
          {backgrounds.map((colors, index) => <Pressable key={index} accessibilityRole="button" accessibilityLabel={t('Zemin rengi {n}', { n: index + 1 })} accessibilityState={{ selected: paint === index }} onPress={() => { haptics.selection(); setPaint(index); }}>
            <LinearGradient colors={[...colors]} style={[styles.paint, paint === index && styles.paintOn]} />
          </Pressable>)}
        </ScrollView>
      </View> : null}
      <View style={[styles.footer, { width: Math.max(Math.min(width, 520), wide) }]}>
        <RoundAction icon="images-outline" label={t('Galeriden seç')} onPress={() => { void pick(false); }} />
        <RoundAction icon="camera-outline" label={t('Fotoğraf çek')} onPress={() => { void pick(true); }} />
        {audience ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kimler görsün?') + ' ' + t(friendsOnly ? 'Arkadaşlar' : 'Herkes')} onPress={() => { haptics.selection(); setFriendsOnly(!friendsOnly); }} style={({ pressed }) => [styles.audience, pressed && styles.pressed]}>
          <Ionicons name={friendsOnly ? 'people' : 'earth'} size={18} color="#FFFFFF" /><Text numberOfLines={1} style={styles.audienceText}>{t(friendsOnly ? 'Arkadaşlar' : 'Herkes')}</Text>
          <Ionicons name="swap-vertical" size={14} color="#B9C5DA" />
        </Pressable> : <View style={styles.flex} />}
        <Pressable accessibilityRole="button" disabled={Boolean(busy)} onPress={() => { void share(); }} style={({ pressed }) => [styles.share, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={styles.shareText}>{t('Paylaş')}</Text><Ionicons name="arrow-forward" size={19} color="#FFFFFF" /></>}
        </Pressable>
      </View>
      {panel === 'text' && editing ? <TextPanel item={editing} max={wide - 36} onDone={saveText} /> : null}
      {panel === 'emoji' ? <Drawer title={t('Çıkartmalar')} onClose={() => setPanel(undefined)}>
        <ScrollView contentContainerStyle={styles.emojis}>{stickers.map((emoji) => <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={emoji} onPress={() => { setPanel(undefined); add({ kind: 'emoji', text: emoji, look: 'plain', color: '#FFFFFF', filled: false }); }}
          style={({ pressed }) => [styles.emoji, pressed && styles.pressed]}><Text allowFontScaling={false} style={styles.emojiText}>{emoji}</Text></Pressable>)}</ScrollView>
      </Drawer> : null}
      {panel === 'place' ? <Drawer title={t('Konum ekle')} tall onClose={() => setPanel(undefined)}>
        <StoryPlacePicker onPick={(next) => { Keyboard.dismiss(); haptics.light(); setPlace(next); setPanel(undefined); }} onClear={place ? () => { setPlace(undefined); setPanel(undefined); } : undefined} />
      </Drawer> : null}
      {panel === 'poll' ? <Drawer title={t('Anket')} tall onClose={() => setPanel(undefined)}>
        <PollForm initial={poll} onDone={(next) => { Keyboard.dismiss(); haptics.light(); setPoll(next); setPanel(undefined); }} />
      </Drawer> : null}
    </View>
  </Modal>;
}

function Moved({ body: at, board, size, children }: { body: Body; board: { width: number; height: number }; size?: { width: number; height: number }; children: React.ReactNode }) {
  return <View pointerEvents="none" style={[styles.layer, board]}>
    <Animated.View onLayout={({ nativeEvent: { layout } }) => { at.w = layout.width; at.h = layout.height; }}
      style={[size, { transform: [{ translateX: at.x }, { translateY: at.y }, { scale: at.s }, { rotate: at.r.interpolate({ inputRange: [-100, 100], outputRange: ['-100rad', '100rad'] }) }] }]}>{children}</Animated.View>
  </View>;
}
function Words({ item, max }: { item: Item; max: number }) {
  return <View style={[styles.words, { maxWidth: max }, item.filled && { backgroundColor: pin(item.color) }]}>
    <Text allowFontScaling={false} style={[styles.wordsText, lookOf(item.look), { color: pin(item.filled ? onFill(item.color) : item.color) }, !item.filled && styles.shadow]}>{item.text}</Text>
  </View>;
}
function Tool({ icon, label, onPress, on, slash }: { icon: IconName; label: string; onPress: () => void; on?: boolean; slash?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={4} onPress={onPress} style={({ pressed }) => [styles.tool, on && styles.toolOn, pressed && styles.pressed]}>
    <Ionicons name={icon} size={23} color="#FFFFFF" />
    {slash ? <View style={styles.slash} /> : null}
  </Pressable>;
}
function RoundAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.round, pressed && styles.pressed]}><Ionicons name={icon} size={24} color="#FFFFFF" /></Pressable>;
}

/** Yazı ekranı: yazarken nasıl görüneceği belli olur; tür, renk ve zemin klavyenin üstünde. */
function TextPanel({ item, max, onDone }: { item: Item; max: number; onDone: (item: Item | undefined) => void }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(item);
  const column = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(column);
  const ink = pin(draft.filled ? onFill(draft.color) : draft.color);
  return <View ref={column} collapsable={false} style={[styles.sheetBack, { paddingTop: insets.top + 8, paddingBottom: Math.max(lift, insets.bottom) + 10 }]}>
    <View style={styles.textTop}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Yazı türünü değiştir')} onPress={() => { haptics.selection(); setDraft((now) => ({ ...now, look: looks[(looks.findIndex(({ id }) => id === now.look) + 1) % looks.length].id })); }} style={styles.pill}><Text style={[styles.pillText, lookOf(draft.look)]}>Aa</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Yazının zemini')} accessibilityState={{ selected: draft.filled }} onPress={() => { haptics.selection(); setDraft((now) => ({ ...now, filled: !now.filled })); }} style={[styles.pill, draft.filled && styles.pillOn]}>
        <Ionicons name="square" size={18} color={draft.filled ? pin('#0E1626') : '#FFFFFF'} />
      </Pressable>
      <View style={styles.flex} />
      <Pressable accessibilityRole="button" onPress={() => { Keyboard.dismiss(); onDone(draft); }} style={styles.done}><Text style={styles.doneText}>{t('Bitti')}</Text></Pressable>
    </View>
    <Pressable accessible={false} onPress={() => { Keyboard.dismiss(); onDone(draft); }} style={styles.textArea}>
      <View style={[styles.words, { maxWidth: max }, draft.filled && { backgroundColor: pin(draft.color) }]}>
        <TextInput autoFocus multiline value={draft.text} onChangeText={(text) => setDraft((now) => ({ ...now, text }))} maxLength={180} allowFontScaling={false} accessibilityLabel={t('Hikâye yazısı')} placeholder={t('Bir şey yaz')} placeholderTextColor={pin('#FFFFFF8F')}
          selectionColor={pin('#38B6F2')} keyboardAppearance="dark" scrollEnabled={false} style={[styles.wordsText, styles.wordsInput, lookOf(draft.look), { color: ink }]} />
      </View>
    </Pressable>
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.inkBar} contentContainerStyle={styles.inkRow}>
      {inks.map((color) => <Pressable key={color} accessibilityRole="button" accessibilityLabel={t('Yazı rengi {n}', { n: inks.indexOf(color) + 1 })} accessibilityState={{ selected: draft.color === color }} onPress={() => { haptics.selection(); setDraft((now) => ({ ...now, color })); }}
        style={[styles.ink, { backgroundColor: pin(color) }, draft.color === color && styles.inkOn]} />)}
    </ScrollView>
  </View>;
}

function PollForm({ initial, onDone }: { initial?: NewPoll; onDone: (poll: NewPoll | undefined) => void }) {
  const [question, setQuestion] = useState(initial?.question ?? '');
  const [options, setOptions] = useState(initial?.options ?? [t('Evet'), t('Hayır')]);
  const clean = options.map((option) => option.trim()).filter(Boolean);
  const ready = Boolean(question.trim()) && clean.length >= 2 && new Set(clean).size === clean.length;
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
    <TextInput autoFocus={!initial} value={question} onChangeText={setQuestion} maxLength={80} placeholder={t('Bir soru sor')} placeholderTextColor={pin('#8FA1BF')} accessibilityLabel={t('Anket sorusu')} keyboardAppearance="dark" selectionColor={pin('#38B6F2')} style={[styles.field, styles.question]} />
    {options.map((option, index) => <View key={index} style={styles.optionRow}>
      <TextInput value={option} onChangeText={(text) => setOptions((list) => list.map((item, at) => at === index ? text : item))} maxLength={28} placeholder={t('Seçenek {n}', { n: index + 1 })} placeholderTextColor={pin('#8FA1BF')}
        accessibilityLabel={t('Seçenek {n}', { n: index + 1 })} keyboardAppearance="dark" selectionColor={pin('#38B6F2')} style={[styles.field, styles.flex]} />
      {options.length > 2 ? <Pressable accessibilityRole="button" accessibilityLabel={t('Seçeneği kaldır')} hitSlop={8} onPress={() => setOptions((list) => list.filter((_, at) => at !== index))} style={styles.minus}><Ionicons name="remove-circle-outline" size={24} color="#B9C5DA" /></Pressable> : null}
    </View>)}
    {options.length < 4 ? <Pressable accessibilityRole="button" onPress={() => setOptions((list) => [...list, ''])} style={({ pressed }) => [styles.more, pressed && styles.pressed]}><Ionicons name="add" size={20} color={pin('#5CC2FF')} /><Text style={styles.moreText}>{t('Seçenek ekle')}</Text></Pressable> : null}
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => onDone({ question: question.trim(), options: clean })} style={({ pressed }) => [styles.share, styles.wide, !ready && styles.off, pressed && styles.pressed]}>
      <Text style={styles.shareText}>{t('Anketi ekle')}</Text>
    </Pressable>
    {initial ? <Pressable accessibilityRole="button" onPress={() => onDone(undefined)} style={styles.more}><Text style={styles.removeText}>{t('Anketi kaldır')}</Text></Pressable> : null}
  </ScrollView>;
}

/** Düzenleyicinin alttan açılan paneli. */
function Drawer({ title, tall, onClose, children }: { title: string; tall?: boolean; onClose: () => void; children: React.ReactNode }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const column = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(column);
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.spring(rise, { toValue: 1, ...springs.enter, useNativeDriver: true, isInteraction: false }).start(); }, [rise]);
  const size = tall ? height - insets.top - 60 : Math.min(420, height * 0.55);
  return <View ref={column} collapsable={false} style={styles.drawerBack}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={() => { Keyboard.dismiss(); onClose(); }} style={StyleSheet.absoluteFill} />
    <Animated.View style={[styles.drawer, { height: Math.min(size, height - insets.top - 20 - lift), marginBottom: lift, paddingBottom: lift ? 6 : insets.bottom, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [size, 0], extrapolateRight: 'clamp' }) }] }]}>
      <View style={styles.drawerHead}><Text accessibilityRole="header" style={styles.drawerTitle}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} hitSlop={8} onPress={() => { Keyboard.dismiss(); onClose(); }} style={styles.drawerClose}><Ionicons name="close" size={24} color="#FFFFFF" /></Pressable>
      </View>
      <View style={styles.flex}>{children}</View>
    </Animated.View>
  </View>;
}

const styles = PinnedStyles.create({
  screen: { flex: 1, alignItems: 'center', backgroundColor: '#05070D' },
  flex: { flex: 1, minWidth: 0 },
  board: { overflow: 'hidden', borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#10182A' },
  canvas: { overflow: 'hidden', backgroundColor: '#10182A' },
  cover: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  soft: { opacity: 0.6 },
  layer: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  words: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 13, borderCurve: 'continuous' },
  wordsText: { fontSize: 31, lineHeight: 39, textAlign: 'center' },
  wordsInput: { minWidth: 160, padding: 0 },
  shadow: { textShadowColor: '#00000073', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 },
  sticker: { fontSize: 74, lineHeight: 92 },
  guide: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, backgroundColor: '#5CC2FF' },
  hint: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 6 },
  hintText: { color: '#FFFFFFE6', fontSize: 30, lineHeight: 37, fontWeight: '800', letterSpacing: -0.5 },
  hintNote: { color: '#FFFFFFB3', fontSize: 16, lineHeight: 22, textAlign: 'center', paddingHorizontal: 30 },
  place: { position: 'absolute', top: 66, start: 11, minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 17, backgroundColor: '#0A122699' },
  placeText: { flexShrink: 1, color: '#FFFFFF', fontSize: 14.5, lineHeight: 19, fontWeight: '700' },
  poll: { position: 'absolute', left: 0, right: 0, bottom: 36, alignItems: 'center' },
  bin: { position: 'absolute', bottom: 22, alignSelf: 'center', width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A1226CC', borderWidth: 1.5, borderColor: '#FFFFFF99' },
  binOn: { backgroundColor: '#E03A55', borderColor: '#FFFFFF', transform: [{ scale: 1.18 }] },
  tools: { position: 'absolute', flexDirection: 'row', paddingHorizontal: 9 },
  toolColumn: { gap: 9 },
  tool: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A122694' },
  toolOn: { backgroundColor: '#1D7FE0' },
  slash: { position: 'absolute', width: 30, height: 2.5, borderRadius: 2, backgroundColor: '#FFFFFF', transform: [{ rotate: '-45deg' }] },
  paints: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  paintRow: { gap: 10, paddingHorizontal: 18, paddingVertical: 4 },
  paint: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#FFFFFF80' },
  paintOn: { borderWidth: 3.5, borderColor: '#FFFFFF' },
  footer: { height: 70, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, paddingTop: 10 },
  round: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#22304A' },
  audience: { flex: 1, minWidth: 0, height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 25, backgroundColor: '#22304A' },
  audienceText: { flexShrink: 1, color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '700' },
  share: { minWidth: 112, height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 18, borderRadius: 25, backgroundColor: '#1D7FE0' },
  shareText: { color: '#FFFFFF', fontSize: 16.5, lineHeight: 22, fontWeight: '800' },
  sheetBack: { ...StyleSheet.absoluteFill, backgroundColor: '#05070DD9' },
  textTop: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14 },
  pill: { width: 52, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF2B' },
  pillOn: { backgroundColor: '#FFFFFF' },
  pillText: { color: '#FFFFFF', fontSize: 19, lineHeight: 25 },
  done: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  doneText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  textArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  inkBar: { flexGrow: 0 },
  inkRow: { flexGrow: 1, justifyContent: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 6 },
  ink: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
  inkOn: { transform: [{ scale: 1.25 }] },
  drawerBack: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', backgroundColor: '#00000080' },
  drawer: { alignSelf: 'center', width: '100%', maxWidth: 560, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous', backgroundColor: '#121B2D' },
  drawerHead: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingStart: 20, paddingEnd: 8 },
  drawerTitle: { flex: 1, color: '#FFFFFF', fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  drawerClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  emojis: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingHorizontal: 10, paddingBottom: 20 },
  emoji: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 36, lineHeight: 46 },
  form: { gap: 10, paddingHorizontal: 18, paddingBottom: 24 },
  field: { minHeight: 50, paddingHorizontal: 16, borderRadius: 17, borderCurve: 'continuous', backgroundColor: '#22304A', color: '#FFFFFF', fontSize: 16.5 },
  question: { minHeight: 56, fontSize: 18, fontWeight: '700' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  minus: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  more: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  moreText: { color: '#5CC2FF', fontSize: 16, fontWeight: '700' },
  removeText: { color: '#FF8A98', fontSize: 16, fontWeight: '700' },
  wide: { alignSelf: 'stretch', marginTop: 6 },
  off: { opacity: 0.4 },
  pressed: { opacity: 0.62 },
});
