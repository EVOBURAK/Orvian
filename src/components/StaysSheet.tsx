import { Ionicons } from '@react-native-vector-icons/ionicons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import { addDays, daysFromToday, parseISODate, shortDate, toISODate } from '../services/dates';
import type { GeoPoint } from '../services/geocoding';
import { distanceMeters } from '../services/mapGeometry';
import { catalogLodging, getLodging } from '../services/mapLayers';
import { formatDistance } from '../services/routing';
import { openWebUrl } from '../services/safeUrl';
import { StayRatesUnavailable, bookingSearchUrl, defaultStayRequest, formatStayPrice, getStayRates, nightsFor, stayCurrencies, stayRatesEnabled, validStay } from '../services/stayRates';
import type { StayOffer, StayRequest } from '../services/stayRates';
import { colors, radius, spacing, type } from '../theme';
import { ActionButton, Choice, IconButton, StatusCard, ui } from './ScreenKit';
import { Sheet } from './Sheet';

import { t, tx } from '../i18n';
type Props = { region: string; subtitle?: string; point: GeoPoint; visible: boolean; onClose: () => void; onPlace: (place: Place) => void };
type FormProps = Omit<Props, 'visible' | 'onClose'>;
type DateField = 'checkin' | 'checkout';

export function StaysSheet({ visible, onClose, ...props }: Props) {
  return (
    <Sheet title={props.region + ' · Konaklama'} visible={visible} onClose={onClose} swipeToClose>
      {visible ? <StaysContent key={props.point.latitude + ':' + props.point.longitude} {...props} /> : null}
    </Sheet>
  );
}

function openPriceLink(url: string) {
  openWebUrl(url, () => Alert.alert(t('Sayfa açılamadı'), t('Bağlantıyı kontrol edip tekrar deneyebilirsin.')));
}

