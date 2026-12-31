export type Budget = { total: string; transport: string; stays: string; people: number };
export const blankBudget: Budget = { total: '', transport: '', stays: '', people: 1 };

// Accept local decimal keyboards, including Arabic digits. Never round an
// invalid paste into an unexpectedly large amount.
export function moneyInput(raw: string) {
  const value = raw.trim().replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) % 16)).replace(/[٫.]/g, ',');
  return /^\d{0,8}(,\d{0,2})?$/.test(value) ? value : undefined;
}

export function tripBudget(data: Budget, days: number) {
  const cents = (raw: string) => {
    const [whole, part = ''] = (moneyInput(raw) ?? '').split(',');
    return Number(whole) * 100 + Number(part.padEnd(2, '0'));
  };
  const left = cents(data.total) - cents(data.transport) - cents(data.stays);
  const daily = Math.floor(Math.max(0, left) / (Math.max(1, days) * Math.max(1, data.people)));
  return { left: left / 100, daily: daily / 100 };
}

export function packingHints(date: string, days: number, hiking: boolean) {
  const month = Number(date.slice(5, 7));
  const items = ['Kimlik', 'Şarj aleti', 'Su şişesi'];
  if (days > 1) items.push('Yedek kıyafet');
  if (days >= 4) items.push('Taşınabilir şarj cihazı');
  if (hiking) items.push('Yürüyüş ayakkabısı');
  if (month >= 5 && month <= 9) items.push('Güneş kremi');
  else if (month >= 1 && month <= 12) items.push('Yağmurluk');
  return items;
}
