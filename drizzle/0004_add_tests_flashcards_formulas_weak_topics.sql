ALTER TABLE questions ADD COLUMN wrong_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE unit_tests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL DEFAULT 'owner',
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  max_marks INTEGER NOT NULL DEFAULT 20,
  marks INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE formulas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL DEFAULT 'owner',
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  topic_id INTEGER REFERENCES topics(id),
  title TEXT NOT NULL,
  formula TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE flashcards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL DEFAULT 'owner',
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  topic_id INTEGER REFERENCES topics(id),
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  known INTEGER NOT NULL DEFAULT 0,
  misses INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE mock_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL DEFAULT 'owner',
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  total INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
