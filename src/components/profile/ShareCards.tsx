import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Platform, StyleSheet, Text as NativeText, View } from 'react-native';
import type { TextProps } from 'react-native';
import { pin, pinAll } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { profileInitials } from '../../context/DiscoveryContext';
import { cityArtwork } from '../../data/badgeArtwork';
import type { BadgeCity } from '../../data/cityBadges';
import type { Place } from '../../data/places';
import { passportCovers } from '../../data/passportStyle';
import type { PassportStyle } from '../../data/passportStyle';
import { currentLocale, t, tn, tx, upper } from '../../i18n';
import { countLabel } from '../../i18n/places';
import { Orvian } from '../Orvian';
import { PassportBanner, PassportPortrait } from '../PassportAppearance';
import { type } from '../../theme';
import { travel } from '../TravelUI';
import { passportCode } from './passportCode';
import { ProvinceStamp as StampMark } from './ProvinceStamp';
import { lightsHeight, MapLights, ProvinceMeter } from './MapLights';
import { profileCovers } from './ProfileCover';

/*
 * PROFİL PAYLAŞIM KARTLARI (29 Aralık 2026'da yeniden çizildi): 4:5 görsel (Instagram, WhatsApp). Üç görünüm: gezdiğin
 * yerlerin yandığı gece haritası, kapak fotoğrafından afiş, damgalı pasaport sayfası. Kart ekrandan görsele çevrilir
 * (react-native-view-shot): içinde cam, bulanıklık ve gölge kullanma, Android'in çizimi bunları atlar. Ölçüler 300
 * genişliğe göre, `u` ile büyür. Renkler `pin` ile sabittir: karanlık temada da aynı görsel çıkar. Damgalar uygulamadaki pasaportla (PassportBook) aynıdır.
 */
export type ShareStyle = 'map' | 'cover' | 'passport';
export type ProvinceStamp = { plate: number; name: string };
export type ShareCardData = {
  name: string; photo?: string; handle?: string; level: string; bio?: string;
  visits: number; cityCount: number;
  /** Gezilen iller, son gidilen başta. */
  provinces: readonly ProvinceStamp[];
  badges: readonly BadgeCity[]; places: readonly string[];
  visited: readonly Place[]; cover: number; design: PassportStyle;
};
type CardProps = ShareCardData & { width: number; onReady?: () => void; onPhotoReady?: () => void };

const PROVINCES = 81;
/** Kart bir görseldir: telefonun yazı boyutuyla büyümez, yoksa satırlar karttan taşar. */
const Text = (props: TextProps) => <NativeText allowFontScaling={false} {...props} />;
const NIGHT = pin('#120A2A');
const WHITE = pin('#FFFFFF');
const LILAC = pin('#D9CEF3');
const MIST = pin('#E6DDF8');
const count = (value: number) => value.toLocaleString(currentLocale());

export function ShareCard({ kind, ...props }: CardProps & { kind: ShareStyle }) {
  return kind === 'map' ? <MapCard {...props} /> : kind === 'cover' ? <CoverCard {...props} /> : <PassportPage {...props} stampLimit={6} />;
}

