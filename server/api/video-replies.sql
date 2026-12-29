CREATE TABLE IF NOT EXISTS journey_replies (
 id TEXT PRIMARY KEY, card TEXT NOT NULL REFERENCES journey_cards(id) ON DELETE CASCADE,
 member TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 500), created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journey_replies_card ON journey_replies(card,created DESC);
