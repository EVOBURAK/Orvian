import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useMemo, useState } from 'react';
import { Clipboard, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HouseAd } from '../../data/houseAds';
import type { Place } from '../../data/places';
import { t, tArea, tType } from '../../i18n';
import { formatDistance } from '../../i18n/routeUnits';
import { distanceMeters } from '../../services/mapGeometry';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { partnerIcons, partnerUrl, usePartners } from '../../services/partners';
import { useSponsoredPlaces } from '../../services/sponsoredPlaces';
import { countSponsor } from '../../services/sponsorStats';
import { useExternalLink } from '../ExternalLinkDialog';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/** Ücretli içeriğin değişmez etiketi. */
export function SponsoredTag({ label }: { label?: string }) {
  return <View style={styles.tag}><Text style={styles.tagText} numberOfLines={1}>{label ?? t('Sponsorlu')}</Text></View>;
}

/** İşletmenin kampanyası; kupon kodu varsa dokununca kopyalanır. */
export function SponsorOffer({ place }: { place: Place }) {
  const [copied, setCopied] = useState(false);
  const offer = place.details?.offer, code = place.details?.offerCode;
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  if (!offer) return null;
  return <View style={styles.offer}>
    <Ionicons name="pricetag" size={18} color="#C2500F" />
    <Text style={styles.offerText}>{offer}</Text>
    {code ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kupon kodunu kopyala: {code}', { code })}
      onPress={() => { Clipboard.setString(code); setCopied(true); haptics.light(); countSponsor(place.id, 'code'); }} style={styles.code}>
      <Text style={styles.codeText}>{copied ? t('Kopyalandı') : code}</Text>
      <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color="#C2500F" />
    </Pressable> : null}
  </View>;
}

const SHELF_RADIUS_M = 60_000;

/** Keşfet'te "Yakınında öne çıkanlar": Öne çıkan ve Vitrin paketindeki işletmeler. Seçim telefonda, uzaklığa göre yapılır. */
export const SponsoredShelf = memo(function SponsoredShelf({ active, center, onOpen }: { active: boolean; center?: GeoPoint; onOpen: (place: Place) => void }) {
  const all = useSponsoredPlaces(active);
  const items = useMemo(() => center ? all.filter(({ tier }) => tier >= 2).map((item) => ({ ...item, distance: distanceMeters(center, item.point) }))
    .filter(({ distance }) => distance <= SHELF_RADIUS_M).sort((left, right) => right.tier - left.tier || left.distance - right.distance).slice(0, 8) : [], [all, center]);
  useEffect(() => { for (const { place } of items.slice(0, 2)) countSponsor(place.id, 'view'); }, [items]);
  if (!items.length) return null;
  return <View style={styles.shelf}>
    <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>{t('Yakınında öne çıkanlar')}</Text><SponsoredTag /></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}
      onMomentumScrollEnd={() => { for (const { place } of items) countSponsor(place.id, 'view'); }}>
      {items.map(({ place, distance }) => <Pressable key={place.id} accessibilityRole="button"
        accessibilityLabel={[t('Sponsorlu'), place.name, place.details?.offer].filter(Boolean).join(', ')}
        onPress={() => { haptics.selection(); countSponsor(place.id, 'open'); onOpen(place); }} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.photo}>
          {place.photoUri ? <Image source={{ uri: place.photoUri }} resizeMode="cover" accessible={false} style={styles.fill} /> : <Ionicons name={place.icon} size={34} color="#C2500F" />}
        </View>
        <View style={styles.cardCopy}>
          <Text numberOfLines={1} style={styles.cardTitle}>{place.name}</Text>
          <Text numberOfLines={1} style={styles.cardMeta}>{[tType(place.typeLabel ?? place.category), formatDistance(distance)].join(' · ')}</Text>
          {place.details?.offer ? <Text numberOfLines={1} style={styles.cardOffer}>{place.details.offer}</Text>
            : <Text numberOfLines={1} style={styles.cardMeta}>{place.description || tArea(place.region)}</Text>}
        </View>
      </Pressable>)}
    </ScrollView>
  </View>;
});

