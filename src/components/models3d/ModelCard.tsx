import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { modelPreview, modelSiteOf } from '../../data/placeModels';
import type { Place } from '../../data/places';
import { t, tx } from '../../i18n';
import { haptics } from '../../services/haptics';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { ModelViewer } from './ModelViewer';

/** Yer sayfasındaki "3D gez" kartı. Yerin gerçek modeli yoksa hiçbir şey çizmez. */
export function ModelCard({ place }: { place: Place }) {
  const [open, setOpen] = useState(false);
  const site = modelSiteOf(place);
  if (!site) return null;
  const first = site.models[0];
  const more = site.models.length - 1;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('3D gez') + ', ' + tx(place.name)} onPress={() => { haptics.medium(); setOpen(true); }} style={styles.card}>
      <View style={styles.thumb}>
        <Image source={modelPreview(first.uid)} style={styles.image} accessible={false} />
        <View style={styles.badge}><Ionicons name="cube-outline" size={16} color={pin('#FFFFFF')} /></View>
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{t('3D gez')}</Text>
        <Text style={styles.sub} numberOfLines={2}>{[tx(first.title ?? site.name), more ? t('{n} model daha', { n: more }) : first.kind === 'scan' ? t('Gerçek tarama') : t('3D çizim')].join(' · ')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={travel.faint} />
    </Pressable>
    <ModelViewer site={site} visible={open} onClose={() => setOpen(false)} />
  </>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 13, marginHorizontal: 6, marginTop: 4, marginBottom: 12, padding: 8, borderRadius: 22, borderCurve: 'continuous', backgroundColor: '#FFFFFF' },
  thumb: { width: 104, height: 70, borderRadius: 15, borderCurve: 'continuous', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', bottom: 6, start: 6, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#0E1218C7') },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: travel.ink, fontSize: 16.5, lineHeight: 22, fontWeight: '700' },
  sub: { color: travel.muted, fontSize: 13.5, lineHeight: 18 },
});
