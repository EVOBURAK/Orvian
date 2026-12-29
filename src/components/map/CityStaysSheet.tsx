import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import { getPlaceCoordinates } from '../../data/places';
import type { Place } from '../../data/places';
import { insideProvince } from '../../data/provinceLocation';
import type { IconName } from '../../icons';
import { parseISODate } from '../../services/dates';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { openWebUrl } from '../../services/safeUrl';
import { distanceMeters } from '../../services/mapGeometry';
import { catalogLodging, getAreaLodging } from '../../services/mapLayers';
import { hotelSimilarity } from '../../services/lodgingMatch';
import { StayRatesUnavailable, bookingSearchUrl, formatStayPrice, getStayRates, nightsFor } from '../../services/stayRates';
import type { StayOffer, StayRequest } from '../../services/stayRates';
import { Sheet } from '../Sheet';
import { TravelButton, TravelMaterial, travel } from '../TravelUI';
import { liquid } from '../liquid';

import { t, tn, tType, tx } from '../../i18n';
import { shortDate } from '../../i18n/dates';
import { formatDistance } from '../../i18n/routeUnits';
/*
 * ŞEHİRDE OTELLER (3 Aralık 2026). Geziler'de seçilen ilin haritadaki odağından açılır:
 *  - Yalnız oteller (kullanıcı isteği: pansiyon, hostel, apart, kamp listelenmez), il sınırı içinde
 *    (OpenStreetMap tourism=hotel + uygulamadaki otel kataloğu).
 *  - Yıldız süzgeci, sıralama (önerilen / gezi duraklarına yakın / yıldız), her otelde gezi duraklarına uzaklık.
 *  - En çok 3 otel seçip yan yana karşılaştırma; her sütunda en iyi değer vurgulanır.
 *  - Fiyat OpenStreetMap'te yok: "Fiyata bak" Booking.com aramasını gezinin tarihleriyle açar.
 *  - 15 Aralık 2026: canlı fiyatlar (Orvian sunucusu → Booking.com Demand API, gezi tarihleriyle). "En uygun fiyatlar"
 *    listesi + OSM oteliyle eşleşenlerde satırda fiyat, "Fiyat" sıralaması. Sağlayıcı kurulu değilse eski davranış.
 */
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type Props = {
  visible: boolean;
  onClose: () => void;
  city: { name: string; plate: number; center: GeoPoint };
  /** Aranacak bölge (haritanın görünen kısmı ya da il merkezi çevresi). */
  area: Area;
  /** Gezinin bu ildeki durakları: otellerin onlara uzaklığı. Boşsa il merkezine uzaklık. */
  stops: Array<{ name: string; point: GeoPoint }>;
  stay: StayRequest;
  onShow: (place: Place) => void;
};

type Kind = 'Tümü' | '5 yıldız' | '4 yıldız' | '3 yıldız' | '1–2 yıldız' | 'Yıldızsız';
const kinds: Kind[] = ['Tümü', '5 yıldız', '4 yıldız', '3 yıldız', '1–2 yıldız', 'Yıldızsız'];
type Sort = 'Önerilen' | 'Fiyat' | 'Yakın' | 'Yıldız';
const sorts: Sort[] = ['Önerilen', 'Fiyat', 'Yakın', 'Yıldız'];
type Rates = { status: 'loading' | 'ready' | 'unavailable' | 'error'; offers: StayOffer[] };

/**
 * Booking tekliflerini OSM otelleriyle BİRE BİR eşleştir (15 Aralık 2026). Eskiden "biri ötekinin adını içeriyor" yeterliydi:
 * "Grand" kelimesi "Grand Hyatt" fiyatını "Grand Yavuz"a yazabiliyor, aynı teklif birkaç otelde birden görünüyor, 60 m
 * yakındaki başka bir otelin fiyatı da adına bakılmadan bağlanıyordu. Şimdi: ad benzerliği (lodgingMatch) + uzaklık,
 * en güvenli çiftler önce; her teklif ve her otel en çok bir kez.
 */
