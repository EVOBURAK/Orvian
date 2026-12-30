/*
 * SPONSORLUK VE GELİR (30 Aralık 2026). Yönetim konsolundan yönetilir (moderation.js çağırır), uygulama yalnız okur ve sayar.
 *  - sponsor_extras: haritadaki işletmenin paketi (1 Standart · 2 Öne çıkan · 3 Vitrin), kampanyası, kupon kodu, başlangıcı.
 *  - campaign_plans: banner reklamın yayın yeri ve tarihleri. Satırı olmayan reklam eskisi gibi süresiz, Keşfet ve Geziler'de.
 *  - sponsor_stats: gün + içerik + olay başına yalnız SAYI. Kim olduğu, nerede olduğu ve cihazı yazılmaz.
 *  - sponsor_deals: gelir defteri · sponsor_leads: işletme başvuruları · partner_links: ortaklık bağlantıları.
 */
export const EVENTS = ['view', 'open', 'route', 'web', 'call', 'code'];
export const SLOTS = ['discover', 'trips', 'feed'];
export const PARTNERS = ['stay', 'tour', 'car', 'insurance', 'esim', 'ticket'];
const DAY = 86_400_000;
/** Türkiye saatiyle gün numarası. */
export const dayOf = (at) => Math.floor((at + 10_800_000) / DAY);

const httpsUrl = (value) => {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && String(value).length <= 1024 ? u.href : null; } catch { return null; }
};

/** Uygulamanın kullandığı herkese açık uçlar; bu dosyanın değilse undefined. */
export async function sponsorRoute(request, db, { json, fail, newId, cleanText, clean, limit }) {
  const { pathname: path, searchParams } = new URL(request.url), now = Date.now(), post = request.method === 'POST';
  const stmt = (sql, ...values) => db.prepare(sql).bind(...values);
  if (path === '/v1/partners' && !post) {
    const { results } = await stmt('SELECT kind,title,url FROM partner_links WHERE active=1').all();
    return json({ partners: results });
  }
  // Görülme ve dokunma sayıları: gövdede yalnız içerik kimliği, olay ve adet var; adres ya da hesap satıra yazılmaz.
  if (path === '/v1/sponsor-events' && post) {
    if (await limit('sponsor-events', 30, 600_000)) return fail(429, 'Çok fazla istek.');
    const body = await request.json().catch(() => null), items = Array.isArray(body?.items) ? body.items.slice(0, 40) : [];
    const sum = new Map();
    for (const item of items) {
      const n = Number(item?.n ?? 1);
      if (!/^(ad|place|partner|biz):[a-zA-Z0-9]{1,40}$/.test(item?.t) || !EVENTS.includes(item?.e) || !Number.isInteger(n) || n < 1) continue;
      const key = item.t + '|' + item.e;
      sum.set(key, Math.min(5, (sum.get(key) ?? 0) + n));
    }
    if (sum.size) await db.batch([...sum].map(([key, n]) => {
      const [target, event] = key.split('|'), id = target.slice(target.indexOf(':') + 1);
      const table = target.startsWith('ad:') ? 'campaigns WHERE id' : target.startsWith('place:') ? 'sponsored_places WHERE id'
        : target.startsWith('biz:') ? "business_accounts WHERE status='approved' AND member" : 'partner_links WHERE kind';
      return stmt(`INSERT INTO sponsor_stats(day,target,event,n) SELECT ?1,?2,?3,?4 WHERE EXISTS(SELECT 1 FROM ${table}=?5)
        ON CONFLICT(day,target,event) DO UPDATE SET n=n+excluded.n`, dayOf(now), target, event, n, id);
    }));
    return json({ ok: true });
  }
  // İşletme başvurusu: adı, iletişimi ve isteği. Yalnız yönetim konsolunda görünür; işlem bitince silinir.
  if (path === '/v1/sponsor-leads' && post) {
    if (await limit('sponsor-leads', 3, DAY)) return fail(429, 'Bugün için yeterince başvuru gönderdin. Yarın tekrar dene.');
    const body = await request.json().catch(() => null);
    const name = cleanText(body?.name, 80), contact = cleanText(body?.contact, 120), city = cleanText(body?.city, 60) || null, note = cleanText(body?.note, 500) || null;
    if (!name || !contact || !(/@.+\./.test(contact) || contact.replace(/\D/g, '').length >= 10)) return fail(400, 'İşletmenin adını ve sana ulaşabileceğimiz telefon ya da e-postayı yaz.');
    if (clean && !(clean(name) && clean(note ?? ''))) return fail(400, 'Bu metin yayın kurallarına uymuyor.');
    const tier = [1, 2, 3].includes(body.tier) ? body.tier : 1;
    await db.batch([stmt('INSERT INTO sponsor_leads(id,name,contact,city,tier,note,created_at) VALUES(?,?,?,?,?,?,?)', newId(), name, contact, city, tier, note, now),
      stmt('DELETE FROM sponsor_leads WHERE created_at<?', now - 180 * DAY)]);
    return json({ ok: true });
  }
  return undefined;
}

