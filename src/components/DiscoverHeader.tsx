import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { profileInitials } from '../context/DiscoveryContext';
import { brandSymbol } from '../data/entryArtwork';
import type { WeatherReport } from '../services/weather';
import { colors } from '../theme';
import { weatherIcon } from './WeatherCard';

/** Keşfet renkleri uygulamanın temasına bağlı (waypath: açık gri, beyaz, yeşil, sarı). */
export const discoverColors = {
  background: colors.background,
  surface: colors.surface,
  ink: colors.ink,
  muted: colors.muted,
  green: colors.green,
  sage: colors.mint,
  line: colors.line,
  butter: colors.yellow,
};

type DiscoverHeaderProps = {
  locationLabel: string;
  nearMe: boolean;
  locating: boolean;
  profileName: string;
  profilePhotoUri?: string;
  onSearch: () => void;
  onLocate: () => void;
  onProfile: () => void;
};

type DiscoverOverviewProps = {
  count: number;
  loading: boolean;
  report?: WeatherReport;
  showWeather: boolean;
  onWeather: () => void;
};

const countFormat = new Intl.NumberFormat('tr-TR');

export const DiscoverHeader = memo(function DiscoverHeader({
  locationLabel, nearMe, locating, profileName, profilePhotoUri, onSearch, onLocate, onProfile,
}: DiscoverHeaderProps) {
  const { width } = useWindowDimensions();
  return (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={styles.brand}>
          <Image source={brandSymbol} style={styles.brandIcon} accessible={false} />
          <Text style={styles.wordmark} numberOfLines={1} maxFontSizeMultiplier={1.25}>Veyora</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={'Bölgeyi değiştir, ' + locationLabel}
          onPress={onSearch} style={({ pressed }) => [styles.location, pressed && styles.pressed]}>
          <Ionicons name={nearMe ? 'navigate' : 'location-outline'} size={16} color={discoverColors.green} />
          <Text style={styles.locationText} numberOfLines={1}>{locationLabel}</Text>
          {locating ? <ActivityIndicator size="small" color={discoverColors.green} />
            : <Ionicons name="chevron-down" size={14} color={discoverColors.muted} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Profili aç" onPress={onProfile}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}>
          {profilePhotoUri ? <Image source={{ uri: profilePhotoUri }} style={styles.avatarImage} accessible={false} />
            : <Text style={styles.avatarText} maxFontSizeMultiplier={1.5}>{profileInitials(profileName) || '?'}</Text>}
        </Pressable>
      </View>

      <Text accessibilityRole="header" style={[styles.title, width < 360 && styles.titleCompact]}>
        Bugün nereye{'\n'}<Text style={styles.titleAccent}>gidelim?</Text>
      </Text>

      <View style={styles.searchBar}>
        <Pressable accessibilityRole="search" accessibilityLabel="Yer, şehir veya müze ara" onPress={onSearch}
          style={({ pressed }) => [styles.search, pressed && styles.pressed]}>
          <Ionicons name="search" size={21} color={discoverColors.green} />
          <Text style={styles.searchText}>Şehir, yer veya müze ara</Text>
        </Pressable>
        {!nearMe ? <Pressable accessibilityRole="button" accessibilityLabel="Konumuma göre öner"
          accessibilityState={{ busy: locating, disabled: locating }} disabled={locating}
          onPress={onLocate} style={({ pressed }) => [styles.locate, pressed && styles.pressed]}>
          {locating ? <ActivityIndicator size="small" color={discoverColors.green} />
            : <Ionicons name="locate-outline" size={21} color={discoverColors.green} />}
        </Pressable> : null}
      </View>
    </View>
  );
});

export const DiscoverOverview = memo(function DiscoverOverview({
  count, loading, report, showWeather, onWeather,
}: DiscoverOverviewProps) {
  const current = report?.current;
  const countLabel = countFormat.format(count);
  const weatherSummary = current ? current.temperature + '°' : 'Hava';
  return (
    <View style={styles.overview}>
      <View pointerEvents="none" accessible={false} style={styles.contours}>
        <View style={[styles.contour, styles.outerContour]} />
        <View style={[styles.contour, styles.middleContour]} />
        <View style={[styles.contour, styles.innerContour]} />
      </View>
      <View style={styles.overviewTop}>
        <View style={styles.compass}><Ionicons name="compass-outline" size={21} color={discoverColors.surface} /></View>
        {loading && count > 0 ? <ActivityIndicator size="small" color={discoverColors.green} /> : null}
      </View>
      <View accessibilityLiveRegion="polite" style={styles.stat}>
        {loading && count === 0 ? <Text style={styles.statLabel}>Keşif noktaları aranıyor</Text> : <>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.statNumber}>{countLabel}</Text>
          <Text style={styles.statLabel}>keşif noktası</Text>
        </>}
      </View>
      {showWeather ? <Pressable accessibilityRole="button"
        accessibilityLabel={current ? 'Hava durumu, ' + current.temperature + ' derece, ' + current.label : 'Hava durumu'}
        accessibilityHint="Haftalık tahmini açar" onPress={onWeather} style={({ pressed }) => [styles.weather, pressed && styles.pressed]}>
        <Ionicons name={weatherIcon(report)} size={17} color={discoverColors.green} />
        <Text style={styles.weatherText}>{weatherSummary}</Text>
        <Ionicons name="chevron-forward" size={13} color={discoverColors.green} />
      </Pressable> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  header: { gap: 18 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7, marginRight: 'auto' },
  brandIcon: { width: 32, height: 32, borderRadius: 9, resizeMode: 'contain' },
  wordmark: { color: discoverColors.ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.7 },
  location: { minWidth: 44, minHeight: 44, maxWidth: '55%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderColor: discoverColors.line, backgroundColor: discoverColors.surface },
  locationText: { flexShrink: 1, color: discoverColors.green, fontSize: 13, fontWeight: '700' },
  avatar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 22, backgroundColor: discoverColors.sage },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: discoverColors.green, fontSize: 15, fontWeight: '800' },
  title: { color: discoverColors.ink, fontSize: 44, lineHeight: 46, fontWeight: '800', letterSpacing: -2.2 },
  titleCompact: { fontSize: 37, lineHeight: 41, letterSpacing: -1.8 },
  titleAccent: { color: discoverColors.green },
  searchBar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', padding: 5, backgroundColor: discoverColors.surface, borderWidth: 1, borderColor: discoverColors.line, borderRadius: 20 },
  search: { flex: 1, minHeight: 44, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
  searchText: { flexShrink: 1, color: discoverColors.muted, fontSize: 15, fontWeight: '500' },
  locate: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: discoverColors.sage },
  overview: { flex: 1, minWidth: 0, minHeight: 145, justifyContent: 'space-between', gap: 8, padding: 12, overflow: 'hidden', borderRadius: 23, backgroundColor: discoverColors.sage },
  overviewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  compass: { width: 35, height: 35, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: discoverColors.green },
  contours: { ...StyleSheet.absoluteFill, opacity: 0.75 },
  contour: { position: 'absolute', borderWidth: 1, borderColor: '#B6CDB1', transform: [{ rotate: '-28deg' }] },
  outerContour: { width: 170, height: 107, borderRadius: 64, right: -54, bottom: -8 },
  middleContour: { width: 143, height: 83, borderRadius: 56, right: -47, bottom: -1 },
  innerContour: { width: 115, height: 59, borderRadius: 53, right: -40, bottom: 6 },
  stat: { alignSelf: 'stretch', gap: 2 },
  statNumber: { color: discoverColors.ink, fontSize: 36, lineHeight: 38, fontWeight: '800', letterSpacing: -1.4, fontVariant: ['tabular-nums'] },
  statLabel: { color: discoverColors.green, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  weather: { minHeight: 44, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 5, paddingVertical: 4, backgroundColor: '#F3F6ED', borderRadius: 14 },
  weatherText: { flexShrink: 1, color: discoverColors.green, fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.72 },
});
