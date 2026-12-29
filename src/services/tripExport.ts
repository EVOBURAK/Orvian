import type { Trip } from '../context/DiscoveryContext';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import { t } from '../i18n';
import { dateRange, shortDate } from '../i18n/dates';
import { addDays, parseISODate } from './dates';

export function tripDatesLabel(trip: Trip, withYear = true) {
  const start = parseISODate(trip.startDate);
  if (!start) return t('Tarih belirtilmedi');
  return dateRange(start, trip.days.length, withYear);
}

export function tripPlanText(trip: Trip, places: ReadonlyMap<string, Place>) {
  const start = parseISODate(trip.startDate);
  const note = trip.notes?.trim();
  const days = trip.days.map((day, index) => {
    const date = start ? ' · ' + shortDate(addDays(start, index)) : '';
    const stops = day.placeIds.map((id) => places.get(id)?.name ?? t('Kayıtlı durak bulunamadı'));
    return [t('{n}. gün', { n: index + 1 }) + date,
      ...(stops.length ? stops.map((stop) => '• ' + stop) : [t('Serbest gün')]),
      ...(day.note.trim() ? [day.note.trim()] : []),
    ].join('\n');
  });
  return [
    [trip.title, trip.destination, tripDatesLabel(trip)].filter(Boolean).join('\n'),
    ...(note ? [note] : []),
    ...days,
    t('Orvian ile hazırlandı'),
  ].join('\n\n') + '\n';
}

function xmlText(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function tripWaypointsGpx(trip: Trip, places: ReadonlyMap<string, Place>) {
  const items = trip.days.flatMap((day, index) => day.placeIds.flatMap((id) => {
    const place = places.get(id);
    const point = place && getPlaceCoordinates(place);
    if (!place || !point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)
      || Math.abs(point.latitude) > 90 || point.longitude < -180 || point.longitude >= 180) return [];
    return '  <wpt lat="' + point.latitude.toFixed(6) + '" lon="' + point.longitude.toFixed(6) + '"><name>'
      + xmlText(place.name) + '</name><desc>' + xmlText(t('{n}. gün', { n: index + 1 })) + '</desc></wpt>';
  }));
  if (!items.length) return undefined;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Orvian" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata><name>' + xmlText(trip.title) + '</name></metadata>',
    ...items,
    '</gpx>',
  ].join('\n') + '\n';
}
