import { RouteSketch } from './RouteSketch';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { t, tn, tx } from '../../i18n';
import { localRouteText } from '../../i18n/routeUnits';
import { haptics } from '../../services/haptics';
import type { PersonalRoute, RouteReason } from '../../services/personalRoutes';
import { themeLabels } from '../../services/travelMemory';
import { routeCovers } from '../../services/routeCovers';
import type { RouteCover } from '../../services/routeCovers';
import { openWebUrl } from '../../services/safeUrl';
import type { PlacePhoto } from '../../data/placePhotos';
import { Pressable } from '../Pressable';
import { usePlacePhoto } from '../usePlacePhoto';
import { liquid } from '../liquid';
import { routeKm } from './usePersonalRoutes';
import type { PersonalRoutesState } from './usePersonalRoutes';

const paper = '#FCFAFF';
const ink = '#101026';
const violet = '#63598F';
const CARD = 254;

/** "Elaia (Aiolis)" → "Elaia", "Sarıkale, Aliağa" → "Sarıkale". */
const shortName = (name: string) => name.replace(/[‎‏]/g, '').replace(/\s*\(.*\)\s*$/, '').split(',')[0].trim();

export function personalRouteTitle(route: PersonalRoute) {
  const [a, b] = route.highlights.map((place) => tx(shortName(place.name)));
  return b ? t('{a} ve {b}', { a, b }) : a;
}
function reasonText({ text, vars }: RouteReason) {
  return t(text, vars && Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, tx(shortName(value))])));
}
function outing(route: PersonalRoute) {
  return route.minutes < 150 ? t('kısa tur') : route.minutes < 300 ? t('yarım gün') : t('tam gün');
}
function routeFacts(route: PersonalRoute) {
  return [t('{n} durak', { n: route.stops.length }), localRouteText('≈ ' + routeKm(route) + ' km'),
    outing(route)].join(' · ');
}

/** "12 ziyaret, 4 il · en çok antik kentler ve kaleler" — neyi bildiğimizi gizlemeyiz. */
export function tasteSummary({ taste, provinceCount }: PersonalRoutesState) {
  const loved = taste.favorites.slice(0, 2).map((theme) => tx(themeLabels[theme]));
  const themes = loved.length > 1 ? t('{a} ve {b}', { a: loved[0], b: loved[1] }) : loved[0];
  if (taste.visitCount && themes && provinceCount < 2) return tn('{n} ziyaret, 1 il · en çok {tema}', taste.visitCount, { tema: themes });
  if (taste.visitCount && themes) return t('{n} ziyaret, {il} il · en çok {tema}', { n: taste.visitCount, il: Math.max(1, provinceCount), tema: themes });
  if (themes) return t('Seçimlerine göre: {tema}', { tema: themes });
  return t('Gezdiğin yerleri işaretle, rotalar sana göre değişsin');
}

function useRoutePhoto(cover: RouteCover, active: boolean) {
  const live = usePlacePhoto(cover.place, active && !cover.exact);
  const [failed, setFailed] = useState<string>();
  const uri = live.source && Image.resolveAssetSource(live.source)?.uri;
  // An exact packaged photo beats a remote search result. User photos always win.
  const remote = live.source && uri && uri !== failed && (!cover.exact || !live.credit);
  const credit = remote ? live.credit : cover.photo;
  // A centred crop cuts the tops off towers on wide cards. Let square architecture
  // frames extend below the card where the dark caption gradient already sits.
  const asset = cover.photo && Image.resolveAssetSource(cover.photo.source);
  const aspect = asset?.width && asset?.height ? asset.width / asset.height : undefined;
  const topAligned = aspect && aspect >= .9 && aspect <= 1.15
    ? {aspectRatio: aspect, height: undefined, minHeight: '100%' as const} : undefined;
  const image = <View style={styles.imageClip} pointerEvents="none">
    {cover.photo && <Image source={cover.photo.source} accessible={false} resizeMode="cover" style={[styles.photo, topAligned]} />}
    {remote && <Image source={live.source} accessible={false} resizeMode="cover" style={styles.photo}
      onError={() => setFailed(uri)} />}
  </View>;
  return {credit, image};
}

