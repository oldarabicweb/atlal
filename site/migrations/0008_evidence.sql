CREATE TABLE evidence (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('about','founding','copyright','wikipedia','reference')),
  quote TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  captured TEXT NOT NULL DEFAULT '',
  year INTEGER,
  lang TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (entry_id, kind, url, quote)
);
CREATE INDEX evidence_entry ON evidence(entry_id, state);
