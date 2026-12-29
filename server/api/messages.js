// Sohbetin 29 Aralık 2026'da eklenen uçları: düzenleme, sabitleme, sessize alma, arama, çevrimiçi bilgisi.
// Mesaj yazma ve okuma worker.js'te. Yardımcılar oradan verilir; bu dosya worker.js'i içe aktarmaz.

/** Yanıtlardaki `level`: yeni uygulama bu özellikleri yalnız sunucu destekliyorsa gösterir. */
export const CHAT_LEVEL = 3;
export const EDIT_MS = 15 * 60_000;
const ONLINE_MS = 75_000;
const PRESENCE_WRITE_MS = 25_000;
const MAX_PINNED = 5;
const MAX_FOUND = 60;
/** "Her zaman" sessiz: 1 Ocak 2100. */
const FOREVER = 4_102_444_800_000;

// fold() ile aynı sonucu SQL'de verir (SQLite'ın lower'ı yalnız ASCII harfleri küçültür).
const SQL_FOLD = (column) => [...'İi', ...'ıi', ...'ğg', ...'Ğg', ...'üu', ...'Üu', ...'şs', ...'Şs', ...'öo', ...'Öo', ...'çc', ...'Çc', ...'âa', ...'Âa', ...'îi', ...'Îi', ...'ûu', ...'Ûu']
  .reduce((pairs, letter, i) => (i % 2 ? pairs.at(-1).push(letter) : pairs.push([letter]), pairs), [])
  .reduce((sql, [from, to]) => `replace(${sql}, '${from}', '${to}')`, `lower(${column})`);

