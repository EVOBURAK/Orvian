import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, FlatList, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Modal } from '../Modal';
import { Pressable } from '../Pressable';
import type { ImageSourcePropType } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PlacePhoto } from '../../data/placePhotos';
import { getPlaceCoordinates } from '../../data/places';
import type { FeedPost, Place } from '../../data/places';
import { useReduceMotion } from '../motion';
import { PhotoCredit } from '../PhotoCredit';
import { TravelButton, TravelIconButton, travel } from '../TravelUI';

import { t, tx } from '../../i18n';
export type FeedStory = {
  id: string;
  title: string;
  label?: string;
  source: ImageSourcePropType;
  location?: string;
  description?: string;
  credit?: PlacePhoto;
  place?: Place;
  post?: FeedPost;
};

type RailProps = {
  stories: readonly FeedStory[];
  onAdd: () => void;
  onOpen: (index: number) => void;
};

type ViewerProps = {
  stories: readonly FeedStory[];
  start: number;
  active?: boolean;
  onClose: () => void;
  isSaved: (story: FeedStory) => boolean;
  onSave: (story: FeedStory) => void;
  onMap: (place: Place) => void;
};

function storyKind(story: FeedStory) {
  if (story.post?.isStory) return t('Fotoğraf hikâyesi');
  if (story.post) return t('Fotoğraf notu');
  return t('Yer hikâyesi');
}

export const FeedStoryRail = memo(function FeedStoryRail({ stories, onAdd, onOpen }: RailProps) {
  const { fontScale } = useWindowDimensions();
  const tileWidth = Math.round(75 * Math.min(Math.max(1, fontScale), 1.65));
  const add = <View style={styles.storyStarter}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Hikâye ekle')} onPress={onAdd}
      style={({ pressed }) => [styles.tile, styles.addTile, { width: tileWidth }, pressed && styles.pressed]}>
      <View style={styles.addSurface}>
        <View style={styles.addIcon}><Ionicons name="add" size={20} color="#432A24" /></View>
      </View>
      <Text style={styles.addLabel}>{t('Hikâye ekle')}</Text>
    </Pressable>
    {!stories.length ? <Text style={styles.storyHint}>{t('Hikâyeler 24 saat görünür.')}</Text> : null}
  </View>;

  return (
    <FlatList horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}
      data={stories} keyExtractor={(story) => story.id} ListHeaderComponent={add}
      initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3} keyboardShouldPersistTaps="handled"
      renderItem={({ item: story, index }) => (
        <Pressable accessibilityRole="button" accessibilityLabel={`${storyKind(story)}: ${story.title}`}
          onPress={() => onOpen(index)} style={({ pressed }) => [styles.tile, { width: tileWidth }, pressed && styles.pressed]}>
          <LinearGradient colors={['#663CBB', '#AB83FE', '#FDA85B']} start={{ x: 0.05, y: 0.08 }}
            end={{ x: 0.9, y: 0.95 }} style={styles.ring}>
            <StoryPhoto source={story.source} />
          </LinearGradient>
          <Text style={styles.tileLabel}>{story.label || story.title}</Text>
        </Pressable>
      )} />
  );
});

function StoryPhoto({ source, full = false }: { source: ImageSourcePropType; full?: boolean }) {
  const [failedSource, setFailedSource] = useState<ImageSourcePropType>();
  return (
    <View style={full ? styles.fullPhoto : styles.thumbnail}>
      {failedSource === source ? (
        <View style={styles.imageFallback} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="image-outline" size={full ? 38 : 22} color={full ? '#AFA4C2' : travel.faint} />
        </View>
      ) : (
        <Image source={source} style={styles.image} resizeMode={full ? 'contain' : 'cover'} accessible={false} fadeDuration={full ? undefined : 0}
          onError={() => setFailedSource(source)} />
      )}
    </View>
  );
}

const STORY_DURATION = 5200;
const MAX_BARS = 12;