function assignOffers(stays: Stay[], offers: StayOffer[]) {
  const pairs: Array<{ stay: string; offer: StayOffer; score: number }> = [];
  for (const stay of stays) {
    for (const offer of offers) {
      const point = offer.latitude !== undefined && offer.longitude !== undefined ? { latitude: offer.latitude, longitude: offer.longitude } : undefined;
      const gap = point ? distanceMeters(point, stay.point) : undefined;
      const similarity = hotelSimilarity(stay.place.name, offer.name);
      const score = similarity >= 0.95 && (gap === undefined || gap < 1_500) ? (gap ?? 300)
        : similarity >= 0.66 && gap !== undefined && gap < 400 ? gap + 300
          : similarity >= 0.34 && gap !== undefined && gap < 40 ? gap + 800 : Infinity;
      if (Number.isFinite(score)) pairs.push({ stay: stay.place.id, offer, score });
    }
  }
  const result = new Map<string, StayOffer>();
  const used = new Set<number>();
  for (const pair of pairs.sort((a, b) => a.score - b.score)) {
    if (result.has(pair.stay) || used.has(pair.offer.id)) continue;
    result.set(pair.stay, pair.offer);
    used.add(pair.offer.id);
  }
  return result;
}
const NEAR_STOP_M = 1_500;
const MAX_COMPARE = 3;

type Stay = {
  place: Place;
  /** Booking.com canlı fiyatı (eşleşen otel). */
  offer?: StayOffer;
  point: GeoPoint;
  kind: string;
  stars?: number;
  superior: boolean;
  rooms?: number;
  /** Gezi duraklarının ortasına (ya da il merkezine) uzaklık. */
  distance: number;
  nearStops: number;
  website?: string;
  phone?: string;
  wheelchair?: string;
};

function describe(place: Place, anchor: GeoPoint, stops: Props['stops']): Stay | undefined {
  const point = getPlaceCoordinates(place);
  if (!point) return undefined;
  const starText = place.details?.stars;
  const stars = starText ? Number.parseInt(starText, 10) : undefined;
  const rooms = /(\d+) oda/.exec(place.description)?.[1];
  return {
    place, point,
    kind: place.typeLabel ?? 'Konaklama',
    stars: stars && Number.isFinite(stars) ? stars : undefined,
    superior: Boolean(starText?.includes('üstün')),
    rooms: rooms ? Number(rooms) : undefined,
    distance: distanceMeters(anchor, point),
    nearStops: stops.filter((stop) => distanceMeters(stop.point, point) <= NEAR_STOP_M).length,
    website: place.details?.website,
    phone: place.details?.phone,
    wheelchair: place.details?.wheelchair,
  };
}

/** Yıldız sınıfı (süzgeç çipleri). */
function kindOf(stay: Stay): Kind {
  if (!stay.stars) return 'Yıldızsız';
  if (stay.stars >= 5) return '5 yıldız';
  if (stay.stars === 4) return '4 yıldız';
  if (stay.stars === 3) return '3 yıldız';
  return '1–2 yıldız';
}

/** Önerilen sıra: yıldız, gezi duraklarına yakınlık ve bilgisi eksiksiz olan önde. */
function recommended(stay: Stay) {
  // Misafir puanı (Booking, 10 üzerinden) varsa 8'in üstü öne, 7'nin altı geriye.
  const review = stay.offer?.review ? Math.max(-2, Math.min(2.5, (stay.offer.review - 7.8) * 1.2)) : 0;
  return (stay.stars ?? 2.5) * 2 + stay.nearStops * 1.5 + (stay.website ? 1 : 0) + (stay.kind === 'Otel' ? 0.5 : 0) + review
    - Math.min(20, stay.distance / 1000) * 0.6;
}

function openLink(url: string) {
  // Otel web siteleri OSM'den gelir: yalnız http(s) açılır.
  openWebUrl(url, () => Alert.alert(t('Sayfa açılamadı'), t('Bağlantıyı kontrol edip tekrar deneyebilirsin.')));
}

export function CityStaysSheet({ visible, onClose, ...props }: Props) {
  // Başlık sabit: Sheet başlık değişince içeriği yeniden kuruyor, seçimler kayboluyordu.
  return <Sheet appearance="minimal" visible={visible} onClose={onClose} swipeToClose title={props.city.name + ' · ' + t('Oteller')}>
    {visible ? <StaysContent key={props.city.plate + ':' + props.area.latitude.toFixed(2) + ':' + props.area.longitude.toFixed(2)} {...props} /> : null}
  </Sheet>;
}

