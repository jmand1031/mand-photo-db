CREATE TABLE IF NOT EXISTS days (
  d TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  phase TEXT NOT NULL,
  weather_cond TEXT NOT NULL,
  weather_hi INTEGER NOT NULL,
  weather_lo INTEGER NOT NULL,
  hours REAL NOT NULL,
  cost INTEGER NOT NULL,
  crew TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  pct INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL REFERENCES days(d),
  caption TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  content_type TEXT NOT NULL DEFAULT 'image/jpeg',
  uploaded_by TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  r2_key TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_photos_day ON photos(day);
