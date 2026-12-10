const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const weekdays = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function pad(value: number) {
  return value < 10 ? '0' + value : String(value);
}

/** Yerel tarihi YYYY-MM-DD olarak verir. */
export function toISODate(date: Date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

/** YYYY-MM-DD metnini yerel gece yarısına çevirir. Geçersizse undefined. */
export function parseISODate(value: string | null | undefined) {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]) ? date : undefined;
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function todayISO() {
  return toISODate(new Date());
}

/** "14 Mar" */
export function shortDate(date: Date) {
  return date.getDate() + ' ' + months[date.getMonth()];
}

/** "Cum" */
export function weekday(date: Date) {
  return weekdays[date.getDay()];
}

/** Bugünden kaç gün sonra (geçmişse negatif). */
export function daysFromToday(date: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** "14–18 Mar", "28 Mar – 2 Nis" veya birden fazla yılı kapsayan tarih aralığı. */
export function dateRange(start: Date, dayCount: number, includeYear = false) {
  const end = addDays(start, Math.max(0, dayCount - 1));
  if (start.getFullYear() !== end.getFullYear()) {
    return shortDate(start) + ' ' + start.getFullYear() + ' – ' + shortDate(end) + ' ' + end.getFullYear();
  }
  const range = dayCount <= 1 ? shortDate(start) : start.getMonth() === end.getMonth()
    ? start.getDate() + '–' + end.getDate() + ' ' + months[end.getMonth()]
    : shortDate(start) + ' – ' + shortDate(end);
  return includeYear ? range + ' ' + start.getFullYear() : range;
}

/** Geri sayım etiketi. */
export function countdownLabel(start: Date, dayCount: number) {
  const until = daysFromToday(start);
  if (until > 1) return until + ' gün kaldı';
  if (until === 1) return 'Yarın başlıyor';
  if (until === 0) return 'Bugün başlıyor';
  if (-until < dayCount) return 'Yolculuktasın · ' + (1 - until) + '. gün';
  return 'Tamamlandı';
}
