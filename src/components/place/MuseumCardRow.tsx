import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { museumCardOf } from '../../data/museumCard';
import type { Place } from '../../data/places';
import { t } from '../../i18n';
import { longDate } from '../../i18n/dates';
import { haptics } from '../../services/haptics';
import { openWebUrl } from '../../services/safeUrl';
import { JellyIcon } from '../JellyIcon';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

const SITE = 'https://muze.gov.tr/';

/**
 * "MüzeKart geçiyor" bileti: yer sayfasında tam hâli (saat ve ücret için resmî siteye gider), harita kartında tek satır (`compact`).
 * Kart bilgisi olmayan yerde hiçbir şey çizmez.
 */
export const MuseumCardRow = memo(function MuseumCardRow({ place, compact }: { place: Place; compact?: boolean }) {
  const card = useMemo(() => (place.sponsored ? undefined : museumCardOf(place)), [place]);
  if (!card) return null;
  if (compact) return <View accessible accessibilityLabel={card.title + ', ' + card.detail} style={styles.line}>
    <JellyIcon name="Ticket" size={20} autoPlay delay={350} />
    <Text style={styles.lineText} numberOfLines={2}><Text style={styles.lineTitle}>{card.title}</Text>{' · ' + card.detail}</Text>
  </View>;
  return <View style={styles.ticket}>
    <View accessible style={styles.main}>
      <JellyIcon name="Ticket" size={36} autoPlay delay={450} />
      <View style={styles.copy}>
        <Text style={styles.title}>{card.title}</Text>
        <Text style={styles.detail}>{card.detail}</Text>
        <Text style={styles.source}>{t('Kaynak: {ad}', { ad: 'muze.gov.tr' }) + ' · ' + longDate(new Date(card.date + 'T12:00:00'), true)}</Text>
      </View>
    </View>
    <View style={styles.tear} />
    <Pressable accessibilityRole="link" accessibilityLabel={t('Saat ve ücret')} accessibilityHint="muze.gov.tr" onPress={() => { haptics.selection(); openWebUrl(SITE); }} style={styles.stub}>
      <Ionicons name="time-outline" size={20} color={travel.pine} />
      <Text style={styles.stubText}>{t('Saat ve ücret')}</Text>
    </Pressable>
  </View>;
});

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineText: { flex: 1, color: travel.muted, fontSize: 13, lineHeight: 18 },
  lineTitle: { color: travel.ink, fontWeight: '700' },
  ticket: { flexDirection: 'row', alignItems: 'stretch', borderRadius: 22, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFF64' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingStart: 13, paddingEnd: 10, paddingVertical: 12 },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  title: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  detail: { color: travel.ink, fontSize: 13, lineHeight: 18 },
  source: { color: travel.muted, fontSize: 11, lineHeight: 15, marginTop: 2 },
  // Biletin koparma çizgisi: Android tek kenarda kesik çizgi çizmediği için genişliği sıfır bir kutunun bütün kenarı kesiktir.
  tear: { width: 0, marginVertical: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: travel.line, borderRadius: 1 },
  stub: { width: 92, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 10 },
  stubText: { color: travel.pine, fontSize: 12, lineHeight: 16, fontWeight: '700', textAlign: 'center' },
});
