import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { passportCoverArtwork } from '../data/entryArtwork';
import { passportCovers, passportFrames } from '../data/passportStyle';
import type { PassportCoverId, PassportFrameId, PassportStyle } from '../data/passportStyle';
import { haptics } from '../services/haptics';
import { radius, spacing, type } from '../theme';
import { PassportBanner, PassportPortrait } from './PassportAppearance';
import { TravelButton, travel } from './TravelUI';

import { t, tx } from '../i18n';
const covers = Object.keys(passportCovers) as PassportCoverId[];
const frames = Object.keys(passportFrames) as PassportFrameId[];

export function PassportDesigner({ value, name, uri, onSave }: {
  value: PassportStyle; name: string; uri?: string; onSave: (style: PassportStyle) => void;
}) {
  const [draft, setDraft] = useState(value);
  const cover = passportCovers[draft.cover];

  return (
    <View style={styles.content}>
      <View style={[styles.preview, { backgroundColor: cover.paper }]}>
        <PassportBanner cover={draft.cover} compact />
        <View style={styles.previewBody}>
          <PassportPortrait uri={uri} name={name} frame={draft.frame} accent={cover.ink} size={56} />
          <Text style={[styles.name, { color: cover.ink }]} numberOfLines={2}>{tx(name)}</Text>
        </View>
      </View>

      <Text accessibilityRole="header" style={styles.heading}>{t('Kapak')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.options}>
        {covers.map((id) => {
          const current = passportCovers[id];
          const selected = draft.cover === id;
          const art = passportCoverArtwork[id];
          return (
            <Pressable key={id} accessibilityRole="button" accessibilityLabel={current.label + ' kapağı'} accessibilityState={{ selected }}
              style={[styles.coverChoice, selected && styles.selected]} onPress={() => { haptics.selection(); setDraft({ ...draft, cover: id }); }}>
              <View style={[styles.thumbnail, { backgroundColor: current.dark }]}>
                {art ? <Image source={art} style={styles.thumbnailImage} resizeMode="cover" accessible={false} /> : null}
              </View>
              <OptionLabel title={current.label} selected={selected} />
            </Pressable>
          );
        })}
      </ScrollView>

      <Text accessibilityRole="header" style={styles.heading}>{t('Fotoğraf çerçevesi')}</Text>
      <View style={styles.frames}>
        {frames.map((id) => {
          const selected = draft.frame === id;
          return (
            <Pressable key={id} accessibilityRole="button" accessibilityLabel={passportFrames[id] + ' çerçeve'} accessibilityState={{ selected }}
              style={[styles.frameChoice, selected && styles.selected]} onPress={() => { haptics.selection(); setDraft({ ...draft, frame: id }); }}>
              <View style={styles.frameSample}>
                <PassportPortrait name={name} frame={id} accent={cover.ink} size={42} />
              </View>
              <OptionLabel title={passportFrames[id]} selected={selected} />
            </Pressable>
          );
        })}
      </View>
      <TravelButton icon="checkmark" title={t('Tasarımı kaydet')} onPress={() => { haptics.success(); onSave(draft); }} />
    </View>
  );
}

function OptionLabel({ title, selected }: { title: string; selected: boolean }) {
  return (
    <View style={styles.labelRow}>
      <Text style={styles.label}>{tx(title)}</Text>
      {selected ? <Ionicons name="checkmark-circle" size={14} color={travel.ink} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  heading: { color: travel.ink, fontSize: 16, fontWeight: '800' },
  preview: { borderRadius: 26, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  previewBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
  name: { fontSize: 19, fontWeight: '800', flex: 1, minWidth: 0 },
  options: { gap: spacing.xs },
  coverChoice: { width: 105, borderRadius: radius.md, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line, padding: 5, gap: 5 },
  thumbnail: { height: 53, borderRadius: radius.sm - 3, overflow: 'hidden' },
  thumbnailImage: { width: '100%', height: '100%' },
  frames: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  frameChoice: { minWidth: 68, flexGrow: 1, alignItems: 'center', gap: 4, borderRadius: radius.md, backgroundColor: travel.surface,
    borderWidth: 1, borderColor: travel.line, paddingHorizontal: 5, paddingVertical: 6 },
  frameSample: { height: 55, justifyContent: 'center' },
  selected: { borderColor: travel.accent, backgroundColor: travel.mint },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 3 },
  label: { ...type.caption, fontSize: 12, fontWeight: '700', color: travel.ink, textAlign: 'center' },
});
