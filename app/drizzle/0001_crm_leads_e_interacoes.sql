DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  segment TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  followers INTEGER,
  ig_info TEXT NOT NULL DEFAULT '',
  decision_maker TEXT NOT NULL DEFAULT '',
  score INTEGER,
  score_dor INTEGER,
  score_dono INTEGER,
  score_sem_site INTEGER,
  score_capacidade INTEGER,
  score_volume INTEGER,
  no_website TEXT NOT NULL DEFAULT '',
  pain TEXT NOT NULL DEFAULT '',
  capacity TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'novo',
  notes TEXT NOT NULL DEFAULT '',
  next_step TEXT NOT NULL DEFAULT '',
  next_step_date TEXT,
  contacted_at TEXT,
  meeting_at TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE interactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'nota',
  date TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
