/*
 * GRUPLAR (30 Aralık 2026): dağcılar, kampçılar, motosikletçiler… Ortak akış ve buluşma.
 * - Hazır gruplar (`official`) schema.sql ile gelir, sahibi yoktur, herkese açıktır. Üyeler kendi grubunu da kurar.
 * - Açık gruba herkes katılır ve paylaşımlarını herkes okur; onaylı grupta yalnız üyeler okur, girişi yöneticiler onaylar.
 * - Paylaşım posts tablosunda durur: visibility = 'group' + post_groups satırı. Gruptan çıkarılan paylaşımı yalnız yazarı görür.
 * - Şikâyet /v1/flags `group:` ve `event:` hedefleriyle; üç kişi şikâyet edince üyelerin kurduğu grup ve buluşma gizlenir.
 *
 *   GET    /v1/groups?q=&topic=                → { mine, groups }
 *   POST   /v1/groups                          { name, topic, about?, city?, open, cover? }
 *   GET    /v1/groups/:id                      → { group, people, waiting?, events }
 *   PATCH  /v1/groups/:id                      { about?, city?, open?, cover? }  (yönetici) · DELETE (kurucu)
 *   POST   /v1/groups/:id/join · DELETE        katıl / istek gönder · ayrıl
 *   POST   /v1/groups/:id/members              { user, action: accept | remove | admin | member }
 *   DELETE /v1/groups/:id/posts/:gönderi       gruptan çıkar (yönetici)
 *   POST   /v1/groups/:id/events               { title, text?, place?, lat?, lon?, at }
 *   POST   /v1/group-events/:id/going · DELETE · DELETE /v1/group-events/:id
 */
import { faceOf, freeTier } from './plus.js';
export const GROUP_TOPICS = ['dag', 'yuruyus', 'kamp', 'bisiklet', 'motosiklet', 'karavan', 'foto', 'tarih', 'lezzet', 'deniz', 'kis', 'aile', 'diger'];
const ACTIVE = "('owner','admin','member')";
const EVENT_KEEP = 6 * 3_600_000, EVENT_AHEAD = 370 * 86_400_000;
const MAX_OWNED = 5, MAX_JOINED = 60, MAX_MEMBERS_PUSHED = 200;

const notHidden = (alias = 'g') => `(${alias}.official = 1 OR (SELECT COUNT(*) FROM flags WHERE target = 'group:' || ${alias}.id) < 3)`;
/** ?1 kişisinin okuyabildiği grup paylaşımları (gönderi takma adı p). */
export const GROUP_VISIBLE = `(p.visibility = 'group' AND EXISTS (SELECT 1 FROM post_groups pg JOIN group_members gm ON gm.grp = pg.grp AND gm.user = ?1 AND gm.role IN ${ACTIVE} WHERE pg.post = p.id))`;
export const GROUP_COLUMNS = `(SELECT pg.grp FROM post_groups pg WHERE pg.post = p.id) AS group_id, (SELECT g.name FROM post_groups pg JOIN travel_groups g ON g.id = pg.grp WHERE pg.post = p.id) AS group_name`;

const GROUP_SELECT = `SELECT g.*, (SELECT COUNT(*) FROM group_members m WHERE m.grp = g.id AND m.role IN ${ACTIVE}) AS members,
  (SELECT m.role FROM group_members m WHERE m.grp = g.id AND m.user = ?1) AS role,
  (SELECT MIN(e.at) FROM group_events e WHERE e.grp = g.id AND e.at > ?2) AS next_event FROM travel_groups g`;

const canRead = (group) => Boolean(group && (group.open || ['owner', 'admin', 'member'].includes(group.role)));
const manages = (group) => ['owner', 'admin'].includes(group?.role);

const groupView = (row, cover) => ({ id: row.id, name: row.name, topic: row.topic, about: row.about ?? '', city: row.city ?? null, cover,
  official: Boolean(row.official), open: Boolean(row.open), members: row.members ?? 0, role: row.role ?? null, nextEvent: row.next_event ?? null });

/** Kişinin profilinde: ikinizin de üyesi olduğu gruplar (başka üyelikleri görünmez). */
export async function groupsInCommon(db, me, other, now, coverUrl) {
  const { results } = await db.prepare(`${GROUP_SELECT} WHERE ${notHidden()} AND EXISTS (SELECT 1 FROM group_members a WHERE a.grp = g.id AND a.user = ?1 AND a.role IN ${ACTIVE})
    AND EXISTS (SELECT 1 FROM group_members b WHERE b.grp = g.id AND b.user = ?3 AND b.role IN ${ACTIVE}) ORDER BY members DESC LIMIT 12`).bind(me, now, other).all();
  return results.map((row) => groupView(row, coverUrl(row.cover)));
}