/** "Gezini tamamla": otel, tur, araç… Ortaklık bağlantısı olduğu açıkça yazar. Hiç bağlantı girilmediyse çizilmez. */
export const PartnerRow = memo(function PartnerRow({ active, city, point }: { active: boolean; city: string; point?: GeoPoint }) {
  const links = usePartners(active);
  const open = useExternalLink();
  useEffect(() => { if (active) for (const link of links) countSponsor('partner-' + link.kind, 'view'); }, [active, links]);
  if (!links.length) return null;
  return <View style={styles.shelf}>
    <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>{t('Gezini tamamla')}</Text><SponsoredTag label={t('Ortaklık')} /></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {links.map((link) => <Pressable key={link.kind} accessibilityRole="link" accessibilityLabel={t(link.title)}
        onPress={() => { haptics.selection(); countSponsor('partner-' + link.kind, 'web'); open(partnerUrl(link, city, point)); }} style={({ pressed }) => [styles.partner, pressed && styles.pressed]}>
        <Ionicons name={partnerIcons[link.kind]} size={20} color={travel.pine} /><Text style={styles.partnerText}>{t(link.title)}</Text>
      </Pressable>)}
    </ScrollView>
    <Text style={styles.note}>{t('Buradan rezervasyon yaparsan Orvian komisyon alabilir; fiyatın değişmez.')}</Text>
  </View>;
});

/** Akıştaki reklam kartı: yalnız panelden "Akış" için yayınlanan reklam gösterilir. */
export function FeedAd({ ad }: { ad: HouseAd }) {
  const open = useExternalLink();
  useEffect(() => { countSponsor(ad.id, 'view'); }, [ad.id]);
  return <Pressable accessibilityRole="link" accessibilityLabel={t('Reklam') + ': ' + ad.title} onPress={() => { haptics.selection(); countSponsor(ad.id, 'web'); open(ad.url); }}
    style={({ pressed }) => [styles.feed, pressed && styles.pressed]}>
    <Image source={ad.source} resizeMode="cover" accessible={false} style={styles.feedArt} />
    <View style={styles.feedCopy}>
      <SponsoredTag />
      <Text style={styles.feedTitle}>{ad.title}</Text>
      <Text style={styles.cardMeta} numberOfLines={3}>{ad.subtitle}</Text>
      <View style={styles.feedAction}><Text style={styles.partnerText}>{ad.action}</Text><Ionicons name="arrow-forward" size={17} color={travel.pine} /></View>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  tag: { flexShrink: 0, alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7, backgroundColor: '#C2500F' },
  tagText: { fontSize: 10.5, lineHeight: 14, fontWeight: '800', color: '#FFFFFF' },
  offer: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 10, padding: 11, borderRadius: 14, borderCurve: 'continuous', backgroundColor: '#FFF1E6' },
  offerText: { flex: 1, minWidth: 120, color: '#5C2A0A', fontSize: 14, lineHeight: 19, fontWeight: '700' },
  code: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#C2500F', backgroundColor: '#FFFFFF' },
  codeText: { color: '#A8420A', fontSize: 13, fontWeight: '800', letterSpacing: 0.4 },
  shelf: { marginTop: 24 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 18, marginBottom: 11 },
  title: { flexShrink: 1, color: '#15142B', fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.35 },
  row: { gap: 12, paddingHorizontal: 18 },
  card: { width: 232, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#EFE3DA' },
  photo: { height: 118, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1E6' },
  fill: { width: '100%', height: '100%' },
  cardCopy: { padding: 13, gap: 3 },
  cardTitle: { color: '#15142B', fontSize: 16, lineHeight: 21, fontWeight: '800' },
  cardMeta: { color: '#5E5578', fontSize: 13, lineHeight: 18 },
  cardOffer: { color: '#A8420A', fontSize: 13, lineHeight: 18, fontWeight: '700' },
  pressed: { opacity: 0.78 },
  partner: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E4F1' },
  partnerText: { color: '#15142B', fontSize: 15, fontWeight: '700' },
  note: { marginTop: 9, paddingHorizontal: 18, color: '#6B6480', fontSize: 12, lineHeight: 17 },
  feed: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E4F1' },
  feedArt: { width: '100%', height: undefined, aspectRatio: 16 / 9, backgroundColor: '#F1ECF8' },
  feedCopy: { padding: 17, gap: 6 },
  feedTitle: { color: '#15142B', fontSize: 19, lineHeight: 25, fontWeight: '800' },
  feedAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34 },
});