function MapCard({ width, onReady, ...card }: CardProps) {
  const u = width / 300;
  const map = width * 1.1;
  return <View style={[styles.card, { width, minHeight: width * 1.25, padding: 20 * u, backgroundColor: NIGHT }]}>
    <LinearGradient colors={[NIGHT, pin('#3A1D7E'), pin('#1B0F3E')]} locations={[0, 0.44, 1]} style={StyleSheet.absoluteFill} />
    <Top u={u} level={card.level} />
    <View style={{ width: map, height: lightsHeight(map), marginLeft: -20 * u - width * 0.05, marginTop: 12 * u }}>
      <MapLights places={card.visited} width={map} scale={u} onReady={onReady} />
    </View>
    <View style={styles.flex} />
    <View style={[styles.row, { alignItems: 'flex-end', gap: 9 * u, marginTop: 6 * u }]}>
      <Text style={[styles.giant, { fontSize: 66 * u, lineHeight: 68 * u, letterSpacing: -3 * u }]}>{count(card.provinces.length)}</Text>
      <View style={{ paddingBottom: 9 * u }}>
        <Text style={[styles.name, { color: pin('#FFC98C'), fontSize: 17 * u, lineHeight: 20 * u, letterSpacing: -0.3 * u }]}>/ {PROVINCES}</Text>
        <Text style={[styles.soft, { color: LILAC, fontSize: 13 * u, lineHeight: 17 * u }]}>{t('Gezilen il')}</Text>
      </View>
    </View>
    <View style={{ marginTop: 5 * u }}><ProvinceMeter count={card.provinces.length} total={PROVINCES} height={11 * u} /></View>
    <Extras u={u} card={card} color={WHITE} soft={LILAC} />
    <View style={{ marginTop: 16 * u }}><Person u={u} card={card} color={WHITE} soft={LILAC} size={42} totals /></View>
    <Text style={[styles.credit, { fontSize: 6.5 * u, right: 20 * u, bottom: 7 * u }]}>© OpenStreetMap</Text>
  </View>;
}

function CoverCard({ width, onReady, ...card }: CardProps) {
  const u = width / 300;
  const cover = profileCovers[card.cover] ?? profileCovers[0];
  const long = card.name.length > 14;
  return <View style={[styles.card, { width, minHeight: width * 1.25, padding: 20 * u, backgroundColor: pin('#1D1336') }]}>
    <Image source={cover.image} onLoadEnd={onReady} fadeDuration={0} resizeMode="cover" style={styles.fill} accessible={false} />
    <LinearGradient colors={[pin('#160C2E80'), pin('#160C2E00'), pin('#160C2EA6'), pin('#160C2EF7')]} locations={[0, 0.24, 0.58, 1]} style={StyleSheet.absoluteFill} />
    <Top u={u} level={card.level} />
    <View style={[styles.flex, { minHeight: 74 * u }]} />
    <Portrait u={u} card={card} size={62} />
    <Text style={[styles.name, { color: WHITE, fontSize: (long ? 29 : 38) * u, lineHeight: (long ? 33 : 43) * u, letterSpacing: -1.3 * u, marginTop: 9 * u }]} numberOfLines={2}>{card.name}</Text>
    {card.handle ? <Text style={[styles.soft, { color: MIST, fontSize: 13 * u, lineHeight: 18 * u }]} numberOfLines={1}>@{card.handle}</Text> : null}
    <Extras u={u} card={card} color={WHITE} soft={MIST} />
    <Stats u={u} card={card} color={WHITE} soft={MIST} line={pin('#FFFFFF47')} />
  </View>;
}

/**
 * Pasaport sayfası. `stampLimit` kadar il damgası basar; isteğe bağlı satırlar (tanıtım, yerler, rozetler) açıksa görselde
 * damgalar onlara yer açar. `ratio`: en az boy / en.
 */
