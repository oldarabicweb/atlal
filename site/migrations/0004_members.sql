ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN blocked_note TEXT NOT NULL DEFAULT '';
CREATE INDEX submissions_user ON submissions(user_id, state);
CREATE INDEX memories_entry ON memories(entry_id, state);
