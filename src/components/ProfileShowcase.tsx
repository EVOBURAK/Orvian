import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { passportCoverArtwork } from '../data/entryArtwork';
import { passportCovers } from '../data/passportStyle';
import type { PassportStyle } from '../data/passportStyle';
import type { Place } from '../data/places';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { haptics } from '../services/haptics';
import { brand, colors, radius, serifBoldFont, serifFont, spacing, type } from '../theme';
import { PassportPortrait } from './PassportAppearance';
import { CartoonIcon, type CartoonIconName } from './CartoonIcon';
import { PhotoCredit } from './PhotoCredit';
import { usePlacePhoto } from './usePlacePhoto';

const tabs = [
  { id: 'showcase', label: 'Vitrin' },
  { id: 'passport', label: 'Pasaport' },
  { id: 'archive', label: 'Arşiv' },
] as const;
export type ProfileSection = typeof tabs[number]['id'];
type Stat = { label: string; value: number; onPress: () => void };

export function ProfileIdentity({ name, bio, uri, accent, design, stats, onEdit, onShare }: {
  name: string; bio: string; uri?: string; accent: string; design: PassportStyle;
  stats: Stat[]; onEdit: () => void; onShare: () => void;
}) {
  const cover = passportCovers[design.cover];
  const artwork = passportCoverArtwork[design.cover];
  return <View style={styles.identity}>
    <View style={[styles.cover, { backgroundColor: cover.dark }]}>
      {artwork ? <Image source={artwork} style={styles.fill} accessible={false} resizeMode="cover" fadeDuration={0} /> : null}
      <LinearGradient colors={['#161A1700', '#161A1755']} style={StyleSheet.absoluteFill} pointerEvents="none" />
    </View>
    <View style={styles.identityBody}>
      <View style={styles.portraitLine}>
        <View style={styles.portraitEdge}>
          <PassportPortrait uri={uri} name={name} accent={accent} frame={design.frame} size={58} />
        </View>
        <View style={styles.profileActions}>
          <IdentityAction icon="note" label="Düzenle" accessibilityLabel="Profili düzenle" onPress={onEdit} />
          <IdentityAction icon="share" label="Paylaş" accessibilityLabel="Profili paylaş" onPress={onShare} emphasis />
        </View>
      </View>
      <Text accessibilityRole="header" style={styles.name}>{name}</Text>
      {bio ? <Text style={styles.bio}>{bio}</Text> : null}
      <View style={styles.stats}>
        {stats.map((stat, index) => <Pressable key={stat.label} accessibilityRole="button"
          accessibilityLabel={stat.value.toLocaleString('tr-TR') + ' ' + stat.label.toLocaleLowerCase('tr-TR')}
          onPress={stat.onPress} style={({ pressed }) => [styles.stat, index > 0 && styles.statDivider, pressed && styles.pressed]}>
          <Text style={styles.statValue}>{stat.value.toLocaleString('tr-TR')}</Text>
          <Text style={styles.statLabel}>{stat.label}</Text>
        </Pressable>)}
      </View>
    </View>
  </View>;
}

function IdentityAction({ icon, label, accessibilityLabel, onPress, emphasis }: {
  icon: CartoonIconName; label: string; accessibilityLabel: string; onPress: () => void; emphasis?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
    style={({ pressed }) => [styles.identityAction, emphasis && styles.identityPrimary, pressed && styles.pressed]}>
    <CartoonIcon name={icon} size={23} />
    <Text style={[styles.actionLabel, emphasis && styles.actionOnDark]}>{label}</Text>
  </Pressable>;
}

export function ProfileSections({ value, onChange }: { value: ProfileSection; onChange: (next: ProfileSection) => void }) {
  return <View accessibilityRole="tablist" style={styles.tabs}>
    {tabs.map((tab) => {
      const selected = tab.id === value;
      return <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => {
        if (selected) return;
        haptics.selection();
        onChange(tab.id);
      }} style={({ pressed }) => [styles.tab, selected && styles.tabCurrent, pressed && styles.pressed]}>
        <Text style={[styles.tabLabel, selected && styles.tabLabelCurrent]}>{tab.label}</Text>
      </Pressable>;
    })}
  </View>;
}

export function ProfilePlaceCollection({ places, featured, onOpen }: {
  places: readonly Place[]; featured?: boolean; onOpen: (place: Place) => void;
}) {
  const [first, ...rest] = places;
  if (!first) return null;
  const list = featured ? rest : places;
  return <View style={styles.placeCollection}>
    {featured ? <ProfilePlaceCard key={first.id} place={first} featured onOpen={() => onOpen(first)} /> : null}
    {list.length ? <View style={styles.placeList}>
      {list.map((place, i) => <View key={place.id} style={i > 0 ? styles.placeDivider : undefined}>
        <ProfilePlaceCard place={place} onOpen={() => onOpen(place)} />
      </View>)}
    </View> : null}
  </View>;
}

