import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, I18nManager, Image, PanResponder, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { pin } from '../../../appearance/darkColors';
import { t, tx } from '../../../i18n';
import { clock } from '../../../i18n/dates';
import type { IconName } from '../../../icons';
import { haptics } from '../../../services/haptics';
import { parseOrvianLink } from '../../../services/incomingLinks';
import { knownChatPhoto, loadChatPhoto, storyPhotoUri } from '../../../services/social/messages';
import type { FriendMessage, MessageQuote, MessageStory } from '../../../services/social/messages';
import { emojiOnly, highlightParts, sharedPage, sharedSpot, splitLinks } from '../../../services/social/messageText';
import type { SharedSpot } from '../../../services/social/messageText';
import { voiceTime } from '../../../services/social/voice';
import type { VoiceTrack } from '../../../services/social/voice';
import { Pressable } from '../../Pressable';
import { PageCard, SpotCard } from './Cards';
import { chat, parts } from './ChatParts';
import { waitingFile } from './outbox';
import type { Waiting } from './outbox';
import { VoiceMessage } from './VoiceMessage';

/** Mesajın tek satırlık hâli: alıntı, menü ve sohbet listesi için. */
export function messageSummary(message: { text: string; photo?: unknown; voice?: { ms: number }; voiceMs?: number; unsent?: boolean }) {
  if (message.unsent) return t('Bu mesaj geri alındı');
  const ms = message.voice?.ms ?? message.voiceMs;
  if (ms) return '🎤 ' + t('Sesli mesaj') + ' · ' + voiceTime(ms);
  if (message.photo) return '📷 ' + (message.text || t('Fotoğraf'));
  const spot = sharedSpot(message.text, parseOrvianLink);
  if (spot?.name) return (spot.note ? spot.note + ' ' : '') + (spot.kind === 'route' ? '🧭 ' : '📍 ') + spot.name;
  const page = sharedPage(message.text, parseOrvianLink);
  if (page) return (page.note ? page.note + ' ' : '') + (page.kind === 'post' ? '🖼️ ' + t('Gönderi') : '👤 @' + page.handle);
  return message.text;
}

export type BubbleStatus = 'sending' | 'waiting' | 'failed' | 'sent' | 'seen';
/** Mesaj satırı; `album`: art arda gelen açıklamasız fotoğraflar tek ızgarada (eskiden yeniye). */
export type BubbleItem = { message: FriendMessage; waiting?: Waiting };
/** Bütün balonların ortak işlemleri. Nesne hiç değişmez: bir mesaj gelince öbür balonlar yeniden çizilmez. */
export type BubbleActions = {
  heart: (message: FriendMessage) => void; reply: (message: FriendMessage) => void; menu: (item: BubbleItem) => void; retry: (clientId: string) => void;
  jump: (messageId: string) => void; photo: (messageId: string) => void; link: (url: string) => void; directions: (spot: SharedSpot) => void;
  track: (item: BubbleItem) => VoiceTrack; shown: (key: string) => void;
};
type BubbleProps = {
  id: string; message: FriendMessage; waiting?: Waiting; album?: BubbleItem[]; mine: boolean; day?: string; unread?: boolean; joinsOlder: boolean; joinsNewer: boolean;
  status?: BubbleStatus; /** Bırakılan tepkiler, bitişik ("❤️👍"); `count` kişi sayısı. */ marks?: string; markCount?: number;
  animate: boolean; flash: number; highlight?: string; bearer?: string; friendId: string; friendName: string; actions: BubbleActions;
};

const SWIPE = 58;
/** Yanıtlamak için okuma yönünde kaydırılır: Arapçada sola. */
const forward = I18nManager.isRTL ? -1 : 1;
const ticks: Record<BubbleStatus, IconName> = { sending: 'time-outline', waiting: 'time-outline', failed: 'alert-circle', sent: 'checkmark', seen: 'checkmark-done' };
const statusName = (status: BubbleStatus) => status === 'sending' ? t('Gönderiliyor…') : status === 'waiting' ? t('Bağlantı bekleniyor') : status === 'failed' ? t('Gönderilmedi') : status === 'seen' ? t('Görüldü') : t('Gönderildi');

