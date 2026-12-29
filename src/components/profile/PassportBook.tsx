import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text as NativeText, View } from 'react-native';
import type { TextProps } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { PinnedStyles } from '../../appearance/pinned';
import { passportCoverArtwork } from '../../data/entryArtwork';
import { passportCovers } from '../../data/passportStyle';
import type { PassportStyle } from '../../data/passportStyle';
import { geoRegions, provinces } from '../../data/provinces';
import { t, tx, upper } from '../../i18n';
import { ltr, railX } from '../../i18n/direction';
import { travel } from '../TravelUI';
import { PassportPortrait } from '../PassportAppearance';
import { passportCode } from './passportCode';
import { ProvinceMap } from './ProvinceMap';
import { EmptyStamp, ProvinceStamp } from './ProvinceStamp';

const paperArt = require('../../../assets/passport/paper.webp');
const compassArt = require('../../../assets/passport/compass.webp');
const GOLD = pin('#EBCB8B');
const RATIO = 1.42;
/** Basılı sayfa: telefonun yazı boyutuyla büyümez, yoksa satırlar sayfadan taşar. */
const Text = (props: TextProps) => <NativeText allowFontScaling={false} {...props} />;

export type PassportOwner = { name: string; photo?: string; handle?: string; level: string; visits: number; provinces: readonly { plate: number; name: string }[] };
type PageProps = PassportOwner & { design: PassportStyle; width: number };

/**
 * GEZGİN PASAPORTU (29 Aralık 2026'da sıfırdan): çevrilen sayfalar. Kapak, kimlik sayfası, sonra her bölge için bir damga
 * sayfası; ilin damgası kilidi açılınca basılır, kapalı illerin yeri boş durur. Basılı kâğıttır: karanlık temada renkleri değişmez.
 */
export const PassportBook = memo(function PassportBook({ width, ...owner }: PageProps) {
  const [page, setPage] = useState(0);
  const height = Math.round(width * RATIO);
  const open = useMemo(() => new Set(owner.provinces.map((item) => item.plate)), [owner.provinces]);
  const titles = [t('Kapak'), t('Kimlik sayfası'), ...geoRegions.map((region) => tx(region))];
  const shown = Math.min(page, titles.length - 1);
  return <View style={{ width, alignSelf: 'center' }}>
    <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width, height }} scrollEventThrottle={32}
      onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) =>
        setPage(Math.max(0, Math.round(railX(contentOffset.x, contentSize.width, layoutMeasurement.width) / width)))}>
      <Leaf width={width} height={height}><PassportCoverPage {...owner} width={width} /></Leaf>
      <Leaf width={width} height={height}><PassportIdentityPage {...owner} width={width} /></Leaf>
      {geoRegions.map((region, index) => <Leaf key={region} width={width} height={height}>
        {Math.abs(page - index - 2) < 2 ? <RegionPage region={region} number={index + 2} open={open} design={owner.design} width={width} /> : null}
      </Leaf>)}
    </ScrollView>
    <View style={pagerStyles.pager} accessible accessibilityLabel={titles[shown] + ', ' + (shown + 1) + ' / ' + titles.length}>
      <NativeText style={pagerStyles.pagerText} numberOfLines={1}>{titles[shown]}</NativeText>
      <View style={pagerStyles.dots}>{titles.map((title, index) => <View key={title} style={[pagerStyles.dot, index === shown && pagerStyles.dotOn]} />)}</View>
    </View>
  </View>;
});

/** Tasarlama sayfasının önizlemesi: kapak ve kimlik sayfası yan yana. */
export function PassportPreview({ width, ...owner }: PageProps) {
  const page = Math.floor(width / 2);
  return <View style={{ flexDirection: 'row', width }}>
    <Leaf width={page} height={page * RATIO}><PassportCoverPage {...owner} width={page} /></Leaf>
    <Leaf width={page} height={page * RATIO}><PassportIdentityPage {...owner} width={page} /></Leaf>
  </View>;
}

function Leaf({ width, height, children }: { width: number; height: number; children: React.ReactNode }) {
  return <View style={{ width, height, padding: 3 }}><View style={styles.leaf}>{children}</View></View>;
}

