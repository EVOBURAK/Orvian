import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../Pressable';
import type { ImageSourcePropType, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';
import { haptics } from '../../services/haptics';
import { useReduceMotion } from '../motion';
import { usePlacePhoto } from '../usePlacePhoto';
import type { Place } from '../../data/places';

import { t, tx } from '../../i18n';
import { railX } from '../../i18n/direction';
export type DiscoverEditorialItem = {
  id: string;
  title: string;
  metadata?: string;
  source?: ImageSourcePropType;
  /** Hazır görseli olmayan yer: fotoğraf yer kartlarındaki yoldan aranır (Wikimedia'nın tam boy adresi Android'de 403 veriyor). */
  place?: Place;
  saved?: boolean;
  /** 'ad': Reklam kartı (data/houseAds.ts); rozet "Reklam", konum simgesi yok. */
  kind?: 'route' | 'place' | 'ad';
};

type EditorialProps = {
  items: readonly DiscoverEditorialItem[];
  width?: number;
  style?: StyleProp<ViewStyle>;
  onOpen: (id: string) => void;
  onSave?: (id: string) => void;
};

const paper = '#FCFAFF';
const ink = '#101026';
const violet = '#63598F';
const tileGap = 6;

function EditorialImage({ source }: { source?: ImageSourcePropType }) {
  const [failed, setFailed] = useState<string>();
  const uri = source ? Image.resolveAssetSource(source)?.uri : undefined;
  if (source && uri !== failed) return <Image source={source} accessible={false} resizeMode="cover" fadeDuration={0}
    style={styles.picture} onError={() => setFailed(uri)} />;
  return <LinearGradient pointerEvents="none" colors={['#D7D9FC', '#B5AECF', '#9F879E']}
    start={{ x: 0.05, y: 0.1 }} end={{ x: 0.91, y: 0.95 }} style={styles.fallback}>
    <Ionicons name="image-outline" size={25} color="#FCFAFFA8" />
  </LinearGradient>;
}

function PlaceImage({ place }: { place: Place }) {
  return <EditorialImage source={usePlacePhoto(place).source} />;
}

function Favorite({ item, onSave }: { item: DiscoverEditorialItem; onSave: (id: string) => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(item.saved) }}
    accessibilityLabel={item.saved ? t('{name} kaydını kaldır', { name: tx(item.title) }) : t('{name} rotasını kaydet', { name: tx(item.title) })}
    onPress={() => { haptics.light(); onSave(item.id); }}
    style={({ pressed }) => [styles.favorite, pressed && styles.controlPressed]}>
    <Ionicons name={item.saved ? 'heart' : 'heart-outline'} size={21} color={item.saved ? '#FFC5E3' : paper} />
  </Pressable>;
}

