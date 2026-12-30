import { currentLanguage, currentLocale, t, tn } from './index';
import * as base from '../services/dates';

/*
 * Arayüzde görünen tarihler seçili dilde: "14 Mar", "14. März", "3月14日". Türkçede services/dates ile aynı çıktı.
 * services/dates dil katmanını içe aktarmaz (Node testlerinde de kullanılıyor); ekranlar bu dosyayı kullanır.
 */
const formats = new Map<string, Intl.DateTimeFormat>();
function format(date: Date, options: Intl.DateTimeFormatOptions) {
  const key = currentLocale() + Object.entries(options).join();
  let formatter = formats.get(key);
  if (!formatter) formats.set(key, formatter = new Intl.DateTimeFormat(currentLocale(), options));
  const text = formatter.format(date);
  // Bazı telefonlar Arapçada doğu rakamı (٠–٩) yazar; uygulamanın geri kalanıyla aynı rakamlar kullanılır.
  return currentLanguage() === 'ar' ? text.replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660)) : text;
}
const turkish = () => currentLanguage() === 'tr';
/** "18日" / "18일" ekleyen diller: gün aralığında ay başta gelir ("3月14日–18日"). */
const dayMark = () => ({ ja: '日', zh: '日', ko: '일' } as Record<string, string>)[currentLanguage()];

/** "14 Mar" */
export function shortDate(date: Date) {
  return turkish() ? base.shortDate(date) : format(date, { day: 'numeric', month: 'short' });
}

/** "Cum". Arapçanın kısa gün adı yok ("الجمعة"); tanımlık atılınca takvimlerdeki kısa biçim kalır ("جمعة"). */
export function weekday(date: Date) {
  return turkish() ? base.weekday(date) : format(date, { weekday: 'short' }).replace(/^\u0627\u0644/, '');
}

/** Haftanın gününün kısa adı (0 = Pazar). */
export function weekdayName(day: number) {
  return weekday(new Date(2026, 0, 4 + day));
}

/** "14 Mart" */
export function longDate(date: Date, year = false) {
  return format(date, year ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
}

const turkishMonths = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** Metin olarak yazılmış Türkçe tarih ("28 Aralık 2026"), seçili dilde; Türkçede olduğu gibi. */
export function writtenDate(text: string) {
  const [day, month, year] = text.split(' '), index = turkishMonths.indexOf(month);
  return currentLanguage() === 'tr' || index < 0 ? text : longDate(new Date(Number(year), index, Number(day)), true);
}

/** "09:41" */
export function clock(date: Date) {
  // Arapça biçim "09:41 ص" yazar; varış saatleri 24 saatlik olduğundan hepsi öyle.
  if (currentLanguage() === 'ar') return [date.getHours(), date.getMinutes()].map((value) => String(value).padStart(2, '0')).join(':');
  return format(date, { hour: '2-digit', minute: '2-digit' });
}

/** "14–18 Mar", "28 Mar – 2 Nis" ya da yıllı tarih aralığı. */
export function dateRange(start: Date, dayCount: number, includeYear = false) {
  if (turkish()) return base.dateRange(start, dayCount, includeYear);
  const end = base.addDays(start, Math.max(0, dayCount - 1));
  const withYear = (date: Date) => format(date, { day: 'numeric', month: 'short', year: 'numeric' });
  if (start.getFullYear() !== end.getFullYear()) return withYear(start) + ' – ' + withYear(end);
  const last = includeYear ? withYear(end) : shortDate(end);
  if (dayCount <= 1) return last;
  if (start.getMonth() !== end.getMonth()) return shortDate(start) + ' – ' + last;
  if (dayMark()) return (includeYear ? withYear(start) : shortDate(start)) + '–' + end.getDate() + dayMark();
  return start.getDate() + (currentLanguage() === 'de' ? '.–' : '–') + last;
}

/** Geri sayım etiketi. `until`: başlangıca kalan gün (widget önündeki günlerin etiketini de önceden yazar). */
export function countdownLabel(start: Date, dayCount: number, until = base.daysFromToday(start)) {
  if (until > 1) return tn('{n} gün kaldı', until);
  if (until === 1) return t('Yarın başlıyor');
  if (until === 0) return t('Bugün başlıyor');
  if (-until < dayCount) return t('Yolculuktasın · {n}. gün', { n: 1 - until });
  return t('Tamamlandı');
}
