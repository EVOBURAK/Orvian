import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PlacePhoto } from '../../data/placePhotos';
import { getPlaceCoordinates } from '../../data/places';
import type { FeedPost, Place } from '../../data/places';
import { useReduceMotion } from '../motion';
import { PhotoCredit } from '../PhotoCredit';
import { TravelButton, TravelIconButton, travel } from '../TravelUI';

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
  onClose: () => void;
  isSaved: (story: FeedStory) => boolean;
  onSave: (story: FeedStory) => void;
  onMap: (place: Place) => void;
};

function storyKind(story: FeedStory) {
  if (story.post?.isStory) return 'Fotoğraf hikâyesi';
  if (story.post) return 'Fotoğraf notu';
  return 'Yer hikâyesi';
}

export const FeedStoryRail = memo(function FeedStoryRail({ stories, onAdd, onOpen }: RailProps) {
  const { fontScale } = useWindowDimensions();
  const tileWidth = Math.round(68 * Math.min(Math.max(1, fontScale), 1.8));

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
      <Pressable accessibilityRole="button" accessibilityLabel="Hikâye ekle" onPress={onAdd}
        style={({ pressed }) => [styles.tile, styles.addTile, { width: tileWidth }, pressed && styles.pressed]}>
        <LinearGradient colors={['#FAF5FF', '#F1E8FB']} style={styles.addCircle}>
          <View style={styles.addIcon}><Ionicons name="add" size={19} color={travel.inverse} /></View>
        </LinearGradient>
        <Text style={styles.addLabel}>Hikâye ekle</Text>
      </Pressable>
      {stories.map((story, index) => (
        <Pressable key={story.id} accessibilityRole="button" accessibilityLabel={`${storyKind(story)}: ${story.title}`}
          onPress={() => onOpen(index)} style={({ pressed }) => [styles.tile, { width: tileWidth }, pressed && styles.pressed]}>
          <View style={styles.ring}>
            <StoryPhoto source={story.source} />
          </View>
          <Text style={styles.tileLabel}>{story.label || story.title}</Text>
        </Pressable>
      ))}
    </ScrollView>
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
        <Image source={source} style={styles.image} resizeMode={full ? 'contain' : 'cover'} accessible={false}
          onError={() => setFailedSource(source)} />
      )}
    </View>
  );
}

const STORY_DURATION = 5200;
const MAX_BARS = 12;

export function FeedStoryViewer({ stories, start, onClose, isSaved, onSave, onMap }: ViewerProps) {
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
    if (!storyId || holding || manual || paused) return;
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
  }, [cursor, holding, manual, next, paused, progress, storyId]);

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
              label={paused ? 'Oynat' : 'Duraklat'} onPress={() => setPaused(!paused)} />
          ) : null}
          <TravelIconButton icon="close" label="Kapat" dark color={travel.inverse} onPress={onClose} />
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
            <TravelIconButton icon="chevron-back" label="Önceki hikâye" dark floating color={travel.inverse} onPress={previous} />
            <TravelIconButton icon="chevron-forward" label={index + 1 === stories.length ? 'Bitir' : 'Sonraki hikâye'}
              dark floating color={travel.inverse} onPress={next} />
          </View>
        </View>

        <View style={styles.details}>
          <ScrollView key={current.id} style={[styles.detailsScroll, { maxHeight: Math.max(112, height * 0.42) }]}
            contentContainerStyle={styles.detailsContent} onScrollBeginDrag={() => setPaused(true)}>
            {current.location ? <Text style={styles.location}>{current.location}</Text> : null}
            <Text style={styles.title} accessibilityRole="header">{current.title}</Text>
            {current.description ? <Text style={styles.description}>{current.description}</Text> : null}
            {current.credit ? <View style={styles.credit}><PhotoCredit photo={current.credit} /></View> : null}
          </ScrollView>
          {place || current.post ? (
            <View style={styles.actions}>
              {place && getPlaceCoordinates(place) ? (
                <TravelButton title="Haritada gör" icon="map-outline" onPress={() => onMap(place)} />
              ) : null}
              <TravelIconButton icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıttan çıkar' : 'Kaydet'}
                selected={saved} onPress={() => onSave(current)} />
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  rail: { paddingHorizontal: 18, paddingVertical: 2, gap: 5, alignItems: 'flex-start' },
  tile: { gap: 5, alignItems: 'center', minHeight: 84, paddingTop: 2, paddingBottom: 3 },
  addTile: { borderRadius: 15, backgroundColor: '#FCF9FF', borderWidth: 1, borderColor: '#EAE0F5', paddingHorizontal: 4, paddingTop: 4, paddingBottom: 6 },
  addCircle: { width: 53, height: 51, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  addIcon: { width: 27, height: 27, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#40236A' },
  addLabel: { color: '#3B225F', fontSize: 11, lineHeight: 13, fontWeight: '800', textAlign: 'center', paddingHorizontal: 6 },
  ring: { width: 60, height: 60, padding: 3, borderRadius: 30, borderWidth: 1.5, borderColor: '#6F4094', backgroundColor: travel.surface },
  tileLabel: { color: '#30204C', fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center', paddingHorizontal: 2 },
  thumbnail: { flex: 1, borderRadius: 25, overflow: 'hidden', backgroundColor: travel.subtle },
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
