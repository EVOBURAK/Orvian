import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, FlatList, Image, Keyboard, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { useSocial } from '../../context/SocialContext';
import { t, tn, tx } from '../../i18n';
import { flow, isRTL } from '../../i18n/direction';
import type { IconName } from '../../icons';
import { ageLabel } from '../../services/age';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { postLink, shareLink } from '../../services/shareLinks';
import { apiToken } from '../../services/social/api';
import { firstUnseen, likeStory, storyViewers, voteStory } from '../../services/social/stories';
import type { Story, StoryAuthor, StoryPerson, StoryViewer as Viewer } from '../../services/social/stories';
import { springs } from '../../theme';
import { Modal } from '../Modal';
import { useReduceMotion } from '../motion';
import { PersonName } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { enqueue, startOutbox } from '../social/chat/outbox';
import { useKeyboardLift } from '../social/FriendChatSheet';
import { PersonAvatar } from '../social/PeopleSheet';
import { StoryPollCard } from './StoryPollCard';

/*
 * TAM EKRAN HİKÂYE İZLEYİCİ (30 Aralık 2026). Üstte kişinin çubukları; sağa dokun ileri, sola dokun geri, basılı tut durdur,
 * yana kaydır öbür kişi, aşağı kaydır kapat, yukarı kaydır yanıtla (kendi hikâyende kimler gördü).
 * Kişilerin sırası açılıştaki gibi kalır: izlerken "görüldü" olan kişi şeritte sona gitse de buradaki sıra oynamaz.
 */
const STORY_MS = 6_000, POLL_MS = 9_000;
const HOLD_MS = 190;
const quick = ['😍', '😂', '😮', '😢', '👏', '🔥', '🎉', '💯'];

type Props = {
  people: readonly StoryPerson[]; start: number; /** Belirli bir hikâyeden başla (bildirim, öne çıkan). */ from?: string; active?: boolean; now: number;
  onClose: () => void; onSeen?: (story: Story) => void; onPatch?: (id: string, change: Partial<Story>) => void;
  /** Kendi hikâyeni sil; söz tutulmazsa hikâye yerinde kalır. */
  onRemove?: (story: Story) => Promise<void>; onHide?: (authorId: string | undefined, storyId?: string) => void;
  onMap?: (place: { name: string; latitude: number; longitude: number }) => void; onPerson?: (person: StoryAuthor) => void;
  /** Kendi hikâyeni öne çıkanlara ekle. */
  onHighlight?: (story: Story) => void; onEditAlbum?: (album: { id: string; title: string }) => void;
};