function ProfilePlaceCard({ place, featured, onOpen }: { place: Place; featured?: boolean; onOpen: () => void }) {
  const { source, credit } = usePlacePhoto(place);
  const [failed, setFailed] = useState(false);
  const showPhoto = !!source && !failed;
  const detail = [place.typeLabel ?? place.category, place.district].filter(Boolean).join(' · ');
  return <View style={featured && styles.featuredCard}>
    <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + detail} onPress={onOpen}
      style={({ pressed }) => [featured ? styles.featuredPressable : styles.placeRow, pressed && styles.pressed]}>
      <View style={featured ? styles.featuredImage : styles.thumbnail} accessible={false}>
        {showPhoto ? <Image source={source} style={styles.fill} resizeMode="cover" accessible={false}
          fadeDuration={120} onError={() => setFailed(true)} /> : <CartoonIcon name={cartoonPlaceIcon(place)} size={featured ? 54 : 35} />}
      </View>
      <View style={featured ? styles.featuredLabel : styles.placeLabel}>
        <Text style={[styles.placeTitle, featured && styles.featuredTitle]} numberOfLines={2}>{place.name}</Text>
        <Text style={styles.placeMeta} numberOfLines={2}>{detail}</Text>
      </View>
      {featured ? null : <Ionicons name="chevron-forward" size={16} color={colors.muted} />}
    </Pressable>
    {credit && showPhoto ? <View style={featured ? styles.featuredCredit : styles.rowCredit}><PhotoCredit photo={credit} /></View> : null}
  </View>;
}

export function ProfilePassportCover({ design, provinces, stamps, onOpen }: {
  design: PassportStyle; provinces: number; stamps: number; onOpen: () => void;
}) {
  const cover = passportCovers[design.cover];
  const artwork = passportCoverArtwork[design.cover];
  return <Pressable accessibilityRole="button" accessibilityLabel={'Gezgin pasaportu, ' + provinces + ' il, ' + stamps + ' mühür'}
    onPress={onOpen} style={({ pressed }) => [styles.passport, { backgroundColor: cover.dark }, pressed && styles.pressed]}>
    {artwork ? <Image source={artwork} style={styles.fill} resizeMode="cover" fadeDuration={0} accessible={false} /> : null}
    <LinearGradient colors={[cover.dark, cover.dark + 'D9', cover.dark + '33']} locations={[0, 0.58, 1]}
      start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
    <View style={styles.passportCopy}>
      <CartoonIcon name="passport" size={33} />
      <Text style={styles.passportTitle}>Gezgin pasaportu</Text>
      <Text style={styles.passportDetail}>{provinces} / 81 il · {stamps} mühür</Text>
    </View>
    <View style={styles.passportArrow}><Ionicons name="arrow-forward" color={brand.cream} size={19} /></View>
  </Pressable>;
}

const styles = StyleSheet.create({
  identity: { backgroundColor: colors.surface, borderRadius: 23, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cover: { height: 94, overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  identityBody: { paddingHorizontal: spacing.md, paddingBottom: 2 },
  portraitLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: spacing.xs, marginTop: -25 },
  portraitEdge: { backgroundColor: colors.surface, borderRadius: 14, padding: 4 },
  profileActions: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 7 },
  identityAction: { paddingHorizontal: 10, paddingVertical: 6, minHeight: 44, borderRadius: radius.pill, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 5, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth },
  identityPrimary: { backgroundColor: brand.navy, borderColor: brand.navy },
  actionLabel: { ...type.caption, fontWeight: '700', color: brand.navy },
  actionOnDark: { color: brand.cream },
  name: { fontFamily: serifBoldFont, fontSize: 30, lineHeight: 36, color: brand.navy, marginTop: 3 },
  bio: { ...type.body, color: colors.muted, marginTop: 2 },
  stats: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, marginTop: 11, paddingVertical: 5 },
  stat: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 3 },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  statValue: { ...type.headline, color: brand.navy, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { ...type.caption, color: colors.muted, textAlign: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  tab: { flex: 1, borderBottomWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', minHeight: 46, paddingHorizontal: 4, paddingVertical: 6 },
  tabCurrent: { borderColor: brand.navy },
  tabLabel: { ...type.caption, fontWeight: '600', fontSize: 14, color: colors.muted, textAlign: 'center' },
  tabLabelCurrent: { color: brand.navy, fontWeight: '800' },
  pressed: { opacity: 0.72 },
  placeCollection: { gap: spacing.sm },
  featuredCard: { borderRadius: 20, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, backgroundColor: colors.surface, overflow: 'hidden' },
  featuredPressable: { alignSelf: 'stretch' },
  featuredImage: { height: 143, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.goldWash },
  featuredLabel: { paddingHorizontal: spacing.md, paddingTop: 10, paddingBottom: 8, gap: 2 },
  featuredTitle: { fontFamily: serifFont, fontSize: 21, lineHeight: 26, color: brand.navy },
  featuredCredit: { paddingHorizontal: spacing.md, paddingBottom: 9 },
  placeList: { borderRadius: radius.md, borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth, backgroundColor: colors.surface, overflow: 'hidden' },
  placeDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: spacing.sm },
  thumbnail: { width: 50, height: 50, borderRadius: 9, overflow: 'hidden', backgroundColor: brand.goldWash, alignItems: 'center', justifyContent: 'center' },
  placeLabel: { flex: 1, minWidth: 0 },
  placeTitle: { ...type.headline, color: colors.ink, fontWeight: '700' },
  placeMeta: { ...type.caption, color: colors.muted, marginTop: 1 },
  rowCredit: { paddingLeft: 73, paddingRight: spacing.sm, paddingBottom: 7, marginTop: -8 },
  passport: { minHeight: 146, borderRadius: radius.lg, overflow: 'hidden', flexDirection: 'row', alignItems: 'flex-end',
    justifyContent: 'space-between', padding: spacing.md, gap: spacing.sm },
  passportCopy: { flex: 1, minWidth: 0, gap: 4 },
  passportTitle: { fontFamily: serifBoldFont, fontSize: 25, lineHeight: 31, color: brand.cream },
  passportDetail: { ...type.caption, color: brand.cream },
  passportArrow: { height: 40, width: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000044' },
});
