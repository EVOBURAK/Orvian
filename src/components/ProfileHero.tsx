import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { profileInitials } from '../context/DiscoveryContext';
import type { Place } from '../data/places';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { colors, radius, serifBoldFont, spacing } from '../theme';
import { Glass } from './Glass';
import { CountUp, Glow, ProgressDial } from './Flourish';
import { SpringPressable } from './motion';
import { usePlacePhoto } from './usePlacePhoto';

/*
 * Profil üst bölümü (sıfırdan): kenardan kenara kapak fotoğrafı (en son gidilen ya da vitrindeki yer),
 * kapağın üstüne taşan büyük portre, tırnaklı ad, gezgin seviyesi, cam istatistik şeridi ve Türkiye ilerlemesi.
 * Kapak fotoğrafı yoksa profil renginden derin bir gradyan kullanılır.
 */

export type ProfileStat = { label: string; value: number; onPress: () => void };

const COVER = 250;
const AVATAR = 104;

export function travelerLevel(visited: number) {
  if (visited >= 50) return { title: 'Usta kâşif', next: undefined };
  if (visited >= 20) return { title: 'Kâşif', next: 50 };
  if (visited >= 8) return { title: 'Gezgin', next: 20 };
  if (visited >= 1) return { title: 'Yolcu', next: 8 };
  return { title: 'Yeni gezgin', next: 1 };
}