export const MessageBubble = memo(function MessageBubble({ id, message, waiting, album, mine, day, unread, joinsOlder, joinsNewer, status, marks, markCount = 0, animate, flash, highlight,
  bearer, friendId, friendName, actions }: BubbleProps) {
  const [enter] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) return;
    Animated.spring(enter, { toValue: 1, damping: 15, stiffness: 240, mass: 0.7, useNativeDriver: true }).start(() => actions.shown(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [glow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!flash) return;
    glow.setValue(1);
    Animated.timing(glow, { toValue: 0, delay: 600, duration: 700, useNativeDriver: true }).start();
  }, [flash, glow]);

  const live = !waiting && !message.unsent;
  const failed = status === 'failed';
  // Kaydır: yanıtla. Eşiği geçince bir kez titreşir; bırakınca baloncuk yerine yaylanır.
  const reply = useRef<(() => void) | undefined>(undefined);
  reply.current = live ? () => actions.reply(message) : undefined;
  const armed = useRef(false);
  const [drag] = useState(() => new Animated.Value(0));
  const [pan] = useState(() => {
    const settle = () => { Animated.spring(drag, { toValue: 0, damping: 20, stiffness: 260, useNativeDriver: true }).start(); };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, move) => Boolean(reply.current) && move.dx * forward > 12 && Math.abs(move.dy) < move.dx * forward * 0.55,
      onPanResponderMove: (_event, move) => {
        const x = Math.max(0, move.dx * forward - 12);
        drag.setValue(x < SWIPE ? x : SWIPE + (x - SWIPE) * 0.25);
        if (x >= SWIPE !== armed.current) { armed.current = x >= SWIPE; if (armed.current) haptics.light(); }
      },
      onPanResponderRelease: () => { const go = armed.current; armed.current = false; settle(); if (go) reply.current?.(); },
      onPanResponderTerminate: () => { armed.current = false; settle(); },
    });
  });

  const lastTap = useRef(0);
  function tap() {
    if (failed && waiting) { actions.retry(waiting.clientId); return; }
    const now = Date.now();
    if (live && now - lastTap.current < 300) { lastTap.current = 0; actions.heart(message); return; }
    lastTap.current = now;
  }
  const canMenu = live || waiting?.status === 'failed' || waiting?.status === 'waiting';
  const menu = canMenu ? () => { haptics.medium(); actions.menu({ message, waiting }); } : undefined;
  const plainText = !message.photo && !message.voice && !message.unsent;
  const spot = useMemo(() => plainText ? sharedSpot(message.text, parseOrvianLink) : undefined, [message.text, plainText]);
  const page = useMemo(() => plainText && !spot ? sharedPage(message.text, parseOrvianLink) : undefined, [message.text, plainText, spot]);
  const card = Boolean(spot || page);
  const text = spot ? spot.note : page ? page.note : message.text;
  const big = plainText && !message.replyTo && !message.story && !card && emojiOnly(text);
  const photo = Boolean(message.photo || album);
  const time = clock(new Date(message.createdAt));
  const metaText = (message.edited ? t('düzenlendi') + ' ' : '') + time;
  // Saat, metnin son satırına sığarsa yanında durur: metnin sonuna aynı genişlikte görünmez bir parça eklenir.
  const inline = Boolean(text) && !big && !message.unsent && !message.voice;
  const over = photo && !text;
  const label = (mine ? t('Sen') : friendName) + ': ' + (album ? '📷 ' + t('{n} fotoğraf', { n: album.length }) : messageSummary(message)) + ', ' + time + (status ? ', ' + statusName(status) : '');
  const meta = <Meta text={metaText} status={status} tone={over ? 'photo' : mine && !big && !message.unsent ? 'light' : 'dark'}
    style={over ? styles.metaOver : inline ? styles.metaInline : message.voice ? styles.metaVoice : styles.metaRow} />;
  const badge = marks ? <ReactionBadge marks={marks} count={markCount} /> : null;
  const glowing = <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { opacity: glow }]} />;
  return <View {...pan.panHandlers}>
    {day ? <Text style={styles.date}>{tx(day)}</Text> : null}
    {unread ? <View style={styles.unread}><View style={styles.unreadLine} /><Text style={styles.unreadText}>{t('Yeni mesajlar')}</Text><View style={styles.unreadLine} /></View> : null}
    {live ? <Animated.View pointerEvents="none" style={[styles.replyMark, { opacity: drag.interpolate({ inputRange: [10, SWIPE], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [{ scale: drag.interpolate({ inputRange: [10, SWIPE], outputRange: [0.5, 1], extrapolate: 'clamp' }) }] }]}>
      <Ionicons name="arrow-undo" size={17} color={chat.accent} />
    </Animated.View> : null}
    <Animated.View style={[mine ? styles.mineRow : styles.theirsRow, joinsNewer ? styles.grouped : styles.groupEnd, marks ? styles.reactionSpace : null, {
      opacity: enter,
      transform: [
        { translateX: Animated.multiply(drag, forward) },
        { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
      ],
    }]}>
      {album ? <View accessibilityLabel={label} style={[styles.bubble, mine ? styles.mine : styles.theirs, styles.withPhoto, joinsOlder && (mine ? styles.mineJoinTop : styles.theirsJoinTop)]}>
        <Album items={album} friendId={friendId} bearer={bearer} actions={actions} />
        {meta}{badge}{glowing}
      </View> : <Pressable onPress={tap} onLongPress={menu} delayLongPress={280}
        accessibilityLabel={label} accessibilityHint={live ? t('Çift dokun: kalp bırak. Basılı tut: seçenekler. Kaydır: yanıtla.') : undefined}
        style={[styles.bubble, mine ? styles.mine : styles.theirs, photo && styles.withPhoto, card && styles.withCard,
          joinsOlder && (mine ? styles.mineJoinTop : styles.theirsJoinTop), joinsNewer && (mine ? styles.mineJoinBottom : styles.theirsJoinBottom),
          big && styles.big, message.unsent && styles.unsent, (status === 'sending' || status === 'waiting') && !card && styles.pending, failed && !big && styles.failed]}>
        {message.replyTo ? <Quote quote={message.replyTo} mine={mine} name={message.replyTo.senderId === friendId ? friendName : t('Sen')} onPress={() => actions.jump(message.replyTo!.id)} /> : null}
        {message.story && !message.unsent ? <StoryQuote story={message.story} mine={mine} /> : null}
        {message.photo ? <ChatPhoto item={{ message, waiting }} friendId={friendId} bearer={bearer} actions={actions} style={{ aspectRatio: Math.max(0.78, Math.min(1.7, message.photo.width / message.photo.height)) }} /> : null}
        {message.voice ? <VoiceMessage track={actions.track({ message, waiting })} wave={message.voice.wave} light={mine} onMenu={menu} /> : null}
        {spot ? <SpotCard spot={spot} onOpen={actions.link} onDirections={actions.directions} onMenu={menu} /> : null}
        {page ? <PageCard page={page} onOpen={actions.link} onMenu={menu} /> : null}
        {message.unsent ? <View style={styles.unsentRow}><Ionicons name="ban-outline" size={15} color={chat.muted} /><Text style={styles.unsentText}>{t('Bu mesaj geri alındı')}</Text></View>
          : text ? <Text style={[styles.body, mine && styles.mineBody, (photo || card) && styles.caption, big && styles.bigText]}>
            {big ? text : splitLinks(text).map((part, index) => part.url
              ? <Text key={index} accessibilityRole="link" style={[styles.linkText, mine && styles.linkMine]} onPress={() => actions.link(part.url!)} onLongPress={menu}>{part.text}</Text>
              : highlight ? highlightParts(part.text, highlight).map((piece, at) => piece.hit ? <Text key={index + '-' + at} style={styles.hit}>{piece.text}</Text> : piece.text) : part.text)}
            {inline ? <Text style={styles.metaSpace}>{' \u00A0\u00A0' + (status ? '\u00A0\u00A0\u00A0\u00A0\u00A0' : '') + metaText.replace(/ /g, '\u00A0')}</Text> : null}
          </Text> : null}
        {message.unsent && joinsNewer ? null : meta}
        {badge}{glowing}
      </Pressable>}
    </Animated.View>
    {failed ? <Text accessibilityRole="button" onPress={() => { if (waiting) actions.retry(waiting.clientId); }} style={[styles.status, styles.statusFailed]}>{t('Gönderilmedi · Tekrar dene')}</Text>
      : status === 'waiting' && !joinsNewer ? <Text style={styles.status}>{t('Bağlantı bekleniyor')}</Text> : null}
  </View>;
});

/** Saat, "düzenlendi" ve kendi mesajlarımda durum: saat, tek tik gitti, çift tik görüldü. */
function Meta({ text, status, tone, style }: { text: string; status?: BubbleStatus; tone: 'light' | 'dark' | 'photo'; style: StyleProp<ViewStyle> }) {
  const color = tone === 'dark' ? chat.muted : tone === 'light' ? '#FFFFFFC4' : '#FFFFFF';
  return <View pointerEvents="none" style={[styles.meta, style]}>
    <Text style={[styles.metaText, { color }]}>{text}</Text>
    {status ? <Ionicons name={ticks[status]} size={14} color={status === 'seen' ? tone === 'dark' ? chat.accent : '#8FE8FF' : color} /> : null}
  </View>;
}

/** Hikâyeye yazılmış yanıtın üstünde hikâyenin küçük resmi; süresi geçtiyse yalnız yazısı. */
function StoryQuote({ story, mine }: { story: MessageStory; mine: boolean }) {
  const uri = storyPhotoUri(story);
  return <View style={styles.story}>
    <Text style={[styles.storyNote, mine && styles.quoteTextMine]}>{mine ? t('Hikâyesine yanıt verdin') : t('Hikâyene yanıt verdi')}</Text>
    {uri ? <Image source={{ uri }} style={styles.storyPhoto} accessible={false} /> : null}
  </View>;
}

/** Yanıtlanan mesaj; dokununca sohbette ona gidilir. */
function Quote({ quote, mine, name, onPress }: { quote: MessageQuote; mine: boolean; name: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Yanıtlanan mesaja git')} onPress={onPress} style={[styles.quote, mine && styles.quoteMine]}>
    <View style={[styles.quoteBar, mine && styles.quoteBarMine]} />
    <View style={styles.quoteCopy}>
      <Text style={[styles.quoteName, mine && styles.mineBody]} numberOfLines={1}>{name}</Text>
      <Text style={[styles.quoteText, mine && styles.quoteTextMine]} numberOfLines={2}>{messageSummary(quote)}</Text>
    </View>
  </Pressable>;
}

/** Baloncuğun köşesindeki tepkiler: belirirken yaylanır. */
function ReactionBadge({ marks, count }: { marks: string; count: number }) {
  const [pop] = useState(() => new Animated.Value(0));
  useEffect(() => {
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, damping: 9, stiffness: 300, mass: 0.6, useNativeDriver: true }).start();
  }, [marks, pop]);
  return <Animated.View accessible accessibilityLabel={t('Tepkiler') + ': ' + marks} style={[styles.reaction, { transform: [{ scale: pop }] }]}>
    <Text style={styles.reactionText} allowFontScaling={false}>{marks}</Text>
    {count > 1 ? <Text style={styles.reactionCount} allowFontScaling={false}>{count}</Text> : null}
  </Animated.View>;
}

