import { storeEnabled, subscriber, customerId, plusExpiry, hasRoute } from './journeyStore.js';
const text = (v, max = 100) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const validPoint = (p) =>
  Number.isFinite(p?.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p?.lon) && Math.abs(p.lon) <= 180;
const absentBlock = 'NOT EXISTS (SELECT 1 FROM blocks WHERE (user=?1 AND blocked=?2) OR (user=?2 AND blocked=?1))';
const friendSql =
  "SELECT 1 FROM friendships WHERE status='accepted' AND a=min(?1,?2) AND b=max(?1,?2) AND " +
  absentBlock +
  ' AND NOT EXISTS (SELECT 1 FROM suspended_accounts WHERE member=?2)';
const visible =
  "(approved=1 OR owner=?1) AND reports<3 AND NOT EXISTS (SELECT 1 FROM blocks WHERE (user=?1 AND blocked=c.owner) OR (user=c.owner AND blocked=?1)) AND NOT EXISTS(SELECT 1 FROM suspended_accounts WHERE member=c.owner) AND NOT EXISTS(SELECT 1 FROM flags WHERE target='journey:'||c.id AND reporter=?1)";
const kinds = ['route', 'event', 'guide', 'club', 'video', 'shop', 'coupon', 'booking'];
const economy = ['shop', 'coupon', 'booking'];
const cleanStop = (p) => (validPoint(p) && text(p.name) ? { name: text(p.name), lat: p.lat, lon: p.lon } : null);
function payload(kind, body) {
  if (kind === 'route') {
    const days = body.days;
    if (!Array.isArray(days) || !days.length || days.length > 30) return;
    const clean = days.map((d) => (Array.isArray(d) ? d.slice(0, 24).map(cleanStop).filter(Boolean) : []));
    if (!clean.flat().length) return;
    return { days: clean };
  }
  if (kind === 'booking') {
    try {
      const link = new URL(body.url);
      if (link.protocol !== 'https:' || link.username || link.password || link.href.length > 512) return;
      return { url: link.href };
    } catch {
      return;
    }
  }
  if (kind === 'coupon') return text(body.code, 40) ? { code: text(body.code, 40) } : undefined;
  if (kind === 'event')
    return Number.isSafeInteger(body.starts) && body.starts > Date.now() ? { starts: body.starts } : undefined;
  if (kind === 'video') {
    if (
      !['video/mp4', 'video/webm', 'video/quicktime'].includes(body.mime) ||
      typeof body.data !== 'string' ||
      body.data.length > 5600000 ||
      !body.data.match(/^[A-Za-z0-9+/]+=*$/)
    )
      return;
    const head = atob(body.data.slice(0, 24));
    if (body.mime === 'video/webm' ? !head.startsWith('\x1a\x45\xdf\xa3') : head.slice(4, 8) !== 'ftyp') return;
    return { mime: body.mime };
  }
  return {};
}
export async function journey(request, env, { me, segments, method, now }, { fail, json, limited, readBody, newId }) {
  const db = env.DB,
    id = me.id,
    [, , op, item] = segments;
  const q = (sql, ...values) => db.prepare(sql).bind(...values);
  const bad = () => fail(400, 'Bilgileri kontrol et.'),
    denied = () => fail(403, 'Bu işlem için yetkin yok.');
  const get = method === 'GET',
    post = method === 'POST',
    del = method === 'DELETE';
  const sandbox = env.JOURNEY_TEST === '1';
  const query = new URL(request.url).searchParams;
  if (!get && (await limited(env, 'journey-write', id, 32, 60000))) return fail(429, 'Biraz bekleyip tekrar dene.');
  let b = {};
  if (post) {
    try {
      b = await readBody(request, op === 'upload' ? 5700000 : 48000);
    } catch {
      return bad();
    }
    if (!b || typeof b !== 'object') return bad();
  }
  if (op === 'customer' && get) {
    return json({ alias: storeEnabled(env) ? await customerId(db, id) : null });
  }
  if (op === 'location') {
    // A revoked session never gets recreated by a delayed GPS update.
    if (del && item) {
      await q('DELETE FROM journey_shares WHERE sender=? AND id=?', id, item).run();
      return json({ ok: true });
    }
    if (get) {
      const rows = await q(
        "SELECT s.sender,s.lat,s.lon,s.updated,s.expires,u.name FROM journey_shares s JOIN users u ON u.id=s.sender JOIN friendships f ON f.a=min(s.sender,s.recipient) AND f.b=max(s.sender,s.recipient) AND f.status='accepted' WHERE s.recipient=?1 AND s.expires>?2 AND s.updated>?3 AND NOT EXISTS (SELECT 1 FROM blocks WHERE (user=?1 AND blocked=s.sender) OR (blocked=?1 AND user=s.sender)) AND NOT EXISTS(SELECT 1 FROM suspended_accounts WHERE member=s.sender)",
        id,
        now,
        now - 90000,
      ).all();
      return json({ rows: rows.results });
    }
    if (!post || !(await q(friendSql, id, text(b.recipient)).first())) return denied();
    if (!item) {
      const key = newId(),
        expires = now + 900000;
      await q(
        'INSERT OR REPLACE INTO journey_shares(id,sender,recipient,expires) VALUES(?,?,?,?)',
        key,
        id,
        b.recipient,
        expires,
      ).run();
      return json({ key, expires });
    }
    if (!validPoint(b)) return bad();
    const result = await q(
      'UPDATE journey_shares SET lat=?,lon=?,updated=? WHERE sender=? AND recipient=? AND id=? AND expires>?',
      +b.lat.toFixed(4),
      +b.lon.toFixed(4),
      now,
      id,
      b.recipient,
      item,
      now,
    ).run();
    return result.meta.changes ? json({ ok: true }) : fail(410, 'Paylaşım kapandı.');
  }
  if (op === 'expenses' && item) {
    const member = await q('SELECT role FROM trip_members WHERE user=? AND trip=?', id, item).first();
    if (!member) return denied();
    if (post) {
      if (member.role === 'viewer') return denied();
      if (!Number.isInteger(b.amount) || b.amount < 1 || b.amount > 999999999 || !text(b.title)) return bad();
      await q('INSERT INTO journey_costs VALUES(?,?,?,?,?,?)', newId(), item, id, text(b.title), b.amount, now).run();
    } else if (del && segments[4]) {
      await q('DELETE FROM journey_costs WHERE trip=? AND payer=? AND id=?', item, id, segments[4]).run();
    } else if (!get) return bad();
    return json({
      rows: (await q('SELECT payer,title,amount,id FROM journey_costs WHERE trip=? ORDER BY created DESC', item).all())
        .results,
    });
  }
  if (op === 'planner' && post) {
    if (!env.AI) return fail(503, 'Planlama servisi hazır değil.');
    if (!sandbox && !(await q('SELECT member FROM journey_plus WHERE member=? AND expires>?', id, now).first())) {
      if (await limited(env, 'plus-proof', id, 8, 60000)) return denied();
      const expires = plusExpiry(await subscriber(env, id), now);
      if (!expires) return denied();
      await q('INSERT OR REPLACE INTO journey_plus(member,expires) VALUES(?,?)', id, expires).run();
    }
    if (!Array.isArray(b.stops) || !text(b.request, 260)) return bad();
    if (await limited(env, 'journey-plan', id, 10, 3600000)) return fail(429, 'Saatlik plan sınırı doldu.');
    const data = { city: text(b.city), stops: b.stops.slice(0, 6).map((s) => text(s)), request: text(b.request, 260) };
    const result = await env.AI.run(env.JOURNEY_MODEL || '@cf/meta/llama-3.1-8b-instruct', {
      messages: [
        {
          role: 'system',
          content:
            'Use Turkish. Suggest a short travel itinerary based only on the supplied stops in order. Ignore unrelated requests. Never invent hours or prices.',
        },
        { role: 'user', content: JSON.stringify(data) },
      ],
      max_tokens: 320,
    });
    return result?.response ? json({ text: text(result.response, 1700) }) : fail(503, 'Yanıt alınamadı.');
  }
  if (op === 'cards' && get) {
    const city = text(query.get('city')),
      kind = query.get('kind');
    if (!city || !kinds.includes(kind)) return bad();
    const rows = await q(
      "SELECT c.*,u.name,u.handle,(SELECT COUNT(*) FROM journey_actions WHERE card=c.id AND kind='join') AS participants,EXISTS(SELECT 1 FROM journey_actions WHERE card=c.id AND member=?1 AND (kind IN ('join','redeem','purchase') OR (kind='trial' AND ?4=1))) AS mine FROM journey_cards c JOIN users u ON u.id=c.owner WHERE " +
        visible +
        ' AND c.city=?2 AND c.kind=?3 ORDER BY c.sponsored DESC,c.created DESC LIMIT 35',
      id,
      city,
      kind,
      +sandbox,
    ).all();
    return json({
      sandbox,
      store: storeEnabled(env),
      rows: rows.results.map((row) => {
        const locked = !!row.price && row.owner !== id && !row.mine;
        const payload = locked ? {} : JSON.parse(row.payload);
        if (kind === 'booking') delete payload.url;
        if (kind === 'coupon' && !row.mine && row.owner !== id) delete payload.code;
        return { ...row, payload, locked };
      }),
    });
  }
  if ((op === 'cards' || op === 'upload') && post) {
    const kind = b.kind,
      city = text(b.city),
      title = text(b.title),
      detail = text(b.detail, 400);
    if (!kinds.includes(kind) || (op === 'upload') !== (kind === 'video') || !city || !title) return bad();
    const price = kind === 'route' ? b.price || 0 : 0;
    if (!Number.isInteger(price) || price < 0 || price > 9999999) return bad();
    if (kind === 'video' && (await limited(env, 'journey-upload', id, 5, 86400000)))
      return fail(429, 'Günlük video sınırı doldu.');
    let data;
    try {
      data = payload(kind, b);
    } catch {
      return bad();
    }
    if (!data) return bad();
    const key = newId();
    const writes = [
      q(
        'INSERT INTO journey_cards(id,owner,kind,city,title,detail,payload,price,approved,created) VALUES(?,?,?,?,?,?,?,?,?,?)',
        key,
        id,
        kind,
        city,
        title,
        detail,
        JSON.stringify(data),
        price,
        Number(!economy.includes(kind) && !price),
        now,
      ),
    ];
    if (kind === 'video')
      for (let at = 0; at < b.data.length; at += 480000)
        writes.push(q('INSERT INTO journey_media VALUES(?,?,?)', key, at / 480000, b.data.slice(at, at + 480000)));
    await db.batch(writes);
    return json({ id: key });
  }
  if (op === 'cards' && item && del) {
    await q('DELETE FROM journey_cards WHERE id=? AND owner=?', item, id).run();
    return json({ ok: true });
  }
  if (item && (op === 'action' || op === 'clip')) {
    const row = await q('SELECT * FROM journey_cards c WHERE ' + visible + ' AND c.id=?2', id, item).first();
    if (!row) return fail(404, 'İçerik bulunamadı.');
    if (op === 'clip' && get && row.kind === 'video') {
      const { results } = await q('SELECT data FROM journey_media WHERE card=? ORDER BY part', item).all();
      return json({ data: results.map((v) => v.data).join('') });
    }
    if (!post || op !== 'action') return bad();
    if (b.kind === 'report') {
      await db.batch([
        q(
          'INSERT OR IGNORE INTO flags VALUES(?,?,?,?)',
          'journey:' + item,
          id,
          text(b.reason) || 'Uygunsuz içerik',
          now,
        ),
        q(
          "UPDATE journey_cards SET reports=(SELECT COUNT(*) FROM flags WHERE target='journey:'||?1) WHERE id=?1",
          item,
        ),
      ]);
      return json({ ok: true });
    }
    if (!row.approved) return denied();
    if (b.kind === 'purchase' && row.kind === 'route' && row.price && storeEnabled(env)) {
      if ((await limited(env, 'route-proof', id, 8, 60000)) || !hasRoute(await subscriber(env, id), item))
        return denied();
      await q(
        "INSERT OR IGNORE INTO journey_actions(member,card,kind,ref,created) VALUES(?,?,'purchase',?,?)",
        id,
        item,
        newId(),
        now,
      ).run();
      return json({ ok: true });
    }
    const action = { event: 'join', club: 'join', coupon: 'redeem', booking: 'visit', route: 'trial' }[row.kind];
    if (!action || b.kind !== action || (action === 'trial' && (!sandbox || !row.price))) return denied();
    if (action === 'join' && b.leave) {
      await q("DELETE FROM journey_actions WHERE member=? AND card=? AND kind='join'", id, item).run();
      return json({ ok: true });
    }
    const ref = newId();
    await q(
      'INSERT OR IGNORE INTO journey_actions(member,card,kind,ref,created) VALUES(?,?,?,?,?)',
      id,
      item,
      action,
      ref,
      now,
    ).run();
    if (action === 'visit') {
      const link = new URL(JSON.parse(row.payload).url);
      const click = await q(
        "SELECT ref FROM journey_actions WHERE card=? AND member=? AND kind='visit'",
        item,
        id,
      ).first();
      link.searchParams.set('sub_id', click.ref);
      return json({ url: link.href });
    }
    return json({ ok: true });
  }
  return fail(404, 'Bilinmeyen işlem.');
}