// Memo (1 Aralık 2026): profil ekranı her çizildiğinde kapak fotoğrafı ve cam şerit baştan çizilmesin.
export const ProfileHero = memo(function ProfileHero({ name, bio, uri, accent, coverPlace, region, visited, stats, provinces, onEdit, onShare, onSettings, onProvinces }: {
  name: string; bio: string; uri?: string; accent: string; coverPlace?: Place; region: string; visited: number;
  stats: ProfileStat[]; provinces: number; onEdit: () => void; onShare: () => void; onSettings: () => void; onProvinces: () => void;
}) {
  const { top } = useSafeAreaInsets();
  const level = travelerLevel(visited);
  return <View>
    <View style={[styles.cover, { height: COVER + top, backgroundColor: accent }]}>
      {coverPlace ? <CoverPhoto place={coverPlace} /> : <LinearGradient colors={[accent, shade(accent, -0.45)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
      {/* Üstte durum çubuğu okunsun; altta sayfa rengine yumuşak geçiş. */}
      <LinearGradient pointerEvents="none" colors={['#0A142699', '#0A142600']} style={[styles.topScrim, { height: top + 70 }]} />
      <LinearGradient pointerEvents="none" colors={['#0A142600', '#0A142640', colors.background]} locations={[0.45, 0.8, 1]} style={StyleSheet.absoluteFill} />
      <View style={[styles.coverButtons, { top: top + 8 }]}>
        <CoverButton icon="share-outline" label="Profili paylaş" onPress={onShare} />
        <CoverButton icon="settings-outline" label="Ayarlar" onPress={onSettings} />
      </View>
      {coverPlace ? <View style={styles.coverCaption} accessible accessibilityLabel={'Kapak fotoğrafı: ' + coverPlace.name}>
        <Ionicons name="location" size={12} color="#FFFFFF" />
        <Text style={styles.coverCaptionText} numberOfLines={1}>{coverPlace.name}</Text>
      </View> : null}
    </View>

    <View style={styles.body}>
      <View style={styles.portraitRow}>
        <View style={[styles.portraitRing, { borderColor: accent }]}>
          {uri ? <Image source={{ uri }} style={styles.portrait} accessibilityLabel={name + ' profil fotoğrafı'} />
            : <View style={[styles.portrait, styles.initials, { backgroundColor: accent }]}>
              <Text style={styles.initialsText}>{profileInitials(name) || '?'}</Text>
            </View>}
        </View>
        <View style={styles.actions}>
          <SpringPressable accessibilityRole="button" accessibilityLabel="Profili düzenle" onPress={() => { haptics.selection(); onEdit(); }} style={styles.editButton}>
            <Glass interactive pointerEvents="none" style={StyleSheet.absoluteFill} />
            <Ionicons name="create-outline" size={16} color={colors.ink} />
            <Text style={styles.editText}>Profili düzenle</Text>
          </SpringPressable>
        </View>
      </View>

      <Text accessibilityRole="header" style={styles.name}>{name || 'Gezgin'}</Text>
      <View style={styles.metaRow}>
        <View style={[styles.levelChip, { backgroundColor: accent + '1F' }]}>
          <Ionicons name="ribbon" size={13} color={accent} />
          <Text style={[styles.levelText, { color: accent }]}>{level.title}</Text>
        </View>
        <Ionicons name="location-outline" size={14} color={colors.muted} />
        <Text style={styles.metaText} numberOfLines={1}>{region}</Text>
      </View>
      {bio ? <Text style={styles.bio}>{bio}</Text> : null}
      {level.next ? <Text style={styles.nextLevel}>{level.next - visited} yer daha gidersen: {travelerLevel(level.next).title}</Text> : null}

      <View style={styles.statsShell}>
        <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
        {stats.map((stat, index) => <Pressable key={stat.label} accessibilityRole="button"
          accessibilityLabel={stat.value.toLocaleString('tr-TR') + ' ' + stat.label.toLocaleLowerCase('tr-TR')}
          onPress={() => { haptics.selection(); stat.onPress(); }}
          style={({ pressed }) => [styles.stat, index > 0 && styles.statDivider, pressed && styles.pressed]}>
          <CountUp value={stat.value} style={styles.statValue} />
          <Text style={styles.statLabel} numberOfLines={1}>{stat.label}</Text>
        </Pressable>)}
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel={'Türkiye: 81 ilin ' + provinces + ' tanesinde bulundun'} onPress={onProvinces}
        style={({ pressed }) => [styles.progress, styles.dialCard, pressed && styles.pressed]}>
        <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
        {/* Figma "Play" rozeti gibi: 81 ilin ne kadarı gezildi, açılışta çentikler sırayla dolar. */}
        <View style={styles.dialWrap}>
          <Glow color={accent} size={96} breathe style={styles.dialGlow} />
          <ProgressDial value={provinces / 81} size={68} thickness={4} color={accent} track={accent + '26'}>
            <CountUp value={provinces} style={styles.dialValue} />
          </ProgressDial>
        </View>
        <View style={styles.flex}>
          <Text style={styles.dialEyebrow}>TÜRKİYE HARİTAN</Text>
          <Text style={styles.progressValue}>{provinces}<Text style={styles.progressOf}> / 81 il</Text></Text>
          <Text style={styles.dialHint} numberOfLines={2}>{provinces >= 81 ? 'Bütün Türkiye senin!' : provinces ? 'Sıradaki il seni bekliyor.' : 'İlk mührünü bas: bir yeri "Gittim" yap.'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
    </View>
  </View>;
});

function CoverPhoto({ place }: { place: Place }) {
  const { source } = usePlacePhoto(place);
  return source ? <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} /> : null;
}

function CoverButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <SpringPressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} scaleTo={0.9}
    onPress={() => { haptics.selection(); onPress(); }} style={styles.coverButton}>
    <Glass dark clear interactive pointerEvents="none" style={StyleSheet.absoluteFill} />
    <Ionicons name={icon} size={20} color="#FFFFFF" />
  </SpringPressable>;
}

/** Vitrin: Instagram benzeri iki sütunlu fotoğraf ızgarası. */
export const ShowcaseGrid = memo(function ShowcaseGrid({ places, onOpen }: { places: Place[]; onOpen: (place: Place) => void }) {
  return <View style={styles.grid}>
    {places.map((place, index) => <ShowcaseTile key={place.id} place={place} wide={places.length % 2 === 1 && index === 0} onOpen={() => onOpen(place)} />)}
  </View>;
});

function ShowcaseTile({ place, wide, onOpen }: { place: Place; wide: boolean; onOpen: () => void }) {
  const { source } = usePlacePhoto(place);
  return <SpringPressable accessibilityRole="button" accessibilityLabel={place.name + ', haritada aç'} scaleTo={0.97} onPress={onOpen}
    style={[styles.tile, wide ? styles.tileWide : styles.tileHalf]}>
    {source ? <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />
      : <LinearGradient colors={[place.color || colors.green, shade(place.color || colors.green, -0.4)]} style={StyleSheet.absoluteFill} />}
    {!source ? <Ionicons name={place.icon} size={34} color="#FFFFFFCC" style={styles.tileIcon} /> : null}
    <LinearGradient pointerEvents="none" colors={['#00000000', '#000000A6']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.tileText}>
      <Text style={styles.tileName} numberOfLines={2}>{place.name}</Text>
      {place.district ? <Text style={styles.tileMeta} numberOfLines={1}>{place.district}</Text> : null}
    </View>
  </SpringPressable>;
}

/** Son gidilen yerler: küçük görselli zaman çizelgesi. */
export const RecentVisits = memo(function RecentVisits({ places, onOpen }: { places: Place[]; onOpen: (place: Place) => void }) {
  return <View style={styles.timeline}>
    {places.map((place, index) => <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={place.name + ', haritada aç'}
      onPress={() => onOpen(place)} style={({ pressed }) => [styles.visit, pressed && styles.pressed]}>
      <View style={styles.rail}>
        <View style={[styles.dot, index === 0 && styles.dotFirst]} />
        {index < places.length - 1 ? <View style={styles.line} /> : null}
      </View>
      <VisitThumb place={place} />
      <View style={styles.flex}>
        <Text style={styles.visitName} numberOfLines={1}>{place.name}</Text>
        <Text style={styles.metaText} numberOfLines={1}>{[place.typeLabel ?? place.category, place.district].filter(Boolean).join(' · ')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>)}
  </View>;
});

function VisitThumb({ place }: { place: Place }) {
  const { source } = usePlacePhoto(place);
  return <View style={[styles.thumb, { backgroundColor: (place.color || colors.green) + '26' }]}>
    {source ? <Image source={source} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />
      : <Ionicons name={place.icon} size={20} color={place.color || colors.green} />}
  </View>;
}

/** Hex rengi açar (+) ya da koyulaştırır (−). */
function shade(hex: string, amount: number) {
  const match = /^#?([0-9a-f]{6})/i.exec(hex);
  if (!match) return hex;
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => {
    const c = (value >> shift) & 255;
    const next = amount < 0 ? c * (1 + amount) : c + (255 - c) * amount;
    return Math.max(0, Math.min(255, Math.round(next))).toString(16).padStart(2, '0');
  };
  return '#' + channel(16) + channel(8) + channel(0);
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  cover: { width: '100%', overflow: 'hidden' },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0 },
  coverButtons: { position: 'absolute', right: spacing.md, flexDirection: 'row', gap: spacing.sm },
  coverButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  coverCaption: { position: 'absolute', left: spacing.md, bottom: AVATAR / 2 + 18, maxWidth: '55%', flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: '#0A14266B' },
  coverCaptionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  body: { paddingHorizontal: spacing.lg - 4, marginTop: -AVATAR / 2 - 6 },
  portraitRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  portraitRing: { width: AVATAR + 10, height: AVATAR + 10, borderRadius: (AVATAR + 10) / 2, borderWidth: 3, padding: 2, backgroundColor: colors.background },
  portrait: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 },
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: serifBoldFont, fontSize: 38, color: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingBottom: 6 },
  editButton: { minHeight: 40, paddingHorizontal: 16, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
  editText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  name: { fontFamily: serifBoldFont, fontSize: 30, lineHeight: 36, color: colors.ink, marginTop: spacing.sm, letterSpacing: -0.3 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  levelChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, marginRight: 4 },
  levelText: { fontSize: 12, fontWeight: '800' },
  metaText: { fontSize: 14, color: colors.muted, flexShrink: 1 },
  bio: { fontSize: 15, lineHeight: 21, color: colors.ink, marginTop: spacing.sm },
  nextLevel: { fontSize: 13, color: colors.muted, marginTop: 6 },
  statsShell: { flexDirection: 'row', marginTop: spacing.md, borderRadius: radius.lg, overflow: 'hidden', paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFFB3' },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  statValue: { fontFamily: serifBoldFont, fontSize: 24, color: colors.ink, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600', color: colors.muted },
  progress: { marginTop: spacing.md, gap: 8 },
  dialCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: 30, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF99' },
  dialWrap: { width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  dialGlow: { left: -14, top: -14 },
  dialValue: { fontFamily: serifBoldFont, fontSize: 20, color: colors.ink },
  dialEyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: colors.muted },
  dialHint: { fontSize: 13, color: colors.muted, marginTop: 2 },
  progressHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  progressTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  progressValue: { fontFamily: serifBoldFont, fontSize: 18, color: colors.ink },
  progressOf: { fontSize: 13, color: colors.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.line, justifyContent: 'flex-end' },
  tileHalf: { width: '48.4%', aspectRatio: 0.82 },
  tileWide: { width: '100%', aspectRatio: 1.7 },
  tileIcon: { position: 'absolute', top: '32%', alignSelf: 'center' },
  tileText: { padding: 12, gap: 2 },
  tileName: { fontFamily: serifBoldFont, fontSize: 17, lineHeight: 21, color: '#FFFFFF' },
  tileMeta: { fontSize: 12, fontWeight: '600', color: '#FFFFFFCC' },
  timeline: { gap: 0 },
  visit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8 },
  rail: { width: 14, alignSelf: 'stretch', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.line, marginTop: 23 },
  dotFirst: { backgroundColor: colors.green },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginTop: 4, marginBottom: -12 },
  thumb: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  visitName: { fontSize: 15, fontWeight: '700', color: colors.ink },
});
