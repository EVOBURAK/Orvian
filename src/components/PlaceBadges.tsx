import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import type { Place } from '../data/places';
import { acceptsMuseumCard } from '../data/museumCard';
import { popularityOf } from '../data/popularity';
import type { IconName } from '../icons';
import { radius } from '../theme';
import { travel } from './TravelUI';
import { t } from '../i18n';
import { isLittleKnown } from '../services/littleKnown';

export type Badge = { key: string; icon: IconName; label: string; short: string; tone: string };

export const badgeTones = { unesco: '#B8860B', heritage: '#A06A2C', lesser: '#EE7623', popular: '#5A3C8D', rating: '#7B5DB0', stars: '#6A55B0', card: '#1C7049' };

/** Bir yerin rozetleri, önem sırasıyla. */
export function placeBadges(place: Place): Badge[] {
  const details = place.details;
  const list: Badge[] = [];
  if (details?.unesco) list.push({ key: 'unesco', icon: 'ribbon', label: 'UNESCO Dünya Mirası', short: 'UNESCO', tone: badgeTones.unesco });
  if (acceptsMuseumCard(place)) list.push({ key: 'card', icon: 'ticket', label: 'MüzeKart', short: 'MüzeKart', tone: badgeTones.card });
  if (details?.heritageRef) list.push({ key: 'heritage', icon: 'shield-checkmark', label: 'Tescilli kültür varlığı', short: 'Tescilli', tone: badgeTones.heritage });
  if (isLittleKnown(place)) list.push({ key: 'lesser', icon: 'sparkles', label: 'Az bilinen', short: 'Az bilinen', tone: badgeTones.lesser });
  if (popularityOf(place) >= 76) list.push({ key: 'popular', icon: 'flame', label: 'Çok ziyaret edilen', short: 'Popüler', tone: badgeTones.popular });
  if (details?.rating) list.push({ key: 'rating', icon: 'star', label: 'Google ' + details.rating, short: details.rating.split(' ·')[0], tone: badgeTones.rating });
  if (details?.stars) list.push({ key: 'stars', icon: 'star', label: t('{n} yıldızlı', { n: details.stars }), short: details.stars + '★', tone: badgeTones.stars });
  return list;
}

/** Kısa rozet satırı. `max` kadarını gösterir; `onDark` fotoğraf üzerinde kullanım içindir. */
export function PlaceBadges({ place, max = 2, size = 'sm', onDark, minimal, card = true }: {
  place: Place; max?: number; size?: 'sm' | 'md'; onDark?: boolean; minimal?: boolean; /** false: kart bilgisi aynı yerde ayrıca yazıyor (MuseumCardRow). */ card?: boolean;
}) {
  const badges = placeBadges(place).filter(({ key }) => card || key !== 'card').slice(0, max);
  if (!badges.length) return null;
  return <View style={styles.row} accessible accessibilityLabel={badges.map((badge) => t(badge.label)).join(', ')}>
    {badges.map((badge) => <View key={badge.key} style={[styles.badge, size === 'md' && styles.badgeMd,
      onDark ? styles.onDark : { backgroundColor: minimal ? travel.subtle : badge.tone + '1A' }]}>
      <Ionicons name={badge.icon} size={size === 'md' ? 13 : 11} color={onDark ? '#FFFFFF' : minimal ? travel.ink : badge.tone} />
      <Text style={[styles.text, size === 'md' && styles.textMd, { color: onDark ? '#FFFFFF' : minimal ? travel.ink : badge.tone }]} numberOfLines={1}>{t(size === 'md' ? badge.label : badge.short)}</Text>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill },
  badgeMd: { gap: 4, paddingHorizontal: 9, paddingVertical: 5 },
  onDark: { backgroundColor: '#00000059', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF66' },
  text: { fontSize: 10.5, fontWeight: '700' },
  textMd: { fontSize: 12 },
});

