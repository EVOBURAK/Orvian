import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { ImageSourcePropType } from 'react-native';
import { getBundledPlacePhoto } from '../data/placePhotos';
import { travel } from './TravelUI';
import { PlaceBadges } from './PlaceBadges';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import { placeVisits } from '../data/placeVisits';
import type { IconName } from '../icons';
import { getPlaceSummary, getSunTimes, readableHours } from '../services/placeInsights';
import type { PlaceSummary, SunTimes } from '../services/placeInsights';
import { bookingSearchUrl, defaultStayRequest } from '../services/stayRates';
import { openWebUrl } from '../services/safeUrl';
import { colors, radius, spacing, type } from '../theme';

import { currentLanguage, t, tx } from '../i18n';
import { starText } from '../i18n/places';
/** Bir yerin gösterilecek en iyi görseli: lisanslı yerel fotoğraf, kullanıcının fotoğrafı veya kaynaktaki görsel. */
export function placeImage(place: Place, summaryImage?: string): ImageSourcePropType | undefined {
  const credited = getBundledPlacePhoto(place);
  if (credited) return credited.source;
  if (place.photoUri) return { uri: place.photoUri };
  if (place.imageUrl) return { uri: place.imageUrl };
  if (summaryImage) return { uri: summaryImage };
  return undefined;
}

/** Wikipedia özetini (varsa) dışarıya da verir; kartın görseli için kullanılabilir. */
export function usePlaceSummary(place: Place) {
  const [summary, setSummary] = useState<{ id: string; value: PlaceSummary | null; loading: boolean }>({ id: place.id, value: null, loading: false });
  useEffect(() => {
    const controller = new AbortController();
    setSummary({ id: place.id, value: null, loading: Boolean(place.sourceUrl && /wikipedia\.org/.test(place.sourceUrl)) });
    getPlaceSummary(place, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setSummary({ id: place.id, value, loading: false }); })
      .catch(() => { if (!controller.signal.aborted) setSummary({ id: place.id, value: null, loading: false }); });
    return () => controller.abort();
  }, [place]);
  return summary.id === place.id ? summary : { id: place.id, value: null, loading: false };
}

/** 4.683.250 → "4.700.000", 85.354 → "85.000": yuvarlak sayı, dile göre binlik ayırıcıyla. */
function roundVisits(count: number) {
  const step = count >= 1_000_000 ? 100_000 : count >= 100_000 ? 10_000 : 1_000;
  const language = currentLanguage();
  const mark = ['en', 'ja', 'zh', 'ko', 'ar'].includes(language) ? ',' : ['fr', 'ru'].includes(language) ? '\u202f' : '.';
  return String(Math.round(count / step) * step).replace(/\B(?=(?:\d{3})+$)/g, mark);
}

type Props = {
  place: Place;
  appearance?: 'minimal';
  summary: PlaceSummary | null;
  summaryLoading?: boolean;
  nearby?: Place[];
  onOpenNearby?: (place: Place) => void;
  mapLinks?: 'all' | 'streetView';
};

