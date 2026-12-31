import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { ImageRequireSource, StyleProp, ViewStyle } from 'react-native';
import { dual, pin } from '../../../appearance/darkColors';
import { usePremium } from '../../../context/PremiumContext';
import type { PlusFeature } from '../../../data/plus';
import { useStored } from '../../../features/storage';
import { t, tn } from '../../../i18n';
import { nextRest, resting, startAt, storyOf, type SceneId, type SpotRests, type StoryId } from '../../../services/plusSpots';
import { haptics } from '../../../services/haptics';
import { openPlus } from '../../../services/plusGate';
import { displayFont } from '../../../theme';
import { PlusBadge } from '../../PlusBadge';
import { Pressable } from '../../Pressable';
import { deep, scenes } from './look';

/*
 * UYGULAMANIN İÇİNDEKİ PLUS KARTLARI (1 Ocak 2027). Kural:
 *  - Yalnız satış açıkken ve üye olmayana görünür; navigasyonda, acil durumda ve mesajlarda yoktur.
 *  - Bir ekranda en çok bir tane durur, o ekrandaki işle ilgilidir, üstüne binmez.
 *  - Kapatılan kart üç hafta dinlenir, üçüncü kapatışta o yere bir daha gelmez (services/plusSpots.ts).
 */
function useSpot(id: string) {
  const { limited } = usePremium();
  const [rests, setRests, loaded] = useStored<SpotRests>('plus.spots', {});
  return { shown: limited && loaded && !resting(rests[id]), close: () => { haptics.selection(); setRests({ ...rests, [id]: nextRest(rests[id]) }); } };
}

/** Bu kişiye açık ücretsiz deneme (gün). Bir kez sorulur; bilinmiyorsa kart "ücretsiz dene" demez. */
let known: { days: number } | undefined;
export function useTrialDays(wanted: boolean) {
  const { loadPlans, loadTrials } = usePremium();
  const [days, setDays] = useState(known?.days ?? 0);
  useEffect(() => {
    if (!wanted || known) return undefined;
    let live = true;
    void loadPlans().then(loadTrials).then((trials) => {
      known = { days: Math.max(0, ...Object.values(trials)) };
      if (live) setDays(known.days);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [loadPlans, loadTrials, wanted]);
  return days;
}

const stories: Record<StoryId, { art: ImageRequireSource; title: string; detail: string; scene?: SceneId }> = {
  plan: { scene: 'plan', art: scenes.plan, title: 'Gününü Orvian dizsin', detail: 'Zevkine, saatine ve yola göre sana özel plan.' },
  garage: { scene: 'garage', art: scenes.garage, title: 'Aracını tanıyan garaj', detail: 'Yakıtın, kendi motorun ve günün fiyatıyla.' },
  night: { scene: 'road', art: scenes.night, title: 'Sinyal bitince de yanında', detail: 'İstediğin kadar bölgeyi telefonuna indir.' },
  cover: { art: scenes.cover, title: 'Yolun en güzel hâli', detail: 'Sınırsız plan, sınırsız Orvian, yeni haritalar.' },
};

/** Resimli büyük kart. `story` verilmezse her hafta başka biri gelir. */
export const PlusStory = memo(function PlusStory({ id, story, style }: { id: string; story?: StoryId; style?: StyleProp<ViewStyle> }) {
  const { shown, close } = useSpot(id);
  const days = useTrialDays(shown);
  if (!shown) return null;
  const { art, title, detail, scene } = stories[story ?? storyOf()];
  return <View style={[styles.story, style]}>
    <Pressable accessibilityRole="button" accessibilityLabel={'Orvian Plus. ' + t(title) + '. ' + t(detail)} onPress={() => { haptics.selection(); startAt(scene); openPlus(); }} style={styles.storyBody}>
      <View style={styles.storyArt}><Image source={art} accessible={false} fadeDuration={0} resizeMode="cover" style={styles.storyImage} /></View>
      <LinearGradient pointerEvents="none" colors={[deep.clear, pin('#082D39CC'), deep.page]} locations={[0.2, 0.62, 1]} style={styles.fill} />
      <View style={styles.brand}><PlusBadge size={18} /><Text style={styles.brandText}>Orvian Plus</Text></View>
      <View style={styles.storyWords}>
        <Text style={styles.storyTitle}>{t(title)}</Text>
        <Text style={styles.storyDetail}>{t(detail)}</Text>
        <View style={styles.cta}><Text style={styles.ctaText} numberOfLines={1} adjustsFontSizeToFit>{days ? tn('{n} gün ücretsiz dene', days) : t('Orvian Plus’ı incele')}</Text></View>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Bu kartı gizle')} hitSlop={8} onPress={close} style={styles.storyClose}>
      <Ionicons name="close" size={18} color={deep.ink} />
    </Pressable>
  </View>;
});

/** Tek satırlık öneri: işin yanında durur ("Motorunu ekle, tutar gerçeğe yaklaşsın"). */
export const PlusNudge = memo(function PlusNudge({ id, text, feature, style }: { id: string; text: string; feature?: PlusFeature; style?: StyleProp<ViewStyle> }) {
  const { shown, close } = useSpot(id);
  if (!shown) return null;
  return <View style={[styles.nudge, style]}>
    <Pressable accessibilityRole="button" accessibilityLabel={'Orvian Plus. ' + text} motion="scale" onPress={() => { haptics.selection(); openPlus(feature); }} style={styles.nudgeBody}>
      <PlusBadge size={22} />
      <Text style={styles.nudgeText}>{text}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Bu kartı gizle')} onPress={close} style={styles.nudgeClose}>
      <Ionicons name="close" size={18} color={nudgeInk} />
    </Pressable>
  </View>;
});

const nudgeInk = dual('#6B4700', '#FFD98A');
const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: 'auto', height: 'auto' },
  story: { minHeight: 296, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: deep.page },
  storyBody: { flex: 1, justifyContent: 'space-between' },
  /** Çizim 2:3; kart yatayken konu (üst üçte iki) görünsün diye üste yaslanır. */
  storyArt: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  storyImage: { width: '100%', height: undefined, aspectRatio: 2 / 3, marginTop: '-9%' },
  brand: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, margin: 14, paddingStart: 6, paddingEnd: 11, minHeight: 30, borderRadius: 15, backgroundColor: pin('#082D39D9') },
  brandText: { color: deep.ink, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  storyWords: { padding: 18, gap: 4 },
  storyTitle: { color: deep.ink, fontFamily: displayFont, fontSize: 27, lineHeight: 33, letterSpacing: -0.3 },
  storyDetail: { color: deep.soft, fontSize: 15.5, lineHeight: 21 },
  cta: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 42, justifyContent: 'center', marginTop: 10, paddingHorizontal: 18, borderRadius: 21, backgroundColor: deep.gold },
  ctaText: { color: deep.onGold, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  storyClose: { position: 'absolute', end: 12, top: 12, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: pin('#082D39D9') },
  nudge: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderCurve: 'continuous', backgroundColor: dual('#FFF3D6', '#3A2E12') },
  nudgeBody: { flex: 1, minWidth: 0, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: 13, paddingVertical: 9 },
  nudgeText: { flex: 1, minWidth: 0, color: nudgeInk, fontSize: 14.5, lineHeight: 19, fontWeight: '700' },
  nudgeClose: { width: 44, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
});
