import * as Sharing from 'expo-sharing';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Image, PanResponder, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { FlatListProps, GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PinnedStatusBar, PinnedStyles } from '../../../appearance/pinned';
import { t } from '../../../i18n';
import { clock, longDate } from '../../../i18n/dates';
import { haptics } from '../../../services/haptics';
import { knownChatPhoto, loadChatPhoto } from '../../../services/social/messages';
import type { FriendMessage } from '../../../services/social/messages';
import { useReduceMotion } from '../../motion';
import { useBackLayer } from './back';
import { ChatIcon } from './ChatParts';

const MAX = 4;
const viewability = { itemVisiblePercentThreshold: 60 };
const between = (event: GestureResponderEvent) => {
  const [a, b] = event.nativeEvent.touches;
  return b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
};

/**
 * Sohbetteki fotoğraflar tam ekranda: yana kaydırınca öbür fotoğraf, iki parmakla ya da çift dokunuşla yakınlaştırma,
 * aşağı çekince kapanır, tek dokunuş yazıları gizler.
 */
export function PhotoViewer({ photos, startId, friendId, bearer, nameOf, onClose }: {
  photos: FriendMessage[]; startId: string; friendId: string; bearer?: string; nameOf: (message: FriendMessage) => string; onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const reduce = useReduceMotion();
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((photo) => photo.id === startId)));
  const [start] = useState(index);
  const [bars, setBars] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [shown] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const leaving = useRef(false);
  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduce) { onClose(); return; }
    Animated.timing(shown, { toValue: 0, duration: 170, useNativeDriver: true }).start(onClose);
  }, [onClose, reduce, shown]);
  useEffect(() => {
    if (!reduce) Animated.timing(shown, { toValue: 1, duration: 190, useNativeDriver: true }).start();
  }, [reduce, shown]);
  useBackLayer(true, close);
  const onViewable = useRef<NonNullable<FlatListProps<FriendMessage>['onViewableItemsChanged']>>(({ viewableItems }) => { const next = viewableItems[0]?.index; if (next != null) setIndex(next); }).current;
  const toggleBars = useCallback(() => setBars((value) => !value), []);
  const current = photos[Math.min(index, photos.length - 1)];
  const at = current ? new Date(current.createdAt) : undefined;
  async function share() {
    if (!current || !bearer) return;
    try { await Sharing.shareAsync(await loadChatPhoto(friendId, current.id, bearer), { mimeType: 'image/jpeg', UTI: 'public.jpeg' }); } catch { haptics.error(); }
  }
  return <Animated.View accessibilityViewIsModal onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    style={[styles.layer, { top: -insets.top, bottom: -insets.bottom, opacity: shown }]}>
    <PinnedStatusBar style="light" />
    {height > 0 ? <FlatList data={photos} horizontal pagingEnabled scrollEnabled={!zoomed} showsHorizontalScrollIndicator={false} keyExtractor={(photo) => photo.id}
      initialScrollIndex={start} getItemLayout={(_data, position) => ({ length: width, offset: width * position, index: position })} initialNumToRender={1} windowSize={3} maxToRenderPerBatch={2}
      viewabilityConfig={viewability} onViewableItemsChanged={onViewable}
      renderItem={({ item, index: position }) => <ZoomPhoto photo={item} width={width} height={height} active={position === index} friendId={friendId} bearer={bearer} onTap={toggleBars} onZoom={setZoomed} onClose={close} />} /> : null}
    {bars ? <>
      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 6 }]}>
        <View pointerEvents="none" style={styles.copy}>
          <Text style={styles.name} numberOfLines={1}>{current ? nameOf(current) : ''}</Text>
          <Text style={styles.time}>{at ? longDate(at) + ' · ' + clock(at) : ''}{photos.length > 1 ? ' · ' + (index + 1) + '/' + photos.length : ''}</Text>
        </View>
        <ChatIcon icon="share-outline" label={t('Paylaş')} onPress={() => { void share(); }} light />
        <ChatIcon icon="close" label={t('Fotoğrafı kapat')} onPress={close} light />
      </View>
      {current?.text ? <View pointerEvents="none" style={[styles.caption, { paddingBottom: insets.bottom + 18 }]}><Text style={styles.captionText} numberOfLines={6}>{current.text}</Text></View> : null}
    </> : null}
  </Animated.View>;
}

