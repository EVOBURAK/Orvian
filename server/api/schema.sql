-- Orvian ortak sunucu veritabanı (Cloudflare D1 / SQLite). Kurulum: README.md.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  handle TEXT NOT NULL UNIQUE,
  search TEXT NOT NULL,          -- ad + kullanıcı adı, Türkçe harfler sadeleştirilmiş (arama için)
  avatar TEXT,                   -- media kimliği
  bio TEXT,
  created_at INTEGER NOT NULL,
  seen_at INTEGER
);

-- İki yönlü arkadaşlık: a < b (sözlük sırası). status: pending | accepted
CREATE TABLE IF NOT EXISTS friendships (
  a TEXT NOT NULL, b TEXT NOT NULL, status TEXT NOT NULL, requested_by TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);
CREATE INDEX IF NOT EXISTS friendships_b ON friendships(b);

-- Özel arkadaş mesajları. Her mesaj bir arkadaş çiftine ait ve hesaptan biri silinince otomatik temizlenir.
CREATE TABLE IF NOT EXISTS direct_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender TEXT NOT NULL,
  client_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at INTEGER NOT NULL,
  CHECK (a < b AND sender IN (a, b)),
  UNIQUE (sender, client_id)
);
CREATE INDEX IF NOT EXISTS direct_messages_conversation ON direct_messages(a, b, seq DESC);
CREATE INDEX IF NOT EXISTS direct_messages_recipient ON direct_messages(b);

-- Sohbet durumu (11 Aralık 2026): kişinin bir arkadaşla sohbette en son okuduğu an ve en son yazdığı an ("yazıyor…").
CREATE TABLE IF NOT EXISTS chat_state (
  member TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  other TEXT NOT NULL,
  read_at INTEGER NOT NULL DEFAULT 0,
  typing_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member, other)
);

-- Mesaja kalp (çift dokunuş). Kişi başına mesaja bir kalp.
CREATE TABLE IF NOT EXISTS direct_message_hearts (
  message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  member TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, member)
);

-- Sohbet ekleri (28 Aralık 2026). Yanıtlanan mesaj; metni okunurken bulunur, yanıtlanan geri alınırsa o da görünmez.
CREATE TABLE IF NOT EXISTS direct_message_replies (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  reply_to TEXT NOT NULL
);
-- Kalpten başka tepkiler. Satırı direct_message_hearts'ta da durur: eski sürümler onu kalp olarak gösterir.
CREATE TABLE IF NOT EXISTS direct_message_reactions (
  message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  member TEXT NOT NULL,
  emoji TEXT NOT NULL,
  PRIMARY KEY (message_id, member)
);
-- Geri alınan mesajlar: metin, fotoğraf ve ses silinir. `kept`: şikâyet edilmiş mesajın metni (yalnız inceleme için).
CREATE TABLE IF NOT EXISTS direct_message_unsent (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  kept TEXT,
  PRIMARY KEY (a, b, message_id)
);
CREATE INDEX IF NOT EXISTS direct_message_unsent_message ON direct_message_unsent(message_id);
-- Sohbette tepki ya da geri alma olduğu an. Açık sohbet bunu sorar; değişmediyse tepkiler baştan okunmaz.
CREATE TABLE IF NOT EXISTS chat_pulse (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);
-- Sesli mesaj: tek kanal AAC (M4A), 32 kbit/sn ile en çok 900 KB. `wave`: baloncukta çizilen ses yükseklikleri.
-- Base64: D1 ikili sütunu sayı dizisi olarak taşır, metin hem küçük hem hızlı okunur.
CREATE TABLE IF NOT EXISTS direct_message_voices (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  ms INTEGER NOT NULL CHECK (ms BETWEEN 300 AND 240000),
  wave TEXT NOT NULL CHECK (length(wave) <= 64),
  content_hash TEXT NOT NULL,
  data_base64 TEXT NOT NULL CHECK (length(data_base64) BETWEEN 1 AND 1200000)
);

