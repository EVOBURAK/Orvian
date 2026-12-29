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
