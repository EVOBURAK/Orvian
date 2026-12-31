import { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ModelViewer } from '../components/models3d/ModelViewer';
import { SpringPressable } from '../components/motion';
import { travel } from '../components/TravelUI';
import { modelPreview, modelProvince, modelSites, type ModelSite } from '../data/placeModels';
import { t, tArea, tx } from '../i18n';
import { haptics } from '../services/haptics';

/** Araçlar › 3D gez: gerçek 3B modeli olan yerlerin tamamı (data/placeModels.ts). Aynı model iki kez listelenmez. */
export function ModelTourTool() {
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [site, setSite] = useState<ModelSite>();
  const sites = useMemo(() => {
    const seen = new Set<string>();
    return modelSites.filter((item) => {
      const fresh = item.models.some((model) => !seen.has(model.uid));
      item.models.forEach((model) => seen.add(model.uid));
      return fresh;
    }).map((item) => ({ item, area: modelProvince(item) }));
  }, []);
  const columns = width >= 700 ? 3 : 2;
  return <>
    <Text style={styles.intro}>{t('Yerinden kalkmadan gez: parmağınla çevir, yaklaş, içine bak.')}</Text>
    <View style={styles.grid}>
      {sites.map(({ item, area }) => <SpringPressable key={item.name} accessibilityRole="button" scaleTo={0.97}
        accessibilityLabel={t('3D gez') + ', ' + tx(item.name)} onPress={() => { haptics.medium(); setSite(item); setOpen(true); }}
        style={[styles.card, { width: columns === 3 ? '31.8%' : '48.4%' }]}>
        <View style={styles.frame}><Image source={modelPreview(item.models[0].uid)} style={styles.image} accessible={false} /></View>
        <View style={styles.copy}>
          <Text style={styles.name} numberOfLines={2}>{tx(item.name)}</Text>
          <Text style={styles.area} numberOfLines={1}>{[tArea(area), item.models.length > 1 ? t('{n} model', { n: item.models.length }) : ''].filter(Boolean).join(' · ')}</Text>
        </View>
      </SpringPressable>)}
    </View>
    <ModelViewer site={site} visible={open} onClose={() => setOpen(false)} />
  </>;
}

const styles = StyleSheet.create({
  intro: { color: travel.muted, fontSize: 15, lineHeight: 21, marginBottom: 14, paddingHorizontal: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '3.2%', rowGap: 14 },
  card: { borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#FFFFFF' },
  frame: { width: '100%', aspectRatio: 1.5 },
  image: { position: 'absolute', width: '100%', height: '100%' },
  copy: { paddingHorizontal: 12, paddingTop: 9, paddingBottom: 12, gap: 2 },
  name: { color: travel.ink, fontSize: 15.5, lineHeight: 20, fontWeight: '700' },
  area: { color: travel.muted, fontSize: 13, lineHeight: 17 },
});
