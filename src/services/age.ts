import { t } from '../i18n';
import { shortDate } from '../i18n/dates';

const hour = 60 * 60_000;

/** Paylaşımın yaşı: "Az önce", "12 dk önce", "3 saat önce"; bir günden eskiyse tarih. */
export function ageLabel(createdAt: number | undefined, now = Date.now()) {
  if (createdAt === undefined || !Number.isFinite(createdAt)) return undefined;
  const age = Math.max(0, now - createdAt);
  if (age < 60_000) return t('Az önce');
  if (age < hour) return t('{n} dk önce', { n: Math.floor(age / 60_000) });
  if (age < 24 * hour) return t('{n} saat önce', { n: Math.floor(age / hour) });
  return shortDate(new Date(createdAt));
}