/** Fotoğraf kutusu: gönderilirken telefondaki dosya, sonra sunucudan inen. */
function ChatPhoto({ item, friendId, bearer, actions, style, extra = 0 }: { item: BubbleItem; friendId: string; bearer?: string; actions: BubbleActions; style: StyleProp<ViewStyle>; extra?: number }) {
  const { message, waiting } = item;
  const local = waiting?.photo ? waitingFile(waiting.photo.file) : undefined;
  const [loaded, setLoaded] = useState(() => knownChatPhoto(message.id));
  const [broken, setBroken] = useState(false);
  const [retry, setRetry] = useState(0);
  const uri = local ?? loaded;
  useEffect(() => {
    if (local || loaded || !bearer) return undefined;
    let current = true;
    void loadChatPhoto(friendId, message.id, bearer).then((file) => { if (current) setLoaded(file); }).catch(() => { if (current) setBroken(true); });
    return () => { current = false; };
  }, [bearer, friendId, loaded, local, message.id, retry]);
  const again = () => { setLoaded(undefined); setBroken(false); setRetry((value) => value + 1); };
  const hold = !waiting || waiting.status !== 'sending' ? () => { haptics.medium(); actions.menu(item); } : undefined;
  const failed = waiting?.status === 'failed';
  return <Pressable accessibilityRole={uri || broken ? 'button' : 'image'} accessibilityLabel={failed ? t('Tekrar gönder') : broken ? t('Fotoğrafı yeniden yükle') : uri ? t('Fotoğrafı büyüt') : t('Sohbet fotoğrafı')}
    onPress={failed ? () => actions.retry(waiting.clientId) : broken ? again : uri && !waiting ? () => actions.photo(message.id) : undefined} onLongPress={hold} delayLongPress={280}
    style={({ pressed }) => [styles.photo, style, pressed && parts.pressed]}>
    {uri && !broken ? <Image accessible={false} source={{ uri }} style={styles.photoImage} resizeMode="cover" resizeMethod="resize" fadeDuration={0} onError={() => setBroken(true)} />
      : broken ? <><Ionicons name="refresh-outline" size={25} color={chat.accent} /><Text style={parts.link}>{t('Tekrar yükle')}</Text></>
        : bearer ? <ActivityIndicator color={chat.accent} /> : <Ionicons name="image-outline" size={25} color={chat.accent} />}
    {waiting ? <View style={styles.photoBusy}>{failed ? <Ionicons name="refresh" size={24} color="#FFFFFF" /> : <ActivityIndicator color="#FFFFFF" />}</View> : null}
    {extra ? <View style={styles.photoBusy}><Text style={styles.extra}>+{extra}</Text></View> : null}
  </Pressable>;
}

