-- Заказы: колонки для выборок, весь заказ — JSON в data (состав, история статусов, контакты)
CREATE TABLE IF NOT EXISTS orders (
  number INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'bot',
  province TEXT,
  total INTEGER NOT NULL DEFAULT 0,
  currency TEXT,
  created_at INTEGER NOT NULL,
  owner_message_id INTEGER,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, created_at);
CREATE INDEX IF NOT EXISTS orders_status ON orders (status);

-- Счётчики (последний номер заказа): номера не начинаются заново, даже если заказы удалены
CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
