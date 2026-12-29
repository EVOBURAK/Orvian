import type { Trip } from '../../context/DiscoveryContext';
import { isInTurkey } from '../../data/turkeyBorder';
import { t, tx } from '../../i18n';
import { todayISO } from '../../services/dates';

const DAY = 86_400_000;
const bySeason = ['Kışın gezilecek ılık bir yer öner', 'İlkbaharda en güzel yerler neresi?', 'Sakin bir koy ya da plaj öner', 'Sonbahar renkleri nerede güzel?'] as const;

/**
 * Sohbetin açılışındaki hazır sorular (30 Aralık 2026): mevsime, haftanın gününe ve yaklaşan geziye göre. Soru, kullanıcı dokununca
 * göründüğü hâliyle gönderilir; konumdan bir şey eklenmez.
 */
export function starters(trips: readonly Trip[], now = new Date()): string[] {
  const today = todayISO();
  const soon = trips.filter((trip) => trip.destination && (!trip.destinationPoint || isInTurkey(trip.destinationPoint)) && trip.startDate >= today && Date.parse(trip.startDate) - now.getTime() < 30 * DAY)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const weekend = [0, 4, 5, 6].includes(now.getDay());
  return [
    ...(soon ? [t('{place} gezime ne götüreyim?', { place: tx(soon.destination) })] : []),
    t(weekend ? 'Bu hafta sonu nereye gideyim?' : 'Kapadokya’da 3 günlük plan yap'),
    t(bySeason[Math.floor((now.getMonth() + 1) % 12 / 3)]),
    t('İzmir’den Kaş’a giderken nerede durayım?'),
    t('Kaş mı Kalkan mı?'),
  ].slice(0, 4);
}
