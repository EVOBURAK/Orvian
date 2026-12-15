CREATE TABLE IF NOT EXISTS campaign_details (
 id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
 province TEXT, speech TEXT, lang TEXT, banner BLOB
);
CREATE TABLE IF NOT EXISTS chosen_handles (member TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, handle TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS push_preferences (token TEXT PRIMARY KEY REFERENCES push_tokens(token) ON DELETE CASCADE, lang TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS voice_work (id TEXT PRIMARY KEY, language TEXT NOT NULL, phrase TEXT NOT NULL, requested INTEGER NOT NULL, audio BLOB);
CREATE INDEX IF NOT EXISTS voice_pending ON voice_work(requested) WHERE audio IS NULL;
