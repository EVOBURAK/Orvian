/*
 * GÜNÜN AKARYAKIT FİYATI (1 Ocak 2027): GET /v1/fuel-prices
 *   → { date: "2027-01-01", prices: { benzin, dizel, lpg }, week?: { benzin, dizel, lpg }, source: "EPDK" } (₺/L)
 * Kaynak EPDK'nın herkese açık günlük bayi satış fiyatı bültenleridir (epdk.gov.tr › Web Servisler): akaryakıt ve LPG ayrı uçlar.
 * - Uçlar GET isteğinin gövdesinde tarih bekliyor. `fetch` gövdeli GET göndermediği için istek düz soketle yazılır.
 * - Kapı dakikada birkaç istekten sonra 429 veriyor: fiyat burada saklanır, telefonlar EPDK'ya hiç gitmez.
 * - Kişiye ait hiçbir şey gelmez ve yazılmaz.
 */
const HOST = 'apigateway.epdk.gov.tr';
const HOUR = 3_600_000;
const EVERY = 3 * HOUR;
const KEEP_DAYS = 60;
const TIMEOUT_MS = 12_000;
/** Akla uygun aralık (₺/L): bozuk bir bülten kimsenin yol masrafını bozmasın. */
const RANGE = { benzin: [15, 500], dizel: [15, 500], lpg: [5, 400] };
const NAMES = { 'Kurşunsuz Benzin 95 Oktan': 'benzin', Motorin: 'dizel', Otogaz: 'lpg' };

/** Türkiye'nin günü: "2027-01-01" (UTC+3, yaz saati yok). */
export const turkishDay = (ms) => new Date(ms + 3 * HOUR).toISOString().slice(0, 10);
const reportDate = (day) => day.split('-').reverse().join('.');

/** Bültendeki satırlardan litre fiyatları. */
export function pricesFrom(...reports) {
  const out = {};
  for (const row of reports.flatMap((report) => (Array.isArray(report?.data) ? report.data : []))) {
    const fuel = NAMES[row?.['Yakıt']];
    const price = Math.round(Number(row?.Fiyat) * 100) / 100;
    if (fuel && row['Ölçü Birimi'] === 'Litre' && price >= RANGE[fuel][0] && price <= RANGE[fuel][1]) out[fuel] = price;
  }
  return out;
}

/** Ham HTTP/1.1 yanıtından JSON. */
export function readResponse(bytes) {
  const text = new TextDecoder('latin1').decode(bytes);
  const split = text.indexOf('\r\n\r\n');
  const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(text)?.[1]);
  if (split < 0 || status !== 200) throw new Error('EPDK ' + (status || 'yanıt yok'));
  let body = bytes.subarray(split + 4);
  if (/\r\ntransfer-encoding:\s*chunked/i.test(text.slice(0, split))) {
    const parts = [];
    for (let at = 0; ;) {
      let end = at;
      while (end < body.length && body[end] !== 13) end += 1;
      const size = Number.parseInt(new TextDecoder('latin1').decode(body.subarray(at, end)), 16);
      if (!(size > 0)) break;
      parts.push(body.subarray(end + 2, end + 2 + size));
      at = end + 4 + size;
    }
    const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    parts.reduce((at, part) => { joined.set(part, at); return at + part.length; }, 0);
    body = joined;
  }
  return JSON.parse(new TextDecoder().decode(body));
}

async function gateway(path, day) {
  const { connect } = await import('cloudflare:sockets');
  const encoder = new TextEncoder();
  const body = encoder.encode(JSON.stringify({ raporTarihi: reportDate(day) }));
  const socket = connect({ hostname: HOST, port: 443 }, { secureTransport: 'on', allowHalfOpen: false });
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const writer = socket.writable.getWriter();
        await writer.write(encoder.encode('GET /' + path + ' HTTP/1.1\r\nHost: ' + HOST + '\r\nUser-Agent: fuel-price-cache/1.0\r\nAccept: application/json\r\n'
          + 'Content-Type: application/json\r\nContent-Length: ' + body.length + '\r\nConnection: close\r\n\r\n'));
        await writer.write(body);
        const parts = [];
        let size = 0;
        for (const reader = socket.readable.getReader(); ;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 200_000) throw new Error('EPDK yanıtı çok büyük');
          parts.push(value);
        }
        const bytes = new Uint8Array(size);
        parts.reduce((at, part) => { bytes.set(part, at); return at + part.length; }, 0);
        return readResponse(bytes);
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('EPDK zaman aşımı')), TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
    void socket.close().catch(() => undefined);
  }
}