-- Sohbet tercihleri (29 Aralık 2026): kişinin bir sohbeti sabitlediği an ve sessizin bittiği an. Karşı taraf görmez.
CREATE TABLE IF NOT EXISTS chat_prefs (
  member TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  other TEXT NOT NULL,
  pinned_at INTEGER NOT NULL DEFAULT 0,
  muted_until INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member, other)
);
-- Çevrimiçi / son görülme. Satırı yalnız sohbet yoklaması yazar, en sık 25 sn'de bir. Yalnız arkadaşlar görür.
-- `presence` ve `receipts` (okundu bilgisi) karşılıklıdır: kapatan, başkasınınkini de görmez.
CREATE TABLE IF NOT EXISTS chat_presence (
  member TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at INTEGER NOT NULL DEFAULT 0,
  presence INTEGER NOT NULL DEFAULT 1 CHECK (presence IN (0, 1)),
  receipts INTEGER NOT NULL DEFAULT 1 CHECK (receipts IN (0, 1))
);
-- Düzenlenen mesajlar. Eski metin tutulmaz; şikâyet edilmiş mesajın ilk metni şikâyetin notuna eklenir.
CREATE TABLE IF NOT EXISTS direct_message_edits (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS direct_message_edits_chat ON direct_message_edits(a, b, at DESC);

-- JPEG ekleri yalnız bağlı özel mesaj üzerinden okunur. Base64 D1'in 2 MB satır sınırının altında kalır.
CREATE TABLE IF NOT EXISTS direct_message_photos (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 8192),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 8192),
  has_caption INTEGER NOT NULL CHECK (has_caption IN (0, 1)),
  content_hash TEXT NOT NULL,
  data_base64 TEXT NOT NULL CHECK (length(data_base64) BETWEEN 1 AND 1200000),
  CHECK (width * height <= 32000000)
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  author TEXT NOT NULL,
  title TEXT, text TEXT, location TEXT, kind TEXT, tags TEXT,
  lat REAL, lon REAL,
  media TEXT, aspect REAL,
  visibility TEXT NOT NULL DEFAULT 'public',   -- public | friends
  story INTEGER NOT NULL DEFAULT 0,
  flags INTEGER NOT NULL DEFAULT 0,             -- 3 şikâyette gizlenir
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_time ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS posts_author ON posts(author, created_at DESC);

-- Hikâyeler (30 Aralık 2026, stories.js). Kim gördü ve kimin neye oy verdiği hikâye yayına girdikten 48 saat sonra silinir; oy sayıları kalır.
CREATE TABLE IF NOT EXISTS story_views (post TEXT NOT NULL, viewer TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, viewer));
CREATE INDEX IF NOT EXISTS story_views_viewer ON story_views(viewer);
CREATE TABLE IF NOT EXISTS story_polls (post TEXT PRIMARY KEY NOT NULL, question TEXT NOT NULL, options TEXT NOT NULL,
  c0 INTEGER NOT NULL DEFAULT 0, c1 INTEGER NOT NULL DEFAULT 0, c2 INTEGER NOT NULL DEFAULT 0, c3 INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS story_votes (post TEXT NOT NULL, voter TEXT NOT NULL, choice INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, voter));
