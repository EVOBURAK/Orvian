import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image, StyleSheet, Text, View } from 'react-native';
import { cityArtwork } from '../data/badgeArtwork';
import { cityForPlace } from '../data/cityBadges';
import type { BadgeCity } from '../data/cityBadges';
import type { Place } from '../data/places';
import { colors, radius, spacing, type } from '../theme';
import { ui } from './ScreenKit';

import { tx, t } from '../i18n';
export function CityBadge({ city, earned, size = 60 }: { city: BadgeCity; earned: boolean; size?: number }) {
  const art = cityArtwork[city.id];
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <View style={[styles.seal, { width: size, height: size, borderRadius: size / 2, borderColor: city.ink, backgroundColor: city.paper }, !earned && styles.locked]}>
        <View style={[styles.sealInset, { borderColor: city.ink + '42' }]} />
        {art ? <Image source={art} style={{ width: size * 0.87, height: size * 0.87 }} resizeMode="contain" fadeDuration={0} />
          : <Text allowFontScaling={false} style={[styles.monogram, { fontSize: size * 0.37, lineHeight: size * 0.48, color: city.ink }]}>{tx(city.mark)}</Text>}
      </View>
      {earned ? null : <View style={styles.lock}><Ionicons name="lock-closed" size={11} color={colors.muted} /></View>}
    </View>
  );
}

export function CityBadgeNotice({ place, visited }: { place: Place; visited: boolean }) {
  const city = cityForPlace(place);
  if (!city) return null;
  const title = t('{city} rozeti', { city: city.name });
  const detail = visited ? t('Bu ziyaret pasaportuna işlendi.') : t('Ziyaretini işaretlediğinde pasaportuna eklenir.');
  return (
    <View accessible accessibilityLabel={title + '. ' + detail} accessibilityLiveRegion="polite" style={[styles.notice, visited && styles.noticeEarned]}>
      <CityBadge city={city} earned={visited} size={45} />
      <View style={ui.flex}>
        <Text style={[ui.itemTitle, styles.noticeTitle]}>{tx(title)}</Text>
        <Text style={ui.muted}>{tx(detail)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  seal: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.2 },
  sealInset: { ...StyleSheet.absoluteFill, margin: 3, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill },
  locked: { opacity: 0.50 },
  lock: { position: 'absolute', bottom: 0, right: 0, width: 19, height: 19, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  monogram: { fontFamily: type.title.fontFamily, paddingHorizontal: 3, letterSpacing: 0.3 },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.xs, alignItems: 'center', backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, borderRadius: radius.md },
  noticeEarned: { borderColor: colors.mint, backgroundColor: colors.paleMint },
  noticeTitle: { fontSize: 14, lineHeight: 18 },
});
