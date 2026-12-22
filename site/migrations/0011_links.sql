CREATE TABLE links (
  src_kind TEXT NOT NULL CHECK (src_kind IN ('entry','post')),
  src_id INTEGER NOT NULL,
  target TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (src_kind, src_id, target)
);
CREATE INDEX links_target ON links(target);