const REPORTS = [{ path: 'petrolBayiSatisFiyatBulten', fuels: ['benzin', 'dizel'] }, { path: 'lpgBayiSatisFiyatBultenGunluk', fuels: ['lpg'] }];
/** Peş peşe istekte kapı 429 veriyor: iki istek arasında beklenir. */
const PAUSE_MS = 4_000;

/** Akaryakıt ve LPG bültenlerini alır; bugünkü henüz yayımlanmadıysa o bültenin dünküsü yazılır. En az biri geldiyse true. */
export async function refreshFuel(env, now, ask = gateway, reports = REPORTS) {
  let found = false, asked = 0;
  for (const { path } of reports) {
    for (const day of [turkishDay(now), turkishDay(now - 24 * HOUR)]) {
      if (asked++ && ask === gateway) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      const report = await ask(path, day).catch((error) => { console.error('yakıt', path, String(error).slice(0, 120)); return null; });
      const { benzin = null, dizel = null, lpg = null } = pricesFrom(report);
      if (benzin === null && dizel === null && lpg === null) continue;
      await env.DB.prepare('INSERT INTO fuel_prices (day, benzin, dizel, lpg, checked_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(day) DO UPDATE SET '
        + 'benzin = COALESCE(excluded.benzin, benzin), dizel = COALESCE(excluded.dizel, dizel), lpg = COALESCE(excluded.lpg, lpg), checked_at = excluded.checked_at')
        .bind(day, benzin, dizel, lpg, now).run();
      found = true;
      break;
    }
  }
  if (found) await env.DB.prepare('DELETE FROM fuel_prices WHERE day < ?1').bind(turkishDay(now - KEEP_DAYS * 24 * HOUR)).run();
  return found;
}

/** Zamanlanmış iş: üç saatte bir (EPDK bülteni gün içinde de değişebiliyor); hiç fiyatı olmayan yakıt her turda (yarım saat) yeniden sorulur. */
export async function fuelTick(env, now, ask) {
  const last = await env.DB.prepare('SELECT MAX(checked_at) AS at FROM fuel_prices').first();
  if (now - (last?.at ?? 0) >= EVERY) { await refreshFuel(env, now, ask); return; }
  const { prices } = await latest(env.DB, turkishDay(now));
  const missing = REPORTS.filter(({ fuels }) => fuels.some((fuel) => prices[fuel] === undefined));
  if (missing.length) await refreshFuel(env, now, ask, missing);
}

/** Her yakıtın en yeni fiyatı: bir bülten eksik geldiyse o yakıtta bir önceki gün. */
const latest = async (db, until) => {
  const { results } = await db.prepare('SELECT day, benzin, dizel, lpg FROM fuel_prices WHERE day <= ?1 ORDER BY day DESC LIMIT 5').bind(until).all();
  const prices = {};
  for (const row of results) for (const fuel of Object.keys(RANGE)) if (row[fuel] !== null) prices[fuel] ??= row[fuel];
  return { day: results[0]?.day, prices };
};

export async function fuelRoute(env, { json, fail, limited }, now = Date.now(), ask) {
  let found = await latest(env.DB, turkishDay(now));
  // Hiç kayıt yoksa (ilk açılış) zamanlanmış işi bekletmeyelim; on dakikada bir denenir.
  if (!found.day && !await limited(env, 'fuel-first', 'all', 1, 600_000)) {
    await refreshFuel(env, now, ask);
    found = await latest(env.DB, turkishDay(now));
  }
  // On günden eski fiyat "güncel" diye gösterilmez.
  if (!found.day || found.day < turkishDay(now - 10 * 24 * HOUR)) return fail(503, 'Yakıt fiyatı şu an alınamıyor.');
  const before = await latest(env.DB, turkishDay(now - 7 * 24 * HOUR));
  const answer = json({ date: found.day, source: 'EPDK', prices: found.prices, ...(before.day && { week: before.prices }) });
  answer.headers.set('Cache-Control', 'public, max-age=1800');
  return answer;
}