/** Deri kapak: seçilen kapak resmi zemine işlenir, ortada altın pusula. */
export function PassportCoverPage({ design, width }: Pick<PageProps, 'design' | 'width'>) {
  const u = width / 300;
  const { dark, ink } = passportCovers[design.cover];
  return <View style={[styles.cover, { backgroundColor: pin(dark), paddingVertical: 34 * u, paddingHorizontal: 22 * u }]}>
    <Image source={passportCoverArtwork[design.cover]} style={[styles.fill, { opacity: 0.34 }]} resizeMode="cover" fadeDuration={0} accessible={false} />
    <LinearGradient pointerEvents="none" colors={[pin(dark + 'D9'), pin(ink + '73'), pin(dark + 'F2')]} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={[styles.foil, { margin: 11 * u, borderRadius: 15 * u }]} />
    {/* Sırt: kapağın katlandığı kenar */}
    <LinearGradient pointerEvents="none" colors={[pin('#00000066'), pin('#FFFFFF14'), pin('#00000000')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.spine, { width: 20 * u }]} />
    <Text style={[styles.coverTop, { fontSize: 13 * u, lineHeight: 18 * u, letterSpacing: 5 * u }]}>ORVIAN</Text>
    <Image source={compassArt} style={{ width: 150 * u, height: 150 * u, tintColor: GOLD }} fadeDuration={0} accessible={false} />
    <View style={styles.coverFoot}>
      <Text style={[styles.coverTitle, { fontSize: 25 * u, lineHeight: 31 * u }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{upper(t('Gezgin pasaportu'))}</Text>
      <View style={[styles.chip, { width: 34 * u, height: 24 * u, borderRadius: 5 * u, marginTop: 18 * u }]}><View style={[styles.chipDot, { width: 11 * u, height: 11 * u, borderRadius: 6 * u }]} /><View style={styles.chipLine} /></View>
    </View>
  </View>;
}

function Paper({ design, width, children }: Pick<PageProps, 'design' | 'width'> & { children: React.ReactNode }) {
  const { ink, paper } = passportCovers[design.cover];
  const u = width / 300;
  return <View style={[styles.paper, { backgroundColor: pin(paper), padding: 17 * u }]}>
    <Image source={paperArt} style={[styles.fill, { tintColor: pin(ink), opacity: 0.2 }]} resizeMode="cover" fadeDuration={0} accessible={false} />
    {children}
  </View>;
}

export function PassportIdentityPage({ design, width, ...owner }: PageProps) {
  const u = width / 300;
  const { ink, dark } = passportCovers[design.cover];
  const field = (label: string, value: string) => <View key={label} style={{ marginBottom: 8 * u }}>
    <Text style={[styles.label, { color: pin(ink), fontSize: 9 * u, lineHeight: 12 * u }]}>{t(label)}</Text>
    <Text style={[styles.value, { color: pin(dark), fontSize: 15.5 * u, lineHeight: 20 * u }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
  </View>;
  return <Paper design={design} width={width}>
    <View style={[styles.head, { borderColor: pin(ink + '40'), paddingBottom: 9 * u, marginBottom: 14 * u }]}>
      <Text style={[styles.headText, { color: pin(dark), fontSize: 14 * u, lineHeight: 19 * u }]} numberOfLines={1}>{upper(t('Gezgin pasaportu'))}</Text>
      <Image source={compassArt} style={{ width: 24 * u, height: 24 * u, tintColor: pin(ink) }} fadeDuration={0} accessible={false} />
    </View>
    <View style={[styles.row, { gap: 15 * u }]}>
      <PassportPortrait uri={owner.photo} name={owner.name} frame={design.frame} accent={ink} size={98 * u} />
      <View style={styles.flex}>
        {field('Ad', owner.name)}
        {owner.handle ? field('Kullanıcı adı', '@' + owner.handle) : null}
        {field('Seviye', tx(owner.level))}
      </View>
    </View>
    <View style={[styles.numbers, { borderColor: pin(ink + '40'), marginTop: 12 * u, paddingVertical: 10 * u }]}>
      {([['Ziyaret', owner.visits, ''], ['Gezilen il', owner.provinces.length, '/81']] as const).map(([label, value, of]) => <View key={label} style={styles.flex}>
        <Text style={[styles.number, { color: pin(dark), fontSize: 29 * u, lineHeight: 34 * u }]}>{value}<Text style={{ color: pin(ink), fontSize: 14 * u }}>{of}</Text></Text>
        <Text style={[styles.label, { color: pin(ink), fontSize: 10.5 * u, lineHeight: 14 * u }]}>{t(label)}</Text>
      </View>)}
    </View>
    <View style={[styles.center, styles.flex]}>
      <ProvinceMap open={owner.provinces.map((item) => item.plate)} width={width * 0.66} ink={{ locked: pin(ink + '33'), open: pin(ink), selected: pin(dark) }} />
    </View>
    <Text style={[styles.code, { color: pin(dark), fontSize: 11 * u, lineHeight: 16 * u, borderColor: pin(ink + '40'), paddingTop: 9 * u }]} numberOfLines={2} adjustsFontSizeToFit>{passportCode({ name: owner.name, handle: owner.handle, visits: owner.visits, provinces: owner.provinces })}</Text>
  </Paper>;
}

const RegionPage = memo(function RegionPage({ region, number, open, design, width }: {
  region: (typeof geoRegions)[number]; number: number; open: ReadonlySet<number>; design: PassportStyle; width: number;
}) {
  const u = width / 300;
  const { ink, dark } = passportCovers[design.cover];
  const list = provinces.filter((item) => item.region === region);
  const columns = list.length > 12 ? 4 : 3;
  const inner = width - 6 - 34 * u;
  const room = width * RATIO - 6 - 34 * u - 62 * u;
  const cell = Math.min(inner / columns, room / Math.ceil(list.length / columns));
  const count = list.filter((item) => open.has(item.plate)).length;
  return <Paper design={design} width={width}>
    <View style={[styles.head, { borderColor: pin(ink + '40'), paddingBottom: 8 * u, marginBottom: 6 * u }]}>
      <Text style={[styles.headText, { color: pin(dark), fontSize: 16 * u, lineHeight: 21 * u }]} numberOfLines={1}>{upper(tx(region))}</Text>
      <Text style={[styles.headCount, { color: pin(ink), fontSize: 13 * u, lineHeight: 18 * u }]}>{ltr(count + ' / ' + list.length)}</Text>
    </View>
    <View style={[styles.stamps, { width: inner }]}>
      {list.map((item) => <View key={item.plate} style={{ width: inner / columns, height: cell, alignItems: 'center', justifyContent: 'center' }}>
        {open.has(item.plate) ? <ProvinceStamp plate={item.plate} name={item.name} size={cell * 0.95} />
          : <EmptyStamp plate={item.plate} name={item.name} size={cell * 0.88} ink={ink} />}
      </View>)}
    </View>
    <Text style={[styles.folio, { color: pin(ink), fontSize: 10 * u, bottom: 9 * u }]}>{number}</Text>
  </Paper>;
});

const styles = PinnedStyles.create({
  fill: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  center: { alignItems: 'center', justifyContent: 'center' },
  leaf: { flex: 1, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: '#00000033' },
  cover: { flex: 1, alignItems: 'center', justifyContent: 'space-between' },
  foil: { ...StyleSheet.absoluteFill, borderWidth: 1, borderColor: '#EBCB8B80' },
  spine: { position: 'absolute', start: 0, top: 0, bottom: 0 },
  coverTop: { color: '#EBCB8B', fontWeight: '800', textAlign: 'center' },
  coverFoot: { alignSelf: 'stretch', alignItems: 'center' },
  coverTitle: { alignSelf: 'stretch', color: '#EBCB8B', fontWeight: '800', letterSpacing: 1.6, textAlign: 'center' },
  chip: { borderWidth: 1.4, borderColor: '#EBCB8B', alignItems: 'center', justifyContent: 'center' },
  chipDot: { borderWidth: 1.4, borderColor: '#EBCB8B', zIndex: 1 },
  chipLine: { position: 'absolute', start: 0, end: 0, height: 1.2, backgroundColor: '#EBCB8B', opacity: 0.55 },
  paper: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderBottomWidth: 1 },
  headText: { flex: 1, fontWeight: '900', letterSpacing: 1.1 },
  headCount: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  label: { fontWeight: '700' },
  value: { fontWeight: '800', letterSpacing: -0.2 },
  numbers: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1 },
  number: { fontWeight: '900', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  code: { direction: 'ltr', textAlign: 'left', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', borderTopWidth: 1 },
  stamps: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  folio: { position: 'absolute', alignSelf: 'center', fontWeight: '700' },
});
// Sayfa düzeni: kâğıdın dışında, temaya uyar.
const pagerStyles = StyleSheet.create({
  pager: { alignItems: 'center', gap: 8, marginTop: 13 },
  pagerText: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#CFC4E8' },
  dotOn: { width: 20, backgroundColor: travel.pine },
});
