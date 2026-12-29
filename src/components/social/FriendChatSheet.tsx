import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef, PropsWithChildren, RefObject } from 'react';
import { Animated, Easing, I18nManager, Keyboard, LayoutAnimation, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import type { KeyboardEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { clearChatPhotos } from '../../services/social/messages';
import type { FriendMessage } from '../../services/social/messages';
import { clearVoiceFiles } from '../../services/social/voice';
import { ExternalLinkProvider } from '../ExternalLinkDialog';
import { Modal } from '../Modal';
import { useReduceMotion } from '../motion';
import { closeTopLayer, useBackLayer } from './chat/back';
import { chat, ChatIcon } from './chat/ChatParts';
import { Inbox } from './chat/Inbox';
import { useChatSession } from './chat/session';
import { Thread } from './chat/Thread';
import { PersonProfileBody } from './PersonProfileSheet';

import { t } from '../../i18n';
const { ink, muted, background } = chat;

type ChatProps = { visible: boolean; friend: SocialPerson; onClose: () => void; onDismiss?: () => void };

/** Tek kişiyle sohbet, kendi tam ekran sayfasında (Profil › arkadaş kartından). */
export function FriendChatSheet({ visible, friend, onClose, onDismiss }: ChatProps) {
  return <ChatWindow visible={visible} onClose={onClose} onDismiss={onDismiss}>
    <ChatThreadView visible={visible} friend={friend} onBack={onClose} onLeave={onClose} back="close" />
  </ChatWindow>;
}

/** Sohbet görünümü: Mesajlar sayfasının içinde sağdan kayarak açılır ya da `FriendChatSheet` ile tek başına. */
function ChatThreadView({ visible, friend, startAt, onBack, onLeave, back }: { visible: boolean; friend: SocialPerson; startAt?: string; onBack: () => void; onLeave: () => void; back: 'back' | 'close' }) {
  const { report, block } = useSocial();
  const { meId, bearer } = useChatSession();
  const [profileOpen, setProfileOpen] = useState(false);
  // Kişiye dokununca profili ayrı sayfa açılmadan sohbetin içinde görünür (12 Aralık 2026).
  const openProfile = useCallback(() => { Keyboard.dismiss(); haptics.selection(); setProfileOpen(true); }, []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  useEffect(() => { if (!visible) setProfileOpen(false); }, [visible]);
  // Mesajı şikâyet et (App Store 1.2): sunucu yalnız bu mesajı incelemeye açar; ardından kişi engellenebilir.
  const reportMessage = useCallback((message: FriendMessage) => {
    const failed = (title: string) => Alert.alert(t(title), t('İnternet bağlantını kontrol edip tekrar dene.'));
    Alert.alert(t('Mesaj şikâyet edilsin mi?'), t('Mesaj incelenmek üzere Orvian ekibine gönderilir. Karşı tarafa haber verilmez.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Şikâyet et'), style: 'destructive', onPress: () => {
        void report('message:' + message.id, 'mesaj').then(() => {
          haptics.success();
          Alert.alert(t('Teşekkürler'), t('Şikâyetin 24 saat içinde incelenecek.'), [
            { text: t('Tamam'), style: 'cancel' },
            { text: t('Kişiyi engelle'), style: 'destructive', onPress: () => { void block(friend.id).then(onBack).catch(() => failed('Engellenemedi')); } },
          ]);
        }).catch(() => failed('Şikâyet gönderilemedi'));
      } },
    ]);
  }, [block, friend.id, onBack, report]);
  return <View style={styles.chatColumn}>
    <Thread key={(meId ?? 'no-user') + ':' + friend.id} visible={visible} friend={friend} startAt={startAt} meId={meId} bearer={bearer} back={back}
      onBack={onBack} onLeave={onLeave} onProfile={openProfile} onReport={reportMessage} />
    <ChatProfile open={profileOpen} friend={friend} onClose={closeProfile} onBlocked={onBack} />
  </View>;
}

/** Sohbetin içinde sağdan kayan kişi profili (Profil sayfasıyla aynı kartlar). Geri: başlıktaki ok ya da Android geri tuşu. */
function ChatProfile({ open, friend, onClose, onBlocked }: { open: boolean; friend: SocialPerson; onClose: () => void; onBlocked: () => void }) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(open);
  const [slide] = useState(() => new Animated.Value(open ? 0 : 1));
  useEffect(() => {
    if (open) setShown(true);
    const done = () => { if (!open) setShown(false); };
    if (reduce) { slide.setValue(open ? 0 : 1); done(); return; }
    Animated.spring(slide, { toValue: open ? 0 : 1, damping: 26, stiffness: 260, mass: 0.9, useNativeDriver: true }).start(done);
  }, [open, reduce, slide]);
  useBackLayer(open, onClose);
  if (!shown) return null;
  return <Animated.View accessibilityViewIsModal={open} style={[styles.profileLayer, { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, I18nManager.isRTL ? -width : width] }) }] }]}>
    <LinearGradient pointerEvents="none" colors={['#F5EEFF', background, '#FBF6F1']} locations={[0, 0.37, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.chatHeader}>
      <ChatIcon icon="chevron-back" label={t('Sohbete dön')} onPress={onClose} />
      <View style={styles.spread}>
        <Text accessibilityRole="header" style={styles.chatTitle} numberOfLines={1}>{t('Profil')}</Text>
        <Text style={styles.meta} numberOfLines={1}>{friend.name}</Text>
      </View>
    </View>
    <View style={styles.profileBody}>
      <PersonProfileBody person={friend} onBlocked={onBlocked} />
    </View>
  </Animated.View>;
}