export const DiscoverFeaturedCarousel = memo(function DiscoverFeaturedCarousel({ items, width, style, onOpen, onSave, advance = false }: EditorialProps & {
  advance?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const pageWidth = width ?? measured;
  const pageHeight = Math.max(Math.round(pageWidth * 355 / 806), fontScale > 1.3 ? 169 : 132);
  const corners = Math.round(Math.max(23, Math.min(34, pageWidth * 0.08)));
  const pages = useRef<ComponentRef<typeof ScrollView>>(null);
  const [selected, setSelected] = useState(0);
  const [dragging, setDragging] = useState(false);
  const current = Math.min(selected, items.length - 1);
  const reduceMotion = useReduceMotion();

  function measure(event: LayoutChangeEvent) {
    if (width === undefined) setMeasured(event.nativeEvent.layout.width);
  }
  function syncPage(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setDragging(false);
    if (!pageWidth) return;
    const index = Math.round(railX(event.nativeEvent.contentOffset.x, items.length * pageWidth, pageWidth) / pageWidth);
    setSelected(Math.max(0, Math.min(items.length - 1, index)));
  }
  function pickPage(index: number) {
    setDragging(false);
    setSelected(index);
    pages.current?.scrollTo({ x: railX(index * pageWidth, items.length * pageWidth, pageWidth), animated: !reduceMotion });
  }

  const currentPage = useRef(0);
  currentPage.current = Math.max(0, current);
  useEffect(() => {
    setSelected((index) => Math.max(0, Math.min(items.length - 1, index)));
    pages.current?.scrollTo({ x: railX(currentPage.current * pageWidth, items.length * pageWidth, pageWidth), animated: false });
  }, [items.length, pageWidth]);
  useEffect(() => {
    if (!advance || reduceMotion || dragging || !pageWidth || items.length < 2) return;
    const timer = setTimeout(() => {
      const next = (Math.max(0, current) + 1) % items.length;
      pages.current?.scrollTo({ x: railX(next * pageWidth, items.length * pageWidth, pageWidth), animated: next !== 0 });
      setSelected(next);
    }, 6_400);
    return () => clearTimeout(timer);
  }, [advance, current, dragging, items.length, pageWidth, reduceMotion]);

  if (!items.length) return null;
  return <View style={[styles.featureOuter, { borderRadius: corners }, style]} onLayout={measure}>
    {pageWidth > 0 ? <View style={[styles.featureClip, { borderRadius: corners, height: pageHeight }]}>
      <ScrollView ref={pages} horizontal pagingEnabled scrollEnabled={items.length > 1}
        showsHorizontalScrollIndicator={false} bounces={false} nestedScrollEnabled
        onScrollBeginDrag={() => setDragging(true)} onScrollEndDrag={syncPage} onMomentumScrollEnd={syncPage} style={styles.flex}>
        {items.map((item) => <View key={item.id} style={[styles.feature, { width: pageWidth, height: pageHeight }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={[tx(item.title), tx(item.metadata)].filter(Boolean).join(', ')}
            accessibilityHint={item.kind === 'ad' ? t('Reklam; reklamı verenin sayfasını açar') : item.kind === 'place' ? t('Yer ayrıntılarını aç') : t('Öne çıkan rotayı aç')}
            onPress={() => onOpen(item.id)} style={StyleSheet.absoluteFill}>
            {({ pressed }) => <>
              {item.place ? <PlaceImage place={item.place} /> : <EditorialImage source={item.source} />}
              <LinearGradient pointerEvents="none" colors={['#15122600', '#15122510', '#2E1D3660', '#30203489']}
                locations={[0, 0.43, 0.83, 1]} style={StyleSheet.absoluteFill} />
              <View pointerEvents="none" style={styles.featureBadge}>
                <Ionicons name={item.kind === 'ad' ? 'megaphone-outline' : 'sparkles'} size={12} color="#F7A928" />
                <Text style={styles.badgeText} maxFontSizeMultiplier={1.4} numberOfLines={1}>
                  {t(item.kind === 'ad' ? 'Reklam' : item.kind === 'place' ? 'Öne Çıkan Durak' : 'Öne Çıkan Rota')}
                </Text>
              </View>
              <View pointerEvents="none" style={[styles.featureFooter, items.length === 1 && styles.singleFeatureFooter]}>
                <View style={styles.featureCopy}>
                  <Text style={styles.featureTitle} numberOfLines={2} maxFontSizeMultiplier={1.55}>{tx(item.title)}</Text>
                  {item.metadata ? <View style={styles.featureMeta}>
                    {item.kind === 'ad' ? null : <Ionicons name="location-outline" size={14} color={paper} />}
                    <Text style={styles.metadata} numberOfLines={1} maxFontSizeMultiplier={1.45}>{tx(item.metadata)}</Text>
                  </View> : null}
                </View>
                <View style={[styles.featureArrow, pressed && styles.arrowPressed]}>
                  <Ionicons name="arrow-forward" size={19} color={ink} />
                </View>
              </View>
              {pressed ? <View pointerEvents="none" style={styles.photoPressed} /> : null}
            </>}
          </Pressable>
          {onSave && item.kind !== 'ad' ? <Favorite item={item} onSave={onSave} /> : null}
        </View>)}
      </ScrollView>
      {items.length > 1 ? <View pointerEvents="box-none" style={styles.pagination}>
        {items.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: index === current }}
          accessibilityLabel={t('Öneri {n} / {total}', { n: index + 1, total: items.length }) + ', ' + tx(item.title)}
          onPress={() => pickPage(index)} style={styles.paginationHit} hitSlop={{ top: 5, bottom: 3, left: 1, right: 1 }}>
          <View style={[styles.dot, index === current && styles.currentDot]} />
        </Pressable>)}
      </View> : null}
    </View> : null}
  </View>;
});