export function PlaceInsights({ place, appearance, summary, summaryLoading, nearby = [], onOpenNearby, mapLinks = 'all' }: Props) {
  const minimal = appearance === 'minimal';
  const [expanded, setExpanded] = useState(false);
  const [sun, setSun] = useState<SunTimes | null>(null);
  const point = getPlaceCoordinates(place);
  const scenic = place.category === 'Manzara';
  const details = place.details;

  useEffect(() => {
    setExpanded(false);
    setSun(null);
    if (!scenic || !point) return;
    const controller = new AbortController();
    getSunTimes(point, controller.signal).then((value) => { if (!controller.signal.aborted) setSun(value); }).catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place.id]);

  const rows: Array<{ icon: IconName; label: string; value: string; onPress?: () => void }> = [];
  if (details?.stars) rows.push({ icon: 'star', label: 'Yıldız', value: starText(details.stars) });
  if (details?.rating) rows.push({ icon: 'star-outline', label: 'Google puanı', value: details.rating });
  const visits = placeVisits[place.id];
  if (visits && !visits[2]) rows.push({ icon: 'people-outline', label: 'Ziyaretçi', value: t('Yılda {n} kişi ({yil})', { n: roundVisits(visits[0]), yil: visits[1] }) });
  if (details?.openingHours) rows.push({ icon: 'time-outline', label: 'Saatler', value: readableHours(details.openingHours) });
  if (details?.fee) rows.push({ icon: 'ticket-outline', label: 'Giriş', value: details.fee });
  if (details?.elevation) rows.push({ icon: 'triangle-outline', label: 'Rakım', value: details.elevation });
  if (details?.wheelchair) rows.push({ icon: 'accessibility-outline', label: 'Tekerlekli sandalye', value: details.wheelchair === 'yes' ? t('Erişilebilir') : details.wheelchair === 'limited' ? t('Kısmen erişilebilir') : t('Erişilemez') });
  if (details?.website) rows.push({ icon: 'globe-outline', label: 'Web', value: details.website.replace(/^https?:\/\//, '').replace(/\/$/, ''), onPress: () => { openWebUrl(details.website); } });
  if (details?.phone) rows.push({ icon: 'call-outline', label: 'Telefon', value: details.phone, onPress: () => { Linking.openURL('tel:' + details.phone!.replace(/[^\d+]/g, '')).catch(() => undefined); } });
  if (details?.heritageRef) rows.push({ icon: 'document-text-outline', label: 'Tescil no', value: details.heritageRef });

  return <View style={styles.root}>
    <PlaceBadges place={place} max={6} size="md" minimal={minimal} card={false} />

    {summaryLoading ? <ActivityIndicator style={styles.loader} color={colors.green} /> : null}
    {summary ? <View style={styles.summary}>
      <Text style={styles.summaryText} numberOfLines={expanded ? undefined : 4}>{tx(summary.extract)}</Text>
      <View style={styles.summaryFoot}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setExpanded((value) => !value)}><Text style={[styles.link, minimal && styles.neutralText]}>{expanded ? t('Daha az') : t('Devamını oku')}</Text></Pressable>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { openWebUrl(summary.pageUrl); }}><Text style={styles.source}>{t('Wikipedia ↗')}</Text></Pressable>
      </View>
    </View> : null}

    {sun ? <View style={[styles.sun, minimal && styles.neutralSurface]}>
      <View style={styles.sunItem}><Ionicons name="sunny-outline" size={18} color={minimal ? travel.ink : colors.amber} /><View><Text style={styles.sunLabel}>{t('Gün doğumu')}</Text><Text style={styles.sunValue}>{tx(sun.sunrise)}</Text></View></View>
      <View style={styles.sunDivider} />
      <View style={styles.sunItem}><Ionicons name="moon-outline" size={18} color={minimal ? travel.ink : colors.coral} /><View><Text style={styles.sunLabel}>{t('Gün batımı')}</Text><Text style={styles.sunValue}>{tx(sun.sunset)}</Text></View></View>
    </View> : null}

    {rows.length ? <View style={[styles.rows, minimal && styles.neutralSurface]}>{rows.map((row, index) => <Pressable key={row.label} disabled={!row.onPress} onPress={row.onPress}
      accessibilityRole={row.onPress ? 'link' : 'text'} style={[styles.row, index < rows.length - 1 && styles.rowDivider]}>
      <Ionicons name={row.icon} size={17} color={minimal ? travel.ink : colors.green} />
      <Text style={styles.rowLabel}>{tx(row.label)}</Text>
      <Text style={[styles.rowValue, row.onPress && (minimal ? styles.neutralText : styles.rowLink)]} numberOfLines={2}>{tx(row.value)}</Text>
    </Pressable>)}</View> : null}

    {place.category === 'Konaklama' ? <View style={styles.googleRow}>
      <GoogleLink minimal={minimal} icon="pricetag-outline" label={t('Booking.com’da fiyatlara bak')}
        onPress={() => openUrl(bookingSearchUrl([place.name, place.district].join(', '), defaultStayRequest()))} />
    </View> : null}

    {point ? <>
      {mapLinks === 'all' ? <Text style={styles.nearbyLabel}>{t('GOOGLE İLE BAK')}</Text> : null}
      <View style={styles.googleRow}>
        {mapLinks === 'all' ? <GoogleLink minimal={minimal} icon="earth" label={t('Earth’te 3B')} onPress={() => openUrl(earthUrl(point))} /> : null}
        <GoogleLink minimal={minimal} icon="walk-outline" label={t('Street View')} onPress={() => openUrl('https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + point.latitude + ',' + point.longitude)} />
        {mapLinks === 'all' ? <GoogleLink minimal={minimal} icon="logo-google" label={t('Haritalar')} onPress={() => openUrl('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place.name) + '%20' + point.latitude + ',' + point.longitude
          + (details?.googlePlaceId ? '&query_place_id=' + encodeURIComponent(details.googlePlaceId) : ''))} /> : null}
      </View>
    </> : null}
    {details?.photoCredit ? <Text style={styles.credit}>{tx(details.photoCredit)}</Text> : null}
    {place.id.startsWith('g-') ? <Text style={styles.credit}>{t('Yer bilgisi: Google Maps')}</Text> : null}

    {nearby.length && onOpenNearby ? <>
      <Text style={styles.nearbyLabel}>{t('YAKINDA')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nearby}>
        {nearby.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => onOpenNearby(item)} style={({ pressed }) => [styles.nearbyChip, minimal && styles.neutralSurface, pressed && styles.pressed]}>
          <Ionicons name={item.icon} size={15} color={minimal ? travel.ink : colors.green} />
          <Text style={[styles.nearbyText, minimal && styles.neutralText]} numberOfLines={1}>{tx(item.name)}</Text>
        </Pressable>)}
      </ScrollView>
    </> : null}
  </View>;
}

function openUrl(url: string) {
  openWebUrl(url);
}

/** Google Earth web/uygulama bağlantısı: yere ~1,2 km mesafeden 60° eğik bakış. */
function earthUrl(point: { latitude: number; longitude: number }) {
  return 'https://earth.google.com/web/@' + point.latitude.toFixed(6) + ',' + point.longitude.toFixed(6) + ',0a,1200d,35y,0h,60t,0r';
}

function GoogleLink({ icon, label, onPress, minimal }: { icon: IconName; label: string; onPress: () => void; minimal?: boolean }) {
  return <Pressable accessibilityRole="link" accessibilityLabel={label + ' (Google)'} onPress={onPress} style={({ pressed }) => [styles.googleLink, minimal && styles.neutralSurface, pressed && styles.pressed]}>
    <Ionicons name={icon} size={18} color={minimal ? travel.ink : colors.blue} />
    <Text style={[styles.googleText, minimal && styles.neutralText]} numberOfLines={1}>{tx(label)}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  neutralSurface: { backgroundColor: travel.subtle },
  neutralText: { color: travel.ink },
  googleRow: { flexDirection: 'row', gap: 6 },
  googleLink: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: colors.softBlue },
  googleText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  credit: { fontSize: 11, color: colors.muted },
  root: { gap: spacing.sm },
  loader: { alignSelf: 'flex-start' },
  summary: { gap: 6 },
  summaryText: { ...type.body, color: colors.ink },
  summaryFoot: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { color: colors.green, fontWeight: '700', fontSize: 13 },
  source: { color: colors.muted, fontSize: 12 },
  sun: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.paleAmber },
  sunItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  sunDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: colors.line, marginHorizontal: spacing.xs },
  sunLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  sunValue: { fontSize: 17, color: colors.ink, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rows: { borderRadius: radius.md, backgroundColor: colors.background, paddingHorizontal: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 42, paddingVertical: 6 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowLabel: { width: 92, color: colors.muted, fontSize: 13 },
  rowValue: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '600' },
  rowLink: { color: colors.green },
  nearbyLabel: { ...type.eyebrow, color: colors.muted },
  nearby: { gap: 6, paddingRight: spacing.xs },
  nearbyChip: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 200, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.mint },
  nearbyText: { flexShrink: 1, color: colors.greenDark, fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