/**
 * Klavye açılınca sayfanın altı klavyenin üstüne kalkar (12 Aralık 2026). KeyboardAvoidingView alt boşluk (padding)
 * veriyordu; Mesajlar'da sohbet mutlak konumlu bir katman olduğundan boşluğu görmüyor, yazma çubuğu klavyenin altında
 * kalıyordu. Burada alt KENAR BOŞLUĞU (margin) verilir: mutlak katmanlar da küçülür. Pencere kendisi küçüldüyse
 * (Android adjustResize) çakışma 0 çıkar, iki kez kaldırılmaz.
 */
export function useKeyboardLift(column: RefObject<ComponentRef<typeof View> | null>) {
  const [lift, setLift] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    const apply = (next: number, event?: KeyboardEvent) => {
      if (Math.abs(next - current.current) < 1) return;
      current.current = next;
      if (Platform.OS === 'ios') LayoutAnimation.configureNext({ duration: event?.duration || 250, update: { type: LayoutAnimation.Types.keyboard } });
      setLift(next);
    };
    const show = (event: KeyboardEvent) => {
      const top = event.endCoordinates.screenY;
      column.current?.measureInWindow((_x, y, _width, height) => apply(Math.max(0, Math.round(y + height + current.current - top)), event));
    };
    const hide = (event?: KeyboardEvent) => apply(0, event);
    const subscriptions = Platform.OS === 'ios'
      ? [Keyboard.addListener('keyboardWillChangeFrame', show), Keyboard.addListener('keyboardWillHide', hide)]
      : [Keyboard.addListener('keyboardDidShow', show), Keyboard.addListener('keyboardDidHide', hide)];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [column]);
  return lift;
}