async function findGroup(db, me, id, now) {
  return db.prepare(`${GROUP_SELECT} WHERE g.id = ?3 AND ${notHidden()}`).bind(me, now, id).first();
}
/** Gruptaki paylaşımı görebilir mi (worker.js canSee). */
export async function groupPostReadable(db, me, post) {
  const row = await db.prepare('SELECT grp FROM post_groups WHERE post = ?1').bind(post).first();
  return Boolean(row && canRead(await findGroup(db, me, row.grp, 0)));
}
/** Bu gruba paylaşım yapabilir mi: yalnız üyeler. */
export async function groupForPost(db, me, id, now) {
  const group = typeof id === 'string' ? await findGroup(db, me, id, now) : null;
  return group && ['owner', 'admin', 'member'].includes(group.role) ? group : null;
}
/** Tek grubun akışı için süzgeç; grup okunamıyorsa null. */
export async function groupReadable(db, me, id, now) {
  return canRead(await findGroup(db, me, id, now));
}

/** Kişi ayrılınca (grp) ya da hesabı silinince (grp = null): kuruculuk en eski yöneticiye, yoksa en eski üyeye geçer; boş kalan grup silinir. */
export function leaveGroups(db, me, grp = null) {
  const only = '(?2 IS NULL OR %C% = ?2)';
  const where = (column) => only.replace('%C%', column);
  return [
    db.prepare(`UPDATE travel_groups SET owner = (SELECT m.user FROM group_members m WHERE m.grp = travel_groups.id AND m.user <> ?1 AND m.role IN ('admin','member')
      ORDER BY m.role = 'admin' DESC, m.created_at, m.rowid LIMIT 1) WHERE owner = ?1 AND ${where('id')}`).bind(me, grp),
    db.prepare(`UPDATE group_members SET role = 'owner' WHERE role <> 'owner' AND ${where('grp')} AND EXISTS (SELECT 1 FROM travel_groups g WHERE g.id = grp AND g.owner = user) AND user <> ?1`).bind(me, grp),
    db.prepare(`DELETE FROM group_going WHERE user = ?1 AND (?2 IS NULL OR event IN (SELECT id FROM group_events WHERE grp = ?2))`).bind(me, grp),
    db.prepare(`DELETE FROM group_events WHERE author = ?1 AND ${where('grp')}`).bind(me, grp),
    db.prepare(`DELETE FROM group_members WHERE user = ?1 AND ${where('grp')}`).bind(me, grp),
    db.prepare(`DELETE FROM travel_groups WHERE owner IS NULL AND official = 0 AND (?2 IS NULL OR id = ?2) AND ?1 <> ''`).bind(me, grp),
  ];
}

