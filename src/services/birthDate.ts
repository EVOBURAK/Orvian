/** Doğum tarihi girişi ve yaş hesabı (components/account/AgeGate). Tarih hiçbir yere yazılmaz. */
export type BirthDate = { day: number; month: number; year: number };

/** Yazarken noktaları kendisi koyar: "12051998" → "12.05.1998". `previous` silerken noktanın geri gelmesini önler. */
export function formatBirthDate(value: string, previous = '') {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  const removing = value.length < previous.length;
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean);
  const text = parts.join('.');
  return !removing && (digits.length === 2 || digits.length === 4) ? text + '.' : text;
}

export function parseBirthDate(text: string, today = new Date()): BirthDate | undefined {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
  if (!match) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
  return year >= today.getFullYear() - 120 && date <= today ? { day, month, year } : undefined;
}

export function ageOn(birth: BirthDate, today: Date) {
  const passed = today.getMonth() + 1 > birth.month || (today.getMonth() + 1 === birth.month && today.getDate() >= birth.day);
  return today.getFullYear() - birth.year - (passed ? 0 : 1);
}