const ZoomPhoto = memo(function ZoomPhoto({ photo, width, height, active, friendId, bearer, onTap, onZoom, onClose }: {
  photo: FriendMessage; width: number; height: number; active: boolean; friendId: string; bearer?: string; onTap: () => void; onZoom: (zoomed: boolean) => void; onClose: () => void;
}) {
  const [uri, setUri] = useState(() => knownChatPhoto(photo.id));
  useEffect(() => {
    if (uri || !bearer) return undefined;
    let current = true;
    void loadChatPhoto(friendId, photo.id, bearer).then((file) => { if (current) setUri(file); }).catch(() => undefined);
    return () => { current = false; };
  }, [bearer, friendId, photo.id, uri]);
  const [scale] = useState(() => new Animated.Value(1));
  const [x] = useState(() => new Animated.Value(0));
  const [y] = useState(() => new Animated.Value(0));
  const now = useRef({ scale: 1, x: 0, y: 0 });
  const calls = useRef({ onTap, onZoom, onClose, width, height });
  calls.current = { onTap, onZoom, onClose, width, height };
  const [actions] = useState(() => {
    const move = (next: { scale: number; x: number; y: number }, animated: boolean) => {
      const { width: w, height: h } = calls.current;
      const roomX = (w * (next.scale - 1)) / 2, roomY = (h * (next.scale - 1)) / 2;
      const target = { scale: next.scale, x: Math.max(-roomX, Math.min(roomX, next.x)), y: Math.max(-roomY, Math.min(roomY, next.y)) };
      now.current = target;
      if (!animated) { scale.setValue(target.scale); x.setValue(target.x); y.setValue(target.y); return; }
      const spring = { damping: 24, stiffness: 240, mass: 0.8, useNativeDriver: true };
      Animated.parallel([Animated.spring(scale, { toValue: target.scale, ...spring }), Animated.spring(x, { toValue: target.x, ...spring }), Animated.spring(y, { toValue: target.y, ...spring })]).start();
    };
    let from = { scale: 1, x: 0, y: 0 };
    let spread = 0;
    let pulling = false;
    let moved = false;
    let lastTap = 0;
    let tapTimer: ReturnType<typeof setTimeout> | undefined;
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length > 1,
      onMoveShouldSetPanResponder: (event, gesture) => event.nativeEvent.touches.length > 1 || now.current.scale > 1 || Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.4,
      onMoveShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length > 1,
      onPanResponderTerminationRequest: () => now.current.scale === 1 && !pulling,
      onPanResponderGrant: () => { from = { ...now.current }; spread = 0; pulling = false; moved = false; },
      onPanResponderMove: (event, gesture) => {
        const distance = between(event);
        if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8) moved = true;
        if (distance) {
          moved = true;
          if (!spread) { spread = distance; from = { ...now.current }; return; }
          const next = Math.max(1, Math.min(MAX, from.scale * distance / spread));
          move({ scale: next, x: from.x * next / from.scale, y: from.y * next / from.scale }, false);
          return;
        }
        // İkinci parmak kalktı: kalan parmak kaldığı yerden sürükler.
        if (spread) { spread = 0; from = { scale: now.current.scale, x: now.current.x - gesture.dx, y: now.current.y - gesture.dy }; }
        if (now.current.scale > 1) { move({ scale: now.current.scale, x: from.x + gesture.dx, y: from.y + gesture.dy }, false); return; }
        if (pulling || Math.abs(gesture.dy) > Math.abs(gesture.dx)) { pulling = true; y.setValue(gesture.dy); scale.setValue(Math.max(0.8, 1 - Math.abs(gesture.dy) / 1_400)); }
      },
      onPanResponderRelease: (event, gesture) => {
        if (pulling) {
          pulling = false;
          if (Math.abs(gesture.dy) > 110 || Math.abs(gesture.vy) > 0.9) { calls.current.onClose(); return; }
          move({ scale: 1, x: 0, y: 0 }, true);
          return;
        }
        if (moved) { calls.current.onZoom(now.current.scale > 1.02); if (now.current.scale <= 1.02) move({ scale: 1, x: 0, y: 0 }, true); return; }
        const time = Date.now();
        clearTimeout(tapTimer);
        if (time - lastTap < 280) {
          lastTap = 0;
          const grow = now.current.scale === 1;
          const { width: w, height: h } = calls.current;
          move(grow ? { scale: 2.5, x: (w / 2 - event.nativeEvent.pageX) * 1.5, y: (h / 2 - event.nativeEvent.pageY) * 1.5 } : { scale: 1, x: 0, y: 0 }, true);
          calls.current.onZoom(grow);
          return;
        }
        lastTap = time;
        tapTimer = setTimeout(() => calls.current.onTap(), 290);
      },
      onPanResponderTerminate: () => { pulling = false; if (now.current.scale === 1) move({ scale: 1, x: 0, y: 0 }, true); },
    });
    return { pan, reset: () => move({ scale: 1, x: 0, y: 0 }, false), stop: () => clearTimeout(tapTimer) };
  });
  useEffect(() => { if (!active) actions.reset(); }, [actions, active]);
  useEffect(() => actions.stop, [actions]);
  return <View {...actions.pan.panHandlers} accessible accessibilityRole="image" accessibilityLabel={t('Sohbet fotoğrafı')} style={[styles.page, { width, height }]}>
    {uri ? <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }, { translateY: y }, { scale }] }]}>
      <Image source={{ uri }} style={styles.image} resizeMode="contain" fadeDuration={0} />
    </Animated.View> : <ActivityIndicator color="#FFFFFF" />}
  </View>;
});

const styles = PinnedStyles.create({
  layer: { position: 'absolute', start: 0, end: 0, backgroundColor: '#0D0A14', zIndex: 8 },
  page: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  top: { position: 'absolute', start: 0, end: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  copy: { flex: 1, minWidth: 0 },
  name: { color: '#FFFFFF', fontSize: 17, lineHeight: 22, fontWeight: '800', textShadowColor: '#00000099', textShadowRadius: 6 },
  time: { color: '#FFFFFFD9', fontSize: 13, lineHeight: 18, textShadowColor: '#00000099', textShadowRadius: 6 },
  caption: { position: 'absolute', bottom: 0, start: 0, end: 0, paddingHorizontal: 20, paddingTop: 14, backgroundColor: '#0D0A1499' },
  captionText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22 },
});
