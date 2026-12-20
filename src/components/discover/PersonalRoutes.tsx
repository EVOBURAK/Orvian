import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { t, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import type { PersonalRoute, RouteReason } from '../../services/personalRoutes';
import { themeLabels } from '../../services/travelMemory';
import type { RouteTheme } from '../../services/travelMemory';
import { Pressable } from '../Pressable';
import { usePlacePhoto } from '../usePlacePhoto';
import { routeKm } from './usePersonalRoutes';
import type { PersonalRoutesState } from './usePersonalRoutes';

const paper = '#FCFAFF';
const ink = '#101026';
const violet = '#63598F';
const CARD = 238;

const looks: Record<RouteTheme, { icon: IconName; colors: readonly [string, string] }> = {
  ancient: { icon: 'business', colors: ['#C98F5B', '#7B4A2E'] },
  castle: { icon: 'shield', colors: ['#8C8AA8', '#47466B'] },
  heritage: { icon: 'library', colors: ['#B58BB8', '#5F3F78'] },
  faith: { icon: 'flower', colors: ['#8F9BD1', '#474F8C'] },
  museum: { icon: 'color-palette', colors: ['#D58AA3', '#85425F'] },
  nature: { icon: 'leaf', colors: ['#7DBE95', '#2F6B4F'] },
  water: { icon: 'water', colors: ['#77B9D4', '#2C6386'] },
  coast: { icon: 'sunny', colors: ['#F0B46C', '#2F7F97'] },
  view: { icon: 'camera', colors: ['#E79A7B', '#6A4C93'] },
};

/** "Elaia (Aiolis)" → "Elaia", "Sarıkale, Aliağa" → "Sarıkale". */
const shortName = (name: string) => name.replace(/[‎‏]/g, '').replace(/\s*\(.*\)\s*$/, '').split(',')[0].trim();

export function personalRouteTitle(route: PersonalRoute) {
  const [a, b] = route.highlights.map((place) => tx(shortName(place.name)));
  return b ? t('{a} ve {b}', { a, b }) : a;
}
function reasonText({ text, vars }: RouteReason) {
  return t(text, vars && Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, tx(shortName(value))])));
}
function routeFacts(route: PersonalRoute) {
  return [t('{n} durak', { n: route.stops.length }), '≈ ' + routeKm(route) + ' km',
    route.minutes < 150 ? t('kısa tur') : route.minutes < 300 ? t('yarım gün') : t('tam gün')].join(' · ');
}

/** "12 ziyaret, 4 il · en çok antik kentler ve kaleler" — neyi bildiğimizi gizlemeyiz. */
export function tasteSummary({ taste, provinceCount }: PersonalRoutesState) {
  const loved = taste.favorites.slice(0, 2).map((theme) => tx(themeLabels[theme]));
  const themes = loved.length > 1 ? t('{a} ve {b}', { a: loved[0], b: loved[1] }) : loved[0];
  if (taste.visitCount && themes) return t('{n} ziyaret, {il} il · en çok {tema}', { n: taste.visitCount, il: Math.max(1, provinceCount), tema: themes });
  if (themes) return t('Seçimlerine göre: {tema}', { tema: themes });
  return t('Gezdiğin yerleri işaretle, rotalar sana göre değişsin');
}

function Cover({ route, active, icon = 30 }: { route: PersonalRoute; active: boolean; icon?: number }) {
  const { source } = usePlacePhoto(route.cover, active);
  const uri = source ? Image.resolveAssetSource(source)?.uri : undefined;
  const [failed, setFailed] = useState<string>();
  const look = looks[route.theme];
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <LinearGradient colors={look.colors} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[StyleSheet.absoluteFill, styles.plain]}>
      <Ionicons name={look.icon} size={icon} color="#FFFFFFB0" />
    </LinearGradient>
    {source && uri !== failed ? <Image source={source} accessible={false} resizeMode="cover" style={styles.photo} onError={() => setFailed(uri)} /> : null}
  </View>;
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
  return <View style={styles.section}>
    <View style={styles.header}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.heading}>{t('Sana Özel Rotalar')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Tüm rotaları gör')} onPress={onSeeAll} hitSlop={{ top: 5, bottom: 5 }}
        style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
        <Text style={styles.seeAllText} maxFontSizeMultiplier={1.4}>{t('Tümünü Gör')}</Text>
        <Ionicons name="chevron-forward" size={17} color={violet} />
      </Pressable>
    </View>
    <Text style={styles.summary} numberOfLines={2} maxFontSizeMultiplier={1.5}>{state ? tasteSummary(state) : t('Gezdiklerine bakılıyor…')}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.row}
      snapToInterval={CARD + 10} decelerationRate="fast">
      {state ? state.routes.map((route) => <ShelfCard key={route.id} route={route} active={active} saved={saved.has(route.id)} onOpen={onOpen} onSave={onSave} />)
        : [0, 1].map((index) => <View key={index} style={[styles.card, styles.waiting]} />)}
    </ScrollView>
  </View>;
});