function StaysContent({ city, area, stops, stay, onShow }: Omit<Props, 'visible' | 'onClose'>) {
  const [comparing, onCompare] = useState(false);
  const [places, setPlaces] = useState<Place[]>(() => catalogLodging(area));
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [kind, setKind] = useState<Kind>('Tümü');
  const [sort, setSort] = useState<Sort>('Önerilen');
  const [limit, setLimit] = useState(15);
  const [picked, setPicked] = useState<string[]>([]);
  const [rates, setRates] = useState<Rates>({ status: 'loading', offers: [] });
  const [ratesLimit, setRatesLimit] = useState(5);

  useEffect(() => {
    const request = new AbortController();
    setStatus('loading');
    getAreaLodging(area, city.name, request.signal, (partial) => { if (!request.signal.aborted) setPlaces(partial); }, { hotelsOnly: true })
      .then((found) => { if (!request.signal.aborted) { setPlaces(found); setStatus('ready'); } })
      .catch(() => { if (!request.signal.aborted) setStatus('error'); });
    return () => request.abort();
  }, [area, city.name, retry]);

  // Uzaklıklar gezi duraklarının ortasına; durak yoksa il merkezine.
  const anchor = useMemo<GeoPoint>(() => stops.length ? {
    latitude: stops.reduce((sum, stop) => sum + stop.point.latitude, 0) / stops.length,
    longitude: stops.reduce((sum, stop) => sum + stop.point.longitude, 0) / stops.length,
  } : city.center, [stops, city.center]);
  const toStops = stops.length > 0;

  // Canlı fiyatlar: aranan bölgenin ortası, yarıçap bölgeye göre (2–25 km).
  useEffect(() => {
    const request = new AbortController();
    setRates({ status: 'loading', offers: [] });
    const radius = Math.min(25, Math.max(2, Math.max(area.latitudeDelta, area.longitudeDelta * 0.8) * 111 / 2));
    getStayRates({ latitude: area.latitude, longitude: area.longitude }, stay, request.signal, radius)
      .then((offers) => { if (!request.signal.aborted) setRates({ status: 'ready', offers: offers.sort((a, b) => a.total - b.total) }); })
      .catch((error: unknown) => { if (!request.signal.aborted) setRates({ status: error instanceof StayRatesUnavailable ? 'unavailable' : 'error', offers: [] }); });
    return () => request.abort();
  }, [area, stay]);

  const all = useMemo(() => {
    const list = places.flatMap((place) => {
      const item = describe(place, anchor, stops);
      return item && item.kind === 'Otel' && insideProvince(item.point, city.plate) ? [item] : [];
    });
    if (!rates.offers.length) return list;
    const offers = assignOffers(list, rates.offers);
    // OSM'de yıldız çoğu otelde yok (Sultanahmet 672 otelin 22'si): Booking'in yıldızı varsa o kullanılır.
    return list.map((item) => { const offer = offers.get(item.place.id); return offer ? { ...item, offer, stars: item.stars ?? (offer.stars ? Math.round(offer.stars) : undefined) } : item; });
  }, [places, anchor, stops, city.plate, rates.offers]);
  const counts = useMemo(() => {
    const result = new Map<Kind, number>([['Tümü', all.length]]);
    for (const item of all) result.set(kindOf(item), (result.get(kindOf(item)) ?? 0) + 1);
    return result;
  }, [all]);
  const listed = useMemo(() => all.filter((item) => kind === 'Tümü' || kindOf(item) === kind).sort((a, b) =>
    sort === 'Yakın' ? a.distance - b.distance
      : sort === 'Fiyat' ? (a.offer?.total ?? Infinity) - (b.offer?.total ?? Infinity) || recommended(b) - recommended(a)
      : sort === 'Yıldız' ? (b.stars ?? 0) - (a.stars ?? 0) || a.distance - b.distance
        : recommended(b) - recommended(a)), [all, kind, sort]);
  const chosen = picked.flatMap((id) => { const item = all.find((value) => value.place.id === id); return item ? [item] : []; });

  function toggle(id: string) {
    haptics.selection();
    setPicked((list) => list.includes(id) ? list.filter((value) => value !== id)
      : list.length >= MAX_COMPARE ? [...list.slice(1), id] : [...list, id]);
  }

  const checkin = parseISODate(stay.checkin);
  const checkout = parseISODate(stay.checkout);
  const dates = checkin && checkout ? shortDate(checkin) + ' – ' + shortDate(checkout) + ' · ' + tn('{n} kişi', stay.adults) : '';
  const nights = nightsFor(stay);
  const priceText = (offer: StayOffer) => formatStayPrice(offer.total, offer.currency) + ' · ' + tn('{n} gece', Math.max(1, nights));

  if (comparing && chosen.length >= 2) return <CompareView items={chosen} toStops={toStops} dates={dates} onBack={() => { haptics.selection(); onCompare(false); }}
    onShow={onShow} onPrice={(item) => { if (item.offer) openLink(item.offer.url); }} onRemove={(id) => {
      const next = picked.filter((value) => value !== id);
      setPicked(next);
      if (next.length < 2) onCompare(false);
    }} />;

  return <View style={styles.content}>
    <Text style={styles.lead}>
      {t(area.latitudeDelta > 0.6 ? '{city} genelindeki oteller. Bir ilçeye odaklanmak için haritada oraya yaklaşıp yeniden aç.'
        : 'Haritada görünen bölgedeki oteller (yalnız {city} sınırları içi). İlin tamamı için haritada uzaklaşıp yeniden aç.', { city: city.name })}
    </Text>

    <PriceList rates={rates} limit={ratesLimit} dates={dates} priceText={priceText} cityUrl={bookingSearchUrl(city.name, stay)}
      onMore={() => setRatesLimit((value) => value + 10)} />

    <View style={styles.chips}>
      {kinds.filter((value) => value === 'Tümü' || counts.get(value)).map((value) => {
        const selected = value === kind;
        return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { haptics.selection(); setKind(value); setLimit(15); }}
          style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{tx(value) + ' ' + (counts.get(value) ?? 0)}</Text>
        </Pressable>;
      })}
    </View>
    <View style={styles.segment} accessibilityRole="tablist">
      <TravelMaterial radius={22} />
      {sorts.filter((value) => value !== 'Fiyat' || all.some((item) => item.offer)).map((value) => {
        const selected = value === sort;
        return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => { haptics.selection(); setSort(value); }}
          style={({ pressed }) => [styles.segmentItem, selected && styles.segmentSelected, pressed && styles.pressed]}>
          <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{tx(value)}</Text>
        </Pressable>;
      })}
    </View>

    {/* Çubuk hep yerinde: ilk seçimde listenin kayıp dokunulan satırın yer değiştirmesi önlenir. */}
    <View style={styles.compareBar}>
      <Text style={styles.compareText} numberOfLines={2}>{!picked.length ? t('Karşılaştırmak için en çok 3 otel seç')
        : t(picked.length < 2 ? '{n} otel seçildi · bir tane daha seç' : '{n} otel seçildi', { n: picked.length })}</Text>
      <TravelButton title={t('Karşılaştır')} icon="git-compare-outline" disabled={picked.length < 2} onPress={() => { haptics.light(); onCompare(true); }} />
    </View>

    {status === 'loading' && !all.length ? <View style={styles.state}><ActivityIndicator color={travel.pine} /><Text style={styles.stateText}>{t('Oteller aranıyor…')}</Text></View> : null}
    {status === 'error' && !all.length ? <View style={styles.state}>
      <Text style={styles.stateText}>{t('Otel listesine ulaşılamadı.')}</Text>
      <TravelButton title={t('Tekrar dene')} icon="refresh" secondary onPress={() => setRetry((value) => value + 1)} />
    </View> : null}
    {status === 'ready' && !all.length ? <Text style={styles.stateText}>{t('Bu bölgede kayıtlı otel bulunamadı. Haritada şehir merkezine yaklaşıp yeniden dene.')}</Text> : null}

    <View style={styles.list}>
      {listed.slice(0, limit).map((item, index) => {
        const selected = picked.includes(item.place.id);
        return <View key={item.place.id} style={[styles.row, index > 0 && styles.divided]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{name}, haritada göster', { name: item.place.name })} onPress={() => { haptics.selection(); onShow(item.place); }}
            style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
            <View style={styles.rowIcon}><Ionicons name={(item.place.icon ?? 'bed-outline') as IconName} size={20} color={travel.pine} /></View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle} numberOfLines={2}>{tx(item.place.name)}</Text>
              <Text style={styles.rowMeta} numberOfLines={2}>{[tType(item.kind), item.stars ? '★'.repeat(Math.min(5, item.stars)) + (item.superior ? '+' : '') : undefined,
                t(toStops ? '{d} gezi duraklarına' : '{d} il merkezine', { d: formatDistance(item.distance) })].filter(Boolean).join(' · ')}</Text>
              {stops.length && item.nearStops ? <Text style={styles.rowNear}>{tn('{n} gezi durağı 1,5 km içinde', item.nearStops)}</Text> : null}
            </View>
          </Pressable>
          {/* Fiyat etiketi yalnız gerçek fiyat varken (16 Aralık 2026): eskiden fiyatsız otelde de etiket vardı ve dokununca
              kullanıcı habersiz Booking.com'a atılıyordu. */}
          {item.offer ? <Pressable accessibilityRole="link" accessibilityLabel={item.place.name + ', ' + priceText(item.offer) + ', Booking.com'}
            onPress={() => { haptics.light(); openLink(item.offer!.url); }} hitSlop={4}
            style={({ pressed }) => [styles.price, styles.priceLive, pressed && styles.pressed]}>
            <Text style={styles.priceValue} numberOfLines={1}>{formatStayPrice(item.offer.total, item.offer.currency)}</Text>
            <Text style={styles.priceNights}>{tn('{n} gece', nights)}</Text>
          </Pressable> : null}
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={t('{name}, karşılaştırmaya ekle', { name: item.place.name })}
            onPress={() => toggle(item.place.id)} hitSlop={6} style={({ pressed }) => [styles.check, pressed && styles.pressed]}>
            <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={selected ? travel.pine : travel.faint} />
          </Pressable>
        </View>;
      })}
    </View>
    {listed.length > limit ? <TravelButton title={t('Daha fazla göster ({n})', { n: listed.length - limit })} secondary onPress={() => setLimit((value) => value + 15)} /> : null}
    {status === 'loading' && all.length ? <Text style={styles.hint}>{t('Liste güncelleniyor…')}</Text> : null}
    <Text style={styles.credit}>{t('Otel verisi: © OpenStreetMap katkıcıları.')}{rates.offers.length ? ' ' + t('Fiyatlar Booking.com, toplam konaklama, vergiler dahil olmayabilir.') : ''}</Text>
  </View>;
}