const months = (now, count) => Array.from({ length: count }, (_, i) => { const d = new Date(now + 10_800_000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - count + 1 + i, 1)).toISOString().slice(0, 7); });

/** Konsolun okuma uçları; bilinmeyen işlemde undefined. */
export async function sponsorConsoleRead(action, url, db, { json, rows }) {
  const now = Date.now(), stmt = (sql, ...values) => db.prepare(sql).bind(...values);
  if (action === 'deals') return rows(`SELECT 'deal:'||id target,id,customer title,contact,package,price,paid_at,starts_at,ends_at,linked,note,created_at FROM sponsor_deals ORDER BY paid_at>0,ends_at,created_at DESC`);
  if (action === 'leads') return rows(`SELECT 'lead:'||id target,id,name title,contact,city,tier,note text,created_at FROM sponsor_leads ORDER BY created_at DESC`);
  if (action === 'partners') return json({ rows: (await stmt(`SELECT 'partner:'||kind target,kind,title,url,active,updated_at created_at,
    (SELECT coalesce(sum(n),0) FROM sponsor_stats WHERE target='partner:'||kind AND event='web' AND day>=?) clicks FROM partner_links ORDER BY kind`, dayOf(now) - 29).all()).results });
  // Bir içeriğin raporu: gün gün görülme ve dokunmalar.
  if (action === 'stats') {
    const days = Math.max(7, Math.min(365, Number(url.searchParams.get('days')) || 30)), first = dayOf(now) - days + 1;
    const { results } = await stmt('SELECT day,event,n FROM sponsor_stats WHERE target=? AND day>=?', String(url.searchParams.get('target')), first).all();
    const series = Object.fromEntries(EVENTS.map((event) => [event, Array(days).fill(0)]));
    for (const row of results) if (series[row.event]) series[row.event][row.day - first] = row.n;
    return json({ days, from: first * DAY - 10_800_000, series });
  }
  // Panelin açılış ekranı. Gönderi konumları yarım dereceye yuvarlanır, özel mesajların yalnız sayısı okunur.
  if (action === 'dashboard') {
    const days = [14, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 14;
    const first = dayOf(now) - days + 1, from = first * DAY - 10_800_000, before = from - days * DAY;
    const day = '(created_at+10800000)/86400000', count = (table, where = '') => `(SELECT count(*) FROM ${table}${where && ' WHERE ' + where})`;
    const all = (sql, ...values) => stmt(sql, ...values);
    const [counts, users, posts, messages, comments, hours, devices, logins, spots, top, fresh, sponsors, money, soon] = (await db.batch([
      all(`SELECT ${count('users')} users,${count('users', 'created_at>=?1')} users_now,${count('users', 'created_at>=?2 AND created_at<?1')} users_before,
        ${count('users', 'seen_at>=?3')} active_day,${count('users', 'seen_at>=?4')} active_week,${count('users', 'seen_at>=?5')} active_month,
        ${count('posts')} posts,${count('posts', 'created_at>=?1')} posts_now,${count('posts', 'created_at>=?2 AND created_at<?1')} posts_before,
        ${count('direct_messages', 'created_at>=?1')} messages_now,${count('direct_messages', 'created_at>=?2 AND created_at<?1')} messages_before,
        ${count('comments', 'created_at>=?1')} comments_now,${count('likes', 'created_at>=?1')} likes_now,${count('friendships', "status='accepted'")} friends,
        (SELECT count(DISTINCT target) FROM flags) flags,${count('business_accounts', "status='pending'")} business,${count('journey_cards', 'approved=0 AND reports<1000000')} waiting,${count('suspended_accounts')} suspended,
        ${count('campaigns')} ads,${count('sponsored_places', 'ends_at=0 OR ends_at>?6')} places,${count('sponsored_places', 'ends_at BETWEEN ?6 AND ?7')} places_ending,
        ${count('sponsor_leads')} leads,${count('plus_members', 'max(until,gift)>?6')} plus,${count('road_reports', 'expires_at>?6')} road,${count('shared_trips')} trips,
        (SELECT coalesce(sum(size),0) FROM media) media_bytes`, from, before, now - DAY, now - 7 * DAY, now - 30 * DAY, now, now + 7 * DAY),
      ...['users', 'posts', 'direct_messages', 'comments'].map((table) => all(`SELECT ${day} day,count(*) n FROM ${table} WHERE created_at>=? GROUP BY 1`, from)),
      all(`SELECT (at+10800000)/86400000%7 d,(at+10800000)/3600000%24 h,count(*) n FROM (SELECT created_at at FROM posts WHERE created_at>=?1 UNION ALL SELECT created_at FROM comments WHERE created_at>=?1
        UNION ALL SELECT created_at FROM direct_messages WHERE created_at>=?1 UNION ALL SELECT created_at FROM likes WHERE created_at>=?1) GROUP BY 1,2`, from),
      all("SELECT coalesce(platform,'?') name,count(DISTINCT user) n FROM push_tokens GROUP BY 1"),
      all("SELECT provider name,count(*) n FROM identities GROUP BY 1 UNION ALL SELECT 'email',count(*) FROM email_logins WHERE verified=1"),
      all("SELECT round(lat*2)/2 lat,round(lon*2)/2 lon,count(*) n FROM posts WHERE visibility='public' AND lat IS NOT NULL GROUP BY 1,2 LIMIT 400"),
      all(`SELECT 'post:'||p.id target,p.title,p.text,u.handle,(SELECT count(*) FROM likes WHERE post=p.id) likes,(SELECT count(*) FROM comments WHERE post=p.id) comments
        FROM posts p JOIN users u ON u.id=p.author WHERE p.visibility='public' AND p.created_at>=? ORDER BY likes+2*comments DESC,p.created_at DESC LIMIT 5`, from),
      all('SELECT id member,name,handle,avatar media,created_at FROM users ORDER BY created_at DESC LIMIT 6'),
      all(`SELECT s.target,coalesce(c.title,p.name,l.title) title,sum(CASE event WHEN 'view' THEN n ELSE 0 END) views,sum(CASE event WHEN 'view' THEN 0 ELSE n END) taps FROM sponsor_stats s
        LEFT JOIN campaigns c ON s.target='ad:'||c.id LEFT JOIN sponsored_places p ON s.target='place:'||p.id LEFT JOIN partner_links l ON s.target='partner:'||l.kind
        WHERE day>=? AND coalesce(c.title,p.name,l.title) IS NOT NULL GROUP BY 1 ORDER BY taps DESC,views DESC LIMIT 6`, first),
      all("SELECT strftime('%Y-%m',(paid_at+10800000)/1000,'unixepoch') month,sum(price) total FROM sponsor_deals WHERE paid_at>0 GROUP BY 1"),
      all("SELECT 'deal:'||id target,customer title,price,paid_at,ends_at FROM sponsor_deals WHERE paid_at=0 OR ends_at BETWEEN ?1 AND ?2 ORDER BY paid_at>0,ends_at LIMIT 6", now, now + 30 * DAY),
    ])).map(({ results }) => results);
    const places = (await stmt('SELECT name,lat,lon FROM sponsored_places WHERE ends_at=0 OR ends_at>? LIMIT 300', now).all()).results;
    const spread = (list) => { const out = Array(days).fill(0); for (const row of list) if (out[Math.floor(row.day) - first] !== undefined) out[Math.floor(row.day) - first] = row.n; return out; };
    const names = months(now, 6), owed = (await stmt('SELECT coalesce(sum(price),0) total FROM sponsor_deals WHERE paid_at=0').first())?.total ?? 0;
    return json({ days, from, counts: counts[0], series: { users: spread(users), posts: spread(posts), messages: spread(messages), comments: spread(comments) },
      // 1 Ocak 1970 perşembe: 0 = pazartesi olsun diye 3 gün kaydırılır.
      hours: hours.map(({ d, h, n }) => [(d + 3) % 7, h, n]), devices, logins, spots, places, top, fresh, sponsors, soon,
      money: { months: names, totals: names.map((name) => money.find((row) => row.month === name)?.total ?? 0), owed } });
  }
  return undefined;
}

/** Konsolun yazma uçları; bilinmeyen işlemde undefined. */
export async function sponsorConsoleWrite(action, body, db, { json, fail, newId, cleanText, log }) {
  const now = Date.now(), stmt = (sql, ...values) => db.prepare(sql).bind(...values);
  const id = /^[a-zA-Z0-9]{1,40}$/.test(body?.id) ? body.id : undefined, time = (value) => Number.isSafeInteger(value) && value > 0 ? value : 0;
  if (action === 'save-deal') {
    const customer = cleanText(body.customer, 80), price = body.price;
    if (!customer || !Number.isSafeInteger(price) || price < 0 || price > 999_999_999) return fail(400, 'Müşteri adını ve tutarı kontrol edin.');
    const values = [customer, cleanText(body.contact, 120) || null, cleanText(body.package, 60) || null, price, time(body.paidAt), time(body.startsAt), time(body.endsAt),
      /^(ad|place):[a-zA-Z0-9]{1,40}$/.test(body.linked) ? body.linked : null, cleanText(body.note, 300) || null];
    const deal = id ?? newId();
    const done = id ? await stmt('UPDATE sponsor_deals SET customer=?,contact=?,package=?,price=?,paid_at=?,starts_at=?,ends_at=?,linked=?,note=? WHERE id=?', ...values, id).run()
      : await stmt('INSERT INTO sponsor_deals(customer,contact,package,price,paid_at,starts_at,ends_at,linked,note,id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ...values, deal, now).run();
    if (!done.meta.changes) return fail(404, 'Kayıt bulunamadı. Listeyi yenileyin.');
    await log('deal:' + deal, customer + ' ' + (price / 100).toFixed(2) + ' TL').run();
    return json({ ok: true, id: deal });
  }
  if ((action === 'delete-deal' || action === 'close-lead') && id) {
    await db.batch([stmt(action === 'delete-deal' ? 'DELETE FROM sponsor_deals WHERE id=?' : 'DELETE FROM sponsor_leads WHERE id=?', id), log((action === 'delete-deal' ? 'deal:' : 'lead:') + id)]);
    return json({ ok: true });
  }
  if (action === 'save-partner') {
    const title = cleanText(body.title, 40), url = httpsUrl(body.url);
    if (!PARTNERS.includes(body.kind) || !title || !url) return fail(400, 'Türü, adı ve https:// ile başlayan bağlantıyı kontrol edin.');
    // Adresteki {sehir}, {enlem}, {boylam} uygulamada doldurulur; URL çözümleyici süslü ayraçları kodladığı için ham metin saklanır.
    await db.batch([stmt('INSERT INTO partner_links(kind,title,url,active,updated_at) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(kind) DO UPDATE SET title=?2,url=?3,active=?4,updated_at=?5',
      body.kind, title, String(body.url).trim(), Number(body.active !== false), now), log('partner:' + body.kind, title)]);
    return json({ ok: true });
  }
  if (action === 'delete-partner' && PARTNERS.includes(body?.kind)) {
    await db.batch([stmt('DELETE FROM partner_links WHERE kind=?', body.kind), log('partner:' + body.kind)]);
    return json({ ok: true });
  }
  return undefined;
}

/** İşletmenin paketi ve kampanyası: `publish-place` ile birlikte yazılır. Hata metni ya da hazır satır döner. */
export function placeExtras(db, body, cleanText) {
  const tier = body.tier ?? 1, offer = cleanText(body.offer, 80) || null, code = cleanText(body.code, 24) || null, startsAt = Number(body.startsAt) || 0;
  if (![1, 2, 3].includes(tier)) return { error: 'Paket geçersiz.' };
  if (code && !/^[A-Za-z0-9ÇĞİÖŞÜçğıöşü-]{2,24}$/.test(code)) return { error: 'Kupon kodunda yalnız harf, rakam ve tire olabilir.' };
  if (code && !offer) return { error: 'Kupon kodunun ne kazandırdığını kampanya alanına yazın.' };
  return { write: (id) => db.prepare('INSERT INTO sponsor_extras(id,tier,offer,code,starts_at) SELECT ?1,?2,?3,?4,?5 WHERE EXISTS(SELECT 1 FROM sponsored_places WHERE id=?1) ON CONFLICT(id) DO UPDATE SET tier=?2,offer=?3,code=?4,starts_at=?5')
    .bind(id, tier, offer, code, startsAt) };
}

export function campaignPlan(db, body) {
  const slots = Array.isArray(body.slots) && body.slots.length ? SLOTS.filter((slot) => body.slots.includes(slot)) : ['discover', 'trips'];
  const startsAt = Number(body.startsAt) || 0, endsAt = Number(body.endsAt) || 0;
  if (!slots.length) return { error: 'Yayın yeri geçersiz.' };
  if (endsAt && endsAt <= Math.max(Date.now(), startsAt)) return { error: 'Bitiş tarihi geçmiş.' };
  return { write: (id) => db.prepare('INSERT INTO campaign_plans(id,slots,starts_at,ends_at) SELECT ?1,?2,?3,?4 WHERE EXISTS(SELECT 1 FROM campaigns WHERE id=?1) ON CONFLICT(id) DO UPDATE SET slots=?2,starts_at=?3,ends_at=?4')
    .bind(id, slots.join(','), startsAt, endsAt) };
}