export function FeedStoryViewer({ stories, start, active = true, onClose, isSaved, onSave, onMap }: ViewerProps) {
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [screenReader, setScreenReader] = useState(true);
  const [cursor, setCursor] = useState({ index: start, revision: 0 });
  const [holding, setHolding] = useState(false);
  const [paused, setPaused] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const remaining = useRef(STORY_DURATION);
  const index = cursor.index;
  const current = stories[index];
  const storyId = current?.id;
  const manual = reduceMotion || screenReader;

  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (value) => {
      changed = true;
      setScreenReader(value);
    });
    AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => { if (active && !changed) setScreenReader(value); })
      .catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);

  const select = useCallback((nextIndex: number) => {
    setHolding(false);
    setCursor((previous) => ({ index: nextIndex, revision: previous.revision + 1 }));
  }, []);

  const next = useCallback(() => {
    if (index + 1 < stories.length) select(index + 1);
    else onClose();
  }, [index, onClose, select, stories.length]);

  useEffect(() => {
    remaining.current = STORY_DURATION;
    progress.setValue(0);
  }, [cursor, progress, storyId]);

  useEffect(() => {
    if (!active || !storyId || holding || manual || paused) return;
    if (remaining.current <= 0) { next(); return; }

    const startedAt = Date.now();
    const animation = Animated.timing(progress, {
      toValue: 1, duration: remaining.current, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    animation.start(({ finished }) => { if (finished) next(); });
    return () => {
      animation.stop();
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
    };
  }, [active, cursor, holding, manual, next, paused, progress, storyId]);

  useEffect(() => {
    if (storyId === undefined) onClose();
  }, [onClose, storyId]);

  if (!current) return null;

  const previous = () => select(Math.max(0, index - 1));
  const place = current.place;
  const saved = isSaved(current);
  const from = Math.max(0, Math.min(index - 5, stories.length - MAX_BARS));

  return (
    <Modal visible animationType={manual ? 'none' : 'fade'} onRequestClose={onClose} statusBarTranslucent>
      <StatusBar style="light" />
      <SafeAreaView style={styles.viewer}>
        <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {stories.slice(from, from + MAX_BARS).map((story, offset) => {
            const position = from + offset;
            return <View key={story.id} style={styles.bar}>
              {position < index || (position === index && manual) ? <View style={styles.barFill} /> : null}
              {position === index && !manual ? (
                <Animated.View style={[styles.barFill, { transformOrigin: 'left', transform: [{ scaleX: progress }] }]} />
              ) : null}
            </View>;
          })}
        </View>

        <View style={styles.viewerHeader}>
          <Text style={styles.viewerKicker}>{storyKind(current)} · {index + 1}/{stories.length}</Text>
          {!manual ? (
            <TravelIconButton icon={paused ? 'play' : 'pause'} dark color={travel.inverse}
              label={paused ? t('Oynat') : t('Duraklat')} onPress={() => setPaused(!paused)} />
          ) : null}
          <TravelIconButton icon="close" label={t('Kapat')} dark color={travel.inverse} onPress={onClose} />
        </View>

        <View style={styles.media}>
          <StoryPhoto key={current.id} source={current.source} full />
          <View style={styles.mediaTouch} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Pressable style={styles.touchPrevious} accessible={false} onPress={previous}
              onLongPress={() => setHolding(true)} onPressOut={() => setHolding(false)} delayLongPress={180} />
            <Pressable style={styles.touchNext} accessible={false} onPress={next}
              onLongPress={() => setHolding(true)} onPressOut={() => setHolding(false)} delayLongPress={180} />
          </View>
          <View pointerEvents="box-none" style={styles.viewerArrows}>
            <TravelIconButton icon="chevron-back" label={t('Önceki hikâye')} dark floating color={travel.inverse} onPress={previous} />
            <TravelIconButton icon="chevron-forward" label={index + 1 === stories.length ? t('Bitir') : t('Sonraki hikâye')}
              dark floating color={travel.inverse} onPress={next} />
          </View>
        </View>

        <View style={styles.details}>
          <ScrollView key={current.id} style={[styles.detailsScroll, { maxHeight: Math.max(112, height * 0.42) }]}
            contentContainerStyle={styles.detailsContent} onScrollBeginDrag={() => setPaused(true)}>
            {current.location ? <Text style={styles.location}>{tx(current.location)}</Text> : null}
            <Text style={styles.title} accessibilityRole="header">{tx(current.title)}</Text>
            {current.description ? <Text style={styles.description}>{tx(current.description)}</Text> : null}
            {current.credit ? <View style={styles.credit}><PhotoCredit photo={current.credit} /></View> : null}
          </ScrollView>
          {place || current.post ? (
            <View style={styles.actions}>
              {place && getPlaceCoordinates(place) ? (
                <TravelButton title={t('Haritada gör')} icon="map-outline" onPress={() => onMap(place)} />
              ) : null}
              <TravelIconButton icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? t('Kayıttan çıkar') : t('Kaydet')}
                selected={saved} onPress={() => onSave(current)} />
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  rail: { gap: 6, paddingVertical: 2, alignItems: 'flex-start' },
  storyStarter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  storyHint: { maxWidth: 154, color: '#625B70', fontSize: 12.5, lineHeight: 17 },
  tile: { gap: 5, alignItems: 'center', minHeight: 81, paddingBottom: 4 },
  addTile: { paddingHorizontal: 2 },
  addSurface: { width: 62, height: 62, borderRadius: 31, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFBF7', borderWidth: 1, borderColor: '#EFDBC9' },
  addIcon: { width: 31, height: 31, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FADDB8' },
  addLabel: { color: '#211638', fontSize: 12, lineHeight: 15, fontWeight: '800', textAlign: 'center', paddingHorizontal: 3 },
  ring: { width: 62, height: 62, padding: 2, borderRadius: 31, borderCurve: 'continuous' },
  tileLabel: { color: '#211638', fontSize: 12, lineHeight: 15, fontWeight: '800', textAlign: 'center', paddingHorizontal: 2 },
  thumbnail: { flex: 1, borderRadius: 31, borderCurve: 'continuous', borderWidth: 1, borderColor: '#FFFDFC', overflow: 'hidden', backgroundColor: travel.subtle },
  fullPhoto: { ...StyleSheet.absoluteFill, backgroundColor: '#241733' },
  image: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.64 },
  viewer: { flex: 1, paddingHorizontal: 12, backgroundColor: '#1D132A' },
  bars: { flexDirection: 'row', gap: 4, paddingTop: 8, paddingHorizontal: 3 },
  bar: { flex: 1, height: 3, overflow: 'hidden', borderRadius: 2, backgroundColor: '#675875' },
  barFill: { flex: 1, backgroundColor: '#FBF8FF' },
  viewerHeader: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingLeft: 4 },
  viewerKicker: { flex: 1, color: '#F2E9FA', fontSize: 13, lineHeight: 18, fontWeight: '700' },
  media: { flex: 1, minHeight: 60, marginBottom: 8, overflow: 'hidden', borderRadius: 24 },
  mediaTouch: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  touchPrevious: { flex: 1 },
  touchNext: { flex: 2 },
  viewerArrows: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  details: { backgroundColor: '#FBF8FF', borderRadius: 24, overflow: 'hidden', marginBottom: 8 },
  detailsScroll: { flexGrow: 0 },
  detailsContent: { paddingHorizontal: 15, paddingTop: 13, paddingBottom: 12, gap: 4 },
  location: { color: travel.pine, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  title: { color: travel.ink, fontSize: 23, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  description: { color: travel.muted, fontSize: 14, lineHeight: 21 },
  credit: { marginTop: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
});