/** En uygun fiyatlar: Booking.com'un bu bölge ve tarihlerdeki müsait otelleri, ucuzdan pahalıya. */
function PriceList({ rates, limit, dates, priceText, cityUrl, onMore }: {
  rates: Rates; limit: number; dates: string; priceText: (offer: StayOffer) => string; cityUrl: string; onMore: () => void;
}) {
  // Canlı fiyat yok: kart uygulama içinde kalır, siteye yalnız üstünde "Booking.com'da ara" yazan düğmeyle gidilir.
  if (rates.status === 'unavailable') return <View style={styles.priceCard}>
    <View style={styles.priceCardRow}>
      <Ionicons name="pricetag-outline" size={20} color={travel.pine} />
      <View style={styles.flex}>
        <Text style={styles.priceCardTitle}>{t('Fiyat ve müsaitlik')}</Text>
        <Text style={styles.rowMeta}>{t('Seçtiğin tarihlerin güncel fiyatları Booking.com’da açılır.')}</Text>
      </View>
    </View>
    <TravelButton title={t('Booking.com\'da ara')} icon="open-outline" secondary onPress={() => { haptics.light(); openLink(cityUrl); }} />
  </View>;
  return <View style={styles.priceCard}>
    <View style={styles.priceCardRow}>
      <Ionicons name="pricetag" size={18} color={travel.pine} />
      <Text style={[styles.priceCardTitle, styles.flex]}>{t('En uygun fiyatlar')}</Text>
      {rates.status === 'loading' ? <ActivityIndicator size="small" color={travel.pine} /> : null}
    </View>
    {dates ? <Text style={styles.rowMeta}>{dates}</Text> : null}
    {rates.status === 'loading' ? <Text style={styles.stateText}>{t('Fiyatlar alınıyor…')}</Text> : null}
    {rates.status === 'error' ? <Text style={styles.stateText}>{t('Canlı fiyatlara şu an ulaşılamadı. Biraz sonra yeniden açıp dene.')}</Text> : null}
    {rates.status === 'ready' && !rates.offers.length ? <Text style={styles.stateText}>{t('Bu tarihlerde müsait otel bulunamadı.')}</Text> : null}
    {rates.offers.slice(0, limit).map((offer, index) => <Pressable key={offer.id} accessibilityRole="link" accessibilityLabel={offer.name + ', ' + priceText(offer)}
      onPress={() => { haptics.light(); openLink(offer.url); }} style={({ pressed }) => [styles.offer, index > 0 && styles.divided, pressed && styles.pressed]}>
      <View style={styles.flex}>
        <Text style={styles.offerName} numberOfLines={2}>{offer.name}</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>{[offer.stars ? '★'.repeat(Math.min(5, Math.round(offer.stars))) : undefined,
          offer.review ? t('Puan {n}', { n: offer.review.toFixed(1) }) : undefined, offer.address].filter(Boolean).join(' · ')}</Text>
      </View>
      <View style={styles.offerPrice}>
        <Text style={styles.priceValue}>{formatStayPrice(offer.total, offer.currency)}</Text>
        <Text style={styles.priceNights}>{priceText(offer).split(' · ')[1]}</Text>
      </View>
    </Pressable>)}
    {rates.offers.length > limit ? <TravelButton title={t('Daha fazla fiyat ({n})', { n: rates.offers.length - limit })} secondary onPress={onMore} /> : null}
  </View>;
}