export async function groupRoute(request, env, ctx, { me, segments, method, url, now, origin }, tools) {
  const { json, fail, limited, readBody, newId, offensive, cleanText, cleanNumber, fold, mediaUrl, notifyUser, notBlocked, PLUS, plusOf } = tools;
  const db = env.DB, meId = me.id;
  const tooMany = () => fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
  const missing = () => fail(404, 'Grup bulunamadı.');
  const view = (row) => groupView(row, mediaUrl(origin, row.cover));
  const person = (row) => ({ id: row.uid, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), ...plusOf(row) });
  const ownMedia = async (value) => {
    const media = value ? String(value).replace(/^.*\/m\//, '') : null;
    return !media || await db.prepare('SELECT 1 FROM media WHERE id = ?1 AND owner = ?2').bind(media, meId).first() ? media : undefined;
  };
  const events = async (id) => {
    const { results } = await db.prepare(`SELECT e.*, u.id AS uid, u.name, u.handle, u.avatar, ${PLUS},
      (SELECT COUNT(*) FROM group_going x WHERE x.event = e.id) AS going, EXISTS (SELECT 1 FROM group_going x WHERE x.event = e.id AND x.user = ?1) AS joined
      FROM group_events e JOIN users u ON u.id = e.author WHERE e.grp = ?2 AND e.at > ?3 AND ${notBlocked('e.author')}
      AND (SELECT COUNT(*) FROM flags WHERE target = 'event:' || e.id) < 3 ORDER BY e.at LIMIT 20`).bind(meId, id, now - EVENT_KEEP).all();
    if (!results.length) return [];
    const { results: faces } = await db.prepare(`SELECT x.event, u.id AS uid, u.name, u.handle, u.avatar, ${PLUS} FROM group_going x JOIN users u ON u.id = x.user
      WHERE x.event IN (SELECT value FROM json_each(?2)) AND ${notBlocked('x.user')} ORDER BY x.created_at, x.rowid LIMIT 400`).bind(meId, JSON.stringify(results.map((row) => row.id))).all();
    return results.map((row) => ({ id: row.id, title: row.title, text: row.text ?? '', place: row.place ?? null, at: row.at,
      point: row.lat === null || row.lat === undefined ? null : { latitude: row.lat, longitude: row.lon },
      author: person(row), going: row.going, joined: Boolean(row.joined), people: faces.filter((face) => face.event === row.id).slice(0, 6).map(person) }));
  };

  // --- buluşma
  if (segments[1] === 'group-events' && segments[2]) {
    const event = await db.prepare('SELECT * FROM group_events WHERE id = ?1').bind(segments[2]).first();
    const group = event && await findGroup(db, meId, event.grp, now);
    if (!group || !canRead(group)) return fail(404, 'Buluşma bulunamadı.');
    if (segments[3] === 'going' && (method === 'POST' || method === 'DELETE')) {
      if (await limited(env, 'group-going', meId, 60, 3_600_000)) return tooMany();
      if (method === 'POST') {
        if (!['owner', 'admin', 'member'].includes(group.role)) return fail(403, 'Önce gruba katıl.');
        await db.prepare('INSERT OR IGNORE INTO group_going (event, user, created_at) VALUES (?1, ?2, ?3)').bind(event.id, meId, now).run();
      } else await db.prepare('DELETE FROM group_going WHERE event = ?1 AND user = ?2').bind(event.id, meId).run();
      return json({ events: await events(group.id) });
    }
    if (method === 'DELETE' && !segments[3]) {
      if (event.author !== meId && !manages(group)) return fail(403, 'Bunu yalnız düzenleyen ya da grup yöneticisi silebilir.');
      await db.prepare('DELETE FROM group_events WHERE id = ?1').bind(event.id).run();
      return json({ events: await events(group.id) });
    }
    return null;
  }

  // --- liste ve kurma
  if (!segments[2]) {
    if (method === 'GET') {
      const words = fold(url.searchParams.get('q') ?? '').split(/\s+/).filter(Boolean).slice(0, 4);
      const topic = GROUP_TOPICS.includes(url.searchParams.get('topic')) ? url.searchParams.get('topic') : '';
      const { results } = await db.prepare(`${GROUP_SELECT} WHERE ${notHidden()} AND (g.owner IS NULL OR ${notBlocked('g.owner')}) AND (?3 = '' OR g.topic = ?3)
        ${words.map((_, index) => 'AND g.search LIKE ?' + (index + 4)).join(' ')} ORDER BY role IS NOT NULL DESC, members DESC, g.official DESC, g.created_at LIMIT 120`)
        .bind(meId, now, topic, ...words.map((word) => '%' + word + '%')).all();
      return json({ mine: results.filter((row) => row.role).map(view), groups: results.filter((row) => !row.role).map(view) });
    }
    if (method === 'POST') {
      const body = await readBody(request).catch(() => null);
      const name = cleanText(body?.name, 40), about = cleanText(body?.about, 300), city = cleanText(body?.city, 40);
      if (!name || name.length < 3) return fail(400, 'Grubun adı en az 3 harf olmalı.');
      if (!GROUP_TOPICS.includes(body.topic)) return fail(400, 'Grubun konusunu seç.');
      if ([name, about, city].some((text) => text && offensive(text))) return fail(400, 'Grup bilgisinde uygunsuz bir ifade var.');
      // Kurmak Plus'ta, katılmak herkese açık. Mağaza bağlı değilken sınır yok (plus.js freeTier).
      if (freeTier(env, me)) return json({ error: 'Grup kurmak için Orvian Plus üyesi olmalısın.', plus: true }, 403);
      if (await limited(env, 'group-new', meId, 3, 86_400_000)) return tooMany();
      const owned = await db.prepare('SELECT COUNT(*) AS n FROM travel_groups WHERE owner = ?1').bind(meId).first();
      if (owned.n >= MAX_OWNED) return fail(409, 'En çok 5 grup kurabilirsin.');
      const cover = await ownMedia(body.cover);
      if (cover === undefined) return fail(400, 'Fotoğraf bulunamadı');
      const id = newId();
      await db.batch([
        db.prepare('INSERT INTO travel_groups (id, name, search, topic, about, city, cover, owner, official, open, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?10)')
          .bind(id, name, fold([name, city, about].filter(Boolean).join(' ')), body.topic, about, city, cover, meId, body.open === false ? 0 : 1, now),
        db.prepare("INSERT INTO group_members (grp, user, role, created_at) VALUES (?1, ?2, 'owner', ?3)").bind(id, meId, now),
      ]);
      return json({ group: view(await findGroup(db, meId, id, now)) }, 201);
    }
    return null;
  }

  const group = await findGroup(db, meId, segments[2], now);
  if (!group) return missing();
  const action = segments[3];

  if (!action && method === 'GET') {
    if (!canRead(group)) return json({ group: view(group), people: [], events: [] });
    const [people, waiting] = await Promise.all([
      db.prepare(`SELECT m.role, u.id AS uid, u.name, u.handle, u.avatar, ${PLUS} FROM group_members m JOIN users u ON u.id = m.user
        WHERE m.grp = ?2 AND m.role IN ${ACTIVE} AND ${notBlocked('m.user')} ORDER BY m.role = 'owner' DESC, m.role = 'admin' DESC, m.created_at, m.rowid LIMIT 200`).bind(meId, group.id).all(),
      manages(group) ? db.prepare(`SELECT u.id AS uid, u.name, u.handle, u.avatar, ${PLUS} FROM group_members m JOIN users u ON u.id = m.user
        WHERE m.grp = ?2 AND m.role = 'pending' AND ?1 <> '' ORDER BY m.created_at, m.rowid LIMIT 100`).bind(meId, group.id).all() : undefined,
    ]);
    return json({ group: view(group), people: people.results.map((row) => ({ ...person(row), role: row.role })), events: await events(group.id),
      ...(waiting && { waiting: waiting.results.map(person) }) });
  }
  if (!action && method === 'PATCH') {
    if (!manages(group)) return fail(403, 'Bunu yalnız grup yöneticisi yapabilir.');
    const body = await readBody(request).catch(() => null) ?? {};
    const about = body.about === undefined ? group.about : cleanText(body.about, 300), city = body.city === undefined ? group.city : cleanText(body.city, 40);
    if ([about, city].some((text) => text && offensive(text))) return fail(400, 'Grup bilgisinde uygunsuz bir ifade var.');
    const cover = body.cover === undefined ? group.cover : await ownMedia(body.cover);
    if (cover === undefined) return fail(400, 'Fotoğraf bulunamadı');
    await db.prepare('UPDATE travel_groups SET about = ?2, city = ?3, cover = ?4, open = ?5, search = ?6 WHERE id = ?1')
      .bind(group.id, about, city, cover, body.open === undefined ? group.open : body.open ? 1 : 0, fold([group.name, city, about].filter(Boolean).join(' '))).run();
    return json({ group: view(await findGroup(db, meId, group.id, now)) });
  }
  if (!action && method === 'DELETE') {
    if (group.role !== 'owner') return fail(403, 'Grubu yalnız kurucusu silebilir.');
    await db.batch([db.prepare("DELETE FROM flags WHERE target = 'group:' || ?1 OR target IN (SELECT 'event:' || id FROM group_events WHERE grp = ?1)").bind(group.id),
      db.prepare('DELETE FROM travel_groups WHERE id = ?1').bind(group.id)]);
    return json({ ok: true });
  }

  if (action === 'join' && method === 'POST') {
    if (group.role) return json({ group: view(group) });
    if (await limited(env, 'group-join', meId, 40, 3_600_000)) return tooMany();
    if (group.owner && await db.prepare('SELECT 1 FROM blocks WHERE (user = ?1 AND blocked = ?2) OR (user = ?2 AND blocked = ?1)').bind(meId, group.owner).first()) return missing();
    const joined = await db.prepare('SELECT COUNT(*) AS n FROM group_members WHERE user = ?1').bind(meId).first();
    if (joined.n >= MAX_JOINED) return fail(409, 'En çok 60 gruba katılabilirsin.');
    await db.prepare('INSERT OR IGNORE INTO group_members (grp, user, role, created_at) VALUES (?1, ?2, ?3, ?4)').bind(group.id, meId, group.open ? 'member' : 'pending', now).run();
    if (!group.open && !(await limited(env, 'push-group-ask', meId + ':' + group.id, 1, 86_400_000))) {
      const { results: heads } = await db.prepare("SELECT user FROM group_members WHERE grp = ?1 AND role IN ('owner','admin') LIMIT 10").bind(group.id).all();
      for (const { user } of heads) await notifyUser(env, ctx, { to: user, from: meId, topic: 'group', kind: 'groupRequest', vars: { name: me.name, group: group.name }, data: { type: 'group', groupId: group.id } });
    }
    return json({ group: view(await findGroup(db, meId, group.id, now)) });
  }
  if (action === 'join' && method === 'DELETE') {
    await db.batch(leaveGroups(db, meId, group.id));
    const left = await findGroup(db, meId, group.id, now);
    return json({ group: left ? view(left) : null });
  }
  if (action === 'members' && method === 'POST') {
    if (!manages(group)) return fail(403, 'Bunu yalnız grup yöneticisi yapabilir.');
    const body = await readBody(request).catch(() => null);
    const target = await db.prepare('SELECT user, role FROM group_members WHERE grp = ?1 AND user = ?2').bind(group.id, String(body?.user ?? '')).first();
    if (!target || target.user === meId || target.role === 'owner') return fail(404, 'Kişi bulunamadı');
    // Yöneticiyi yalnız kurucu çıkarır ya da yetkisini alır.
    if (target.role === 'admin' && group.role !== 'owner') return fail(403, 'Bunu yalnız kurucu yapabilir.');
    const by = (sql) => db.prepare(sql).bind(group.id, target.user);
    if (body.action === 'accept' && target.role === 'pending') {
      await by("UPDATE group_members SET role = 'member' WHERE grp = ?1 AND user = ?2").run();
      await notifyUser(env, ctx, { to: target.user, from: meId, topic: 'group', kind: 'groupAccepted', vars: { group: group.name }, data: { type: 'group', groupId: group.id } });
    } else if (body.action === 'remove') await db.batch([by('DELETE FROM group_members WHERE grp = ?1 AND user = ?2'), by('DELETE FROM group_going WHERE user = ?2 AND event IN (SELECT id FROM group_events WHERE grp = ?1)')]);
    else if ((body.action === 'admin' || body.action === 'member') && group.role === 'owner' && target.role !== 'pending') {
      await db.prepare('UPDATE group_members SET role = ?3 WHERE grp = ?1 AND user = ?2').bind(group.id, target.user, body.action).run();
    } else return fail(400, 'İşlem geçersiz');
    return json({ ok: true });
  }
  if (action === 'posts' && segments[4] && method === 'DELETE') {
    if (!manages(group)) return fail(403, 'Bunu yalnız grup yöneticisi yapabilir.');
    await db.prepare('DELETE FROM post_groups WHERE grp = ?1 AND post = ?2').bind(group.id, segments[4]).run();
    return json({ ok: true });
  }
  if (action === 'events' && method === 'POST') {
    if (!['owner', 'admin', 'member'].includes(group.role)) return fail(403, 'Önce gruba katıl.');
    const body = await readBody(request).catch(() => null);
    const title = cleanText(body?.title, 80), text = cleanText(body?.text, 500), place = cleanText(body?.place, 120);
    if (!title) return fail(400, 'Buluşmanın adını yaz.');
    if (!Number.isFinite(body.at) || body.at < now || body.at > now + EVENT_AHEAD) return fail(400, 'Buluşma için ileri bir tarih seç.');
    if ([title, text, place].some((value) => value && offensive(value))) return fail(400, 'Buluşmada uygunsuz bir ifade var.');
    if (await limited(env, 'group-event', meId, 6, 86_400_000)) return tooMany();
    const lat = cleanNumber(body.lat, -90, 90), lon = cleanNumber(body.lon, -180, 180), at = lat === null || lon === null ? [null, null] : [lat, lon];
    const id = newId();
    await db.batch([
      db.prepare('INSERT INTO group_events (id, grp, author, title, text, place, lat, lon, at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)').bind(id, group.id, meId, title, text, place, ...at, Math.round(body.at), now),
      db.prepare('INSERT INTO group_going (event, user, created_at) VALUES (?1, ?2, ?3)').bind(id, meId, now),
    ]);
    // Hazır (herkese açık, kalabalık) gruplarda bildirim yok; üyelerin kurduğu grupta grup başına 3 saatte bir.
    if (!group.official && !(await limited(env, 'push-group-event', group.id, 1, 3 * 3_600_000))) ctx?.waitUntil?.((async () => {
      const { results } = await db.prepare(`SELECT user FROM group_members WHERE grp = ?1 AND user <> ?2 AND role IN ${ACTIVE} LIMIT ?3`).bind(group.id, meId, MAX_MEMBERS_PUSHED).all();
      for (const { user } of results) await notifyUser(env, null, { to: user, from: meId, topic: 'group', kind: 'groupEvent', vars: { name: me.name, group: group.name, subject: title }, data: { type: 'group', groupId: group.id } });
    })().catch((error) => console.error('push', String(error))));
    return json({ events: await events(group.id) }, 201);
  }
  return null;
}