const ALBUM_SHOWN = 4;
/** Art arda gelen fotoğraflar: iki sütunlu ızgara; dörtten fazlası son karede "+N". */
function Album({ items, friendId, bearer, actions }: { items: BubbleItem[]; friendId: string; bearer?: string; actions: BubbleActions }) {
  const shown = items.slice(0, ALBUM_SHOWN);
  return <View style={styles.album}>
    {shown.map((item, index) => <ChatPhoto key={item.waiting?.clientId ?? item.message.id} item={item} friendId={friendId} bearer={bearer} actions={actions}
      extra={index === ALBUM_SHOWN - 1 ? items.length - ALBUM_SHOWN : 0} style={shown.length === 3 && index === 0 ? styles.albumWide : styles.albumTile} />)}
  </View>;
}

const styles = StyleSheet.create({
  date: { color: chat.muted, backgroundColor: '#F0EAEF', alignSelf: 'center', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 4,
    overflow: 'hidden', fontSize: 12, textAlign: 'center', fontWeight: '700', marginTop: 6, marginBottom: 11 },
  unread: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 11 },
  unreadLine: { flex: 1, height: 1, backgroundColor: '#D5C6F2' },
  unreadText: { color: chat.accent, fontSize: 12, fontWeight: '800' },
  replyMark: { position: 'absolute', start: 2, bottom: 14, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E6DAFC' },
  bubble: { maxWidth: '82%', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, borderCurve: 'continuous', gap: 3 },
  mineRow: { alignItems: 'flex-end' },
  theirsRow: { alignItems: 'flex-start' },
  grouped: { marginBottom: 2 },
  groupEnd: { marginBottom: 10 },
  mine: { backgroundColor: chat.accent, experimental_backgroundImage: 'linear-gradient(160deg, #6E4BD6 0%, #5939BD 55%, #4D2FAB 100%)', borderBottomEndRadius: 6 },
  theirs: { backgroundColor: '#FFFFFF', borderColor: '#ECE4E1', borderWidth: StyleSheet.hairlineWidth, borderBottomStartRadius: 6 },
  mineJoinTop: { borderTopEndRadius: 7 },
  mineJoinBottom: { borderBottomEndRadius: 7 },
  theirsJoinTop: { borderTopStartRadius: 7 },
  theirsJoinBottom: { borderBottomStartRadius: 7 },
  pending: { opacity: 0.78 },
  failed: { backgroundColor: chat.danger, experimental_backgroundImage: undefined },
  big: { backgroundColor: 'transparent', experimental_backgroundImage: undefined, borderWidth: 0, paddingHorizontal: 4, paddingVertical: 0 },
  bigText: { fontSize: 46, lineHeight: 58 },
  unsent: { backgroundColor: 'transparent', experimental_backgroundImage: undefined, borderWidth: 1, borderColor: '#D9CFE3', borderStyle: 'dashed' },
  unsentRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unsentText: { color: chat.muted, fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  body: { fontSize: 16, lineHeight: 22, color: chat.ink },
  mineBody: { color: '#FFFFFF' },
  linkText: { color: chat.accent, textDecorationLine: 'underline' },
  linkMine: { color: '#FFFFFF' },
  hit: { backgroundColor: '#FFD666', color: '#2A1C05' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  metaText: { fontSize: 11, lineHeight: 15, fontVariant: ['tabular-nums'] },
  // Android iç içe Text'te tam saydam rengi "tanımsız" sayıp üsttekini alır: neredeyse saydam yazılır.
  metaSpace: { fontSize: 11, color: pin('#FFFFFF01') },
  metaRow: { alignSelf: 'flex-end', paddingHorizontal: 4 },
  metaInline: { position: 'absolute', end: 12, bottom: 6 },
  metaVoice: { alignSelf: 'flex-end', marginTop: -21, marginBottom: 3 },
  metaOver: { position: 'absolute', end: 11, bottom: 11, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: pin('#1C103599') },
  status: { color: chat.muted, fontSize: 11, fontWeight: '700', textAlign: 'right', alignSelf: 'flex-end', marginTop: -6, marginBottom: 10, paddingEnd: 4 },
  statusFailed: { color: chat.danger, fontSize: 12, paddingVertical: 4, marginBottom: 6 },
  glow: { borderRadius: 20, borderCurve: 'continuous', backgroundColor: pin('#F5C04A66') },
  quote: { flexDirection: 'row', gap: 8, marginBottom: 3, marginHorizontal: -5, paddingVertical: 6, paddingEnd: 10, paddingStart: 7, borderRadius: 12, borderCurve: 'continuous', backgroundColor: '#F1EBFB' },
  quoteMine: { backgroundColor: '#FFFFFF26' },
  quoteBar: { width: 3, borderRadius: 2, backgroundColor: chat.accent },
  quoteBarMine: { backgroundColor: pin('#FFFFFF') },
  quoteCopy: { flexShrink: 1, minWidth: 70 },
  quoteName: { color: chat.accent, fontSize: 13, lineHeight: 17, fontWeight: '800' },
  story: { gap: 6, paddingBottom: 6 },
  storyNote: { color: chat.muted, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  storyPhoto: { width: 84, height: 149, borderRadius: 13, borderCurve: 'continuous', backgroundColor: '#00000018' },
  quoteText: { color: chat.muted, fontSize: 13, lineHeight: 17 },
  quoteTextMine: { color: '#FFFFFFD9' },
  reaction: { position: 'absolute', bottom: -13, start: 10, flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 28, height: 24, paddingHorizontal: 6,
    justifyContent: 'center', borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth, borderColor: '#E7DBE2', boxShadow: '0px 2px 6px #2E23401F' },
  reactionSpace: { marginBottom: 18 },
  reactionText: { fontSize: 13, lineHeight: 18 },
  reactionCount: { color: chat.ink, fontSize: 11, fontWeight: '800' },
  withPhoto: { paddingHorizontal: 4, paddingVertical: 4, width: 252 },
  withCard: { paddingHorizontal: 5, paddingVertical: 5 },
  caption: { paddingHorizontal: 8, paddingBottom: 2, maxWidth: 256 },
  photo: { width: '100%', minHeight: 100, justifyContent: 'center', alignItems: 'center', gap: 5,
    backgroundColor: '#E6DBF7', overflow: 'hidden', borderRadius: 16, borderCurve: 'continuous' },
  photoImage: { position: 'absolute', top: 0, start: 0, width: '100%', height: '100%' },
  photoBusy: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#1C103566') },
  extra: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  album: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  albumTile: { width: 120, height: 120, minHeight: 0, borderRadius: 13 },
  albumWide: { width: 243, height: 150, borderRadius: 13 },
});
