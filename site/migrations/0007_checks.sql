ALTER TABLE entries ADD COLUMN wikidata_id TEXT NOT NULL DEFAULT '';

CREATE TABLE wikidata_facts (
  entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  qid TEXT NOT NULL,
  label_ar TEXT NOT NULL DEFAULT '',
  label_en TEXT NOT NULL DEFAULT '',
  inception INTEGER,
  dissolved INTEGER,
  websites TEXT NOT NULL DEFAULT '[]',
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);