function PhotoBadge({cover, credit}: {cover: RouteCover; credit?: PlacePhoto}) {
  const badge = <View style={styles.badge}>
    <Text style={styles.city} numberOfLines={1} maxFontSizeMultiplier={1.25}>{cover.city}</Text>
    {credit && <Ionicons name="information-circle-outline" size={15} color={violet} />}
  </View>;
  if (!credit) return <View style={styles.badgeFrame} pointerEvents="none">{badge}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={cover.city + ', ' + t('Fotoğraf kaynakları')}
    style={styles.badgeFrame} onPress={() => {
      Alert.alert(t('Fotoğraf kaynakları'), [credit.subject, credit.author, credit.license].filter(Boolean).join(' · '), [
        {text: t('Kapat'), style: 'cancel'},
        {text: 'Wikimedia Commons', onPress: () => { openWebUrl(credit.attributionUrl); }},
        {text: credit.license, onPress: () => { openWebUrl(credit.licenseUrl); }},
      ]);
    }}>{badge}</Pressable>;
}

function Heart({ saved, title, onPress }: { saved: boolean; title: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }}
    accessibilityLabel={title + ', ' + (saved ? t('Rotayı kayıtlardan çıkar') : t('Rotayı kaydet'))}
    onPress={() => { haptics.light(); onPress(); }} style={({ pressed }) => [styles.heart, pressed && styles.pressed]}>
    <View style={styles.heartGlyph}><Ionicons name={saved ? 'heart' : 'heart-outline'} size={18} color={saved ? '#FFC5E3' : paper} /></View>
  </Pressable>;
}

type Actions = {
  saved: ReadonlySet<string>;
  onOpen: (route: PersonalRoute) => void;
  onSave: (route: PersonalRoute, title: string) => void;
};

/** Keşfet rafı: kullanıcının geçmişinden çıkan rotalar, her kartta nedeni yazar. */
export const PersonalRoutesShelf = memo(function PersonalRoutesShelf({ state, active, saved, onOpen, onSave, onSeeAll }: Actions & {
  state?: PersonalRoutesState; active: boolean; onSeeAll: () => void;
}) {
  const covers = useMemo(() => routeCovers(state?.routes ?? []), [state?.routes]);
  return <View style={styles.section}>
    <View style={styles.header}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.heading}>{t('Sana Özel Rotalar')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Tüm rotaları gör')} onPress={onSeeAll} hitSlop={{ top: 5, bottom: 5 }}
        style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
        <Text style={styles.seeAllText} maxFontSizeMultiplier={1.4}>{t('Tümünü Gör')}</Text>
      </Pressable>
    </View>
    <Text style={styles.summary} numberOfLines={2} maxFontSizeMultiplier={1.5}>{state ? tasteSummary(state) : t('Gezdiklerine bakılıyor…')}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}
      snapToInterval={CARD + 10} decelerationRate="fast">
      {state ? state.routes.map((route, index) => <ShelfCard key={route.id} cover={covers[index]} route={route} active={active} saved={saved.has(route.id)} onOpen={onOpen} onSave={onSave} />)
        : [0, 1].map((index) => <View key={index} style={[styles.card, styles.waiting]} />)}
    </ScrollView>
  </View>;
});

const ShelfCard = memo(function ShelfCard({ route, cover, active, saved, onOpen, onSave }: {
  route: PersonalRoute; cover: RouteCover; active: boolean; saved: boolean; onOpen: Actions['onOpen']; onSave: Actions['onSave'];
}) {
  const title = personalRouteTitle(route);
  const reason = reasonText(route.reason);
  const facts = routeFacts(route);
  const {image, credit} = useRoutePhoto(cover, active);
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={[cover.city, title, reason, facts].join(', ')} accessibilityHint={t('Rotayı aç')}
      onPress={() => onOpen(route)} style={({ pressed }) => [styles.cardContent, pressed && styles.pressed]}>
      {image}
      <LinearGradient pointerEvents="none" colors={['#17102412', '#17102400', '#120E2485', '#100C21F5']} locations={[0, .32, .60, 1]} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.copy}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>{title}</Text>
        <Text style={styles.reason} numberOfLines={2} maxFontSizeMultiplier={1.25}>{reason}</Text>
        <Text style={styles.facts} numberOfLines={1} maxFontSizeMultiplier={1.25}>{facts}</Text>
      </View>
    </Pressable>
    <PhotoBadge cover={cover} credit={credit}/>
    <Heart saved={saved} title={title} onPress={() => onSave(route, title)} />
  </View>;
});