export function StoryViewer({ people: given, start, from, active = true, now, onClose, onSeen, onPatch, onRemove, onHide, onMap, onPerson, onHighlight, onEditAlbum }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const social = useSocial();
  // iOS bir sayfa kapanırken yenisini açmaz: ardından açılacak sayfa bu pencere kapanınca gelir.
  const [shown, setShown] = useState(true);
  const next = useRef<() => void>(undefined);
  const [people, setPeople] = useState(() => given.map((person) => ({ ...person, stories: [...person.stories] })));
  const [at, setAt] = useState(() => Math.min(start, given.length - 1));
  const [steps, setSteps] = useState<Record<number, number>>(() => {
    const wanted = from ? given[start]?.stories.findIndex((story) => story.id === from) ?? -1 : -1;
    return wanted < 0 ? {} : { [start]: wanted };
  });
  const [turn, setTurn] = useState(0);
  const [holding, setHolding] = useState(false);
  const [typing, setTyping] = useState(false);
  const [asking, setAsking] = useState(false);
  const [viewers, setViewers] = useState(false);
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [screenReader, setScreenReader] = useState(false);
  const [toast, setToast] = useState<string>();
  const [draft, setDraft] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const column = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(column);

  const stepOf = useCallback((index: number) => {
    const person = people[index];
    return person ? Math.min(steps[index] ?? (person.own || person.album ? 0 : firstUnseen(person)), person.stories.length - 1) : 0;
  }, [people, steps]);
  const person = people[at];
  const step = stepOf(at);
  const story = person?.stories[step];
  const manual = screenReader;

  useEffect(() => {
    let mounted = true;
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (mounted) setScreenReader(on); }).catch(() => undefined);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  // --- geçiş
  const slide = useRef(new Animated.Value(at * width)).current;
  const drop = useRef(new Animated.Value(0)).current;
  const chrome = useRef(new Animated.Value(1)).current;
  useEffect(() => { slide.setValue(at * width); }, [at, slide, width]);
  useEffect(() => {
    const fade = Animated.timing(chrome, { toValue: holding ? 0 : 1, duration: 160, useNativeDriver: true, isInteraction: false });
    fade.start();
    return () => fade.stop();
  }, [chrome, holding]);

  const goPerson = useCallback((index: number) => {
    Keyboard.dismiss();
    setHolding(false);
    if (index >= people.length || (index < 0 && at === 0)) {
      if (index >= people.length) { onClose(); return; }
      setTurn((value) => value + 1);
      return;
    }
    const finish = () => { setAt(index); setTurn((value) => value + 1); setDraft(''); };
    if (reduce) { finish(); return; }
    Animated.timing(slide, { toValue: index * width, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false }).start(({ finished }) => { if (finished) finish(); });
  }, [at, onClose, people.length, reduce, slide, width]);
  const goStory = useCallback((delta: 1 | -1) => {
    if (!person) return;
    const next = step + delta;
    if (next >= 0 && next < person.stories.length) { setSteps((current) => ({ ...current, [at]: next })); setTurn((value) => value + 1); return; }
    goPerson(at + delta);
  }, [at, goPerson, person, step]);

  // --- süre çubuğu
  const progress = useRef(new Animated.Value(0)).current;
  const spent = useRef(0);
  const key = story ? story.id + ':' + turn : '';
  useEffect(() => { spent.current = 0; progress.setValue(0); }, [key, progress]);
  const loaded = Boolean(story && (ready[story.id] || !story.photo));
  const running = active && Boolean(story) && loaded && !holding && !typing && !asking && !viewers && !manual;
  const total = story?.poll ? POLL_MS : STORY_MS;
  const advance = useRef(goStory);
  advance.current = goStory;
  useEffect(() => {
    if (!running) return undefined;
    const began = Date.now();
    const play = Animated.timing(progress, { toValue: 1, duration: Math.max(0, total - spent.current), easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    play.start(({ finished }) => { if (finished) advance.current(1); });
    return () => { play.stop(); spent.current = Math.min(total, spent.current + Date.now() - began); };
  }, [key, progress, running, total]);

  useEffect(() => { if (story && loaded) onSeen?.(story); }, [loaded, onSeen, story]);
  // Sıradaki fotoğraf önceden iner; dokununca bekletmez.
  useEffect(() => {
    const next = person?.stories[step + 1] ?? people[at + 1]?.stories[stepOf(at + 1)];
    if (next?.photo?.startsWith('http')) Image.prefetch(next.photo).catch(() => undefined);
  }, [at, people, person, step, stepOf]);
  useEffect(() => { if (!story) onClose(); }, [onClose, story]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(undefined), 1_700);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- işlemler
  const leave = (action: () => void) => {
    if (Platform.OS !== 'ios') { onClose(); action(); return; }
    next.current = action;
    setShown(false);
  };
  const left = () => { onClose(); next.current?.(); };
  const patch = useCallback((id: string, change: Partial<Story>) => {
    setPeople((list) => list.map((entry) => entry.stories.some((item) => item.id === id) ? { ...entry, stories: entry.stories.map((item) => item.id === id ? { ...item, ...change } : item) } : entry));
    onPatch?.(id, change);
  }, [onPatch]);
  const removeWhere = useCallback((test: (item: Story, entry: StoryPerson) => boolean) => {
    const next = people.map((entry) => ({ ...entry, stories: entry.stories.filter((item) => !test(item, entry)) }));
    // Kişi listeden düşmez, yalnız boş kalır: sıra numaraları kaymasın.
    if (next[at].stories.length) { setSteps((current) => ({ ...current, [at]: Math.min(stepOf(at), next[at].stories.length - 1) })); setPeople(next); setTurn((value) => value + 1); return; }
    const other = next.findIndex((entry, index) => index > at && entry.stories.length);
    if (other < 0) { onClose(); return; }
    setPeople(next);
    setAt(other);
    setTurn((value) => value + 1);
  }, [at, onClose, people, stepOf]);

  function like() {
    if (!story) return;
    haptics.light();
    const liked = !story.liked, before = { liked: story.liked, likes: story.likes };
    patch(story.id, { liked, likes: Math.max(0, story.likes + (liked ? 1 : -1)) });
    likeStory(story.id, liked).then((result) => patch(story.id, { liked: result.liked, likes: result.likes })).catch(() => patch(story.id, before));
  }
  function vote(choice: number) {
    if (!story?.poll) return;
    haptics.medium();
    const before = story.poll;
    patch(story.id, { poll: { ...before, choice } });
    voteStory(story.id, choice).then((poll) => patch(story.id, { poll })).catch(() => { patch(story.id, { poll: before }); setToast(t('Oy gönderilemedi')); });
  }
  function reply(text: string) {
    const bearer = apiToken();
    if (!person || !story || !social.me || !bearer || !text.trim()) return;
    startOutbox(social.me.id, bearer);
    void enqueue(person.author.id, { text: text.trim(), story: { id: story.id, authorId: person.author.id, photo: story.photo } });
    haptics.success();
    setDraft('');
    Keyboard.dismiss();
    setTyping(false);
    setToast(t('Gönderildi'));
  }
  const ask = (title: string, message: string | undefined, buttons: { text: string; danger?: boolean; run?: () => void }[]) => {
    setAsking(true);
    Alert.alert(title, message, [...buttons.map(({ text, danger, run }) => ({ text, style: danger ? 'destructive' as const : undefined, onPress: () => { setAsking(false); run?.(); } })),
      { text: t('Vazgeç'), style: 'cancel' as const, onPress: () => setAsking(false) }]);
  };
  function removeStory() {
    if (!story || !onRemove) return;
    ask(t('Hikâye silinsin mi?'), t('Hikâye herkesten kaldırılır.'), [{ text: t('Sil'), danger: true, run: () => {
      onRemove(story).then(() => { haptics.success(); removeWhere((item) => item.id === story.id); }).catch(() => Alert.alert(t('Sunucudan silinemedi'), t('İnternet bağlantını kontrol edip tekrar dene.')));
    } }]);
  }
  function menu() {
    if (!story || !person) return;
    haptics.selection();
    if (person.album && person.own) {
      ask(person.album.title, undefined, [...(onEditAlbum ? [{ text: t('Öne çıkanı düzenle'), run: () => leave(() => onEditAlbum(person.album!)) }] : [])]);
      return;
    }
    if (person.own) {
      ask(t('Hikâyen'), undefined, [
        ...(onHighlight && !story.local ? [{ text: t('Öne çıkanlara ekle'), run: () => leave(() => onHighlight(story)) }] : []),
        ...(onRemove ? [{ text: t('Hikâyeyi sil'), danger: true, run: () => setTimeout(removeStory, 60) }] : [])]);
      return;
    }
    const send = (reason: string) => social.report('post:' + story.id, reason).then(() => {
      onHide?.(undefined, story.id);
      removeWhere((item) => item.id === story.id);
      setToast(t('Şikâyetin alındı'));
    }).catch(() => Alert.alert(t('Gönderilemedi'), t('Tekrar dene.')));
    const { author } = person;
    ask(author.name, undefined, [
      { text: t('Şikâyet et'), run: () => setTimeout(() => ask(t('Neden şikâyet ediyorsun?'), undefined, [{ text: t('Uygunsuz içerik'), run: () => void send('uygunsuz') },
        { text: t('Spam ya da reklam'), run: () => void send('spam') }, { text: t('Yanlış ya da tehlikeli bilgi'), run: () => void send('yanlış') }]), 60) },
      { text: t('{name} kişisini engelle', { name: author.name }), danger: true, run: () => setTimeout(() => ask(t('{name} engellensin mi?', { name: author.name }), undefined, [{ text: t('Engelle'), danger: true, run: () => {
        social.block(author.id).then(() => { onHide?.(author.id); removeWhere((_, entry) => entry.author.id === author.id); }).catch(() => Alert.alert(t('Engellenemedi'), t('Tekrar dene.')));
      } }]), 60) },
    ]);
  }
  const friend = Boolean(person && !person.own && social.relationOf(person.author.id) === 'friend');
  const openViewers = () => { haptics.selection(); setViewers(true); };

  // --- parmak hareketleri
  const act = useRef({ goStory, goPerson, at, count: people.length, width, onClose, own: false, friend: false, album: false, typing, openViewers });
  act.current = { goStory, goPerson, at, count: people.length, width, onClose, own: Boolean(person?.own), friend, album: Boolean(person?.album), typing, openViewers };
  const [pan] = useState(() => {
    let axis: 'x' | 'y' | undefined;
    let began = 0;
    let hold: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    const settle = () => {
      const { at: index, width: wide } = act.current;
      Animated.parallel([
        Animated.spring(slide, { toValue: index * wide, ...springs.release, useNativeDriver: true, isInteraction: false }),
        Animated.spring(drop, { toValue: 0, ...springs.release, useNativeDriver: true, isInteraction: false }),
      ]).start();
    };
    const release = () => { clearTimeout(hold); setHolding(false); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        axis = undefined; held = false; began = Date.now();
        hold = setTimeout(() => { held = true; setHolding(true); }, HOLD_MS);
      },
      onPanResponderMove: (_, { dx, dy }) => {
        if (act.current.typing) return;
        if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) > 10) { axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; clearTimeout(hold); setHolding(true); }
        const { at: index, width: wide, count } = act.current;
        if (axis === 'x') {
          const along = -dx * flow;
          const edge = (index === 0 && along < 0) || (index === count - 1 && along > 0);
          slide.setValue(index * wide + (edge ? along * 0.3 : along));
        } else if (axis === 'y') drop.setValue(Math.max(0, dy));
      },
      onPanResponderRelease: ({ nativeEvent }, { dx, dy, vx, vy }) => {
        release();
        const now = act.current;
        if (now.typing) { Keyboard.dismiss(); return; }
        if (!axis) {
          if (held || Date.now() - began > 420) return;
          const back = isRTL ? nativeEvent.pageX > now.width * 0.7 : nativeEvent.pageX < now.width * 0.3;
          now.goStory(back ? -1 : 1);
          return;
        }
        if (axis === 'x') {
          const along = -dx * flow;
          if (Math.abs(along) > now.width * 0.22 || (Math.abs(vx) > 0.45 && Math.abs(along) > 24)) {
            const next = now.at + (along > 0 ? 1 : -1);
            if (next >= 0) { now.goPerson(next); return; }
          }
        } else if (dy > 110 || (vy > 0.9 && dy > 30)) { now.onClose(); return; }
        else if (dy < -60) { if (now.own && !now.album) now.openViewers(); else if (now.friend) input.current?.focus(); }
        settle();
      },
      onPanResponderTerminate: () => { release(); settle(); },
    });
  });

  // --- ölçüler: hikâye 9:16; uzun telefonda genişliği, kısa ekranda yüksekliği doldurur.
  const bar = 62;
  const room = height - insets.top - 6 - bar - Math.max(insets.bottom, 10);
  const frame = useMemo(() => {
    const wide = Math.min(width, room * 9 / 16);
    return width - wide < 28 && width < 600 ? { width, height: Math.min(room, width * 16 / 9 + 40) } : { width: wide, height: room };
  }, [room, width]);
  if (!story || !person) return null;
  const album = person.album;
  const canReply = friend && !album && !story.local;
  return <Modal visible={shown} onDismiss={left} transparent statusBarTranslucent navigationBarTranslucent animationType={reduce ? 'none' : 'fade'} onRequestClose={() => { if (viewers) setViewers(false); else if (typing) Keyboard.dismiss(); else onClose(); }}>
    <StatusBar style="light" />
    <Animated.View style={[styles.back, { opacity: drop.interpolate({ inputRange: [0, 320], outputRange: [1, 0.25], extrapolate: 'clamp' }) }]} />
    <Animated.View style={[styles.fill, { transform: [{ translateY: drop }, { scale: drop.interpolate({ inputRange: [0, 500], outputRange: [1, 0.8], extrapolate: 'clamp' }) }] }]}>
      <View ref={column} collapsable={false} style={styles.fill}>
        <View style={{ height: insets.top + 6 + frame.height }}>
          <View style={styles.fill} {...pan.panHandlers} accessible={manual} accessibilityLabel={person.author.name + '. ' + (story.text || story.location || t('Fotoğraf hikâyesi'))}
            accessibilityActions={[{ name: 'increment', label: t('Sonraki hikâye') }, { name: 'decrement', label: t('Önceki hikâye') }]} accessibilityRole="adjustable"
            onAccessibilityAction={({ nativeEvent }) => goStory(nativeEvent.actionName === 'decrement' ? -1 : 1)}>
            {[at - 1, at, at + 1].map((index) => {
              const entry = people[index];
              const shown = entry?.stories[stepOf(index)];
              if (!entry || !shown) return null;
              return <Animated.View key={index} style={[styles.page, { transform: [
                { translateX: slide.interpolate({ inputRange: [(index - 1) * width, index * width, (index + 1) * width], outputRange: [width * flow, 0, -width * flow] }) },
                { scale: slide.interpolate({ inputRange: [(index - 1) * width, index * width, (index + 1) * width], outputRange: [0.88, 1, 0.88], extrapolate: 'clamp' }) }] }]}>
                <View style={[styles.frame, { marginTop: insets.top + 6, width: frame.width, height: frame.height }]}>
                  <Photo key={shown.id} story={shown} ratio={frame.width / frame.height} onReady={() => setReady((current) => current[shown.id] ? current : { ...current, [shown.id]: true })} />
                  {index === at && !loaded ? <ActivityIndicator color="#FFFFFF" size="large" style={StyleSheet.absoluteFill} /> : null}
                </View>
              </Animated.View>;
            })}
          </View>
          <Animated.View pointerEvents="box-none" style={[styles.over, { top: insets.top + 6, width: frame.width, height: frame.height, start: (width - frame.width) / 2, opacity: chrome }]}>
            <LinearGradient pointerEvents="none" colors={[pin('#00000099'), pin('#00000000')]} style={styles.topShade} />
            <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {person.stories.map((item, index) => <View key={item.id} style={styles.bar}>
                {index < step || (index === step && manual) ? <View style={styles.barFill} />
                  : index === step ? <Animated.View style={[styles.barFill, { transformOrigin: isRTL ? 'right' : 'left', transform: [{ scaleX: progress }] }]} /> : null}
              </View>)}
            </View>
            <View style={styles.head} pointerEvents="box-none">
              <Pressable accessibilityRole="button" accessibilityLabel={person.author.name} disabled={person.own || !onPerson} onPress={() => { if (onPerson) leave(() => onPerson(person.author)); }} style={styles.who}>
                <PersonAvatar name={person.author.name} avatar={person.author.avatar} size={38} />
                <View style={styles.whoText}>
                  <View style={styles.nameRow}>
                    <View style={styles.shrink}><PersonName name={album ? album.title : person.own ? t('Hikâyen') : person.author.name} plus={person.author.plus} biz={person.author.biz} mark={person.author.mark} style={styles.name} size={15} /></View>
                    <Text style={styles.time} numberOfLines={1}>{story.local ? t('Yalnız sende') : ageLabel(story.createdAt, now)}</Text>
                  </View>
                  {story.visibility === 'friends' ? <View style={styles.close}><Ionicons name="people" size={12} color="#FFFFFF" /><Text style={styles.closeText}>{t('Arkadaşlar')}</Text></View> : null}
                </View>
              </Pressable>
              <IconTap icon="ellipsis-horizontal" label={t('Seçenekler')} onPress={menu} />
              <IconTap icon="close" size={28} label={t('Kapat')} onPress={onClose} />
            </View>
            {story.location ? <Pressable accessibilityRole="button" accessibilityLabel={story.location} disabled={!story.point || !onMap}
              onPress={() => { const point = story.point; if (!point) return; haptics.light(); onClose(); onMap?.({ name: story.location ?? '', ...point }); }} style={({ pressed }) => [styles.place, pressed && styles.pressed]}>
              <Ionicons name="location" size={15} color="#FFFFFF" /><Text numberOfLines={1} style={styles.placeText}>{story.location}</Text>
              {story.point && onMap ? <Ionicons name="chevron-forward" size={14} color="#FFFFFF" /> : null}
            </Pressable> : null}
            <View style={styles.bottom} pointerEvents="box-none">
              {story.title || story.text ? <LinearGradient pointerEvents="none" colors={[pin('#00000000'), pin('#000000B8')]} style={styles.words}>
                {story.title ? <Text style={styles.title} numberOfLines={2}>{story.title}</Text> : null}
                {story.text ? <Text style={styles.text} numberOfLines={5}>{story.text}</Text> : null}
              </LinearGradient> : null}
              {story.poll ? <View style={styles.poll}><StoryPollCard key={story.id} poll={story.poll} width={Math.min(330, frame.width - 48)} onVote={person.own || album ? undefined : vote} /></View> : null}
            </View>
          </Animated.View>
        </View>
        {typing ? <Pressable accessibilityLabel={t('Klavyeyi kapat')} onPress={() => Keyboard.dismiss()} style={[styles.dim, { bottom: lift + bar }]}>
          <View style={styles.quick}>{quick.map((emoji) => <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={emoji} onPress={() => reply(emoji)}
            style={({ pressed }) => [styles.quickTap, pressed && styles.grow]}><Text style={styles.quickText}>{emoji}</Text></Pressable>)}</View>
        </Pressable> : null}
        <Animated.View style={[styles.foot, { height: bar, bottom: lift || Math.max(insets.bottom, 10), opacity: chrome, maxWidth: Math.max(frame.width, 420) }]}>
          {person.own ? <>
            {album ? <View style={styles.fill} /> : <Pressable accessibilityRole="button" disabled={Boolean(story.local)} onPress={openViewers} style={({ pressed }) => [styles.views, pressed && styles.pressed]}>
              <Ionicons name="eye-outline" size={21} color="#FFFFFF" />
              <Text style={styles.viewsText}>{story.local ? t('Henüz paylaşılmadı') : story.views ? tn('{n} kişi gördü', story.views) : t('Henüz gören yok')}</Text>
            </Pressable>}
            {onHighlight && !story.local && !album ? <FootAction icon="bookmark-outline" label={t('Öne çıkar')} onPress={() => { haptics.selection(); leave(() => onHighlight(story)); }} /> : null}
            {story.visibility === 'public' && !story.local ? <FootAction icon="paper-plane-outline" label={t('Paylaş')} onPress={() => { const link = postLink(story.id); if (link) void shareLink(link, { title: 'Orvian' }); }} /> : null}
          </> : <>
            {canReply ? <TextInput ref={input} value={draft} onChangeText={setDraft} placeholder={t('Mesaj yaz')} placeholderTextColor={pin('#FFFFFFB8')} accessibilityLabel={t('Hikâyeye yanıt yaz')} maxLength={600}
              onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} returnKeyType="send" submitBehavior="submit" onSubmitEditing={() => reply(draft)} selectionColor={pin('#38B6F2')} keyboardAppearance="dark" style={styles.input} />
              : <Text style={styles.hint} numberOfLines={2}>{album ? '' : t('Yanıt yazmak için arkadaş olun')}</Text>}
            {typing && draft.trim() ? <IconTap icon="send" label={t('Gönder')} color={pin('#5CC2FF')} onPress={() => reply(draft)} /> : <>
              <IconTap icon={story.liked ? 'heart' : 'heart-outline'} size={29} color={story.liked ? pin('#FF4D67') : pin('#FFFFFF')} label={story.liked ? t('Beğeniyi kaldır') : t('Beğen')} onPress={like} pop={story.liked} />
              {story.visibility === 'public' ? <IconTap icon="paper-plane-outline" size={25} label={t('Paylaş')} onPress={() => { const link = postLink(story.id); if (link) void shareLink(link, { title: 'Orvian' }); }} /> : null}
            </>}
          </>}
        </Animated.View>
        {toast ? <View pointerEvents="none" style={styles.toast}><Text accessibilityLiveRegion="polite" style={styles.toastText}>{tx(toast)}</Text></View> : null}
      </View>
    </Animated.View>
    {viewers ? <ViewersPanel story={story} height={height} bottom={insets.bottom} onClose={() => setViewers(false)} onPerson={onPerson ? (author) => leave(() => onPerson(author)) : undefined}
      onRemove={onRemove ? () => { setViewers(false); setTimeout(removeStory, 60); } : undefined} onCount={(views) => patch(story.id, { views })} /> : null}
  </Modal>;
}

