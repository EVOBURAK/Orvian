import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ReactNode } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePremium } from '../context/PremiumContext';
import { plusLooks } from '../data/plus';
import { plusOnly } from '../services/plusGate';
import { PlusCorner } from './PlusBadge';
import { Pressable } from './Pressable';
import { passportCoverArtwork } from '../data/entryArtwork';
import { passportCovers, passportFrames } from '../data/passportStyle';
import type { PassportCoverId, PassportFrameId, PassportStyle } from '../data/passportStyle';
import { haptics } from '../services/haptics';
import { PassportPortrait } from './PassportAppearance';
import { travel } from './TravelUI';

import { t, tx } from '../i18n';
const covers = Object.keys(passportCovers) as PassportCoverId[];
const frames = Object.keys(passportFrames) as PassportFrameId[];

/** Pasaportun kapağı ve fotoğraf çerçevesi. Önizlemeyi (`preview`) ve sabit Kaydet düğmesini sayfa verir. */
export function PassportDesigner({ value, name, preview, onChange }: {
  value: PassportStyle; name: string; preview: ReactNode; onChange: (style: PassportStyle) => void;
}) {
  const { limited } = usePremium();
  const { ink } = passportCovers[value.cover];
  return (
    <View style={styles.content}>
      <View style={styles.preview}>{preview}</View>
      <Text accessibilityRole="header" style={styles.heading}>{t('Kapak')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.options} accessibilityRole="radiogroup" accessibilityLabel={t('Kapak')}>
        {covers.map((id) => {
          const { label, dark } = passportCovers[id];
          const selected = value.cover === id;
          return (
            <Choice key={id} label={label} spoken={t('{name} kapağı', { name: t(label) })} selected={selected} locked={limited && plusLooks.passportCover(id)}
              onPress={() => { if (!plusOnly(plusLooks.passportCover(id))) onChange({ ...value, cover: id }); }}>
              <View style={[styles.thumbnail, { backgroundColor: dark }]}>
                <Image source={passportCoverArtwork[id]} style={styles.image} resizeMode="cover" resizeMethod="resize" fadeDuration={0} accessible={false} />
              </View>
            </Choice>
          );
        })}
      </ScrollView>
      <Text accessibilityRole="header" style={styles.heading}>{t('Fotoğraf çerçevesi')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.options} accessibilityRole="radiogroup" accessibilityLabel={t('Fotoğraf çerçevesi')}>
        {frames.map((id) => <Choice key={id} narrow label={passportFrames[id]} spoken={t('{name} çerçeve', { name: t(passportFrames[id]) })} selected={value.frame === id}
          locked={limited && plusLooks.passportFrame(id)} onPress={() => { if (!plusOnly(plusLooks.passportFrame(id))) onChange({ ...value, frame: id }); }}>
          <View style={styles.sample}><PassportPortrait name={name} frame={id} accent={ink} size={44} /></View>
        </Choice>)}
      </ScrollView>
    </View>
  );
}

function Choice({ label, spoken, selected, locked, narrow, onPress, children }: {
  label: string; spoken: string; selected: boolean; locked: boolean; narrow?: boolean; onPress: () => void; children: ReactNode;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={spoken} accessibilityState={{ checked: selected }}
      onPress={() => { if (!selected) { haptics.selection(); onPress(); } }} style={({ pressed }) => [narrow ? styles.narrow : styles.choice, pressed && styles.pressed]}>
      <View style={[styles.ring, selected && styles.ringOn]}>
        {children}
        {selected ? <View style={styles.check}><Ionicons name="checkmark" size={13} color="#FFFFFF" /></View> : locked ? <PlusCorner /> : null}
      </View>
      <Text style={[styles.label, selected && styles.labelOn]} numberOfLines={1}>{tx(label)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10 },
  preview: { alignItems: 'center', paddingBottom: 8 },
  heading: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3, marginTop: 4 },
  strip: { marginHorizontal: -20 },
  options: { gap: 6, paddingHorizontal: 18 },
  choice: { width: 116, gap: 5 },
  narrow: { width: 86, gap: 5 },
  ring: { borderWidth: 2.5, borderColor: 'transparent', borderRadius: 20, borderCurve: 'continuous', padding: 2.5 },
  ringOn: { borderColor: travel.accent },
  thumbnail: { height: 68, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden' },
  image: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  sample: { height: 74, borderRadius: 15, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.surface },
  check: { position: 'absolute', end: 0, top: 0, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: travel.accent, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: travel.muted, textAlign: 'center' },
  labelOn: { color: travel.ink, fontWeight: '800' },
  pressed: { opacity: 0.7 },
});