function WideCover({cover, title, saved, onPress}: {cover: RouteCover; title: string; saved: boolean; onPress: () => void}) {
  const {image, credit} = useRoutePhoto(cover, true);
  return <View style={styles.wideCover}>
    {image}
    <LinearGradient pointerEvents="none" colors={['#15122600', '#140F24E6']} locations={[0.36, 1]} style={StyleSheet.absoluteFill} />
    <Text style={[styles.title, styles.wideTitle]} numberOfLines={2}>{title}</Text>
    <PhotoBadge cover={cover} credit={credit}/>
    <Heart saved={saved} title={title} onPress={onPress} />
  </View>;
}

/** "Tümünü Gör" sayfası: duraklarıyla bütün kişisel rotalar ve "Bana göre değil". */
export function PersonalRoutesList({ state, saved, onOpen, onSave, onHide, onUndoHide }: Actions & {
  state: PersonalRoutesState; onHide: (route: PersonalRoute) => void; onUndoHide: (route: PersonalRoute) => void;
}) {
  const covers = useMemo(() => routeCovers(state.routes), [state.routes]);
  const [hidden, setHidden] = useState<PersonalRoute>();
  return <View style={styles.list}>
    <View style={styles.known}>
      <Ionicons name="sparkles" size={17} color={violet} />
      <View style={styles.knownCopy}>
        <Text style={styles.knownTitle}>{tasteSummary(state)}</Text>
        <Text style={styles.knownNote}>{t('Gittiğin yerler tekrar önerilmez. Öneriler telefonunda hesaplanır, her gün biraz değişir.')}</Text>
      </View>
    </View>
    {hidden ? <View style={styles.undo} accessibilityLiveRegion="polite">
      <Text style={styles.undoText}>{t('Rota gizlendi. Benzerlerini daha az önereceğiz.')}</Text>
      <Pressable accessibilityRole="button" onPress={() => { haptics.light(); onUndoHide(hidden); setHidden(undefined); }} style={({ pressed }) => [styles.hide, pressed && styles.pressed]}>
        <Text style={styles.undoAction}>{t('Geri al')}</Text>
      </Pressable>
    </View> : null}
    {state.routes.map((route, index) => {
      const title = personalRouteTitle(route);
      return <View key={route.id} style={styles.wide}>
        <WideCover cover={covers[index]} title={title} saved={saved.has(route.id)} onPress={() => onSave(route, title)} />
        <View style={styles.wideBody}>
          <Text style={styles.wideReason}>{reasonText(route.reason)}</Text>
          <View style={styles.tripSummary}>
            <View style={styles.metrics}>
              <Text style={styles.metricTitle}>{t('{n} durak', {n: route.stops.length})}</Text>
              <Text style={styles.wideFacts}>≈ {routeKm(route)} km · {outing(route)}</Text>
            </View>
            <RouteSketch stops={route.stops}/>
          </View>
          <View style={styles.stopList}>
            {route.stops.map(({place}, i) => <View key={place.id} style={styles.stopRow}>
              <View style={styles.stopIndex}><Text maxFontSizeMultiplier={1.4} style={styles.indexLabel}>{i + 1}</Text></View>
              <Text style={styles.wideStops}>{tx(shortName(place.name))}</Text>
            </View>)}
          </View>
          <View style={styles.wideActions}>
            <Pressable accessibilityRole="button" onPress={() => onOpen(route)} style={({ pressed }) => [styles.open, pressed && styles.pressed]}>
              <Ionicons name="map" size={16} color={paper} />
              <Text style={styles.openText}>{t('Haritada aç')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + t('Bana göre değil')}
              onPress={() => { haptics.light(); onHide(route); setHidden(route); }} style={({ pressed }) => [styles.hide, pressed && styles.pressed]}>
              <Text style={styles.hideText}>{t('Bana göre değil')}</Text>
            </Pressable>
          </View>
        </View>
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 34 },
  heading: { flex: 1, color: ink, fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.55 },
  seeAll: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 34, gap: 4 },
  seeAllText: { color: violet, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  summary: { color: '#5E5578', fontSize: 13, lineHeight: 18, fontWeight: '600', marginBottom: 6 },
  bleed: { marginHorizontal: -18 },
  row: { gap: 10, paddingHorizontal: 18 },
  card: { width: CARD, minHeight: 202, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#B4A4CB' },
  waiting: { backgroundColor: '#E6E0F2' },
  badgeFrame: {position:'absolute', left:10, top:4, maxWidth:'74%', minHeight:44, justifyContent:'center'},
  badge: {flexDirection:'row', alignItems:'center', paddingHorizontal:9, gap:6, minHeight:30,
    backgroundColor:'#FFFEFFF2', borderRadius:16, boxShadow:'0 2px 8px #180F4026'},
  city: {fontSize:12, fontWeight:'700', color:ink, flexShrink:1},
  imageClip: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  photo: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  cardContent: {flex:1, justifyContent:'flex-end', paddingTop:114, paddingHorizontal:13, paddingBottom:12},
  copy: {gap:3},
  title: { color: paper, fontSize: 17, lineHeight: 21, fontWeight: '800', letterSpacing: -0.35, textShadowColor:'#100B2470', textShadowRadius:4 },
  reason: { color: '#F1EAFC', fontSize: 12, lineHeight: 16, fontWeight: '600' },
  facts: { color: '#FFFFFFCC', fontSize: 11.5, lineHeight: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  heart: { position: 'absolute', top: 2, right: 2, width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  heartGlyph: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C143580' },
  pressed: { opacity: 0.72 },
  list: { gap: 14 },
  known: { flexDirection: 'row', gap: 11, padding: 14, borderRadius: 20, borderCurve: 'continuous', backgroundColor: '#EEE9FA' },
  knownCopy: { flex: 1, minWidth: 0, gap: 3 },
  knownTitle: { color: ink, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  knownNote: { color: '#5E5473', fontSize: 13, lineHeight: 18 },
  wide: { borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#EAE4F5' },
  wideCover: { minHeight: 150, paddingTop: 138, overflow: 'hidden', justifyContent: 'flex-end' },
  wideTitle: { fontSize: 20, lineHeight: 24, paddingHorizontal: 16, paddingBottom: 12 },
  wideBody: { padding: 16, gap: 8 },
  wideReason: { color: violet, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  tripSummary: {flexDirection:'row', alignItems:'center', gap:10, backgroundColor:'#F4F1FF', borderRadius:18, padding:5},
  metrics: {flex:1, gap:3, padding:9},
  metricTitle: {fontSize:18, fontWeight:'800', color:ink, letterSpacing:-.4},
  stopList: {gap:6, marginTop:3},
  stopRow: {flexDirection:'row', alignItems:'center', gap:9},
  stopIndex: {width:23, height:23, borderRadius:12, backgroundColor:'#F2ECFF', justifyContent:'center', alignItems:'center'},
  indexLabel: {fontSize:12, fontWeight:'800', color:'#5A36AC', fontVariant:['tabular-nums']},
  wideStops: { flex:1, color: ink, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  wideFacts: { color: '#5E5473', fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  wideActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  open: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 18, ...liquid.primary, borderRadius: 22 },
  openText: { color: paper, fontSize: 14, fontWeight: '800' },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 4, paddingVertical: 4, borderRadius: 18, borderCurve: 'continuous', backgroundColor: ink },
  undoText: { flex: 1, color: paper, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  undoAction: { color: '#D9C8FF', fontSize: 14, fontWeight: '800' },
  hide: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  hideText: { color: violet, fontSize: 14, fontWeight: '700' },
});
