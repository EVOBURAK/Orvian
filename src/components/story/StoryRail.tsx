import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { t, tn } from '../../i18n';
import type { StoryPerson } from '../../services/social/stories';
import { Pressable } from '../Pressable';
import { PersonAvatar } from '../social/PeopleSheet';
import { travel } from '../TravelUI';

const RING = 76, FACE = 66;
const fresh = [pin('#1D7FE0'), pin('#38B6F2'), pin('#FF9A3D')] as const;

/** Hikâye halkası: görülmemiş hikâye varsa renkli, hepsi görüldüyse ince gri. */
export function StoryRing({ name, avatar, state, size = RING }: { name: string; avatar?: string | null; state: 'new' | 'seen' | 'none'; size?: number }) {
  const face = <PersonAvatar name={name} avatar={avatar} size={Math.round(size * FACE / RING)} />;
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (state === 'new') return <LinearGradient colors={fresh} start={{ x: 0.05, y: 0.08 }} end={{ x: 0.9, y: 0.95 }} style={[styles.ring, box]}>
    <View style={[styles.gap, { borderRadius: size / 2 }]}>{face}</View>
  </LinearGradient>;
  return <View style={[styles.ring, box, state === 'seen' && styles.seen]}>{face}</View>;
}

/** Akış'ın başındaki hikâye şeridi. İlk halka sensin: hikâyen varsa açılır, köşedeki artı yenisini ekler. */
export const StoryRail = memo(function StoryRail({ name, avatar, people, onAdd, onOpen }: {
  name: string; avatar?: string | null; people: readonly StoryPerson[]; onAdd: () => void; onOpen: (index: number) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const width = Math.round(82 * Math.min(Math.max(1, fontScale), 1.5));
  const own = people.findIndex((person) => person.own);
  const me = <View style={[styles.tile, { width }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={own < 0 ? t('Hikâye ekle') : t('Hikâyen')} onPress={own < 0 ? onAdd : () => onOpen(own)} style={({ pressed }) => pressed && styles.pressed}>
      <StoryRing name={name} avatar={avatar} state={own < 0 ? 'none' : 'new'} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Hikâye ekle')} hitSlop={8} onPress={onAdd} style={({ pressed }) => [styles.plus, { end: (width - RING) / 2 }, pressed && styles.pressed]}>
      <Ionicons name="add" size={18} color="#FFFFFF" />
    </Pressable>
    <Text style={styles.label} numberOfLines={1}>{t(own < 0 ? 'Hikâye ekle' : 'Hikâyen')}</Text>
  </View>;
  return <FlatList horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.rail} ListHeaderComponent={me}
    data={people} keyExtractor={(person) => person.author.id} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3} keyboardShouldPersistTaps="handled"
    renderItem={({ item: person, index }) => {
      if (person.own) return null;
      const seen = person.stories.every((story) => story.seen);
      return <Pressable accessibilityRole="button" onPress={() => onOpen(index)} style={({ pressed }) => [styles.tile, { width }, pressed && styles.pressed]}
        accessibilityLabel={person.author.name + ', ' + tn('{n} hikâye', person.stories.length) + (seen ? ', ' + t('görüldü') : '')}>
        <StoryRing name={person.author.name} avatar={person.author.avatar} state={seen ? 'seen' : 'new'} />
        <Text style={[styles.label, seen && styles.seenLabel]} numberOfLines={1}>{person.author.name.split(' ')[0]}</Text>
      </Pressable>;
    }} />;
});

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -16 },
  rail: { paddingHorizontal: 9, alignItems: 'flex-start' },
  tile: { gap: 6, alignItems: 'center' },
  ring: { alignItems: 'center', justifyContent: 'center' },
  gap: { padding: 2.5, backgroundColor: travel.background },
  seen: { borderWidth: 1.5, borderColor: '#C9C2D6' },
  plus: { position: 'absolute', top: RING - 27, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, borderWidth: 2.5, borderColor: travel.background },
  label: { color: travel.ink, fontSize: 13, lineHeight: 17, fontWeight: '600', textAlign: 'center', paddingHorizontal: 2 },
  seenLabel: { color: travel.muted, fontWeight: '500' },
  pressed: { opacity: 0.64 },
});
