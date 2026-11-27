-- Настройки (чек-лист запуска) и журнал действий владельца — без персональных данных
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor INTEGER,
  action TEXT NOT NULL,
  subject TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_at ON audit (at);