function StaysContent({ region, subtitle, point, onPlace }: FormProps) {
  const area = useMemo(() => ({ ...point,
    latitudeDelta: Math.min(0.18, 2 * (90 - Math.abs(point.latitude))),
    longitudeDelta: Math.min(0.24, 2 * (180 - Math.abs(point.longitude))),
  }), [point]);
  const [stay, setStay] = useState(defaultStayRequest);
  const [picker, setPicker] = useState<DateField>();
  const [places, setPlaces] = useState<Place[]>(() => catalogLodging(area));
  const [listing, setListing] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(8);
  const [offers, setOffers] = useState<StayOffer[]>();
  const [busy, setBusy] = useState(false);
  const [priceError, setPriceError] = useState('');
  const rateRequest = useRef<AbortController | null>(null);
  const destination = [region, subtitle].filter(Boolean).join(', ');

  useEffect(() => {
    const request = new AbortController();
    setListing('loading');
    if (area.latitudeDelta <= 0 || area.longitudeDelta <= 0) {
      setListing('ready');
      return;
    }
    void getLodging(area, region, request.signal).then((found) => {
      if (request.signal.aborted) return;
      setPlaces(found);
      setListing('ready');
    }).catch(() => { if (!request.signal.aborted) setListing('error'); });
    return () => request.abort();
  }, [area, region, retry]);
  useEffect(() => () => rateRequest.current?.abort(), []);

  const nearby = useMemo(() => places.flatMap((place) => {
    const position = getPlaceCoordinates(place);
    return position ? [{ place, distance: distanceMeters(point, position) }] : [];
  }).sort((a, b) => a.distance - b.distance), [places, point]);
  const nights = nightsFor(stay);
  const today = parseISODate(toISODate(new Date())) ?? new Date();
  const start = parseISODate(stay.checkin) ?? today;
  const lastDate = addDays(today, 500);

  function update(next: StayRequest) {
    rateRequest.current?.abort();
    rateRequest.current = null;
    setStay(next);
    setBusy(false);
    setOffers(undefined);
    setPriceError('');
  }

  function chooseDate(field: DateField, date: Date) {
    setPicker(undefined);
    const edited = { ...stay, [field]: toISODate(date) };
    if (field === 'checkin' && (nightsFor(edited) < 1 || nightsFor(edited) > 90)) {
      edited.checkout = toISODate(new Date(Math.min(Number(addDays(date, 2)), Number(lastDate))));
    }
    update(edited);
  }

  async function compare() {
    if (!validStay(stay)) {
      setPriceError('Geçerli bir giriş ve çıkış tarihi seç.');
      return;
    }
    if (!stayRatesEnabled) {
      openPriceLink(bookingSearchUrl(destination, stay));
      return;
    }
    rateRequest.current?.abort();
    const controller = new AbortController();
    rateRequest.current = controller;
    setBusy(true);
    setOffers(undefined);
    setPriceError('');
    try {
      const results = await getStayRates(point, stay, controller.signal);
      if (!controller.signal.aborted) setOffers(results);
    } catch (error) {
      if (controller.signal.aborted) return;
      // Sunucuda fiyat sağlayıcısı yoksa doğrudan Booking.com araması (eskisi gibi).
      if (error instanceof StayRatesUnavailable) { setBusy(false); openPriceLink(bookingSearchUrl(destination, stay)); return; }
      setPriceError('Canlı fiyatlara ulaşılamadı. Seçili tarihlerle Booking.com’da arayabilirsin.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <View style={styles.content}>
      <View style={styles.form}>
        <Text accessibilityRole="header" style={styles.heading}>{t('Konaklamanı planla')}</Text>
        <View style={styles.dates}>
          {(['checkin', 'checkout'] as const).map((field) => {
            const date = parseISODate(stay[field]);
            const title = field === 'checkin' ? 'Giriş' : 'Çıkış';
            return (
              <Pressable key={field} accessibilityRole="button" accessibilityLabel={title + ', ' + (date ? shortDate(date) : stay[field])}
                accessibilityState={{ expanded: picker === field }} onPress={() => setPicker(picker === field ? undefined : field)}
                style={({ pressed }) => [styles.date, picker === field && styles.dateActive, pressed && ui.pressed]}>
                <Ionicons name="calendar-outline" size={17} color={colors.greenDark} />
                <View style={ui.flex}><Text style={ui.muted}>{tx(title)}</Text>
                  <Text style={ui.itemTitle}>{date ? shortDate(date) : stay[field]}</Text></View>
              </Pressable>
            );
          })}
        </View>
        {picker ? <DateTimePicker key={picker} mode="date" value={parseISODate(stay[picker]) ?? start}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          minimumDate={picker === 'checkin' ? today : addDays(start, 1)}
          maximumDate={picker === 'checkin' ? addDays(lastDate, -1) : new Date(Math.min(Number(addDays(start, 90)), Number(lastDate)))}
          onValueChange={(_, value) => chooseDate(picker, value)} onDismiss={() => setPicker(undefined)} /> : null}
        <StepRow title={t('Yetişkin')} value={stay.adults} min={stay.rooms} max={8} onChange={(adults) => update({ ...stay, adults })} />
        <StepRow title={t('Oda')} value={stay.rooms} min={1} max={Math.min(stay.adults, 4)} onChange={(rooms) => update({ ...stay, rooms })} />
        <View style={styles.currencies}>
          {stayCurrencies.map((currency) => <Choice key={currency} label={currency} selected={stay.currency === currency} onPress={() => update({ ...stay, currency })} />)}
        </View>
        <ActionButton icon="pricetag-outline" title={stayRatesEnabled ? 'Müsaitlik ve fiyatları ara' : 'Booking.com’da fiyatlara bak'}
          busy={busy} onPress={() => { void compare(); }} />
        {priceError ? <Text accessibilityLiveRegion="polite" style={ui.muted}>{tx(priceError)}</Text> : null}
        {stayRatesEnabled && (priceError || offers?.length === 0) ? (
          <ActionButton secondary title={t('Booking.com’da ara')} icon="open-outline" onPress={() => {
            if (validStay(stay)) openPriceLink(bookingSearchUrl(destination, stay));
          }} />
        ) : null}
      </View>

      {offers ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>{t('Müsait konaklamalar')}</Text>
        {offers.length ? <>
          <Text style={ui.muted}>{nights} gece · {stay.adults} yetişkin · {stay.rooms} oda · Booking.com</Text>
          <View style={styles.results}>{offers.map((offer, index) => (
            <Pressable key={offer.id} accessibilityRole="link" onPress={() => openPriceLink(offer.url)}
              style={({ pressed }) => [styles.row, index < offers.length - 1 && styles.border, pressed && ui.pressed]}>
              <View style={ui.flex}>
                <Text style={ui.itemTitle}>{tx(offer.name)}</Text>
                {offer.address ? <Text style={ui.muted}>{tx(offer.address)}</Text> : null}
              </View>
              <View style={styles.price}>
                <Text style={styles.amount}>{formatStayPrice(offer.total, offer.currency)}</Text>
                <Text style={ui.muted}>{t('Konaklama toplamı')}</Text>
              </View>
              <Ionicons name="open-outline" size={15} color={colors.greenDark} />
            </Pressable>
          ))}</View>
          <Text style={ui.muted}>{t('Müsaitlik ve koşullar rezervasyon sayfasında güncellenebilir.')}</Text>
        </> : <Text style={ui.muted}>{t('Bu tarihlerde listelenen müsait konaklama bulunamadı.')}</Text>}
      </View> : null}

      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>{t('Yakındaki konaklama yerleri')}</Text>
        {nearby.length ? (
          <View style={styles.results}>{nearby.slice(0, limit).map(({ place, distance }, index) => (
            <View key={place.id} style={[styles.row, index < Math.min(limit, nearby.length) - 1 && styles.border]}>
              <Pressable accessibilityRole="button" accessibilityLabel={place.name + ' haritada aç'} onPress={() => onPlace(place)}
                style={({ pressed }) => [styles.stayLink, pressed && ui.pressed]}>
                <View style={styles.icon}><Ionicons name={place.icon} size={18} color={colors.greenDark} /></View>
                <View style={ui.flex}>
                  <Text style={ui.itemTitle}>{tx(place.name)}</Text>
                  <Text style={ui.muted}>{[place.typeLabel, place.details?.stars ? place.details.stars + ' yıldız' : '', formatDistance(distance),
                    place.id.startsWith('gn-stay-') ? 'Katalog kaydı' : ''].filter(Boolean).join(' · ')}</Text>
                </View>
              </Pressable>
              <IconButton icon="pricetag-outline" label={place.name + ' fiyatlarına bak'} onPress={() => {
                if (!validStay(stay)) { setPriceError('Geçerli bir giriş ve çıkış tarihi seç.'); return; }
                openPriceLink(bookingSearchUrl(place.name + ', ' + destination, stay));
              }} />
            </View>
          ))}</View>
        ) : <StatusCard icon="bed-outline" title={listing === 'loading' ? 'Konaklama yerleri aranıyor'
            : listing === 'error' ? 'Harita listesi yüklenemedi' : 'Yakında konaklama kaydı bulunamadı'}
            action={listing === 'error' ? <ActionButton secondary icon="refresh-outline" title={t('Yeniden dene')} onPress={() => setRetry((count) => count + 1)} /> : undefined} />}
        {limit < nearby.length ? <ActionButton secondary title={t('Daha fazla konaklama yeri')} icon="chevron-down" onPress={() => setLimit((count) => count + 8)} /> : null}
        <Text accessibilityRole="link" style={ui.muted}
          onPress={() => openPriceLink('https://www.openstreetmap.org/copyright')}>© OpenStreetMap katkıcıları</Text>
        <Text accessibilityRole="link" style={ui.muted} onPress={() => openPriceLink('https://www.geonames.org/export/')}>Katalog · GeoNames</Text>
      </View>
    </View>
  );
}

function StepRow({ title, value, min, max, onChange }: {
  title: string; value: number; min: number; max: number; onChange: (next: number) => void;
}) {
  return (
    <View style={styles.step}>
      <Text style={[ui.itemTitle, ui.flex]}>{tx(title)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={title + ' sayısını azalt'} accessibilityState={{ disabled: value <= min }}
        disabled={value <= min} onPress={() => onChange(value - 1)} style={[styles.stepBtn, value <= min && styles.disabled]}>
        <Ionicons name="remove" size={20} color={colors.greenDark} />
      </Pressable>
      <Text style={styles.stepValue}>{tx(value)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={title + ' sayısını artır'} accessibilityState={{ disabled: value >= max }}
        disabled={value >= max} onPress={() => onChange(value + 1)} style={[styles.stepBtn, value >= max && styles.disabled]}>
        <Ionicons name="add" size={20} color={colors.greenDark} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.lg },
  form: { backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.lg, gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  heading: { ...type.title, color: colors.ink },
  dates: { flexDirection: 'row', gap: spacing.xs },
  date: { minHeight: 56, flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.xs,
    backgroundColor: colors.background, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  dateActive: { borderColor: colors.green, backgroundColor: colors.mint },
  step: { minHeight: 44, flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  stepBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', borderRadius: radius.pill, backgroundColor: colors.paleMint },
  disabled: { opacity: 0.45 },
  stepValue: { ...type.headline, minWidth: 20, textAlign: 'center', color: colors.ink },
  currencies: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  section: { gap: spacing.xs },
  results: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  stayLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  icon: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  price: { maxWidth: '50%', alignItems: 'flex-end' },
  amount: { ...type.headline, color: colors.greenDark, fontVariant: ['tabular-nums'] },
});