const ShelfCard = memo(function ShelfCard({ route, active, saved, onOpen, onSave }: {
  route: PersonalRoute; active: boolean; saved: boolean; onOpen: Actions['onOpen']; onSave: Actions['onSave'];
}) {
  const title = personalRouteTitle(route);
  const reason = reasonText(route.reason);
  const facts = routeFacts(route);
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={[title, reason, facts].join(', ')} accessibilityHint={t('Rotayı aç')}
      onPress={() => onOpen(route)} style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.pressed]}>
      <Cover route={route} active={active} />
      <LinearGradient pointerEvents="none" colors={['#15122630', '#15122600', '#181229B8', '#140F24F2']} locations={[0, 0.25, 0.62, 1]} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.copy}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.3}>{title}</Text>
        <Text style={styles.reason} numberOfLines={2} maxFontSizeMultiplier={1.25}>{reason}</Text>
        <Text style={styles.facts} numberOfLines={1} maxFontSizeMultiplier={1.25}>{facts}</Text>
      </View>
    </Pressable>
    <Heart saved={saved} title={title} onPress={() => onSave(route, title)} />
  </View>;
});

/** "Tümünü Gör" sayfası: duraklarıyla bütün kişisel rotalar ve "Bana göre değil". */
export function PersonalRoutesList({ state, saved, onOpen, onSave, onHide, onUndoHide }: Actions & {
  state: PersonalRoutesState; onHide: (route: PersonalRoute) => void; onUndoHide: (route: PersonalRoute) => void;
}) {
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
    {state.routes.map((route) => {
      const title = personalRouteTitle(route);
      return <View key={route.id} style={styles.wide}>
        <View style={styles.wideCover}>
          <Cover route={route} active icon={38} />
          <LinearGradient pointerEvents="none" colors={['#15122600', '#140F24D9']} locations={[0.3, 1]} style={StyleSheet.absoluteFill} />
          <Text style={[styles.title, styles.wideTitle]} numberOfLines={2}>{title}</Text>
          <Heart saved={saved.has(route.id)} title={title} onPress={() => onSave(route, title)} />
        </View>
        <View style={styles.wideBody}>
          <Text style={styles.wideReason}>{reasonText(route.reason)}</Text>
          <Text style={styles.wideStops}>{route.stops.map(({ place }, index) => (index + 1) + '. ' + tx(shortName(place.name))).join('   ')}</Text>
          <Text style={styles.wideFacts}>{routeFacts(route)}</Text>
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
  card: { width: CARD, height: 172, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#B4A4CB' },
  waiting: { backgroundColor: '#E6E0F2' },
  plain: { alignItems: 'flex-start', padding: 15 },
  photo: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  copy: { position: 'absolute', left: 14, right: 12, bottom: 12, gap: 3 },
  title: { color: paper, fontSize: 17, lineHeight: 21, fontWeight: '800', letterSpacing: -0.35 },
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
  wideCover: { height: 150, justifyContent: 'flex-end' },
  wideTitle: { fontSize: 20, lineHeight: 24, paddingHorizontal: 16, paddingBottom: 12 },
  wideBody: { padding: 16, gap: 8 },
  wideReason: { color: violet, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  wideStops: { color: ink, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  wideFacts: { color: '#5E5473', fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  wideActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  open: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 18, borderRadius: 22, backgroundColor: '#522AA2' },
  openText: { color: paper, fontSize: 14, fontWeight: '800' },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 4, paddingVertical: 4, borderRadius: 18, borderCurve: 'continuous', backgroundColor: ink },
  undoText: { flex: 1, color: paper, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  undoAction: { color: '#D9C8FF', fontSize: 14, fontWeight: '800' },
  hide: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  hideText: { color: violet, fontSize: 14, fontWeight: '700' },
});
