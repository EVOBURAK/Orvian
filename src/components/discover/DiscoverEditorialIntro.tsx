import { TravelMaterial } from '../TravelUI';
import { InboxAction } from '../social/InboxAction';
import { MotionGlyph } from '../OrvianMotion';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { dual } from '../../appearance/darkColors';
import { memo, useState } from 'react';
import { Animated, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../Pressable';
import { Scout } from '../AnimatedArtwork';
import { profileInitials } from '../../context/DiscoveryContext';
import { DiscoverNotifications } from '../DiscoverNotifications';
import { editorialScale, STAGE_MS, useEditorialPulse } from './editorialMotion';

import { currentLanguage, currentLocale, t, tx } from '../../i18n';
export type DiscoverEditorialIntroProps = {
  frameWidth?: number;
  animate?: boolean;
  city: string;
  nearMe?: boolean;
  profileName: string;
  profilePhotoUri?: string;
  weatherLabel?: string;
  onLocation: () => void;
  onSearch: () => void;
  onFilters: () => void;
  onProfile: () => void;
  onOpenTrip: (id: string) => void;
};

const sun = [dual('#FFD68E', '#C9813F4D'), dual('#FFC09D', '#B0604A45'), dual('#FCA8C3', '#8F43733D'), dual('#FBC3DD00', '#1B142900')] as const;
const ink = '#101126';
const muted = '#6C6C7B';
const violet = '#6645E3';
const searchLabel = 'Şehir, ilçe, köy ya da yer ara';
const subtitle = 'Yakınındaki rotaları, saklı noktaları ve yeni deneyimleri bul.';
const subtitleLines = 'Yakınındaki rotaları, saklı\nnoktaları ve yeni deneyimleri bul.';

export const DiscoverEditorialIntro = memo(function DiscoverEditorialIntro({ frameWidth, animate = false, city, nearMe, profileName, profilePhotoUri,
  weatherLabel, onLocation, onSearch, onFilters, onProfile, onOpenTrip }: DiscoverEditorialIntroProps) {
  const { width, fontScale } = useWindowDimensions();
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const availableWidth = frameWidth ?? Math.min(width, 740);
  // Tablette alttaki kartlarla aynı hizada (18).
  const side = availableWidth > 480 ? 18 : Math.max(14, availableWidth * 0.046);
  const largeText = fontScale > 1.18;
  const heroWidth = Math.min(availableWidth * 0.55, 370);
  const heroHeight = Math.max(136, Math.min(218, availableWidth * 0.369));
  const artHeight = heroHeight;
  const titleSize = Math.max(35, Math.min(54, availableWidth * 0.105));
  const locationLabel = [nearMe ? t('Konumuna yakın, {city}', { city: tx(city) }) : tx(city), weatherLabel, nearMe ? undefined : t('Konumunu aç')].filter(Boolean).join(', ');
  const pulse = useEditorialPulse(animate);

  return <View style={[styles.intro, { paddingHorizontal: side }]}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel={locationLabel} accessibilityLanguage={currentLocale()} onPress={onLocation}
        style={styles.location}>
        <TravelMaterial floating radius={24}/>
        <MotionGlyph name="MapPin" trigger={animate} repeatMs={STAGE_MS} size={19} color={violet} />
        <Text style={styles.city} numberOfLines={1} maxFontSizeMultiplier={1.45}>{tx(city)}</Text>
      </Pressable>
      <View style={styles.headerActions}>
        <InboxAction />
        <DiscoverNotifications onOpenTrip={onOpenTrip} badgeColor="#F93159" />
        <Pressable accessibilityRole="button" accessibilityLabel={t('Profil')} onPress={onProfile}
          style={({ pressed }) => [styles.avatarButton, pressed && styles.pressed]}>
          <View style={styles.avatar}>
            {profilePhotoUri && failedPhoto !== profilePhotoUri ? <Image source={{ uri: profilePhotoUri }}
              style={styles.avatarImage} resizeMode="cover" accessible={false} onError={() => setFailedPhoto(profilePhotoUri)} /> : <>
              <LinearGradient colors={['#9F76FE', '#7858EF', '#523BDD']} start={{ x: 0.07, y: 0.06 }}
                end={{ x: 0.94, y: 0.9 }} style={StyleSheet.absoluteFill} />
              <View style={styles.avatarFacet} />
              <View style={styles.avatarSecondFacet} />
              <Text style={styles.initials} maxFontSizeMultiplier={1.35}>{profileInitials(profileName || t('Gezgin'))}</Text>
            </>}
          </View>
        </Pressable>
      </View>
    </View>

    <View style={[styles.hero, { minHeight: heroHeight }]}>
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
        style={[styles.illustration, { right: -side, width: heroWidth, height: artHeight }, largeText && styles.quietIllustration]}>
        <LinearGradient colors={sun} locations={[0, 0.36, 0.68, 1]}
          start={{ x: 0.31, y: 0.02 }} end={{ x: 0.78, y: 0.98 }} style={styles.peach} />
        <View style={[styles.heroClip, { height: heroHeight - 1 }]}>
          <View style={{position:'absolute',right:heroWidth*.053,top:-heroHeight*.013}}>
            <Scout scene="compass" size={heroHeight*1.065} active={animate} every={STAGE_MS}/>
          </View>
        </View>
      </View>
      <View style={[styles.copy, { width: Math.min(availableWidth * 0.55, 365) }, largeText && styles.wideCopy]}>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.dots}>
          {dotColors.map((colors, index) => <Animated.View key={colors[0]} style={{ transform: [{ scale: editorialScale(pulse, index, 1.23) }] }}>
            <LinearGradient colors={colors} start={{ x: 0.08, y: 0.04 }} end={{ x: 0.91, y: 0.95 }}
              style={[styles.dot, index === 1 && styles.centerDot]} />
          </Animated.View>)}
        </View>
        <Text accessibilityRole="header" accessibilityLanguage={currentLocale()} maxFontSizeMultiplier={1.65}
          style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.12 }]}>{t('Keşfet')}</Text>
        <Text style={styles.subtitle} accessibilityLanguage={currentLocale()}>
          {currentLanguage()==='tr' && availableWidth >= 366 && availableWidth <= 460 && !largeText ? subtitleLines : t(subtitle)}
        </Text>
      </View>
    </View>

    <View style={styles.search}>
      <TravelMaterial floating radius={30}/>
      <Pressable accessibilityRole="search" accessibilityLabel={t(searchLabel)} accessibilityLanguage={currentLocale()} onPress={onSearch}
        style={({ pressed }) => [styles.searchAction, pressed && styles.pressed]}>
        <MotionGlyph name="Search" trigger={animate} repeatMs={STAGE_MS} size={24} color={ink} />
        <Text style={styles.searchLabel} numberOfLines={1}>{tx(searchLabel)}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Keşif filtreleri')} onPress={onFilters}
        style={({ pressed }) => [styles.filters, pressed && styles.pressed]}>
        <View style={styles.filterChip}><MotionGlyph name="SlidersHorizontal" size={22} color={violet} /></View>
      </Pressable>
    </View>
  </View>;
});