/** Hazır hikâye kareyi doldurur; başka oranda bir fotoğraf bütünüyle görünür, arkasını kendi bulanık hâli kaplar. */
function Photo({ story, ratio, onReady }: { story: Story; ratio: number; onReady: () => void }) {
  const [failed, setFailed] = useState(false);
  const aspect = story.aspect ?? 0;
  const fills = aspect > 0 && Math.abs(aspect / ratio - 1) < 0.2;
  if (!story.photo || failed) return <View style={styles.missing}><Ionicons name="image-outline" size={44} color="#8FA1BF" /><Text style={styles.missingText}>{t('Fotoğraf yüklenemedi')}</Text></View>;
  return <>
    {fills ? null : <Image source={{ uri: story.photo }} blurRadius={26} resizeMode="cover" fadeDuration={0} style={[styles.image, styles.blurred]} accessible={false} />}
    <Image source={{ uri: story.photo }} resizeMode={fills ? 'cover' : 'contain'} fadeDuration={0} style={styles.image} accessible={false} onLoad={onReady} onError={() => { setFailed(true); onReady(); }} />
  </>;
}

function IconTap({ icon, label, onPress, size = 25, color = '#FFFFFF', pop }: { icon: IconName; label: string; onPress: () => void; size?: number; color?: string; pop?: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  const before = useRef(pop);
  useEffect(() => {
    if (pop && !before.current) { scale.setValue(0.7); Animated.spring(scale, { toValue: 1, ...springs.bounce, useNativeDriver: true, isInteraction: false }).start(); }
    before.current = pop;
  }, [pop, scale]);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
    <Animated.View style={{ transform: [{ scale }] }}><Ionicons name={icon} size={size} color={color} /></Animated.View>
  </Pressable>;
}
function FootAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
    <Ionicons name={icon} size={21} color="#FFFFFF" /><Text numberOfLines={1} style={styles.actionText}>{label}</Text>
  </Pressable>;
}

