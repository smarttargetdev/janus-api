CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  device_model TEXT,
  app_version TEXT,
  registered_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS commands (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  type TEXT NOT NULL,              -- AUDIO | VIDEO | PHOTO
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  camera TEXT NOT NULL DEFAULT 'BACK', -- FRONT | BACK
  status TEXT NOT NULL DEFAULT 'pending', -- pending | dispatched | started | completed | failed
  message TEXT,
  file_key TEXT,                   -- chave do objeto no R2, quando completed
  mime_type TEXT,
  created_at INTEGER NOT NULL,
  dispatched_at INTEGER,
  started_at INTEGER,
  completed_at INTEGER,
  FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE INDEX IF NOT EXISTS idx_commands_device_status
  ON commands (device_id, status);

CREATE INDEX IF NOT EXISTS idx_commands_device_created
  ON commands (device_id, created_at DESC);
