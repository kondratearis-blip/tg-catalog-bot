-- Покупатели Mini App: провинция и шлюз возраста, статус проверки документа, сохранённые контакты
CREATE TABLE IF NOT EXISTS customers (
  telegram_id INTEGER PRIMARY KEY,
  first_name TEXT,
  username TEXT,
  language TEXT,
  province TEXT,
  gate_confirmed_at INTEGER,
  -- Указал возраст младше минимального: шлюз закрыт до этого времени (дата рождения не хранится)
  gate_denied_until INTEGER,
  age_status TEXT NOT NULL DEFAULT 'unverified',
  age_reason TEXT,
  age_verified_at INTEGER,
  name TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  postal_code TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