function CompareView({ items, toStops, dates, onBack, onShow, onPrice, onRemove }: {
  items: Stay[]; toStops: boolean; dates: string; onBack: () => void;
  onShow: (place: Place) => void; onPrice: (item: Stay) => void; onRemove: (id: string) => void;
}) {
  // Her satırda en iyi değer (en yakın, en çok yıldız/oda/durak) mor ve kalın.
  const best = {
    distance: Math.min(...items.map((item) => item.distance)),
    stars: Math.max(...items.map((item) => item.stars ?? 0)),
    nearStops: Math.max(...items.map((item) => item.nearStops)),
    rooms: Math.max(...items.map((item) => item.rooms ?? 0)),
  };
  const cheapest = Math.min(...items.map((item) => item.offer?.total ?? Infinity));
  const rows: Array<{ label: string; value: (item: Stay) => string; win?: (item: Stay) => boolean }> = [
    ...(Number.isFinite(cheapest) ? [{ label: 'Fiyat', value: (item: Stay) => item.offer ? formatStayPrice(item.offer.total, item.offer.currency) : '—',
      win: (item: Stay) => item.offer?.total === cheapest }] : []),
    { label: 'Yıldız', value: (item) => item.stars ? '★'.repeat(Math.min(5, item.stars)) + (item.superior ? '+' : '') : t('Belirtilmemiş'),
      win: (item) => Boolean(item.stars) && item.stars === best.stars },
    { label: toStops ? 'Uzaklık (gezi duraklarına)' : 'Uzaklık (il merkezine)', value: (item) => formatDistance(item.distance), win: (item) => item.distance === best.distance },
    { label: 'Yakındaki gezi durağı', value: (item) => String(item.nearStops), win: (item) => best.nearStops > 0 && item.nearStops === best.nearStops },
    { label: 'Oda sayısı', value: (item) => item.rooms ? String(item.rooms) : '—', win: (item) => Boolean(item.rooms) && item.rooms === best.rooms },
    { label: 'Web sitesi', value: (item) => item.website ? t('Var') : '—' },
    { label: 'Telefon', value: (item) => item.phone ? t('Var') : '—' },
    { label: 'Erişilebilirlik', value: (item) => item.wheelchair === 'yes' ? t('Uygun') : item.wheelchair === 'limited' ? t('Kısmen') : item.wheelchair === 'no' ? t('Uygun değil') : '—' },
  ];
  return <View style={styles.content}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Listeye dön')} onPress={onBack} hitSlop={6}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
      <Ionicons name="chevron-back" size={18} color={travel.pine} />
      <Text style={styles.backText}>{t('Listeye dön')}</Text>
    </Pressable>
    <View style={styles.columns}>
      {items.map((item) => <View key={item.place.id} style={styles.column}>
        <TravelMaterial radius={22} />
        <View style={styles.columnHead}>
          <Text style={styles.columnTitle} numberOfLines={3} textBreakStrategy="balanced" android_hyphenationFrequency="normal">{tx(item.place.name)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{name}, karşılaştırmadan çıkar', { name: item.place.name })} hitSlop={8} onPress={() => { haptics.selection(); onRemove(item.place.id); }}>
            <Ionicons name="close-circle" size={20} color={travel.faint} />
          </Pressable>
        </View>
        {rows.map((row) => {
          const win = row.win?.(item) && items.length > 1;
          return <View key={row.label} style={styles.cell}>
            <Text style={styles.cellLabel} numberOfLines={2}>{tx(row.label)}</Text>
            <Text style={[styles.cellValue, win && styles.cellWin]} numberOfLines={2}>{row.value(item)}</Text>
          </View>;
        })}
        <View style={styles.columnActions}>
          {item.offer ? <Pressable accessibilityRole="button" accessibilityLabel={t('{name}, Booking.com teklifi', { name: item.place.name })} onPress={() => { haptics.light(); onPrice(item); }}
            style={({ pressed }) => [styles.columnButton, styles.columnPrimary, pressed && styles.pressed]}>
            <Ionicons name="pricetag-outline" size={15} color={travel.inverse} />
            <Text style={[styles.columnButtonText, { color: travel.inverse }]}>{t('Teklife git')}</Text>
          </Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t('{name}, haritada göster', { name: item.place.name })} onPress={() => { haptics.selection(); onShow(item.place); }}
            style={({ pressed }) => [styles.columnButton, pressed && styles.pressed]}>
            <Ionicons name="map-outline" size={15} color={travel.pine} />
            <Text style={styles.columnButtonText}>{t('Haritada')}</Text>
          </Pressable>
          {item.website ? <Pressable accessibilityRole="link" accessibilityLabel={t('{name}, web sitesi', { name: item.place.name })} onPress={() => openLink(item.website!)}
            style={({ pressed }) => [styles.columnButton, pressed && styles.pressed]}>
            <Ionicons name="globe-outline" size={15} color={travel.pine} />
            <Text style={styles.columnButtonText}>{t('Web sitesi')}</Text>
          </Pressable> : null}
        </View>
      </View>)}
    </View>
    <Text style={styles.credit}>{t(dates ? 'Mor değerler o satırdaki en iyisi. Fiyat ve müsaitlik Booking.com\'da ({dates}) görünür.'
      : 'Mor değerler o satırdaki en iyisi. Fiyat ve müsaitlik Booking.com\'da görünür.', { dates })}</Text>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  content: { gap: 14, paddingHorizontal: 18, paddingTop: 4 },
  lead: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', ...liquid.quiet },
  chipSelected: { ...liquid.primary },
  chipText: { color: travel.ink, fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: travel.inverse },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 22, gap: 4 },
  segmentItem: { flex: 1, minHeight: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: travel.mint },
  segmentText: { color: travel.muted, fontSize: 14, fontWeight: '600' },
  segmentTextSelected: { color: travel.pine, fontWeight: '700' },
  compareBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, paddingLeft: 14, borderRadius: 22, backgroundColor: travel.mint },
  compareText: { flex: 1, color: travel.pine, fontSize: 14, fontWeight: '700' },
  hint: { color: travel.faint, fontSize: 13, lineHeight: 18 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  stateText: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  list: { borderRadius: 22, backgroundColor: travel.surface, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 60 },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  rowTitle: { color: travel.ink, fontSize: 16, fontWeight: '700' },
  rowMeta: { color: travel.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  rowNear: { color: travel.pine, fontSize: 13, fontWeight: '600', marginTop: 2 },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  price: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  priceLive: { backgroundColor: travel.mint },
  priceValue: { color: travel.pine, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  priceNights: { color: travel.muted, fontSize: 11, fontWeight: '600' },
  priceCard: { gap: 8, padding: 14, borderRadius: 22, backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  priceCardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  priceCardTitle: { color: travel.ink, fontSize: 16, fontWeight: '800' },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 52 },
  offerName: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  offerPrice: { alignItems: 'flex-end' },
  credit: { color: travel.faint, fontSize: 12, lineHeight: 17 },
  back: { alignSelf: 'flex-start', minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 20,
    backgroundColor: travel.mint },
  backText: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  columns: { flexDirection: 'row', gap: 8 },
  column: { flex: 1, minWidth: 0, padding: 8, gap: 8, borderRadius: 22, overflow: 'hidden' },
  columnHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 2, minHeight: 58 },
  columnTitle: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  cell: { gap: 1, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line, minHeight: 44 },
  cellLabel: { color: travel.faint, fontSize: 11, lineHeight: 14 },
  cellValue: { color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  cellWin: { color: travel.pine, fontWeight: '800' },
  columnActions: { gap: 6, marginTop: 4 },
  columnButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, ...liquid.quiet, borderRadius: 20,
    paddingHorizontal: 6 },
  columnPrimary: { ...liquid.primary },
  columnButtonText: { color: travel.pine, fontSize: 13, fontWeight: '700' },
});