export const DiscoverEditorialRoutes = memo(function DiscoverEditorialRoutes({ items, width, style, onOpen, onSave, onSeeAll }: EditorialProps & {
  onSeeAll?: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const rowWidth = width ?? measured;
  const shown = items.slice(0, 3);
  const tileWidth = Math.max(0, (rowWidth - tileGap * (shown.length - 1)) / Math.max(1, shown.length));
  const tileHeight = Math.max(Math.round(tileWidth * 232 / 260), fontScale > 1.3 ? 105 : 82);

  if (!shown.length) return null;
  return <View style={[styles.routesSection, style]} onLayout={width === undefined ? (event) => setMeasured(event.nativeEvent.layout.width) : undefined}>
    <View style={styles.routesHeader}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.6} style={styles.heading}>{t('Sana Özel Rotalar')}</Text>
      {onSeeAll ? <Pressable accessibilityRole="button" accessibilityLabel={t('Tüm rotaları gör')} onPress={onSeeAll}
        hitSlop={{ top: 5, bottom: 5 }}
        style={({ pressed }) => [styles.seeAll, pressed && styles.linkPressed]}>
        <Text style={styles.seeAllText} maxFontSizeMultiplier={1.4}>{t('Tümünü Gör')}</Text>
      </Pressable> : null}
    </View>
    {rowWidth > 0 ? <View style={styles.tileRow}>
      {shown.map((item) => <View key={item.id} style={[styles.tile, { width: tileWidth, height: tileHeight }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={[tx(item.title), tx(item.metadata)].filter(Boolean).join(', ')}
          accessibilityHint={t('Rotayı aç')} onPress={() => onOpen(item.id)} style={StyleSheet.absoluteFill}>
          {({ pressed }) => <>
            {item.place ? <PlaceImage place={item.place} /> : <EditorialImage source={item.source} />}
            <LinearGradient pointerEvents="none" colors={['#00000020', '#08081800', '#1C142C19', '#191821D6']}
              locations={[0, 0.27, 0.53, 1]} style={StyleSheet.absoluteFill} />
            <Text pointerEvents="none" style={styles.tileTitle} numberOfLines={2} maxFontSizeMultiplier={1.45}>{tx(item.title)}</Text>
            {pressed ? <View pointerEvents="none" style={styles.photoPressed} /> : null}
          </>}
        </Pressable>
        {onSave ? <Favorite item={item} onSave={onSave} /> : null}
      </View>)}
    </View> : null}
  </View>;
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  featureOuter: {
    shadowColor: '#514569', shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  featureClip: { overflow: 'hidden', borderCurve: 'continuous', backgroundColor: '#B4A4CB' },
  feature: { position: 'relative', overflow: 'hidden' },
  // Gömülü görselin kendi boyu (380 birim) sol/sağ 0'a baskın gelir; geniş telefonda kart dolmuyordu.
  picture: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  fallback: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  featureBadge: {
    position: 'absolute', left: 19, top: 15, maxWidth: '75%', minHeight: 24, paddingHorizontal: 9, paddingVertical: 3,
    borderRadius: 15, backgroundColor: '#FAF6FEDF', flexDirection: 'row', alignItems: 'center', gap: 5,
  },
  badgeText: { flexShrink: 1, color: ink, fontSize: 10, fontWeight: '700' },
  featureFooter: {
    position: 'absolute', left: 17, right: 16, bottom: 22, gap: 10, flexDirection: 'row', alignItems: 'flex-end',
  },
  singleFeatureFooter: { bottom: 17 },
  featureCopy: { flex: 1, minWidth: 0, gap: 3 },
  featureTitle: { color: paper, fontSize: 25, lineHeight: 29, fontWeight: '800', letterSpacing: -0.65 },
  featureMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metadata: { flexShrink: 1, color: paper, fontSize: 12.5, lineHeight: 17, fontWeight: '500' },
  featureArrow: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFDF9F2', justifyContent: 'center', alignItems: 'center',
  },
  arrowPressed: { backgroundColor: '#E8DFF4' },
  photoPressed: { ...StyleSheet.absoluteFill, backgroundColor: '#261C341F' },
  pagination: { position: 'absolute', bottom: 6, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  paginationHit: { minWidth: 10, height: 18, paddingHorizontal: 2.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FAF5F58A' },
  currentDot: { width: 18, backgroundColor: paper },
  routesSection: { gap: 9 },
  routesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 34 },
  heading: { flex: 1, color: ink, fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.55 },
  seeAll: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 34, gap: 4 },
  seeAllText: { color: violet, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  linkPressed: { opacity: 0.7 },
  tileRow: { flexDirection: 'row', gap: tileGap },
  tile: { borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#B4A4CB' },
  tileTitle: {
    position: 'absolute', left: 12, right: 7, bottom: 8, color: paper, fontSize: 13.5, lineHeight: 17, fontWeight: '800',
  },
  favorite: {
    position: 'absolute', top: -2, right: 0, width: 44, height: 44, justifyContent: 'center', alignItems: 'center',
  },
  controlPressed: { opacity: 0.68 },
});
