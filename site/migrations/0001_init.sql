CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  github_login TEXT UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'contributor' CHECK (role IN ('contributor','reviewer','admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE terms (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('type','field','country','platform')),
  slug TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE (kind, slug)
);

CREATE TABLE sections (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE subsections (
  id INTEGER PRIMARY KEY,
  section_id INTEGER NOT NULL REFERENCES sections(id),
  slug TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ar TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#41648d',
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE entries (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  subsection_id INTEGER REFERENCES subsections(id),
  type_id INTEGER REFERENCES terms(id),
  name_ar TEXT NOT NULL,
  name_latin TEXT NOT NULL DEFAULT '',
  start_year INTEGER,
  start_approx INTEGER NOT NULL DEFAULT 0,
  end_year INTEGER,
  end_approx INTEGER NOT NULL DEFAULT 0,
  still_active INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('alive','dead','archived','unknown')),
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','removed')),
  origin TEXT NOT NULL DEFAULT 'admin' CHECK (origin IN ('seeded','admin','public')),
  rev INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT
);
CREATE INDEX entries_state ON entries(state, subsection_id);
CREATE INDEX entries_years ON entries(start_year);

CREATE TABLE entry_texts (
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  story_md TEXT NOT NULL DEFAULT '',
  source_rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (entry_id, lang)
);

CREATE TABLE entry_terms (
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  term_id INTEGER NOT NULL REFERENCES terms(id),
  PRIMARY KEY (entry_id, term_id)
);
CREATE INDEX entry_terms_term ON entry_terms(term_id);

CREATE TABLE entry_urls (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  domain TEXT NOT NULL
);
CREATE INDEX entry_urls_domain ON entry_urls(domain);

CREATE TABLE archive_links (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'year' CHECK (label IN ('first','last','year'))
);

CREATE TABLE screenshots (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  year INTEGER,
  source_url TEXT NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  user_id INTEGER REFERENCES users(id),
  state TEXT NOT NULL DEFAULT 'accepted' CHECK (state IN ('pending','accepted','rejected')),
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE relations (
  id INTEGER PRIMARY KEY,
  from_entry INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  to_entry INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'related' CHECK (kind IN ('made_by','part_of','successor_of','translation_of','event_of','mentioned_in','related')),
  UNIQUE (from_entry, to_entry, kind)
);

CREATE TABLE sources (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT ''
);

CREATE TABLE memories (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  author_name TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'ar',
  body TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE revisions (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  user_id INTEGER REFERENCES users(id),
  summary TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL,
  removal_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (entry_id, rev)
);

CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('entry','edit','screenshot','memory','translation')),
  entry_id INTEGER REFERENCES entries(id) ON DELETE CASCADE,
  target_id INTEGER,
  payload_json TEXT NOT NULL DEFAULT '{}',
  origin TEXT NOT NULL DEFAULT 'public' CHECK (origin IN ('seeded','admin','public')),
  needs_arabic INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','rejected')),
  user_id INTEGER REFERENCES users(id),
  reviewer_id INTEGER REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);
CREATE INDEX submissions_state ON submissions(state, kind);

CREATE VIRTUAL TABLE entry_search USING fts5(
  entry_id UNINDEXED,
  body,
  tokenize = 'unicode61 remove_diacritics 0'
);
