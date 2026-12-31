import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { PlusStory } from '../plus/vitrin/PlusSpot';
import { Pressable } from '../Pressable';
import { useDiscovery } from '../../context/DiscoveryContext';
import { placePhotos } from '../../data/placePhotos';
import { turkeyRouteExamples } from '../../data/routes';
import type { RouteExample } from '../../data/routes';
import { haptics } from '../../services/haptics';
import { PhotoCredit } from '../PhotoCredit';
import { Sheet } from '../Sheet';
import { TravelPanel, travel } from '../TravelUI';
import { liquid } from '../liquid';

import { t, tx } from '../../i18n';
import { localRouteText } from '../../i18n/routeUnits';
const routesById = new Map(turkeyRouteExamples.map((route) => [route.id, route]));
const recommendations = [
  { id: 'izmir-bodrum', title: 'Ege Kıyı Rotası', photoPlace: 'bodrum-castle' },
  { id: 'karadeniz-road', title: 'Karadeniz Keşfi', photoPlace: 'sumela' },
  { id: 'manisa-loop', title: 'Spil Dağı ve Sardes', photoPlace: 'spil' },
  { id: 'cappadocia-walk', title: 'Kapadokya Yürüyüşü', photoPlace: 'pasabag' },
  { id: 'bafa-lake', title: 'Bafa Gölü Rotası', photoPlace: 'bafa-park' },
].flatMap(({ id, title, photoPlace }) => {
  const route = routesById.get(id);
  return route ? [{ route, title, photo: placePhotos[photoPlace] }] : [];
});

type Recommendation = (typeof recommendations)[number];

const GUTTER = 18;
const CARD_WIDTH = 161;
const CARD_GAP = 10;

function routeStats(route: RouteExample) {
  const { distance, duration } = route.tollFree;
  return localRouteText(distance) + ' · ' + localRouteText(duration.replace(/^≈\s*/, ''));
}

export function TripRouteRecommendations({ onOpen }: { onOpen: (id: string) => void }) {
  const { fontScale } = useWindowDimensions();
  const { savedRouteIds, toggleSavedRoute } = useDiscovery();
  const [allOpen, setAllOpen] = useState(false);
  const routeAfterDismiss = useRef<string | null>(null);
  const height = Math.round(117 * Math.min(Math.max(fontScale, 1), 1.5));

  function openCard(id: string) {
    haptics.selection();
    onOpen(id);
  }

  function closeList() {
    routeAfterDismiss.current = null;
    setAllOpen(false);
  }

  function selectFromList(id: string) {
    haptics.selection();
    if (Platform.OS === 'ios') routeAfterDismiss.current = id;
    setAllOpen(false);
    if (Platform.OS !== 'ios') onOpen(id);
  }

  function afterDismiss() {
    const id = routeAfterDismiss.current;
    routeAfterDismiss.current = null;
    if (id) onOpen(id);
  }

  function toggleSave(id: string) {
    haptics.light();
    toggleSavedRoute(id);
  }

  if (!recommendations.length) return null;

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>{t('Önerilen Rotalar')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Önerilen rotaların tümünü gör')}
          onPress={() => { haptics.selection(); setAllOpen(true); }} hitSlop={5}
          style={({ pressed }) => [styles.allButton, pressed && styles.pressed]}>
          <Text style={styles.allText}>{t('Tümünü Gör')}</Text>
          <Ionicons name="chevron-forward" size={17} color="#5F43D7" />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rail} contentContainerStyle={styles.railContent}
        snapToInterval={CARD_WIDTH + CARD_GAP} decelerationRate="fast">
        {recommendations.map((item) => <TripRouteCard key={item.route.id} item={item} height={height}
          saved={savedRouteIds.includes(item.route.id)} onOpen={openCard} onSave={toggleSave} />)}
      </ScrollView>
      <PlusStory id="trips" story="plan" style={styles.plus} />

      <Sheet title={t('Önerilen Rotalar')} visible={allOpen} appearance="minimal" onClose={closeList} onDismiss={afterDismiss}>
        {allOpen ? <View style={styles.allList}>
          {recommendations.map(({ route, title, photo }) => (
            <TravelPanel key={route.id} style={styles.listCard}>
              <View style={styles.listRow}>
                <Pressable accessibilityRole="button" accessibilityLabel={t(title) + ', ' + routeStats(route) + '. ' + t('Haritada aç')}
                  onPress={() => selectFromList(route.id)} style={({ pressed }) => [styles.listOpen, pressed && styles.pressed]}>
                  {photo ? <Image source={photo.source} style={styles.listPhoto} resizeMode="cover" accessible={false} /> : null}
                  <View style={styles.listCopy}>
                    <Text style={styles.listTitle}>{tx(title)}</Text>
                    <Text style={styles.listMeta}>{routeStats(route)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={travel.muted} />
                </Pressable>
                <SaveRoute title={title} saved={savedRouteIds.includes(route.id)} onPress={() => toggleSave(route.id)} />
              </View>
              {photo ? <PhotoCredit photo={photo} showSubject /> : null}
            </TravelPanel>
          ))}
        </View> : null}
      </Sheet>
    </View>
  );
}

