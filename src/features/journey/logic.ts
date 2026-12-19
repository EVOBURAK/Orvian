/** All money crossing the storage boundary is integer kuruş. */
export function cents(input: string) {
  const value = input.trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  return Math.round(Number(value) * 100);
}
export function lira(value: number) {
  return (value / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' ₺';
}
export type Expense = { payer: string; amount: number; title: string };
export function settle(names: string[], rows: Expense[]) {
  const people = [...new Set(names)].sort();
  if (!people.length) return [];
  const paid = new Map<string, number>(people.map((n) => [n, 0]));
  let sum = 0;
  for (const row of rows) {
    if (!paid.has(row.payer) || !Number.isSafeInteger(row.amount) || row.amount <= 0) throw Error('Geçersiz ödeme');
    paid.set(row.payer, paid.get(row.payer)! + row.amount);
    sum += row.amount;
  }
  const net = people.map((name, i) => ({
    name,
    value: paid.get(name)! - Math.floor(sum / people.length) - Number(i < sum % people.length),
  }));
  const receive = net.filter((n) => n.value > 0);
  const result: { from: string; to: string; amount: number }[] = [];
  let i = 0;
  for (const debtor of net) {
    while (debtor.value < 0) {
      const creditor = receive[i];
      const amount = Math.min(-debtor.value, creditor.value);
      result.push({ from: debtor.name, to: creditor.name, amount });
      debtor.value += amount;
      creditor.value -= amount;
      if (!creditor.value) i++;
    }
  }
  return result;
}

// Unknown or conditional OSM schedules stay unknown. Only Turkish destinations use UTC+3.
export function openInTurkey(hours?: string, date = new Date()): boolean | undefined {
  if (!hours) return;
  if (hours === '24/7') return true;
  const local = new Date(date.getTime() + 10800000);
  const day = local.getUTCDay(),
    now = local.getUTCHours() * 60 + local.getUTCMinutes();
  const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  let open = false;
  for (const part of hours.split(';')) {
    const match =
      /^(?:(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))? )?(off|(\d\d):([0-5]\d)-(\d\d):([0-5]\d))$/.exec(
        part.trim(),
      );
    if (!match) return;
    const start = days.indexOf(match[1]),
      end = days.indexOf(match[2] ?? match[1]);
    const applies = (d: number) => start < 0 || (d - start + 7) % 7 <= (end - start + 7) % 7;
    if (match[3] === 'off') {
      if (applies(day)) open = false;
      continue;
    }
    const a = +match[4] * 60 + +match[5],
      b = +match[6] * 60 + +match[7];
    if (a >= 1440 || b > 1440 || a === b) return;
    if (a < b ? applies(day) && now >= a && now < b : (applies(day) && now >= a) || (applies(day + 6) && now < b))
      open = true;
  }
  return open;
}
