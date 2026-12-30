import { campaignPlan, placeExtras, sponsorConsoleRead, sponsorConsoleWrite } from './sponsors.js';
import { MARKS, moderate, reviewBusiness, ROLES } from './accounts.js';

// Rotate sponsor files when the acoustic profile changes. Existing turn files stay hot.
export async function voiceClipId(sha256,lang,line) {
  const revision=/^(Sponsor mesajı|Sponsored message)\. /.test(line)?'sponsor-v2':'voice-v1';
  return (await sha256(revision+':'+lang+':'+line)).slice(0,32);
}

// The console has its own credentials. User tokens never open it; the limited in-app staff role lives in accounts.js.
export async function consoleRoute(request, db, { json, fail, sha256, newId, cleanText, fold, randomToken, passwordHash, accountDeletion, strike, businessNotice }) {
  const url = new URL(request.url);
  const path = url.pathname;
  const read = request.method === 'GET';
  const now = Date.now();
  const ads = async () => (await db.prepare(`SELECT c.*,d.province,d.speech,d.lang,coalesce(p.slots,'discover,trips') slots,coalesce(p.starts_at,0) starts_at,coalesce(p.ends_at,0) ends_at
    FROM campaigns c LEFT JOIN campaign_details d ON c.id=d.id LEFT JOIN campaign_plans p ON p.id=c.id ORDER BY c.created_at DESC LIMIT 50`).all()).results;
  if (read && path.startsWith('/v1/campaigns/')) {
    const row=await db.prepare('SELECT banner FROM campaign_details WHERE id=?').bind(path.split('/').pop()).first();
    if (!row?.banner) return fail(404,'Görsel bulunamadı.');
    return new Response(new Uint8Array(row.banner),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}});
  }
  if (read && path === '/v1/campaigns') {
    // Legacy builds must not show local campaigns to a national audience.
    const modern=url.searchParams.get('v')==='2';
    // v3 akıştaki yeri de bilir; eskiler yalnız Keşfet ve Geziler reklamlarını alır.
    const latest=url.searchParams.get('v')==='3';
    const live=(await ads()).filter(a=>a.starts_at<=now && (!a.ends_at || a.ends_at>now) && (latest || /discover|trips/.test(a.slots)));
    if (latest) return json({ ads:live.slice(0,30).map(a=>({...a,slots:a.slots.split(',')})) });
    return json({ ads:live.filter(a=>modern || !a.province).slice(0,6) });
  }
  // Haritadaki sponsorlu işletmeler. Liste bütünüyle gider, hangisinin görüneceğini telefon seçer: konum sunucuya gelmez.
  if (read && path === '/v1/sponsored-places') {
    const { results } = await db.prepare('SELECT p.id,name,kind,detail,url,phone,lat latitude,lon longitude,image IS NOT NULL photo,updated_at,coalesce(x.tier,1) tier,x.offer,x.code FROM sponsored_places p LEFT JOIN sponsor_extras x ON x.id=p.id WHERE (ends_at=0 OR ends_at>?1) AND coalesce(x.starts_at,0)<=?1 ORDER BY tier DESC,created_at DESC LIMIT 300').bind(now).all();
    return json({ places: results.map((row) => ({ ...row, photo: undefined, updated_at: undefined, image: row.photo ? url.origin + '/v1/sponsored-places/' + row.id + '?v=' + row.updated_at : undefined })) });
  }
  if (read && path.startsWith('/v1/sponsored-places/')) {
    const row = await db.prepare('SELECT image banner FROM sponsored_places WHERE id=?').bind(path.split('/').pop()).first();
    if (!row?.banner) return fail(404,'Görsel bulunamadı.');
    return new Response(new Uint8Array(row.banner),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});
  }
  const key = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '');
  // Yalnız başarısız denemeler sayılır: başkasının denemesi yöneticinin doğru anahtarını kilitleyemez.
  const refuse = async (message) => (strike && await strike()) ? fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.') : fail(403, message);
  if (!key) return refuse('Yetki gerekli');
  const hash = await sha256(key[1]);
  if (!await db.prepare('SELECT 1 FROM console_keys WHERE digest=?').bind(hash).first()) return refuse('Yetki geçersiz');
  const action = path.slice('/v1/console/'.length);
  const offset = Math.max(0, Math.min(1000000, Number.parseInt(url.searchParams.get('offset'),10) || 0));
  const page = ' LIMIT 50 OFFSET ?';
  const stmt = (sql, ...values) => db.prepare(sql).bind(...values);
  const rows = async (sql,...params) => json({ rows:(await stmt(sql + page,...params,offset).all()).results });
  if(read && action==='journey')return rows('SELECT id,owner,city,kind,title,detail,payload,price,approved,sponsored,reports,created AS created_at,commission FROM journey_cards WHERE reports<1000000 ORDER BY reports DESC,approved,created DESC');
  if(read && action==='commissions')return rows("SELECT card,ref,created AS created_at,value,fee FROM journey_actions WHERE kind='visit' ORDER BY created DESC");
  if (read && action==='voice')return json({rows:(await db.prepare('SELECT id,language,phrase FROM voice_work WHERE audio IS NULL ORDER BY requested LIMIT 12').all()).results});
  const log = (id, note = '', done = action) => stmt('INSERT INTO moderation_log(operator,action,target,note,created_at) VALUES (?,?,?,?,?)',hash.slice(0,12),done,id,note,now);
  if (read) {
    const answer = await sponsorConsoleRead(action, url, db, { json, rows });
    if (answer) return answer;
    // Konsolun açılış ekranı: sayılar ve son 14 günün üyelik/gönderi dağılımı (Türkiye saatiyle gün).
    if (action === 'overview') {
      const DAY = 86400000, day = '(created_at+10800000)/86400000', from = (Math.floor((now + 10800000) / DAY) - 13) * DAY - 10800000;
      const counts = await stmt(`SELECT (SELECT count(*) FROM users) users,(SELECT count(*) FROM users WHERE created_at>=?1) users_week,(SELECT count(*) FROM users WHERE seen_at>=?2) users_active,
        (SELECT count(*) FROM posts) posts,(SELECT count(*) FROM posts WHERE created_at>=?1) posts_week,(SELECT count(DISTINCT target) FROM flags) flags,
        (SELECT count(*) FROM journey_cards WHERE approved=0 AND reports<1000000) waiting,(SELECT count(*) FROM campaigns) ads,(SELECT count(*) FROM suspended_accounts) suspended,
        (SELECT count(*) FROM sponsored_places WHERE ends_at=0 OR ends_at>?3) places,(SELECT count(*) FROM sponsored_places WHERE ends_at BETWEEN ?3 AND ?4) places_ending,
        (SELECT count(*) FROM plus_members WHERE max(until,gift)>?3) plus`,now-7*DAY,now-DAY,now,now+7*DAY).first();
      const daily = async (table) => (await stmt('SELECT '+day+' day,count(*) n FROM '+table+' WHERE created_at>=? GROUP BY day',from).all()).results;
      const first = Math.floor((from + 10800000) / DAY), [users, posts] = [await daily('users'), await daily('posts')];
      const spread = (list) => Array.from({ length: 14 }, (_, i) => list.find((row) => Math.floor(row.day) === first + i)?.n ?? 0);
      return json({ counts, from, users: spread(users), posts: spread(posts) });
    }
    if (action === 'log') return rows('SELECT seq,operator,action,target,note,created_at FROM moderation_log ORDER BY seq DESC');
    // Şikâyet edilen özel mesajın fotoğrafı ya da sesi; şikâyet yoksa kimse açamaz.
    if (action === 'message-media') {
      const id = (url.searchParams.get('target') || '').slice(8);
      const item = await stmt(`SELECT v.data_base64 audio,p.data_base64 image FROM direct_messages m LEFT JOIN direct_message_voices v ON v.message_id=m.id
        LEFT JOIN direct_message_photos p ON p.message_id=m.id WHERE m.id=? AND EXISTS(SELECT 1 FROM flags WHERE target='message:'||m.id)`,id).first();
      if (!item?.audio && !item?.image) return fail(404,'Bulunamadı');
      // Özel mesajın dosyasını kimin ne zaman açtığı da geçmişte kalır.
      await log('message:'+id).run();
      return json(item);
    }
    if (action === 'flags') return rows(`SELECT f.target, group_concat(DISTINCT f.reason) AS reason, count(*) AS reports,
      max(f.created_at) created_at, CASE WHEN f.target LIKE 'message:%' AND dm.id IS NOT NULL THEN 'Özel mesaj' WHEN f.target LIKE 'reply:%' AND jr.id IS NOT NULL THEN 'Video yorumu'
        WHEN f.target LIKE 'ai:%' THEN 'Yapay zekâ yanıtı' WHEN tg.id IS NOT NULL THEN 'Grup: '||tg.name WHEN ge.id IS NOT NULL THEN 'Buluşma: '||ge.title ELSE coalesce(p.title, ph.name, c.text, u.name, 'Silinmiş içerik') END title,
      coalesce(p.text,c.text,un.kept,dm.body,jr.text,tg.about,ge.text,CASE WHEN f.target LIKE 'user:%' THEN u.bio END) AS text,
      dv.ms voice_ms,dp.width photo_width,un.at unsent_at,
      coalesce(p.media,ph.media,CASE WHEN f.target LIKE 'user:%' THEN coalesce((SELECT l.media FROM business_logos l JOIN business_accounts b ON b.member=l.member WHERE l.member=u.id AND b.status='approved'),u.avatar) END) media,
      u.id member,u.name,u.handle,u.bio,s.reason banned
      FROM flags f LEFT JOIN posts p ON p.id=substr(f.target,6) AND f.target LIKE 'post:%'
      LEFT JOIN comments c ON c.id=substr(f.target,9) AND f.target LIKE 'comment:%'
      LEFT JOIN place_photos ph ON ph.id=substr(f.target,7) AND f.target LIKE 'photo:%'
      LEFT JOIN direct_messages dm ON dm.id=substr(f.target,9) AND f.target LIKE 'message:%'
      LEFT JOIN direct_message_voices dv ON dv.message_id=dm.id LEFT JOIN direct_message_photos dp ON dp.message_id=dm.id
      LEFT JOIN direct_message_unsent un ON un.message_id=dm.id
      LEFT JOIN journey_replies jr ON jr.id=substr(f.target,7) AND f.target LIKE 'reply:%'
      LEFT JOIN travel_groups tg ON tg.id=substr(f.target,7) AND f.target LIKE 'group:%'
      LEFT JOIN group_events ge ON ge.id=substr(f.target,7) AND f.target LIKE 'event:%'
      LEFT JOIN users u ON u.id=coalesce(p.author,c.author,ph.owner,dm.sender,jr.member,tg.owner,ge.author,CASE WHEN f.target LIKE 'user:%' THEN substr(f.target,6) END)
      LEFT JOIN suspended_accounts s ON s.member=u.id GROUP BY f.target ORDER BY created_at DESC,f.target`);
    if (action === 'posts') return rows(`SELECT 'post:'||p.id target,p.title,p.text,p.media,p.created_at,p.author member,u.name,u.handle,u.bio,s.reason banned,p.visibility
      FROM posts p JOIN users u ON u.id=p.author LEFT JOIN suspended_accounts s ON s.member=u.id
      WHERE p.visibility='public' OR EXISTS (SELECT 1 FROM flags WHERE target='post:'||p.id) ORDER BY p.created_at DESC,p.id`);
    if (action === 'users') {
      const q = cleanText(url.searchParams.get('q'),80) || '';
      return rows(`SELECT 'user:'||u.id target,u.id member,u.name,u.handle,u.bio,u.avatar media,u.created_at,s.reason banned,
        EXISTS(SELECT 1 FROM email_logins WHERE user=u.id AND verified=1) has_password,
        (SELECT until FROM plus_members WHERE member=u.id) plus_until,(SELECT gift FROM plus_members WHERE member=u.id) plus_gift,
        (SELECT kind FROM user_marks WHERE member=u.id) mark,(SELECT role FROM account_roles WHERE member=u.id) role,(SELECT status FROM business_accounts WHERE member=u.id) business
        FROM users u LEFT JOIN suspended_accounts s ON s.member=u.id
        WHERE instr(u.search,?)>0 OR u.id=? OR u.handle=? ORDER BY u.created_at DESC,u.id`,fold(q),q,q);
    }
    if (action === 'roles') return rows(`SELECT 'user:'||u.id target,u.id member,u.name,u.handle,u.avatar media,r.role,r.granted_at created_at,
      (SELECT count(*) FROM moderation_log WHERE operator='user:'||u.id) actions FROM account_roles r JOIN users u ON u.id=r.member ORDER BY r.role,r.granted_at DESC`);
    // Bekleyenler önce. `place`: işletmenin haritadaki sponsorlu kaydı (raporu sahibinin panelinde de görünür).
    if (action === 'business') return rows(`SELECT 'user:'||b.member target,b.member,b.name title,b.kind,b.about text,b.phone,b.url,b.address,b.hours,b.lat,b.lon,b.status,b.note,b.updated_at created_at,
      u.name,u.handle,u.avatar,l.media logo,coalesce(l.media,u.avatar) media,b.place,p.name place_name FROM business_accounts b LEFT JOIN business_logos l ON l.member=b.member JOIN users u ON u.id=b.member LEFT JOIN sponsored_places p ON p.id=b.place
      ORDER BY b.status='pending' DESC,b.updated_at DESC`);
    if (action === 'ads') return json({rows:await ads()});
    if (action === 'places') return rows("SELECT 'place:'||p.id target,p.id,name title,kind,detail text,url,phone,lat,lon,ends_at,created_at,updated_at,image IS NOT NULL photo,coalesce(x.tier,1) tier,x.offer,x.code,coalesce(x.starts_at,0) starts_at FROM sponsored_places p LEFT JOIN sponsor_extras x ON x.id=p.id ORDER BY created_at DESC,p.id");
    return fail(404,'Bulunamadı');
  }
  if (request.method !== 'POST') return fail(405,'Yöntem');
  const body = await request.json().catch(() => null);
  if(action==='journey' && body?.id){
    if(body.resolve===true)await db.batch([stmt('UPDATE journey_cards SET reports=0 WHERE id=?',body.id),stmt('DELETE FROM flags WHERE target=?','journey:'+body.id)]);
    else if(body.remove===true)await db.batch([stmt('DELETE FROM journey_cards WHERE id=?',body.id),stmt("DELETE FROM flags WHERE target=?",'journey:'+body.id)]);
    else {
      const bp=body.basisPoints??0;
      if(!Number.isInteger(bp)||bp<0||bp>10000)return fail(400,'Oran geçersiz.');
      await stmt("UPDATE journey_cards SET approved=?,sponsored=CASE WHEN kind='shop' THEN ? ELSE 0 END,commission=? WHERE id=?",Number(body.approved===true),Number(body.sponsored===true),bp,body.id).run();
    }
    await log('journey:'+String(body.id).slice(0,40),'',body.resolve===true?'dismiss':body.remove===true?'delete':body.approved===true?'approve':'unpublish').run();
    return json({ok:true});
  }
  if(action==='commissions'&&typeof body?.ref==='string'){
    if(!Number.isSafeInteger(body.amount)||body.amount<=0||body.amount>999999999)return fail(400,'Tutar geçersiz.');
    const result=await stmt("UPDATE journey_actions SET value=?1,fee=round(?1*(SELECT commission FROM journey_cards WHERE id=card)/10000.0) WHERE ref=?2 AND kind='visit' AND value=0",body.amount,body.ref).run();
    if(!result.meta.changes)return fail(409,'Kayıt bulunamadı veya işlendi.');
    await log('commission:'+body.ref.slice(0,40),(body.amount/100).toFixed(2)+' TL').run();
    return json({ok:true});
  }
  if(action==='render'){
    if(!/^[a-f0-9]{32}$/.test(body?.id)||typeof body.mp3!=='string'||body.mp3.length>300000)return fail(400,'Geçersiz ses');
    const bytes=Uint8Array.from(atob(body.mp3),c=>c.charCodeAt(0));
    if(bytes.length<500||bytes[0]!==73||bytes[1]!==68||bytes[2]!==51)return fail(400,'MP3 bekleniyor.');
    await stmt('UPDATE voice_work SET audio=? WHERE id=? AND audio IS NULL',bytes.buffer,body.id).run();
    return json({ok:true});
  }
  if (body) {
    const answer = await sponsorConsoleWrite(action, body, db, { json, fail, newId, cleanText, log });
    if (answer) return answer;
  }
  const target = String(body?.target || '');
  const note = cleanText(body?.note, 240);
  // Anahtar yenileme: konsol yeni anahtarı kendisi üretir, sunucuya yalnız özeti gelir. Eskisi o anda geçersiz olur.
  if (action === 'rotate-key') {
    if (!/^[a-f0-9]{64}$/.test(body?.digest) || body.digest === hash) return fail(400,'Anahtar geçersiz.');
    await db.batch([stmt('INSERT INTO console_keys(digest,created_at) VALUES(?,?)',body.digest,now),stmt('DELETE FROM console_keys WHERE digest=?',hash),log('key:'+body.digest.slice(0,12))]);
    return json({ok:true});
  }
  if (action === 'publish-place') {
    const name = cleanText(body.name,60), detail = cleanText(body.detail,140), phone = cleanText(body.phone,24) || null;
    const lat = Number(body.latitude), lon = Number(body.longitude), endsAt = Number(body.endsAt) || 0;
    if (!name || !detail || !['food','cafe','hotel','shop','tour','other'].includes(body.kind)) return fail(400,'Adı, türü ve açıklamayı kontrol edin.');
    if (body.latitude === null || body.longitude === null || !(lat >= 35.7 && lat <= 42.3 && lon >= 25.5 && lon <= 45)) return fail(400,'Konum Türkiye içinde olmalı.');
    if (phone && !/^\+?[0-9 ()-]{7,24}$/.test(phone)) return fail(400,'Telefon geçersiz.');
    if (endsAt && endsAt <= now) return fail(400,'Bitiş tarihi geçmiş.');
    let link = null;
    if (body.url) {
      try { const u = new URL(body.url); if (u.protocol !== 'https:' || u.username || u.password || body.url.length > 1024) throw 0; link = u.href; }
      catch { return fail(400,'Site adresi https:// ile başlamalı.'); }
    }
    if (!link && !phone) return fail(400,'Site adresi ya da telefon gerekli.');
    const extras = placeExtras(db, body, cleanText);
    if (extras.error) return fail(400,extras.error);
    let image = null;
    if (body.jpeg) {
      if (typeof body.jpeg !== 'string' || body.jpeg.length > 750000 || !body.jpeg.startsWith('/9j/')) return fail(400,'JPEG geçersiz veya çok büyük.');
      try { image = Uint8Array.from(atob(body.jpeg), c=>c.charCodeAt(0)).buffer; } catch { return fail(400,'JPEG geçersiz.'); }
    }
    if (body.id) {
      const edited = await stmt('UPDATE sponsored_places SET name=?,kind=?,detail=?,url=?,phone=?,lat=?,lon=?,image=CASE WHEN ? THEN NULL ELSE coalesce(?,image) END,ends_at=?,updated_at=? WHERE id=?',
        name,body.kind,detail,link,phone,lat,lon,Number(body.removeImage===true),image,endsAt,now,String(body.id)).run();
      if (!edited.meta.changes) return fail(404,'Kayıt bulunamadı. Listeyi yenileyin.');
      await db.batch([extras.write(String(body.id)),log('place:'+body.id,name,'edit-place')]);
      return json({ok:true,id:body.id});
    }
    const id = newId();
    const [result] = await db.batch([stmt('INSERT INTO sponsored_places(id,name,kind,detail,url,phone,lat,lon,image,ends_at,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM sponsored_places)<300',
      id,name,body.kind,detail,link,phone,lat,lon,image,endsAt,now,now),extras.write(id),log('place:'+id,name)]);
    if (!result.meta.changes) return fail(409,'En çok 300 sponsorlu yer olabilir.');
    return json({ok:true,id});
  }
  if (action === 'publish') {
    const title = cleanText(body.title,52), subtitle = cleanText(body.subtitle,105);
    const valid = v => {
      try { const u = new URL(v); return v.length <= 1024 && u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
    };
    const province=cleanText(body.province,48)||null;
    const speech=cleanText(body.speech,100)||null;
    const lang=body.lang || 'tr';
    if(speech && lang!=='tr' && lang!=='en')return fail(400,'Sesli anonslar yalnızca Türkçe ve İngilizce olarak yayınlanabilir.');
    if(speech && lang==='en' && /\b(?:keyifli|iyi)\s+yolculuklar\b/i.test(speech))
      return fail(400,'Anons Türkçe görünüyor. Lütfen dil olarak Türkçe seçin.');
    if (!['tr','en','fr','de','it','az','es','ru','zh','ja','ko','ar'].includes(lang)) return fail(400,'Dil geçersiz.');
    if (!title || !subtitle || !valid(body.url) || (body.speech||'').length>100) return fail(400,'Başlığı, açıklamayı ve hedefi kontrol edin.');
    const plan = campaignPlan(db, body);
    if (plan.error) return fail(400,plan.error);
    const id = newId();
    let banner=null, image=body.image;
    if(body.jpeg){
      if(typeof body.jpeg!=='string'||body.jpeg.length>750000||!body.jpeg.startsWith('/9j/')) return fail(400,'JPEG geçersiz veya çok büyük.');
      try {banner=Uint8Array.from(atob(body.jpeg), c=>c.charCodeAt(0)).buffer;} catch {return fail(400,'JPEG geçersiz.');}
      image=url.origin+'/v1/campaigns/'+id;
    }
    if(!valid(image))return fail(400,'Banner görselini seçin.');
    // Start rendering on publish, before a driver requests the first navigation prompt.
    const render=[];
    if(speech && (lang==='tr'||lang==='en')){
      const line=(lang==='tr'?'Sponsor mesajı. ':'Sponsored message. ')+speech;
      const key=await voiceClipId(sha256,lang,line);
      render.push(stmt('INSERT OR IGNORE INTO voice_work(id,language,phrase,requested) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM campaigns WHERE id=?)',key,lang,line,now,id));
    }
    const [result] = await db.batch([stmt('INSERT INTO campaigns SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM campaigns)<30',id,title,subtitle,image,body.url,now),
      stmt('INSERT INTO campaign_details SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM campaigns WHERE id=?)',id,province,speech,lang,banner,id),plan.write(id),...render,log('ad:'+id,title)]);
    if (!result.meta.changes) return fail(409,'En çok 30 reklam olabilir. Önce birini kaldırın.');
    return json({ok:true,id});
  }
  if (!/^(post|photo|comment|user|ad|place|message|reply|ai|group|event):[a-zA-Z0-9]+$/.test(target)) return fail(400,'Hedef geçersiz');
  const [kind,id] = target.split(':');
  const ops = [];
  if (kind==='user' && ['erase-account','revoke-sessions','change-password'].includes(action)) {
    const member=await stmt('SELECT handle FROM users WHERE id=?',id).first();
    if (!member) return fail(404,'Kullanıcı bulunamadı');
    if (action==='erase-account') {
      if (body.handle!==member.handle) return fail(409,'Kullanıcı adı eşleşmedi. Listeyi yenileyin.');
      ops.push(...accountDeletion(db,id));
    } else {
      if(action==='change-password') {
        if(!await stmt('SELECT 1 FROM email_logins WHERE user=? AND verified=1',id).first())
          return fail(409,'Yalnızca doğrulanmış e-posta hesaplarında şifre değişir.');
        if(typeof body.password!=='string'||body.password.trim().length<12||body.password.length>200)
          return fail(400,'12–200 karakterlik yeni şifre gerekli.');
        const salt=randomToken().slice(0,22);
        ops.push(stmt('UPDATE email_logins SET salt=?,hash=? WHERE user=? AND verified=1',salt,await passwordHash(body.password,salt),id));
      }
      ops.push(stmt('UPDATE users SET token_hash=? WHERE id=?',await sha256(randomToken()),id),
        stmt('DELETE FROM tokens WHERE user=?',id),stmt('DELETE FROM push_tokens WHERE user=?',id),
        stmt('DELETE FROM email_codes WHERE user=? OR email IN (SELECT email FROM email_logins WHERE user=?)',id,id));
    }
    ops.push(stmt('INSERT INTO moderation_log(operator,action,target,note,created_at) VALUES(?,?,?,?,?)',hash.slice(0,12),action,target,'',now));
    await db.batch(ops);
    return json({ok:true});
  }
  // Uygulama içi yetki yalnız buradan verilir ve alınır (accounts.js). Boş rol yetkiyi kaldırır.
  if (action === 'set-role' && kind === 'user') {
    const role = String(body.role ?? '');
    if (role && !ROLES.includes(role)) return fail(400,'Yetki geçersiz.');
    if (!await stmt('SELECT id FROM users WHERE id=?',id).first()) return fail(404,'Kullanıcı bulunamadı');
    await db.batch([role ? stmt('INSERT INTO account_roles(member,role,granted_at) VALUES(?1,?2,?3) ON CONFLICT(member) DO UPDATE SET role=?2,granted_at=?3',id,role,now)
      : stmt('DELETE FROM account_roles WHERE member=?',id),log(target,role || 'yok')]);
    return json({ok:true});
  }
  // Adın yanındaki işaret: onaylı hesap ya da influencer. Boş işaret kaldırır.
  if (action === 'set-mark' && kind === 'user') {
    const mark = String(body.mark ?? '');
    if (mark && !MARKS.includes(mark)) return fail(400,'İşaret geçersiz.');
    if (!await stmt('SELECT id FROM users WHERE id=?',id).first()) return fail(404,'Kullanıcı bulunamadı');
    await db.batch([mark ? stmt('INSERT INTO user_marks(member,kind,at) VALUES(?1,?2,?3) ON CONFLICT(member) DO UPDATE SET kind=?2,at=?3',id,mark,now)
      : stmt('DELETE FROM user_marks WHERE member=?',id),log(target,mark || 'yok')]);
    return json({ok:true});
  }
  if (action === 'review-business' && kind === 'user') {
    if (body.approve !== true && !note) return fail(400,'Gerekçe gerekli');
    const row = await reviewBusiness(db,{ member:id, approve:body.approve === true, note, now, log });
    if (!row) return fail(404,'Başvuru bulunamadı.');
    await businessNotice?.(row, body.approve === true);
    return json({ok:true});
  }
  if (action === 'link-business' && kind === 'user') {
    const place = body.place ? String(body.place) : null;
    if (place && !await stmt('SELECT 1 FROM sponsored_places WHERE id=?',place).first()) return fail(404,'Sponsorlu yer bulunamadı.');
    const done = await stmt('UPDATE business_accounts SET place=? WHERE member=?',place,id).run();
    if (!done.meta.changes) return fail(404,'İşletme bulunamadı.');
    await log(target,place ?? 'yok').run();
    return json({ok:true});
  }
  // Hediye Plus: `gift` bitiş anıdır; 0 gün hediyeyi geri alır, satın alınan üyeliğe dokunmaz (plus.js).
  if (action === 'gift-plus' && kind === 'user') {
    if (!Number.isInteger(body.days) || body.days < 0 || body.days > 3660) return fail(400,'Gün sayısı geçersiz.');
    if (!await stmt('SELECT id FROM users WHERE id=?',id).first()) return fail(404,'Kullanıcı bulunamadı');
    await db.batch([stmt('INSERT INTO plus_members(member,gift) VALUES(?1,?2) ON CONFLICT(member) DO UPDATE SET gift=excluded.gift',id,body.days ? now + body.days*86400000 : 0),
      log(target,body.days+' gün')]);
    return json({ok:true});
  }
  if (action === 'withdraw' && kind === 'place') ops.push(stmt('DELETE FROM sponsored_places WHERE id=?',id),stmt('DELETE FROM sponsor_extras WHERE id=?',id));
  else if (action === 'withdraw' && kind === 'ad') ops.push(stmt('DELETE FROM campaigns WHERE id=?',id),stmt('DELETE FROM campaign_plans WHERE id=?',id));
  else if (kind !== 'ad' && kind !== 'place') {
    const result = await moderate(db, { action, kind, id, note, now });
    if (result.error) return fail(result.status, result.error);
    ops.push(...result.ops);
  } else return fail(400,'İşlem geçersiz');
  await db.batch([...ops,log(target,note)]);
  return json({ok:true});
}
