import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import type { PlacePhoto } from '../../data/placePhotos';
import type { FeedPost, Place } from '../../data/places';
import { t, tArea, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { MediaGlass } from '../Glass';
import { PhotoCredit } from '../PhotoCredit';
import { Pressable } from '../Pressable';
import { usePlacePhoto } from '../usePlacePhoto';

export type Memory = { kind: 'place'; place: Place } | { kind: 'note'; post: FeedPost };
export const memoryKey = (item: Memory) => item.kind === 'place' ? 'place-' + item.place.id : 'note-' + item.post.id;

/** Fotoğrafını eklediğin yer duvarda bir kez, kendi fotoğrafınla görünür. */
export function placesWithoutPhoto(photos: readonly FeedPost[], visited: readonly Place[]) {
  const covered = new Set(photos.map((post) => post.placeId));
  return visited.filter((place) => !covered.has(place.id));
}

/** Önce kendi fotoğrafların, sonra son gidilen yerler. */
export function recentMemories(photos: readonly FeedPost[], visited: readonly Place[], limit: number): Memory[] {
  const items = photos.slice(0, limit).map((post): Memory => ({ kind: 'note', post }));
  for (let index = visited.length - 1; index >= 0 && items.length < limit; index--) items.push({ kind: 'place', place: visited[index] });
  return items;
}

const GAP = 8;
/**
 * Anı duvarı: tek sayıda anıda ilki tam genişlik, gerisi ikişerli dik kareler. Fotoğrafın kaynağı kartın altında yazar.
 */
export const MemoryGrid = memo(function MemoryGrid({ items, width, savedIds, onOpen, onSave }: {
  items: readonly Memory[]; width: number; savedIds: ReadonlySet<string>; onOpen: (item: Memory) => void; onSave: (id: string) => void;
}) {
  const half = Math.floor((width - GAP) / 2);
  const lead = items.length % 2 === 1;
  return <View style={styles.grid}>
    {items.map((item, index) => {
      const size = lead && index === 0 ? { width, height: Math.round(width * 0.64) } : { width: half, height: Math.round(half * 1.2) };
      return item.kind === 'place'
        ? <PlaceTile key={memoryKey(item)} place={item.place} size={size} saved={savedIds.has(item.place.id)} onOpen={() => onOpen(item)} onSave={() => onSave(item.place.id)} />
        : <Tile key={memoryKey(item)} size={size} title={item.post.title || t('Gezi anısı')} detail={tx(item.post.location ?? '')} icon="image-outline"
          source={item.post.photoUri ? { uri: item.post.photoUri } : undefined} onOpen={() => onOpen(item)} />;
    })}
  </View>;
});

function PlaceTile({ place, ...rest }: { place: Place; size: Size; saved: boolean; onOpen: () => void; onSave: () => void }) {
  const { source, credit } = usePlacePhoto(place);
  return <Tile {...rest} title={place.name} detail={tArea(place.district || place.region)} icon={place.icon} source={source} credit={credit} />;
}

type Size = { width: number; height: number };
function Tile({ size, title, detail, icon, source, credit, saved, onOpen, onSave }: {
  size: Size; title: string; detail?: string; icon: IconName; source?: ImageSourcePropType; credit?: PlacePhoto; saved?: boolean; onOpen: () => void; onSave?: () => void;
}) {
  const uri = source ? Image.resolveAssetSource(source)?.uri : undefined;
  const [failed, setFailed] = useState<string>();
  const photo = source && failed !== uri ? source : undefined;
  const large = size.width > size.height;
  return <View style={[styles.tile, size]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[title, detail].filter(Boolean).join(', ')}
      onPress={() => { haptics.selection(); onOpen(); }} style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.pressed]}>
      <LinearGradient pointerEvents="none" colors={['#B79FE6', '#6B4BB8']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      {photo ? <Image source={photo} style={styles.photo} resizeMode="cover" resizeMethod="resize" accessible={false} onError={() => setFailed(uri)} />
        : <View style={styles.placeholder}><Ionicons name={icon} size={large ? 52 : 40} color="#FFFFFF73" /></View>}
      <LinearGradient pointerEvents="none" colors={['#160C2E00', '#160C2E8C', '#160C2EE0']} locations={[0.35, 0.72, 1]} style={StyleSheet.absoluteFill} />
      <View style={[styles.caption, photo && credit ? styles.captionWithCredit : null]}>
        <Text style={[styles.title, large && styles.titleLarge]} numberOfLines={2}>{tx(title)}</Text>
        {detail ? <Text style={styles.detail} numberOfLines={1}>{detail}</Text> : null}
      </View>
    </Pressable>
    {photo && credit ? <View style={styles.credit}><PhotoCredit photo={credit} onDark /></View> : null}
    {onSave ? <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(saved) }}
      accessibilityLabel={saved ? t('{name} kaydını kaldır', { name: title }) : t('{name} yerini kaydet', { name: title })}
      onPress={() => { haptics.selection(); onSave(); }} style={({ pressed }) => [styles.save, pressed && styles.pressed]}>
      <View style={styles.saveBubble}><MediaGlass radius={16} /><Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color="#FFFFFF" /></View>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#6B4BB8' },
  pressed: { opacity: 0.8 },
  photo: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  placeholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingBottom: 30 },
  caption: { position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: 13, gap: 1 },
  captionWithCredit: { paddingBottom: 27 },
  title: { color: '#FFFFFF', fontSize: 16.5, lineHeight: 20, fontWeight: '800', letterSpacing: -0.3 },
  titleLarge: { fontSize: 23, lineHeight: 28, letterSpacing: -0.6 },
  detail: { color: '#FFFFFFD9', fontSize: 13, lineHeight: 17, fontWeight: '600' },
  credit: { position: 'absolute', start: 14, end: 14, bottom: 10, opacity: 0.8 },
  save: { position: 'absolute', end: 3, top: 3, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  saveBubble: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