function TripRouteCard({ item, height, saved, onOpen, onSave }: {
  item: Recommendation; height: number; saved: boolean; onOpen: (id: string) => void; onSave: (id: string) => void;
}) {
  const { route, title, photo } = item;
  return (
    <View style={[styles.card, { height }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t(title) + ', ' + routeStats(route) + '. ' + t('Haritada aç')}
        onPress={() => onOpen(route.id)} style={({ pressed }) => [styles.cardPress, pressed && styles.pressed]}>
        {photo ? <Image source={photo.source} resizeMode="cover" style={styles.cardPhoto} accessible={false} fadeDuration={0} /> : null}
        <LinearGradient pointerEvents="none" colors={['#1A132D00', '#1A132D25', '#1A132DE9']} locations={[0.15, 0.48, 1]}
          style={StyleSheet.absoluteFill} />
        <View style={styles.caption}>
          <View style={styles.captionTitle}>
            <Ionicons name="location" size={14} color={travel.inverse} />
            <Text style={styles.title} numberOfLines={2}>{tx(title)}</Text>
          </View>
          <Text style={styles.meta} numberOfLines={2}>{routeStats(route)}</Text>
        </View>
      </Pressable>
      <View style={styles.cardSave}><SaveRoute title={title} saved={saved} onPress={() => onSave(route.id)} overPhoto /></View>
    </View>
  );
}

function SaveRoute({ title, saved, onPress, overPhoto }: { title: string; saved: boolean; onPress: () => void; overPhoto?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }}
    accessibilityLabel={saved ? t('{name} kaydını kaldır', { name: t(title) }) : t('{name} kaydet', { name: t(title) })} onPress={onPress}
    style={({ pressed }) => [styles.saveTarget, pressed && styles.pressed]}>
    <View style={[styles.savePill, overPhoto && styles.saveOverPhoto, saved && styles.saved]}>
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} color={saved || overPhoto ? travel.inverse : travel.pine} size={17} />
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  section: { gap: 7 },
  plus: { marginTop: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1, color: '#111127', fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.5 },
  allButton: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingLeft: 6 },
  allText: { color: '#5F43D7', fontSize: 12.5, fontWeight: '700' },
  rail: { marginHorizontal: -GUTTER },
  railContent: { paddingHorizontal: GUTTER, paddingBottom: 3, gap: CARD_GAP },
  card: { width: CARD_WIDTH, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night },
  cardPress: { flex: 1, justifyContent: 'flex-end' },
  cardPhoto: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' },
  caption: { paddingHorizontal: 10, paddingBottom: 10, gap: 3 },
  captionTitle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flex: 1, color: travel.inverse, fontSize: 13, lineHeight: 16, fontWeight: '800' },
  meta: { color: '#FFFFFFE8', fontSize: 11.5, lineHeight: 14, fontWeight: '500' },
  cardSave: { position: 'absolute', top: 1, right: 1 },
  saveTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  savePill: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', ...liquid.quiet, boxShadow: undefined },
  saveOverPhoto: { ...liquid.dark, boxShadow: undefined },
  saved: { ...liquid.primary, boxShadow: undefined },
  allList: { gap: 8 },
  listCard: { padding: 8, borderRadius: 17, gap: 3 },
  listRow: { flexDirection: 'row', alignItems: 'center' },
  listOpen: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  listPhoto: { width: 60, height: 46, borderRadius: 10, backgroundColor: travel.subtle },
  listCopy: { flex: 1, minWidth: 0, gap: 3 },
  listTitle: { color: travel.ink, fontSize: 14.5, lineHeight: 18, fontWeight: '800' },
  listMeta: { color: travel.muted, fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.7 },
});