export function chatExtras({ json, fail, fold, limited, cleanText, offensive, validMessageId, touchChat, CHAT_ALLOWED, chatForbidden, notBlocked, maxLength }) {
  /** İki tarafın çevrimiçi ve okundu ayarı. Ayar satırı yoksa açık sayılır; `at` yoksa kişi hiç görünmez. */
  async function presenceOf(db, me, others) {
    const members = [me, ...others];
    const { results } = await db.prepare(`SELECT member, at, presence, receipts FROM chat_presence WHERE member IN (${members.map(() => '?').join(',')})`)
      .bind(...members).all().catch(() => ({ results: [] }));
    const rows = new Map(results.map((row) => [row.member, row]));
    const mine = rows.get(me);
    return {
      mine,
      settings: { presence: mine?.presence !== 0, receipts: mine?.receipts !== 0 },
      /** Karşı tarafın görebildiğim bilgisi. */
      of(other, now) {
        const row = rows.get(other);
        const visible = mine?.presence !== 0 && row?.presence !== 0;
        const at = visible ? row?.at ?? 0 : 0;
        return { typing: visible, receipts: mine?.receipts !== 0 && row?.receipts !== 0, online: at > 0 && now - at < ONLINE_MS, seenAt: at };
      },
    };
  }
  /** Yoklamanın yanında gider; ayrı istek yoktur. Bilgisini kapatan için hiç yazılmaz. */
  async function markHere(db, me, mine, now) {
    if (mine && (!mine.presence || now - mine.at < PRESENCE_WRITE_MS)) return;
    await db.prepare(`INSERT INTO chat_presence (member, at) VALUES (?1, ?2)
      ON CONFLICT(member) DO UPDATE SET at = excluded.at WHERE presence = 1`).bind(me, now).run().catch(() => null);
  }

  /** { presence?, receipts? } → güncel ayar. Çevrimiçi bilgisini kapatanın son görülmesi de silinir. */
  async function saveSettings(env, me, body, now) {
    const { presence, receipts } = body ?? {};
    if ([presence, receipts].some((value) => value !== undefined && typeof value !== 'boolean') || (presence === undefined && receipts === undefined)) return fail(400, 'Geçersiz ayar.');
    if (await limited(env, 'chat-settings', me, 30, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const flag = (value) => (value === undefined ? null : Number(value));
    await env.DB.prepare(`INSERT INTO chat_presence (member, at, presence, receipts) VALUES (?1, CASE WHEN ?2 = 0 THEN 0 ELSE ?4 END, coalesce(?2, 1), coalesce(?3, 1))
      ON CONFLICT(member) DO UPDATE SET presence = coalesce(?2, presence), receipts = coalesce(?3, receipts), at = CASE WHEN ?2 = 0 THEN 0 ELSE at END`)
      .bind(me, flag(presence), flag(receipts), now).run();
    const row = await env.DB.prepare('SELECT presence, receipts FROM chat_presence WHERE member = ?1').bind(me).first();
    return json({ settings: { presence: row.presence === 1, receipts: row.receipts === 1 } });
  }

  /** { pinned?: boolean, mute?: dakika }: 0 sessizi kaldırır, -1 her zaman. */
  async function savePrefs(env, a, b, me, other, body, now) {
    const db = env.DB;
    const { pinned, mute } = body ?? {};
    if ((pinned === undefined && mute === undefined) || (pinned !== undefined && typeof pinned !== 'boolean')
      || (mute !== undefined && !(Number.isInteger(mute) && mute >= -1 && mute <= 525_600))) return fail(400, 'Geçersiz ayar.');
    if (!await db.prepare(CHAT_ALLOWED).bind(a, b).first()) return chatForbidden();
    if (await limited(env, 'chat-prefs', me, 60, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    if (pinned) {
      const row = await db.prepare('SELECT count(*) AS n FROM chat_prefs WHERE member = ?1 AND other <> ?2 AND pinned_at > 0').bind(me, other).first();
      if (row.n >= MAX_PINNED) return fail(400, 'En çok 5 sohbet sabitleyebilirsin.');
    }
    const until = mute === undefined ? null : mute === -1 ? FOREVER : mute ? now + mute * 60_000 : 0;
    await db.prepare(`INSERT INTO chat_prefs (member, other, pinned_at, muted_until) VALUES (?1, ?2, coalesce(?3, 0), coalesce(?4, 0))
      ON CONFLICT(member, other) DO UPDATE SET pinned_at = coalesce(?3, pinned_at), muted_until = coalesce(?4, muted_until)`)
      .bind(me, other, pinned === undefined ? null : pinned ? now : 0, until).run();
    const saved = await db.prepare('SELECT pinned_at, muted_until FROM chat_prefs WHERE member = ?1 AND other = ?2').bind(me, other).first();
    return json({ pinned: saved.pinned_at > 0, mutedUntil: saved.muted_until });
  }
  const isMuted = (db, member, other, now) => db.prepare('SELECT 1 FROM chat_prefs WHERE member = ?1 AND other = ?2 AND muted_until > ?3').bind(member, other, now)
    .first().then(Boolean).catch(() => false);

  /** Kendi yazdığın metni (ya da fotoğraf açıklamasını) 15 dakika içinde düzelt. */
  async function editMessage(env, a, b, id, me, body, now) {
    const db = env.DB;
    if (!validMessageId(id)) return fail(404, 'Mesaj bulunamadı.');
    if (typeof body?.text !== 'string' || body.text.length > maxLength) return fail(400, 'Mesaj en fazla 1000 karakter olabilir.');
    const text = cleanText(body.text, maxLength);
    if (!text) return fail(400, 'Mesaj yaz.');
    if (offensive(text)) return fail(400, 'Mesajda uygunsuz ifade var.');
    const row = await db.prepare(`SELECT m.body, m.created_at, p.has_caption, v.ms, e.at AS edited, EXISTS (SELECT 1 FROM flags WHERE target = 'message:' || m.id) AS flagged
      FROM direct_messages m LEFT JOIN direct_message_photos p ON p.message_id = m.id LEFT JOIN direct_message_voices v ON v.message_id = m.id
      LEFT JOIN direct_message_edits e ON e.message_id = m.id
      WHERE m.id = ?3 AND m.a = ?1 AND m.b = ?2 AND m.sender = ?4 AND EXISTS (${CHAT_ALLOWED})
        AND NOT EXISTS (SELECT 1 FROM direct_message_unsent WHERE message_id = m.id)`).bind(a, b, id, me).first();
    if (!row || row.ms != null || row.has_caption === 0) return fail(404, 'Mesaj bulunamadı.');
    if (now - row.created_at > EDIT_MS) return fail(403, 'Mesaj gönderildikten sonra 15 dakika içinde düzenlenebilir.');
    if (row.body === text) return json({ ok: true, text });
    if (await limited(env, 'message-edit', me, 60, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    await db.batch([
      ...(row.flagged && !row.edited ? [db.prepare(`UPDATE flags SET reason = coalesce(reason || char(10), '') || 'Düzenlemeden önce: ' || ?2 WHERE target = 'message:' || ?1`).bind(id, row.body)] : []),
      db.prepare('UPDATE direct_messages SET body = ?2 WHERE id = ?1').bind(id, text),
      db.prepare('INSERT INTO direct_message_edits (message_id, a, b, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(message_id) DO UPDATE SET at = excluded.at').bind(id, a, b, now),
      touchChat(db, a, b, now),
    ]);
    return json({ ok: true, text });
  }
  /** Açık sohbetteki eski balonlar düzeltmeyi buradan alır. */
  const recentEdits = (db, a, b) => db.prepare(`SELECT e.message_id AS id, m.body AS text FROM direct_message_edits e JOIN direct_messages m ON m.id = e.message_id
    WHERE e.a = ?1 AND e.b = ?2 AND NOT EXISTS (SELECT 1 FROM direct_message_unsent WHERE message_id = e.message_id) ORDER BY e.at DESC LIMIT 60`)
    .bind(a, b).all().then((r) => r.results).catch(() => []);

  /** Bir sohbette (`other`) ya da bütün arkadaş sohbetlerinde arama. Ses, açıklamasız fotoğraf ve geri alınan mesaj aranmaz. */
  async function searchMessages(env, url, me, other) {
    const db = env.DB;
    const raw = cleanText(url.searchParams.get('q'), 60) ?? '';
    const query = fold(raw).replace(/\s+/g, ' ').trim();
    if (query.length < 2) return json({ messages: [] });
    if (await limited(env, 'message-search', me, 60, 600_000)) return fail(429, 'Çok sık arama yaptın. Biraz sonra tekrar dene.');
    const { results } = await db.prepare(`SELECT m.id, m.sender, m.body, m.created_at, CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AS friend, p.has_caption
      FROM friendships f JOIN direct_messages m ON m.a = f.a AND m.b = f.b
      LEFT JOIN direct_message_photos p ON p.message_id = m.id LEFT JOIN direct_message_voices v ON v.message_id = m.id
      WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND ${notBlocked('(CASE WHEN f.a = ?1 THEN f.b ELSE f.a END)')}
        AND (?2 IS NULL OR f.a = ?2 OR f.b = ?2) AND v.message_id IS NULL AND coalesce(p.has_caption, 1) = 1
        AND NOT EXISTS (SELECT 1 FROM direct_message_unsent WHERE message_id = m.id)
        AND (instr(${SQL_FOLD('m.body')}, ?3) > 0 OR instr(m.body, ?4) > 0)
      ORDER BY m.seq DESC LIMIT ?5`).bind(me, other ?? null, query, raw, MAX_FOUND).all();
    return json({ messages: results.map((row) => ({ id: row.id, friendId: row.friend, senderId: row.sender, text: row.body, createdAt: row.created_at,
      ...(row.has_caption === 1 && { photo: true }) })) });
  }

  return { presenceOf, markHere, saveSettings, savePrefs, isMuted, editMessage, recentEdits, searchMessages };
}