export function PassportPage({ width, onReady, stampLimit = PROVINCES, ratio = 1.25, ...card }: CardProps & { stampLimit?: number; ratio?: number }) {
  const u = width / 300;
  const { ink: rawInk, dark: rawDark, paper: rawPaper } = passportCovers[card.design.cover];
  const design = pinAll({ ink: rawInk, dark: rawDark, paper: rawPaper });
  const extras = Number(Boolean(card.bio)) + Number(card.places.length > 0) + Number(card.badges.length > 0);
  const stamps = card.provinces.slice(0, stampLimit === PROVINCES ? PROVINCES : Math.max(0, stampLimit - extras * 3));
  return <View style={[styles.card, { width, minHeight: width * ratio, backgroundColor: design.paper }]}>
    <PassportBanner cover={card.design.cover} height={94 * u} onArtReady={onReady} />
    <View style={[styles.flex, { padding: 20 * u, paddingTop: 0, paddingBottom: 13 * u }]}>
      <View style={[styles.row, { gap: 13 * u, marginTop: -30 * u, alignItems: 'flex-end' }]}>
        <PassportPortrait uri={card.photo} name={card.name} frame={card.design.frame} accent={rawInk} size={76 * u} onPhotoReady={card.onPhotoReady} />
        <View style={styles.shrink}>
          <Text style={[styles.name, { color: design.dark, fontSize: 23 * u, lineHeight: 27 * u }]} numberOfLines={2}>{card.name}</Text>
          <Text style={[styles.soft, { color: design.ink, fontSize: 12.5 * u, lineHeight: 17 * u }]} numberOfLines={1}>{[card.handle && '@' + card.handle, tx(card.level)].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <Extras u={u} card={card} color={design.dark} soft={design.ink} />
      {stamps.length ? <View style={[styles.stamps, { gap: 7 * u, marginTop: 12 * u, marginBottom: 2 * u }]}>
        {stamps.map((stamp) => <StampMark key={stamp.plate} plate={stamp.plate} name={stamp.name} size={78 * u} />)}
      </View> : null}
      <View style={styles.flex} />
      <View style={[styles.dashes, { borderColor: pin(rawInk + '55'), marginTop: 9 * u }]} />
      <Stats u={u} card={card} color={design.dark} soft={design.ink} />
      <Text style={[styles.code, { color: design.ink, fontSize: 11.2 * u, lineHeight: 15.5 * u, marginTop: 9 * u }]} numberOfLines={2}>{passportCode(card)}</Text>
    </View>
  </View>;
}

function Top({ u, level }: { u: number; level: string }) {
  return <View style={[styles.row, styles.between]}>
    <View style={{ marginLeft: -3 * u }}><Orvian width={88 * u} light /></View>
    <View style={[styles.level, { paddingHorizontal: 11 * u, paddingVertical: 5 * u, borderRadius: 14 * u }]}>
      <Text style={[styles.levelText, { fontSize: 11 * u, lineHeight: 14 * u }]}>{tx(level)}</Text>
    </View>
  </View>;
}

type Part = { u: number; card: Omit<CardProps, 'width' | 'onReady'>; color: string; soft: string };
function Portrait({ u, card, size }: { u: number; card: Part['card']; size: number }) {
  return <View style={[styles.portrait, { width: size * u, height: size * u, borderRadius: size * u / 2, borderWidth: 2.5 * u }]}>
    {card.photo ? <Image source={{ uri: card.photo }} style={styles.photo} fadeDuration={0} onLoadEnd={card.onPhotoReady} accessible={false} />
      : <Text style={[styles.initials, { fontSize: size * 0.35 * u }]}>{profileInitials(card.name)}</Text>}
  </View>;
}

function Person({ u, card, color, soft, size, totals }: Part & { size: number; totals?: boolean }) {
  const line = totals ? tn('{n} ziyaret', card.visits) + ' · ' + tn('{n} şehir', card.cityCount) : card.handle && '@' + card.handle;
  return <View style={[styles.row, { gap: 10 * u }]}>
    <Portrait u={u} card={card} size={size} />
    <View style={styles.shrink}>
      <Text style={[styles.name, { color, fontSize: 18 * u, lineHeight: 22 * u, letterSpacing: -0.4 * u }]} numberOfLines={1}>{card.name}</Text>
      {line ? <Text style={[styles.soft, { color: soft, fontSize: 12.5 * u, lineHeight: 16 * u }]} numberOfLines={1}>{line}</Text> : null}
    </View>
  </View>;
}

/** İsteğe bağlı satırlar: kısa tanıtım, son gidilen yerler, şehir rozetleri. */
function Extras({ u, card, color, soft }: Part) {
  return <>
    {card.bio ? <Text style={[styles.soft, { color: soft, fontSize: 13 * u, lineHeight: 18 * u, marginTop: 10 * u }]} numberOfLines={3}>{card.bio}</Text> : null}
    {card.places.length ? <View style={{ gap: 4 * u, marginTop: 11 * u }}>
      {card.places.map((name) => <View key={name} style={[styles.row, { gap: 5 * u }]}>
        <Ionicons name="location" size={12 * u} color={soft} />
        <Text style={[styles.place, { color, fontSize: 13 * u, lineHeight: 17 * u }]} numberOfLines={1}>{tx(name)}</Text>
      </View>)}
    </View> : null}
    {card.badges.length ? <View style={[styles.row, { gap: 12 * u, marginTop: 12 * u }]}>
      {card.badges.map((badge) => <View key={badge.id} style={[styles.badge, { gap: 3 * u }]}>
        <CardBadge city={badge} size={38 * u} />
        <Text style={[styles.soft, { color: soft, fontSize: 9.5 * u, lineHeight: 13 * u }]} numberOfLines={1}>{tx(badge.name)}</Text>
      </View>)}
    </View> : null}
  </>;
}

/** Şehir rozeti, görselde: uygulamadaki `CityBadge` karanlık temada koyulaşır, karttaki hep açık kalır. */
function CardBadge({ city, size }: { city: BadgeCity; size: number }) {
  const art = cityArtwork[city.id];
  return <View style={[styles.cityBadge, { width: size, height: size, borderRadius: size / 2, borderColor: pin(city.ink), backgroundColor: pin(city.paper) }]}>
    {art ? <Image source={art} style={{ width: size * 0.87, height: size * 0.87 }} resizeMode="contain" fadeDuration={0} accessible={false} />
      : <Text style={[styles.monogram, { color: pin(city.ink), fontSize: size * 0.37, lineHeight: size * 0.48 }]}>{tx(city.mark)}</Text>}
  </View>;
}

function Stats({ u, card, color, soft, line }: Part & { line?: string }) {
  const items: { label: string; value: string; of?: string }[] = [
    { label: 'Ziyaret', value: count(card.visits) },
    { label: countLabel('Şehir', 'Şehirler', card.cityCount), value: count(card.cityCount) },
    { label: 'Gezilen il', value: count(card.provinces.length), of: '/' + PROVINCES },
  ];
  return <View style={[styles.row, { marginTop: line ? 13 * u : 0, paddingTop: 12 * u, borderColor: line, borderTopWidth: line ? 1 : 0 }]}>
    {items.map(({ label, value, of }) => <View key={label} style={styles.stat}>
      <Text style={[styles.value, { color, fontSize: 25 * u, lineHeight: 29 * u }]}>{value}{of ? <Text style={{ color: soft, fontSize: 13 * u }}>{of}</Text> : null}</Text>
      <Text style={[styles.soft, { color: soft, fontSize: 11.5 * u, lineHeight: 15 * u }]} numberOfLines={1}>{tx(label)}</Text>
    </View>)}
  </View>;
}

const styles = PinnedStyles.create({
  card: { overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  flex: { flex: 1 },
  shrink: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  giant: { color: '#FFFFFF', fontWeight: '900', fontVariant: ['tabular-nums'] },
  level: { backgroundColor: '#FFFFFF24', borderWidth: 1, borderColor: '#FFFFFF33' },
  levelText: { color: '#FFFFFF', fontWeight: '700' },
  portrait: { borderColor: '#FFFFFF', backgroundColor: '#EDE4FB', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  initials: { color: travel.ink, fontWeight: '800' },
  name: { fontWeight: '900', letterSpacing: -0.6 },
  soft: { fontWeight: '600' },
  place: { flexShrink: 1, fontWeight: '700' },
  badge: { alignItems: 'center' },
  cityBadge: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.2 },
  monogram: { fontFamily: type.title.fontFamily },
  stamps: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  dashes: { borderTopWidth: 1.5, borderStyle: 'dashed' },
  stat: { flex: 1, minWidth: 0 },
  value: { fontWeight: '900', letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', opacity: 0.72 },
  credit: { position: 'absolute', color: '#CFC3EC99', fontWeight: '500' },
});