/** Mesajlar ayrı, tam ekran bir sayfa (11 Aralık 2026; eskiden yarım açılan kart sayfası). */
function ChatWindow({ children, visible, onClose, onDismiss }: PropsWithChildren<{
  visible: boolean; onClose: () => void; onDismiss?: () => void;
}>) {
  const column = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(column);
  // Pencere kapanınca çalan ses susar, inen sesler ve fotoğraflar telefondan silinir.
  useEffect(() => visible ? () => { clearVoiceFiles(); clearChatPhotos(); } : undefined, [visible]);
  return <Modal visible={visible} animationType="slide" presentationStyle="fullScreen"
    onRequestClose={() => { if (!closeTopLayer()) onClose(); }} onDismiss={onDismiss}>
    <SafeAreaView style={styles.chatSurface} edges={['top', 'bottom', 'left', 'right']} accessibilityViewIsModal>
      {visible ? <StatusBar style="dark" /> : null}
      <LinearGradient pointerEvents="none" colors={['#F5EEFF', background, '#FBF6F1']} locations={[0, 0.37, 1]} style={StyleSheet.absoluteFill} />
      <View ref={column} style={[styles.chatColumn, { marginBottom: lift }]}>
        {/* Dış bağlantı sorusu bu pencerenin içinde açılır (kökteki, sohbetin arkasında kalırdı). */}
        <ExternalLinkProvider>{children}</ExternalLinkProvider>
      </View>
    </SafeAreaView>
  </Modal>;
}

export function FriendInboxSheet({ visible, onClose, openChat }: { visible: boolean; onClose: () => void; openChat?: { id: string; request: number } }) {
  const { friends, bearer } = useChatSession();
  const [thread, setThread] = useState<{ friend: SocialPerson; startAt?: string }>();
  const { width } = useWindowDimensions();
  const [slide] = useState(() => new Animated.Value(1));
  const closeThread = useCallback(() => {
    Keyboard.dismiss();
    Animated.timing(slide, { toValue: 1, duration: 230, easing: Easing.in(Easing.cubic), useNativeDriver: true })
      .start(() => setThread(undefined));
  }, [slide]);
  useEffect(() => { if (!visible) setThread(undefined); }, [visible]);
  const open = useCallback((friend: SocialPerson, startAt?: string) => {
    setThread({ friend, startAt });
    slide.setValue(1);
    Animated.timing(slide, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [slide]);

  // Bildirimden gelen istek: arkadaş listesi hazır olunca sohbet açılır (her istek bir kez).
  const handledChat = useRef(0);
  useEffect(() => {
    if (!visible || !openChat || handledChat.current === openChat.request) return;
    const friend = friends.find((item) => item.id === openChat.id);
    if (!friend) return;
    handledChat.current = openChat.request;
    open(friend);
  }, [friends, open, openChat, visible]);

  return <ChatWindow visible={visible} onClose={thread ? closeThread : onClose}>
    <Inbox open={visible && !thread} bearer={bearer} onClose={onClose} onOpen={open} />
    {thread ? <Animated.View style={[StyleSheet.absoluteFill, styles.threadLayer, { transform: [{ translateX: Animated.multiply(slide, I18nManager.isRTL ? -width : width) }] }]}>
      <ChatThreadView key={thread.friend.id} visible={visible} friend={thread.friend} startAt={thread.startAt} onBack={closeThread} onLeave={onClose} back="back" />
    </Animated.View> : null}
  </ChatWindow>;
}

const styles = StyleSheet.create({
  chatSurface: { flex: 1, backgroundColor: background },
  threadLayer: { backgroundColor: background },
  chatColumn: { flex: 1, width: '100%', maxWidth: 700, alignSelf: 'center' },
  chatHeader: { minHeight: 68, paddingHorizontal: 16, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 11,
    borderBottomColor: '#DDD2ED', borderBottomWidth: StyleSheet.hairlineWidth },
  spread: { flex: 1, minWidth: 0, gap: 3 },
  profileLayer: { position: 'absolute', top: 0, end: 0, bottom: 0, start: 0, backgroundColor: background, zIndex: 5 },
  profileBody: { flex: 1, paddingHorizontal: 20, paddingTop: 14 },
  chatTitle: { color: ink, fontSize: 22, fontWeight: '900', letterSpacing: -0.45 },
  meta: { color: muted, fontSize: 13, lineHeight: 18 },
});