/** Kendi hikâyende yukarı kaydırınca: kimler gördü, kim beğendi, ankete kim ne dedi. */
function ViewersPanel({ story, height, bottom, onClose, onPerson, onRemove, onCount }: { story: Story; height: number; bottom: number; onClose: () => void; onPerson?: (author: StoryAuthor) => void; onRemove?: () => void; onCount: (views: number) => void }) {
  const [data, setData] = useState<{ story: Story; viewers: Viewer[] }>();
  const [failed, setFailed] = useState(false);
  const rise = useRef(new Animated.Value(0)).current;
  const count = useRef(onCount);
  count.current = onCount;
  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    storyViewers(story.id, signal).then((result) => { setData(result); count.current(result.viewers.length); }).catch(() => { if (!signal?.aborted) setFailed(true); });
  }, [story.id]);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => { Animated.spring(rise, { toValue: 1, ...springs.enter, useNativeDriver: true, isInteraction: false }).start(); }, [rise]);
  const close = useCallback(() => { Animated.timing(rise, { toValue: 0, duration: 190, useNativeDriver: true, isInteraction: false }).start(onClose); }, [onClose, rise]);
  const shut = useRef(close);
  shut.current = close;
  const tall = Math.min(height * 0.62, 560);
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, { dy }) => rise.setValue(1 - Math.max(0, dy) / 480),
    onPanResponderRelease: (_, { dy, vy }) => { if (dy > 80 || vy > 0.8) shut.current(); else Animated.spring(rise, { toValue: 1, ...springs.release, useNativeDriver: true, isInteraction: false }).start(); },
  }));
  const poll = data?.story.poll;
  return <View style={StyleSheet.absoluteFill}>
    <Animated.View style={[styles.panelBack, { opacity: rise }]}><Pressable accessibilityLabel={t('Kapat')} onPress={close} style={styles.fill} /></Animated.View>
    <Animated.View style={[styles.panel, { height: tall, paddingBottom: Math.max(bottom, 12), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [tall, 0], extrapolateRight: 'clamp' }) }] }]}>
      <View {...pan.panHandlers} style={styles.panelHead}>
        <View style={styles.grip} />
        <View style={styles.panelRow}>
          <Ionicons name="eye-outline" size={22} color="#FFFFFF" /><Text style={styles.panelCount}>{data?.viewers.length ?? story.views ?? 0}</Text>
          <Ionicons name="heart" size={20} color={pin('#FF4D67')} /><Text style={styles.panelCount}>{data?.story.likes ?? story.likes}</Text>
          <View style={styles.fill} />
          {onRemove ? <IconTap icon="trash-outline" size={23} label={t('Hikâyeyi sil')} onPress={onRemove} /> : null}
        </View>
      </View>
      <FlatList data={data?.viewers ?? []} keyExtractor={(row) => row.person.id} contentContainerStyle={styles.panelList}
        ListHeaderComponent={poll ? <ScrollView scrollEnabled={false} contentContainerStyle={styles.panelPoll}><StoryPollCard poll={poll} width={300} /></ScrollView> : undefined}
        ListEmptyComponent={failed ? <Pressable accessibilityRole="button" onPress={() => load()} style={styles.panelEmpty}><Text style={styles.panelNote}>{t('Yüklenemedi, tekrar dene')}</Text></Pressable>
          : data ? <View style={styles.panelEmpty}><Text style={styles.panelNote}>{t('Hikâyeni görenler burada listelenir.')}</Text></View> : <ActivityIndicator color="#FFFFFF" style={styles.panelEmpty} />}
        renderItem={({ item }) => <Pressable accessibilityRole="button" disabled={!onPerson} onPress={() => onPerson?.(item.person)} style={({ pressed }) => [styles.viewer, pressed && styles.pressed]}>
          <PersonAvatar name={item.person.name} avatar={item.person.avatar} size={46} />
          <View style={styles.viewerText}>
            <PersonName name={item.person.name} plus={item.person.plus} biz={item.person.biz} mark={item.person.mark} style={styles.viewerName} />
            <Text style={styles.viewerNote} numberOfLines={1}>{poll && item.choice !== null ? poll.options[item.choice] : '@' + item.person.handle}</Text>
          </View>
          {item.liked ? <Ionicons name="heart" size={20} color={pin('#FF4D67')} accessibilityLabel={t('Beğendi')} /> : null}
        </Pressable>} />
    </Animated.View>
  </View>;
}

