import { requireOptionalNativeModule } from 'expo';
import type { Trip } from '../context/DiscoveryContext';
import { provinces } from '../data/provinces';
import { provincePlateAt } from '../data/provinceLocation';
import { t, tn, tx } from '../i18n';
import { countdownLabel } from '../i18n/dates';
import { isRTL } from '../i18n/direction';
import { addDays, parseISODate, toISODate } from './dates';
import { tripDatesLabel } from './tripExport';

/*
 * ANA EKRAN WIDGET'LARI (30 Aralık 2026): gezi / günün yeri, gezilen iller, kısayollar.
 *   modules/orvian-widget          köprü + Android widget'ları (RemoteViews)
 *   targets/navigation-activity    iPhone widget'ları (SwiftUI)
 * Uygulama önündeki 30 günü seçili dilde hazır yazar; widget yalnız bugünün satırını seçer. Özet telefondan çıkmaz.
 * Widget parçası olmayan eski derlemelerde hiçbir şey yapmaz ve Ayarlar'da görünmez.
 */
export type WidgetKind = 'explore' | 'provinces' | 'shortcuts';
type NativeWidget = { readonly canPin: boolean; update(json: string): Promise<boolean>; pin(kind: WidgetKind): Promise<boolean> };

const native = requireOptionalNativeModule<NativeWidget>('OrvianWidget');
export const widgetsAvailable = Boolean(native);
/** Android: "ana ekrana ekle" penceresini uygulama açabilir. iPhone'da kullanıcı kendisi ekler. */
export const canPinWidget = native?.canPin === true;
export const pinWidget = (kind: WidgetKind) => native ? native.pin(kind).catch(() => false) : Promise.resolve(false);

/** [plaka, ad, enlem, boylam, fotoğraf hakkı]; enlem yoksa yer ilin kendisidir. scripts/build-widget.py üretir. */
type WidgetPlace = [plate: number, name: string, latitude: number | null, longitude: number | null, credit: string];
const DAYS = 30;
/** Bundan uzaktaki gezinin yerine günün yeri görünür. */
const TRIP_WITHIN_DAYS = 60;

const link = (path: string, params?: Record<string, string>) => 'orvian://' + path
  + (params ? '?' + Object.entries(params).map(([key, value]) => key + '=' + encodeURIComponent(value)).join('&') : '');
const provinceName = (plate: number) => provinces.find((item) => item.plate === plate)?.name ?? '';
/** Saat farkından ve yaz saatinden etkilenmeyen gün numarası. */
const dayNumber = (date: Date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

export type WidgetSource = { trips: readonly Trip[]; plates: readonly number[] };

/** O gün gösterilecek gezi: süren ya da en yakın başlayacak olan. */
function tripOn(day: number, trips: readonly Trip[]) {
  let best: { trip: Trip; start: Date; until: number } | undefined;
  for (const trip of trips) {
    const start = parseISODate(trip.startDate);
    if (!start || trip.days.length === 0) continue;
    const until = dayNumber(start) - day;
    if (until > TRIP_WITHIN_DAYS || until + trip.days.length <= 0) continue;
    if (!best || until < best.until) best = { trip, start, until };
  }
  return best;
}

export function widgetSnapshot({ trips, plates }: WidgetSource, now = new Date()) {
  const places = require('../data/widgetPlaces.json') as WidgetPlace[];
  const today = dayNumber(now);
  return {
    v: 1,
    rtl: isRTL,
    placeLabel: t('Günün yeri'),
    days: Array.from({ length: DAYS }, (_, offset) => {
      const [plate, name, latitude, longitude, credit] = places[(today + offset) % places.length];
      const next = tripOn(today + offset, trips);
      const stops = next ? next.trip.days.reduce((sum, day) => sum + day.placeIds.length, 0) : 0;
      return {
        date: toISODate(addDays(now, offset)), title: tx(name), region: latitude === null ? t('Türkiye') : provinceName(plate), credit, cover: plate,
        url: latitude === null ? link('il/' + plate) : link('p', { ll: latitude + ',' + longitude, n: name }),
        ...(next ? { trip: {
          title: next.trip.title, when: countdownLabel(next.start, next.trip.days.length, next.until),
          detail: [tripDatesLabel(next.trip, false), stops ? tn('{n} durak', stops) : ''].filter(Boolean).join(' · '),
          cover: (next.trip.destinationPoint && provincePlateAt(next.trip.destinationPoint)) || undefined,
          url: link('trip/' + encodeURIComponent(next.trip.id)),
        } } : {}),
      };
    }),
    progress: { plates: [...plates].sort((a, b) => a - b), total: provinces.length, title: t('Gezdiğin iller'), label: plates.length + ' ' + t('/ 81 il'), url: link('haritam') },
    shortcuts: [
      { icon: 'search', title: t('Yer ara'), url: link('ara') },
      { icon: 'route', title: t('Rota'), url: link('rota') },
      { icon: 'ask', title: t("Orvian'a sor"), url: link('sor') },
      { icon: 'nearby', title: t('Yakınımda'), url: link('yakinimda') },
    ],
  };
}

let written: string | undefined;
/** Özeti widget'a verir; içerik aynıysa telefona dokunmaz. */
export async function updateHomeWidget(source: WidgetSource) {
  if (!native) return;
  const json = JSON.stringify(widgetSnapshot(source));
  if (json === written) return;
  written = json;
  if (!await native.update(json).catch(() => false)) written = undefined;
}

/** Oturum kapanınca önceki kişinin gezileri ve illeri ana ekranda kalmaz. */
export const clearHomeWidget = () => updateHomeWidget({ trips: [], plates: [] });