CREATE INDEX IF NOT EXISTS story_votes_voter ON story_votes(voter);
-- Öne çıkanlar: süresi geçen hikâyelerden profilde kalan albümler.
CREATE TABLE IF NOT EXISTS story_highlights (id TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL, title TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS story_highlights_owner ON story_highlights(owner, created_at DESC);
CREATE TABLE IF NOT EXISTS story_highlight_items (highlight TEXT NOT NULL, post TEXT NOT NULL, PRIMARY KEY (highlight, post));
CREATE INDEX IF NOT EXISTS story_highlight_items_post ON story_highlight_items(post);
-- Hikâyeye yazılan yanıt özel mesajdır; hangi hikâyeye yazıldığı burada.
CREATE TABLE IF NOT EXISTS direct_message_stories (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
  post TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS likes (post TEXT NOT NULL, user TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (post, user));
CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, post TEXT NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, parent TEXT, pinned INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS comments_post ON comments(post, created_at);
-- 12 Aralık 2026: yanıt (parent = üst yorum), sabitleme (gönderi sahibi, gönderi başına bir), yorum beğenisi.
-- Var olan veritabanında bir kez: ALTER TABLE comments ADD COLUMN parent TEXT; ALTER TABLE comments ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS comment_likes (comment TEXT NOT NULL, user TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (comment, user));

-- Fotoğraflar: D1 satırı en çok 2 MB, bu yüzden 1,5 MB'lık parçalar halinde.
CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, owner TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS media_parts (id TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (id, part));

CREATE TABLE IF NOT EXISTS blocks (user TEXT NOT NULL, blocked TEXT NOT NULL, PRIMARY KEY (user, blocked));
CREATE TABLE IF NOT EXISTS flags (target TEXT NOT NULL, reporter TEXT NOT NULL, reason TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (target, reporter));

CREATE TABLE IF NOT EXISTS road_reports (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, heading INTEGER,
  at INTEGER NOT NULL, expires_at INTEGER NOT NULL, yes INTEGER NOT NULL DEFAULT 0, no INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS road_reports_geo ON road_reports(lat, lon);
CREATE INDEX IF NOT EXISTS road_reports_expiry ON road_reports(expires_at);

-- Kötüye kullanım sınırı: anahtar = işlem + tuzlu IP/kullanıcı özeti + zaman dilimi.
CREATE TABLE IF NOT EXISTS rate (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);

-- Kullanıcıların yerlere eklediği fotoğraflar (8 Aralık 2026). place = uygulamadaki yer kimliği (wd-Q…, osm-node-…).
CREATE TABLE IF NOT EXISTS place_photos (
  id TEXT PRIMARY KEY, place TEXT NOT NULL, owner TEXT NOT NULL, media TEXT NOT NULL, name TEXT, lat REAL, lon REAL,
  flags INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS place_photos_place ON place_photos(place, created_at DESC);
CREATE INDEX IF NOT EXISTS place_photos_owner ON place_photos(owner);

-- Wikimedia fotoğraf çözümleme önbelleği: key = istemci anahtarının SHA-256 özeti, data = JSON ya da NULL (bulunamadı).
CREATE TABLE IF NOT EXISTS photo_cache (key TEXT PRIMARY KEY, data TEXT, expires INTEGER NOT NULL);

-- Bildirim sorguları için
CREATE INDEX IF NOT EXISTS likes_post ON likes(post, created_at DESC);

-- Push bildirimleri (8 Aralık 2026): Expo push anahtarları. Bir cihaz bir hesaba bağlıdır; hesap silinince silinir.
-- Expo "DeviceNotRegistered" dönerse anahtar kendiliğinden düşer.
CREATE TABLE IF NOT EXISTS push_tokens (
  token TEXT PRIMARY KEY,        -- ExponentPushToken[…]
  user TEXT NOT NULL,
  platform TEXT,                 -- ios | android
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  mute TEXT                      -- kapatılan bildirim türleri (virgüllü): friend_post, milestone, digest
);
-- Var olan veritabanında bir kez: ALTER TABLE push_tokens ADD COLUMN mute TEXT;
CREATE INDEX IF NOT EXISTS push_tokens_user ON push_tokens(user);

-- Google ile giriş (8 Aralık 2026): sağlayıcı kimliği → profil. Saklanan yalnız Google `sub`; e-posta/ad tutulmaz.
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,        -- google
  subject TEXT NOT NULL,         -- Google hesap kimliği (sub)
  user TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS identities_user ON identities(user);

-- Ek cihaz anahtarları (aynı Google hesabıyla başka cihazdan giriş). users.token_hash ilk anahtar olarak kalır.
CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, user TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS tokens_user ON tokens(user);

-- E-posta + şifre (9 Aralık 2026): şifre sunucuda PBKDF2-SHA256 (100.000 tur) + rastgele tuz. Bir profile bir e-posta.
CREATE TABLE IF NOT EXISTS email_logins (
  email TEXT PRIMARY KEY,        -- küçük harfe çevrilmiş
  user TEXT NOT NULL UNIQUE,
  hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
-- Tek kullanımlık kodlar (doğrulama / şifre sıfırlama): yalnız tuzlu özet, 15 dk, en çok 5 deneme.
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT NOT NULL, purpose TEXT NOT NULL, hash TEXT NOT NULL, user TEXT, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, purpose)
);

-- Bulut yedeği (9 Aralık 2026): uygulama verisi gzip'li JSON parçaları + yedeklenen yerel fotoğraflar.
CREATE TABLE IF NOT EXISTS backups (user TEXT PRIMARY KEY, size INTEGER NOT NULL, updated_at INTEGER NOT NULL, device TEXT);
CREATE TABLE IF NOT EXISTS backup_parts (user TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (user, part));
CREATE TABLE IF NOT EXISTS backup_photos (user TEXT NOT NULL, name TEXT NOT NULL, media TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user, name));

CREATE TABLE IF NOT EXISTS console_keys (digest TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS suspended_accounts (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, reason TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS moderation_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, operator TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, note TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS campaigns (id TEXT PRIMARY KEY, title TEXT NOT NULL, subtitle TEXT NOT NULL, image TEXT NOT NULL, url TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS flags_by_date ON flags(created_at DESC);
CREATE INDEX IF NOT EXISTS posts_by_date ON posts(created_at DESC);

CREATE TABLE IF NOT EXISTS campaign_details (
 id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
 province TEXT, speech TEXT, lang TEXT, banner BLOB
);
-- Haritadaki sponsorlu işletmeler (29 Aralık 2026): yalnız yönetim uygulamasından eklenir. ends_at 0 = süresiz.
CREATE TABLE IF NOT EXISTS sponsored_places (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, url TEXT, phone TEXT,
 lat REAL NOT NULL, lon REAL NOT NULL, image BLOB, ends_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL DEFAULT 0
);
-- Arkadaşlara açılan ziyaretler (30 Aralık 2026). Satır varsa kişi paylaşmayı kendisi açmıştır; kapatınca silinir.
-- plates: [35,45] · places: [["wd-Q1",202612]] (yalnız ay; gün, saat ve konum yok)
CREATE TABLE IF NOT EXISTS visit_shares (
  member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plates TEXT NOT NULL, places TEXT NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chosen_handles (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, handle TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS push_preferences (token TEXT PRIMARY KEY REFERENCES push_tokens(token) ON DELETE CASCADE, lang TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS voice_work (id TEXT PRIMARY KEY, language TEXT NOT NULL, phrase TEXT NOT NULL, requested INTEGER NOT NULL, audio BLOB);
CREATE INDEX IF NOT EXISTS voice_pending ON voice_work(requested) WHERE audio IS NULL;

-- Trafik (15 Aralık 2026): anonim hız örnekleri, bir saat tutulur.
CREATE TABLE IF NOT EXISTS traffic (cell TEXT NOT NULL, dir INTEGER NOT NULL, minute INTEGER NOT NULL, speed REAL NOT NULL, ref REAL NOT NULL);
CREATE INDEX IF NOT EXISTS traffic_cell ON traffic(cell, minute);

-- Ortak geziler (16 Aralık 2026): planın tamamı tek satırda JSON + sürüm (iyimser kilit). Ayrıntı: trips.js
CREATE TABLE IF NOT EXISTS shared_trips (id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, revision INTEGER NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trip_members (trip TEXT NOT NULL, user TEXT NOT NULL, role TEXT NOT NULL, added_by TEXT, created_at INTEGER NOT NULL,
  PRIMARY KEY (trip, user));
CREATE INDEX IF NOT EXISTS trip_members_user ON trip_members(user);
CREATE TABLE IF NOT EXISTS trip_votes (trip TEXT NOT NULL, place TEXT NOT NULL, user TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (trip, place, user));
-- Toplu bildirim için bekleyen değişiklikler (kişi + gezi başına tek satır).
CREATE TABLE IF NOT EXISTS trip_activity (trip TEXT NOT NULL, actor TEXT NOT NULL, added INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL DEFAULT 0,
  first_at INTEGER NOT NULL, PRIMARY KEY (trip, actor));
-- Orvian Journey. Apply before publishing the new worker. Repeatable on D1.
CREATE TABLE IF NOT EXISTS journey_shares (
 id TEXT PRIMARY KEY, sender TEXT UNIQUE REFERENCES users(id) ON DELETE CASCADE, recipient TEXT REFERENCES users(id) ON DELETE CASCADE,
 lat REAL, lon REAL, updated INTEGER, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journey_receiving ON journey_shares(recipient,expires);
CREATE TABLE IF NOT EXISTS journey_costs (
 id TEXT PRIMARY KEY, trip TEXT REFERENCES shared_trips(id) ON DELETE CASCADE, payer TEXT REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, amount INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journey_trip ON journey_costs(trip,created);
CREATE TABLE IF NOT EXISTS journey_cards (
 id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, city TEXT NOT NULL,
 title TEXT NOT NULL, detail TEXT, payload TEXT NOT NULL, price INTEGER DEFAULT 0, approved INTEGER DEFAULT 0,
 sponsored INTEGER DEFAULT 0, commission INTEGER DEFAULT 0, created INTEGER NOT NULL, reports INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS journey_by_city ON journey_cards(city,kind,created);
CREATE TABLE IF NOT EXISTS journey_media (card TEXT REFERENCES journey_cards(id) ON DELETE CASCADE, part INTEGER, data TEXT NOT NULL, PRIMARY KEY(card,part));
CREATE TABLE IF NOT EXISTS journey_actions (
 member TEXT REFERENCES users(id) ON DELETE CASCADE, card TEXT REFERENCES journey_cards(id) ON DELETE CASCADE, kind TEXT NOT NULL,
 ref TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, value INTEGER DEFAULT 0, fee INTEGER DEFAULT 0, PRIMARY KEY(member,card,kind)
);
CREATE INDEX IF NOT EXISTS journey_actions_card ON journey_actions(card,kind);
CREATE TABLE IF NOT EXISTS journey_plus (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS journey_customers (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, alias TEXT UNIQUE NOT NULL);

CREATE TABLE IF NOT EXISTS journey_replies (
 id TEXT PRIMARY KEY, card TEXT NOT NULL REFERENCES journey_cards(id) ON DELETE CASCADE,
 member TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 500), created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journey_replies_card ON journey_replies(card,created DESC);

-- Orvian Plus (29 Aralık 2026): until = mağazanın bildirdiği bitiş, gift = elle verilen süre (ikisi de ms).
CREATE TABLE IF NOT EXISTS plus_members (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, until INTEGER NOT NULL DEFAULT 0, gift INTEGER NOT NULL DEFAULT 0);
-- Üyenin arkadaşına ayda bir verdiği 7 gün (plus.js).
CREATE TABLE IF NOT EXISTS plus_gifts (giver TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, month TEXT NOT NULL, receiver TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (giver, month));
CREATE INDEX IF NOT EXISTS plus_gifts_receiver ON plus_gifts(receiver, created_at);

-- Sponsorluk ve gelir (30 Aralık 2026, sponsors.js). sponsor_stats yalnız sayı tutar: kişi, cihaz ve konum yazılmaz.
CREATE TABLE IF NOT EXISTS sponsor_extras (id TEXT PRIMARY KEY, tier INTEGER NOT NULL DEFAULT 1, offer TEXT, code TEXT, starts_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS campaign_plans (id TEXT PRIMARY KEY, slots TEXT NOT NULL, starts_at INTEGER NOT NULL DEFAULT 0, ends_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sponsor_stats (day INTEGER NOT NULL, target TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, target, event));
CREATE INDEX IF NOT EXISTS sponsor_stats_target ON sponsor_stats(target, day);
CREATE TABLE IF NOT EXISTS sponsor_deals (
 id TEXT PRIMARY KEY, customer TEXT NOT NULL, contact TEXT, package TEXT, price INTEGER NOT NULL, paid_at INTEGER NOT NULL DEFAULT 0,
 starts_at INTEGER NOT NULL DEFAULT 0, ends_at INTEGER NOT NULL DEFAULT 0, linked TEXT, note TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sponsor_leads (id TEXT PRIMARY KEY, name TEXT NOT NULL, contact TEXT NOT NULL, city TEXT, tier INTEGER NOT NULL DEFAULT 1, note TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS partner_links (kind TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL DEFAULT 0);

-- Yönetici ve işletme hesapları (30 Aralık 2026, accounts.js). role: mod | admin, yalnız yönetim konsolundan verilir.
-- status: pending | approved | rejected · place: konsolun bağladığı sponsorlu yer (sponsored_places.id).
CREATE TABLE IF NOT EXISTS account_roles (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL, granted_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS business_accounts (
 member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, kind TEXT NOT NULL, about TEXT, phone TEXT, url TEXT, address TEXT, hours TEXT,
 lat REAL, lon REAL, status TEXT NOT NULL DEFAULT 'pending', note TEXT, place TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS business_accounts_status ON business_accounts(status, updated_at);
-- İşletmenin logosu: onaylı işletmede kişinin fotoğrafının yerine her yerde bu görünür.
CREATE TABLE IF NOT EXISTS business_logos (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, media TEXT NOT NULL);
-- Hesap işareti, yalnız yönetim konsolundan verilir. kind: verified (onaylı hesap) | creator (influencer).
CREATE TABLE IF NOT EXISTS user_marks (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, at INTEGER NOT NULL);
-- Yaş adımını geçen hesap: başka cihazda ve yeni kurulumda bir daha sorulmaz. Doğum tarihi ya da yaş yazılmaz.
CREATE TABLE IF NOT EXISTS age_confirmed (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL);

-- Gruplar (30 Aralık 2026, groups.js). Hazır grupların sahibi yoktur (official = 1). role: owner | admin | member | pending.
CREATE TABLE IF NOT EXISTS travel_groups (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, search TEXT NOT NULL, topic TEXT NOT NULL, about TEXT, city TEXT, cover TEXT,
 owner TEXT, official INTEGER NOT NULL DEFAULT 0, open INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS travel_groups_owner ON travel_groups(owner);
CREATE TABLE IF NOT EXISTS group_members (
 grp TEXT NOT NULL REFERENCES travel_groups(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role TEXT NOT NULL DEFAULT 'member', created_at INTEGER NOT NULL, PRIMARY KEY (grp, user)
);
CREATE INDEX IF NOT EXISTS group_members_user ON group_members(user);
CREATE TABLE IF NOT EXISTS post_groups (post TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE, grp TEXT NOT NULL REFERENCES travel_groups(id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS post_groups_grp ON post_groups(grp);
CREATE TABLE IF NOT EXISTS group_events (
 id TEXT PRIMARY KEY, grp TEXT NOT NULL REFERENCES travel_groups(id) ON DELETE CASCADE, author TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, text TEXT, place TEXT, lat REAL, lon REAL, at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS group_events_grp ON group_events(grp, at);
CREATE TABLE IF NOT EXISTS group_going (event TEXT NOT NULL REFERENCES group_events(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (event, user));
CREATE INDEX IF NOT EXISTS group_going_user ON group_going(user);
INSERT OR IGNORE INTO travel_groups (id, name, search, topic, about, official, open, created_at) VALUES
 ('orvdag', 'Dağcılar', 'dagcilar zirve tirmanis dag', 'dag', 'Zirveler, tırmanış rotaları ve hava durumu. Dağa tek başına çıkma.', 1, 1, 1),
 ('orvyuruyus', 'Yürüyüşçüler', 'yuruyusculer trekking patika doga', 'yuruyus', 'Patikalar, günübirlik parkurlar ve uzun yollar.', 1, 1, 2),
 ('orvkamp', 'Kampçılar', 'kampcilar cadir kamp', 'kamp', 'Kamp yerleri, çadır, ateş ve malzeme önerileri.', 1, 1, 3),
 ('orvbisiklet', 'Bisikletçiler', 'bisikletciler bisiklet tur pedal', 'bisiklet', 'Turlar, rotalar ve yol üstü tamir.', 1, 1, 4),
 ('orvmoto', 'Motosikletçiler', 'motosikletciler motor viraj', 'motosiklet', 'Virajlı yollar, uzun turlar ve ekipman.', 1, 1, 5),
 ('orvkaravan', 'Karavancılar', 'karavancilar karavan', 'karavan', 'Konaklama noktaları, su ve elektrik, yolda yaşam.', 1, 1, 6),
 ('orvfoto', 'Fotoğrafçılar', 'fotografcilar fotograf kamera manzara', 'foto', 'En iyi ışık, en iyi açı, çekim noktaları.', 1, 1, 7),
 ('orvtarih', 'Tarih Meraklıları', 'tarih meraklilari antik kent muze oren', 'tarih', 'Antik kentler, müzeler ve az bilinen hikâyeler.', 1, 1, 8),
 ('orvlezzet', 'Lezzet Avcıları', 'lezzet avcilari yemek yoresel', 'lezzet', 'Yöresel yemekler, esnaf lokantaları, yol üstü molalar.', 1, 1, 9),
 ('orvdeniz', 'Deniz ve Dalış', 'deniz dalis koy plaj tekne', 'deniz', 'Koylar, plajlar, dalış noktaları ve tekne.', 1, 1, 10),
 ('orvkis', 'Kayak ve Kar', 'kayak kar snowboard kis', 'kis', 'Kayak merkezleri, kar durumu ve kış yolları.', 1, 1, 11),
 ('orvaile', 'Çocuklu Geziler', 'cocuklu geziler aile cocuk', 'aile', 'Çocukla rahat gezilen yerler, molalar ve öneriler.', 1, 1, 12);
-- Günün akaryakıt fiyatı (fuel.js): EPDK bülteninden, ₺/L. Kişisel veri yok.
CREATE TABLE IF NOT EXISTS fuel_prices (day TEXT PRIMARY KEY, benzin REAL, dizel REAL, lpg REAL, checked_at INTEGER NOT NULL);
