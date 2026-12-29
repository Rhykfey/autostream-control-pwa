CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'MANUAL_TOPIC',
  topic TEXT DEFAULT '',
  reference_url TEXT DEFAULT '',
  gdrive_folder_id TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'CREATED',
  current_step TEXT NOT NULL DEFAULT 'INIT',
  analysis_json TEXT DEFAULT '{}',
  script_json TEXT DEFAULT '{}',
  youtube_video_id TEXT DEFAULT '',
  youtube_url TEXT DEFAULT '',
  last_error TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS project_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  step TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_project ON project_logs(project_id, id DESC);
