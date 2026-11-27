-- Заявки на проверку документа: сам файл зашифрован в data/private и удаляется после решения
CREATE TABLE IF NOT EXISTS age_checks (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  file_name TEXT,
  mime TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reason TEXT,
  decided_by INTEGER,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS age_checks_status ON age_checks (status, created_at);
CREATE INDEX IF NOT EXISTS age_checks_customer ON age_checks (telegram_id, created_at);