const styles = PinnedStyles.create({
  back: { ...StyleSheet.absoluteFill, backgroundColor: '#05070D' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1, minWidth: 0 },
  page: { ...StyleSheet.absoluteFill, alignItems: 'center' },
  frame: { overflow: 'hidden', borderRadius: 16, borderCurve: 'continuous', backgroundColor: '#10182A' },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  blurred: { opacity: 0.55 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  missingText: { color: '#8FA1BF', fontSize: 15, fontWeight: '600' },
  over: { position: 'absolute', overflow: 'hidden', borderRadius: 16, borderCurve: 'continuous' },
  topShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  bars: { flexDirection: 'row', gap: 3, paddingTop: 9, paddingHorizontal: 10 },
  bar: { flex: 1, height: 2.5, borderRadius: 2, overflow: 'hidden', backgroundColor: '#FFFFFF59' },
  barFill: { flex: 1, backgroundColor: '#FFFFFF' },
  head: { flexDirection: 'row', alignItems: 'center', paddingStart: 11, paddingEnd: 3, paddingTop: 7 },
  who: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  whoText: { flex: 1, minWidth: 0, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { color: '#FFFFFF', fontSize: 15.5, lineHeight: 20, fontWeight: '700' },
  time: { flexShrink: 0, color: '#FFFFFFD1', fontSize: 14, lineHeight: 19 },
  close: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  closeText: { color: '#FFFFFFE0', fontSize: 12.5, lineHeight: 16, fontWeight: '600' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  place: { alignSelf: 'flex-start', maxWidth: '82%', minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 5, marginStart: 11, marginTop: 9, paddingHorizontal: 12, borderRadius: 17, backgroundColor: '#0A122699' },
  placeText: { flexShrink: 1, color: '#FFFFFF', fontSize: 14.5, lineHeight: 19, fontWeight: '700' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  words: { paddingHorizontal: 18, paddingTop: 60, paddingBottom: 20, gap: 4 },
  title: { color: '#FFFFFF', fontSize: 21, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4 },
  text: { color: '#FFFFFFF0', fontSize: 16, lineHeight: 22 },
  poll: { alignItems: 'center', paddingBottom: 36, paddingTop: 8 },
  foot: { position: 'absolute', alignSelf: 'center', width: '100%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12 },
  input: { flex: 1, minHeight: 46, marginEnd: 4, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 23, borderWidth: 1, borderColor: '#FFFFFF6B', backgroundColor: '#0E1626', color: '#FFFFFF', fontSize: 16 },
  hint: { flex: 1, color: '#FFFFFF94', fontSize: 14, lineHeight: 18, paddingHorizontal: 6 },
  views: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 6 },
  viewsText: { flexShrink: 1, color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '700' },
  action: { minWidth: 72, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 6 },
  actionText: { color: '#FFFFFF', fontSize: 11.5, lineHeight: 15, fontWeight: '600' },
  dim: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#05070DB3' },
  quick: { width: 300, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 14 },
  quickTap: { width: 75, height: 62, alignItems: 'center', justifyContent: 'center' },
  quickText: { fontSize: 40, lineHeight: 50 },
  grow: { transform: [{ scale: 1.25 }] },
  toast: { position: 'absolute', alignSelf: 'center', top: '46%', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 24, backgroundColor: '#0A1226E6' },
  toastText: { color: '#FFFFFF', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  panelBack: { ...StyleSheet.absoluteFill, backgroundColor: '#00000080' },
  panel: { position: 'absolute', bottom: 0, alignSelf: 'center', width: '100%', maxWidth: 560, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous', backgroundColor: '#121B2D' },
  panelHead: { paddingTop: 9, paddingBottom: 6 },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#FFFFFF52' },
  panelRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 7, paddingStart: 20, paddingEnd: 10 },
  panelCount: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginEnd: 10 },
  panelList: { paddingHorizontal: 14, paddingBottom: 10 },
  panelPoll: { alignItems: 'center', paddingBottom: 14 },
  panelEmpty: { minHeight: 130, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  panelNote: { color: '#B9C5DA', fontSize: 16, lineHeight: 22, textAlign: 'center' },
  viewer: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6 },
  viewerText: { flex: 1, minWidth: 0 },
  viewerName: { color: '#FFFFFF', fontSize: 16, lineHeight: 21, fontWeight: '700' },
  viewerNote: { color: '#B9C5DA', fontSize: 14, lineHeight: 19 },
  pressed: { opacity: 0.62 },
});