const dotColors = [
  ['#5CE895', '#20C776', '#05A75B'],
  ['#FFE759', '#FFCB29', '#F4A71A'],
  ['#FFA6D2', '#FB78AF', '#F15A9F'],
] as const;

const styles = StyleSheet.create({
  intro: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingTop: 4, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, zIndex: 3 },
  headerActions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  location: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingHorizontal: 11, borderRadius: 24, borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF92', boxShadow: '0px 4px 12px #4B3B7730' },
  city: { minWidth: 0, flexShrink: 1, color: ink, fontSize: 15, fontWeight: '700', includeFontPadding: false, letterSpacing: -0.25 },
  avatarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 23,
    boxShadow: '0px 5px 14px #6144C832' },
  avatar: { width: 38, height: 38, borderRadius: 20, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#7956EE' },
  avatarImage: { width: '100%', height: '100%' },
  avatarFacet: { position: 'absolute', left: -6, bottom: -10, width: 30, height: 17, transform: [{ rotate: '32deg' }],
    borderRadius: 4, backgroundColor: '#B3A0FC' },
  avatarSecondFacet: { position: 'absolute', right: -9, bottom: -5, width: 31, height: 18, transform: [{ rotate: '-34deg' }],
    borderRadius: 4, backgroundColor: '#C5B9FF9C' },
  initials: { color: '#FFF', fontSize: 14, fontWeight: '800', letterSpacing: -0.4, includeFontPadding: false },
  hero: { position: 'relative', justifyContent: 'center', paddingTop: 19, paddingBottom: 6 },
  illustration: { position: 'absolute', top: 1 },
  quietIllustration: { opacity: 0.2 },
  peach: { position: 'absolute', top: '13%', right: '-29%', width: '66%', height: '101%', borderRadius: 78, borderCurve: 'continuous' },
  heroClip: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  copy: { paddingLeft: 7 },
  wideCopy: { width: '94%', maxWidth: 535 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 14, marginBottom: 7 },
  dot: { width: 10, height: 11, borderRadius: 12, boxShadow: '0px 2px 4px #4B3B7720' },
  centerDot: { width: 11, height: 13 },
  title: { color: ink, fontWeight: '900', includeFontPadding: false, letterSpacing: -1.55 },
  subtitle: { color: muted, fontSize: 13.5, lineHeight: 17.5, fontWeight: '500', includeFontPadding: false, marginTop: 5 },
  search: { minHeight: 47, zIndex: 2, flexDirection: 'row', alignItems: 'center', borderRadius: 30, borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF', boxShadow: '0px 7px 17px #45356018' },
  searchAction: { flex: 1, minWidth: 0, minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 17 },
  searchLabel: { flex: 1, color: muted, fontSize: 15, fontWeight: '500', letterSpacing: -0.1, includeFontPadding: false },
  filters: { width: 47, height: 45, marginRight: 3, alignItems: 'center', justifyContent: 'center' },
  filterChip: { width: 39, height: 36, borderRadius: 20, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#ECE6FF' },
  pressed: { opacity: 0.7 },
});
